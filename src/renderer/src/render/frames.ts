import { Container, Matrix, RenderTexture, Sprite, UPDATE_PRIORITY, type Application, type RenderGroup } from 'pixi.js'
import { api } from '../api'
import type { FogLayer } from './fog'
import { keepFrame, type Frame } from './frameRate'

declare global {
  interface Window {
    /** Resolves once the Map has been drawn again, with every change made so far; for the e2e tests' pixels (#455). */
    __mapDrawn?: () => Promise<void>
  }
}

/** How often the Fog's drifting mist and the Marker Textures are drawn while nothing else changes: they show no more frames than that. */
const ANIMATION_FRAME_MS = 1000 / 30

/**
 * Whether anything in `scene` changed since it was last drawn, but for what `animates`. Pixi keeps this for itself, so look here first when an update of Pixi leaves a stale picture. It does not know what is in a
 * shader's uniforms or in a texture: see `FogLayer.changed`.
 */
export function sceneChanged(scene: Container): boolean {
  const changed = (group: RenderGroup): boolean =>
    group.structureDidChange ||
    group.childrenRenderablesToUpdate.index > 0 ||
    Object.values(group.childrenToUpdate).some((atDepth) => atDepth.index > 0) ||
    group.renderGroupChildren.some(changed)
  // It has none until it is first drawn.
  return !scene.renderGroup || changed(scene.renderGroup)
}

/** Whether anything in `scene` changes with each frame drawn (`onRender`). */
function animates(scene: Container): boolean {
  // Private in Pixi's types.
  const within = (group: RenderGroup): boolean => (group as unknown as { _onRenderContainers: Container[] })._onRenderContainers.length > 0 || group.renderGroupChildren.some(within)
  return !!scene.renderGroup && within(scene.renderGroup)
}

/**
 * What stands still under the Effect Markers, shown as one picture while nothing in it changes: drawing the whole
 * Map and its Fog again for each step of a dragged marker is more than a laptop can do 60 times a second.
 */
export class StillLayer {
  readonly view = new Container()
  /** What to show; add to this. */
  readonly content = new Container({ isRenderGroup: true })
  private readonly picture = new Sprite({ texture: RenderTexture.create({ dynamic: true, antialias: true, scaleMode: 'nearest' }), visible: false })
  private drawnAt = new Matrix()

  constructor() {
    this.view.addChild(this.picture, this.content)
  }

  /** Call it before each frame drawn; `changed` when something did that Pixi does not know of. */
  beforeDraw({ renderer }: Application, changed: boolean) {
    const at = this.view.getGlobalTransform(new Matrix(), false)
    const still = !changed && at.equals(this.drawnAt) && !sceneChanged(this.content) && !animates(this.content)
    this.drawnAt = at
    if (still && !this.picture.visible) {
      const { screen, resolution, background } = renderer
      const target = this.picture.texture as RenderTexture
      target.resize(screen.width, screen.height, resolution)
      // Upside down, as a canvas has its first row at the bottom and a texture at the top: else smoothed edges differ a shade.
      const flip = new Matrix(1, 0, 0, -1, 0, screen.height)
      renderer.render({ container: this.content, target, transform: at.clone().prepend(flip), clear: true, clearColor: background.colorRgba })
      // On the pixels of the window, wherever the view is.
      this.picture.setFromMatrix(flip.prepend(at.clone().invert()))
    }
    this.picture.visible = still
    this.content.renderable = !still
  }
}

/**
 * Draws `app` only when something changed: a full window of Map 60 times a second keeps a laptop's graphics busy while
 * nothing moves. Also no more often than the e2e tests ask, and lets them wait for a frame. Returns the frames of the last
 * 30 seconds, kept up to date.
 */
export function paceFrames(app: Application, fog: FogLayer, under: StillLayer): Frame[] {
  app.ticker.maxFPS = api.maxFps
  let stale = true
  const redraw = () => (stale = true)
  // A canvas of another size, or one whose graphics were lost, is empty.
  app.renderer.on('resize', redraw)
  app.canvas.addEventListener('webglcontextrestored', redraw)
  let drawnAt = 0
  const frames: Frame[] = []
  /** The last frame drew the Map: a drawing that takes long makes the next one late. */
  let drew = false
  // No frames come while the window is hidden, which is no stutter.
  document.addEventListener('visibilitychange', () => (drew = false))
  app.ticker.remove(app.render, app)
  app.ticker.add(
    () => {
      const now = app.ticker.lastTime
      if (drew) keepFrame(frames, { at: now, ms: app.ticker.elapsedMS })
      drew = false
      // A few ms early, or a frame that comes just too soon waits a whole one more.
      const animationDue = now - drawnAt > ANIMATION_FRAME_MS - 4 && (fog.drifting || animates(app.stage))
      if (!stale && !fog.changed && !animationDue && !sceneChanged(app.stage)) return
      drawnAt = now
      drew = true
      fog.beforeDraw()
      under.beforeDraw(app, stale || fog.changed)
      stale = fog.changed = false
      app.render()
    },
    undefined,
    UPDATE_PRIORITY.LOW,
  )
  // The Map is drawn at LOW, so UTILITY comes just after it.
  window.__mapDrawn = () => new Promise((resolve) => app.ticker.addOnce(() => resolve(), undefined, UPDATE_PRIORITY.UTILITY))
  return frames
}
