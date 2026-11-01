import { Container, Graphics, RenderTexture, Sprite, type Renderer } from 'pixi.js'
import type { Point } from '../../../core/types'

/**
 * A sprite that is white over a rectangle from (0, 0) except inside some polygons: the region an Inverse Area covers.
 * It is drawn into its own texture, so overlapping polygons cut one clean hole; a single Graphics with `cut()` cannot
 * cut overlapping holes. The sprite is in Map pixels; the texture is `scale` times smaller.
 */
export class InverseRegion {
  readonly sprite = new Sprite()
  private readonly scene = new Container()
  private readonly cover = new Graphics()
  private readonly holes = new Graphics()
  private texture: RenderTexture | null = null
  private drawnKey = ''

  constructor(private readonly renderer: Renderer) {
    this.holes.blendMode = 'erase'
    this.scene.addChild(this.cover, this.holes)
  }

  /** Redraws the region; does nothing when nothing changed since the last draw. */
  draw(polygons: Point[][], width: number, height: number, scale: number) {
    const key = JSON.stringify([polygons, width, height, scale])
    if (key === this.drawnKey || width <= 0 || height <= 0) return
    this.drawnKey = key
    const textureWidth = Math.ceil(width * scale)
    const textureHeight = Math.ceil(height * scale)
    if (!this.texture || this.texture.width !== textureWidth || this.texture.height !== textureHeight) {
      this.texture?.destroy(true)
      this.texture = RenderTexture.create({ width: textureWidth, height: textureHeight })
      this.sprite.texture = this.texture
    }
    this.scene.scale.set(scale)
    this.cover.clear().rect(0, 0, width, height).fill(0xffffff)
    this.holes.clear()
    for (const polygon of polygons) {
      if (polygon.length >= 3) this.holes.poly(polygon.flatMap((p) => [p.x, p.y])).fill(0xffffff)
    }
    this.renderer.render({ container: this.scene, target: this.texture, clear: true })
    this.sprite.scale.set(1 / scale)
  }

  destroy() {
    this.sprite.destroy()
    this.scene.destroy({ children: true })
    this.texture?.destroy(true)
    this.texture = null
  }
}
