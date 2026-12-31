import { Bounds, Container, Matrix, RenderTexture, Sprite, type Application, type RenderGroup, type WebGLRenderer } from 'pixi.js'
import type { Rect } from '../../../core/types'
import { areaOf, around, fewRects } from './fewRects'

/**
 * Whether anything in `scene` changed since it was last drawn, but for what `animates` and what is in `except`, a render group. Pixi
 * keeps this for itself, so look here first when an update of Pixi leaves a stale picture. It does not know what is in a shader's
 * uniforms or in a texture: see `FogLayer.changed`.
 */
export function sceneChanged(scene: Container, except?: Container): boolean {
  const changed = (group: RenderGroup): boolean =>
    group.root !== except &&
    (group.structureDidChange ||
      group.childrenRenderablesToUpdate.index > 0 ||
      Object.values(group.childrenToUpdate).some((atDepth) => atDepth.index > 0) ||
      group.renderGroupChildren.some(changed))
  // It has none until it is first drawn.
  return !scene.renderGroup || changed(scene.renderGroup)
}

/** Whether anything in `scene` changes with each frame drawn (`onRender`). */
export function animates(scene: Container): boolean {
  // Private in Pixi's types.
  const within = (group: RenderGroup): boolean => (group as unknown as { _onRenderContainers: Container[] })._onRenderContainers.length > 0 || group.renderGroupChildren.some(within)
  return !!scene.renderGroup && within(scene.renderGroup)
}

/** One of the things that move: all it is made of with how often Pixi saw each change, and what it covers in their container. */
interface Mover {
  thing: Container
  state: number[]
  bounds: Bounds
}

/** All of `thing`, and how often Pixi saw each part of it change: another list when it looks different, or is somewhere else. */
function stateOf(thing: Container, state: number[] = []): number[] {
  state.push(thing.uid, thing._didContainerChangeTick, thing._didViewChangeTick)
  for (const child of thing.children) stateOf(child, state)
  return state
}

/** The most parts of the picture drawn again for one frame: each goes through the whole scene once. */
const MAX_PARTS = 4
/**
 * How many more pixels it may take to have one part less. Going through the scene costs draw calls and JavaScript, the pixels time on the
 * graphics chip. A fast card would rather draw a million more; this is about what they are worth to a laptop's (#502, load-times.md).
 */
const PART_IN_PIXELS = 100_000
/** With more places than this where something moved, such as all Tokens drawn anew on a busy Map, working out the parts takes longer than it saves. */
const MAX_PLACES = 40
/** How much is drawn again round what moved, in pixels of the window: a smoothed edge reaches a little past its shape. */
const PART_MARGIN = 2

/**
 * What stands still under the Effect Markers, shown as one picture while nothing in it changes: drawing the whole
 * Map and its Fog again for each step of a dragged marker is more than a laptop can do 60 times a second. Where only `movers`
 * change, children of a container in it such as a Token on its Path or with a turning ring, just the part of the picture
 * round them is drawn again: all of the scene, but cut off there, so everything keeps its order.
 */
export class StillLayer {
  readonly view = new Container()
  /** What to show; add to this, `movers` too. No filter or texture may be drawn as part of it: that would be cut off as well. */
  readonly content = new Container({ isRenderGroup: true })
  private readonly picture = new Sprite({ texture: RenderTexture.create({ dynamic: true, antialias: true, scaleMode: 'nearest' }), visible: false })
  /** The picture has all of `content` as it was last drawn. */
  private kept = false
  private lastTransform = new Matrix()
  private last: Mover[] = []

  constructor(private readonly movers: Container) {
    // So that Pixi keeps what changes in it apart from the rest.
    movers.enableRenderGroup()
    this.view.addChild(this.picture, this.content)
  }

  /** Call it before each frame drawn; `changed` when something in it did that Pixi does not know of. */
  beforeDraw(app: Application, changed: boolean) {
    const at = this.view.getGlobalTransform(new Matrix(), false)
    const moved = this.moved()
    const restStill = !changed && at.equals(this.lastTransform) && !sceneChanged(this.content, this.movers) && !animates(this.content)
    this.lastTransform = at
    const few = restStill && moved.length <= MAX_PLACES
    const parts = few ? this.partsOf(app, moved) : []
    // With more than half of the window to draw again, drawing it all in the window itself is as fast.
    const still = few && parts.reduce((sum, part) => sum + areaOf(part), 0) <= areaOf(app.canvas) / 2
    // Not any more if drawing fails halfway.
    const { kept } = this
    this.kept = false
    if (still) this.draw(app, at, kept ? parts : undefined)
    this.kept = this.picture.visible = still
    this.content.renderable = !still
  }

