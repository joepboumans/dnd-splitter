import { BlurFilter, Container, Graphics, RenderTexture, Sprite, type Renderer, type Texture } from 'pixi.js'
import type { Point, Rect } from '../../../core/types'

/**
 * A sprite that is white over a rectangle except inside some polygons: the region an Inverse Area covers within that
 * rectangle. It is drawn into its own texture, so overlapping polygons cut one clean hole; a single Graphics with
 * `cut()` cannot cut overlapping holes. The sprite is in Map pixels; the texture is `scale` times smaller. The holes
 * can have a Soft Edge; the blur is baked into the texture, so it costs nothing while the region fades.
 */
export class InverseRegion {
  readonly sprite = new Sprite()
  private readonly scene = new Container()
  private readonly cover = new Graphics()
  private readonly holes = new Graphics()
  private readonly softEdge = new BlurFilter({ strength: 0, quality: 2 })
  private renderTexture: RenderTexture | null = null
  private drawnKey = ''

  constructor(private readonly renderer: Renderer) {
    // The blur's last pass erases the holes from the cover.
    this.softEdge.blendMode = 'erase'
    this.holes.filters = [this.softEdge]
    this.scene.addChild(this.cover, this.holes)
  }

  /** The texture `sprite` shows, for other sprites that draw the same region; it changes when the size does. */
  get texture(): Texture | null {
    return this.renderTexture
  }

  /**
   * Redraws the region over `bounds` (Map pixels) with a Soft Edge `softEdgePx` Map pixels wide on the holes; does
   * nothing when nothing changed since the last draw.
   */
  draw(polygons: Point[][], bounds: Rect, scale: number, softEdgePx = 0) {
    const key = JSON.stringify([polygons, bounds, scale, softEdgePx])
    if (key === this.drawnKey || bounds.width <= 0 || bounds.height <= 0) return
    this.drawnKey = key
    const textureWidth = Math.ceil(bounds.width * scale)
    const textureHeight = Math.ceil(bounds.height * scale)
    if (!this.renderTexture || this.renderTexture.width !== textureWidth || this.renderTexture.height !== textureHeight) {
      this.renderTexture?.destroy(true)
      this.renderTexture = RenderTexture.create({ width: textureWidth, height: textureHeight })
      this.sprite.texture = this.renderTexture
    }
    this.scene.scale.set(scale)
    this.scene.position.set(-bounds.x * scale, -bounds.y * scale)
    this.cover.clear().rect(bounds.x, bounds.y, bounds.width, bounds.height).fill(0xffffff)
    this.softEdge.strength = softEdgePx * scale
    this.softEdge.enabled = this.softEdge.strength >= 0.5
    // Without the blur, the holes erase themselves.
    this.holes.blendMode = this.softEdge.enabled ? 'normal' : 'erase'
    this.holes.clear()
    for (const polygon of polygons) {
      if (polygon.length >= 3) this.holes.poly(polygon.flatMap((p) => [p.x, p.y])).fill(0xffffff)
    }
    this.renderer.render({ container: this.scene, target: this.renderTexture, clear: true })
    this.sprite.position.set(bounds.x, bounds.y)
    this.sprite.scale.set(1 / scale)
  }

  destroy() {
    this.sprite.destroy()
    this.scene.destroy({ children: true })
    this.renderTexture?.destroy(true)
    this.renderTexture = null
  }
}
