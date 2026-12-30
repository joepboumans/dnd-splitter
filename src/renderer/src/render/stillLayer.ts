import { Container, Matrix, RenderTexture, Sprite, type Application, type RenderGroup } from 'pixi.js'

/**
 * Whether anything in `scene` changed since it was last drawn, but for what `animates`. Pixi keeps this for itself, so look
 * here first when an update of Pixi leaves a stale picture. It does not know what is in a shader's uniforms or in a texture:
 * see `FogLayer.changed`.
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
export function animates(scene: Container): boolean {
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
  private lastTransform = new Matrix()

  constructor() {
    this.view.addChild(this.picture, this.content)
  }

  /** Call it before each frame drawn; `changed` when something in it did that Pixi does not know of. */
  beforeDraw({ renderer }: Application, changed: boolean) {
    const at = this.view.getGlobalTransform(new Matrix(), false)
    const still = !changed && at.equals(this.lastTransform) && !sceneChanged(this.content) && !animates(this.content)
    this.lastTransform = at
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
    this.show(still)
  }

  /** Shows what is in it itself again, for a window of another size: Pixi draws that at once, without `beforeDraw`. */
  dropPicture() {
    this.show(false)
  }

  private show(picture: boolean) {
    this.picture.visible = picture
    this.content.renderable = !picture
  }
}