  /** Where in `movers` something changed since the last call: what is there now, and what was. */
  private moved(): Bounds[] {
    const before = new Map(this.last.map((mover, i) => [mover.thing, { ...mover, i }]))
    const moved: Bounds[] = []
    let highest = -1
    this.last = this.movers.children.map((thing) => {
      const was = before.get(thing)
      before.delete(thing)
      const state = stateOf(thing)
      // One that others went under was drawn before them.
      const same = !!was && was.i > highest && was.state.length === state.length && state.every((v, i) => v === was.state[i])
      highest = Math.max(highest, was?.i ?? -1)
      if (same) return was
      const bounds = new Bounds()
      thing.updateLocalTransform()
      if (thing.visible) bounds.addBounds(thing.getLocalBounds(), thing.localTransform)
      moved.push(bounds, ...(was ? [was.bounds] : []))
      return { thing, state, bounds }
    })
    return [...moved, ...[...before.values()].map((gone) => gone.bounds)].filter((bounds) => bounds.isValid)
  }

  /** The parts of the window with these bounds in `movers`, in its pixels. */
  private partsOf({ canvas, renderer: { resolution } }: Application, moved: Bounds[]): Rect[] {
    const onWindow = this.movers.getGlobalTransform(new Matrix(), false).scale(resolution, resolution)
    const parts = moved.flatMap((bounds) => {
      const covered = new Bounds()
      covered.addBounds(bounds, onWindow)
      const { left, top, right, bottom } = covered
      const [x, y] = [Math.max(0, Math.floor(left) - PART_MARGIN), Math.max(0, Math.floor(top) - PART_MARGIN)]
      const [width, height] = [Math.min(canvas.width, Math.ceil(right) + PART_MARGIN) - x, Math.min(canvas.height, Math.ceil(bottom) + PART_MARGIN) - y]
      return width > 0 && height > 0 ? [{ x, y, width, height }] : []
    })
    return fewRects(parts, { most: MAX_PARTS, spare: PART_IN_PIXELS })
  }

  /**
   * Draws `content` into the picture as it is with the view `at`: all of it, or only the parts at these pixels of the window. Those go
   * through the whole picture's own size, cut off, and not through a small one: there a Grid line between two pixels can fall on the other.
   */
  private draw({ renderer }: Application, at: Matrix, parts?: Rect[]) {
    const { screen, resolution, background, renderTarget } = renderer
    const target = this.picture.texture as RenderTexture
    target.resize(screen.width, screen.height, resolution)
    // Upside down, as a canvas has its first row at the bottom and a texture at the top: else smoothed edges differ a shade.
    const flip = new Matrix(1, 0, 0, -1, 0, screen.height)
    const transform = at.clone().prepend(flip)
    const render = () => renderer.render({ container: this.content, target, transform: transform.clone(), clear: true, clearColor: background.colorRgba })
    const { gl } = renderer as WebGLRenderer
    const smooth = renderTarget.finishRenderPass
    const { parent, renderGroup } = this.content
    const { renderGroupParent } = renderGroup
    try {
      if (!parts) render()
      else if (parts.length) {
        // Pixi never sets this. It cuts off the clearing too, and the smoothing of the picture's edges after it is drawn.
        const cutOff = ({ x, y, width, height }: Rect) => gl.scissor(x, target.source.pixelHeight - y - height, width, height)
        gl.enable(gl.SCISSOR_TEST)
        // Once for all parts: Windows smooths the whole picture for each.
        renderTarget.finishRenderPass = () => {}
        for (const part of parts) {
          cutOff(part)
          render()
        }
        cutOff(parts.reduce(around))
        smooth.call(renderTarget)
      }
    } finally {
      // After an error halfway, Pixi would leave `content` out of the stage and moved, and all later frames cut off without smooth edges.
      gl.disable(gl.SCISSOR_TEST)
      renderTarget.finishRenderPass = smooth
      this.content.parent = parent
      renderGroup.renderGroupParent = renderGroupParent
      this.content.localTransform.identity()
    }
    // On the pixels of the window, wherever the view is.
    this.picture.setFromMatrix(flip.prepend(at.clone().invert()))
  }
}
