import { Container, Graphics, RenderTexture, Sprite, type Renderer } from 'pixi.js'
import type { Point } from '../../../core/types'
import { InverseRegion } from './inverseRegion'
import { MistFilter } from './mistFilter'

export interface AreaFog {
  id: string
  fogged: boolean
  /** An Inverse Area: its hole is the Map outside the polygons. */
  inverse: boolean
  polygons: Point[][]
}

interface AreaHole {
  /** What is erased from the Fog: the polygons themselves, or for an Inverse Area, everything outside them. */
  display: Graphics | Sprite
  /** Set for an Inverse Area; draws `display`. */
  region: InverseRegion | null
  polygons: Point[][]
  /** 0 = fully fogged, 1 = fully revealed. */
  opening: number
  target: number
}

const MAX_MASK_SIZE = 2048

/**
 * Fog over everything that is not a revealed Area. On the Player Screen it is opaque animated mist that fades out over
 * about a second on reveal; on the DM Screen it is a still, translucent tint.
 */
export class FogLayer {
  readonly view: Sprite
  private readonly maskScene = new Container()
  private readonly cover = new Graphics()
  private readonly holes = new Map<string, AreaHole>()
  private maskTexture: RenderTexture | null = null
  private maskScale = 1
  private dirty = true
  private readonly mist: MistFilter | null
  private elapsed = 0
  private mapWidth = 0
  private mapHeight = 0

  constructor(
    private readonly renderer: Renderer,
    mode: 'player' | 'dm',
    private readonly fadeMs = mode === 'player' ? 1000 : 0,
  ) {
    this.view = new Sprite()
    this.maskScene.addChild(this.cover)
    if (mode === 'player') {
      this.mist = new MistFilter()
      this.view.filters = [this.mist]
    } else {
      this.mist = null
      this.view.tint = 0x0b1020
      this.view.alpha = 0.55
    }
  }

  setMapSize(width: number, height: number) {
    this.mapWidth = width
    this.mapHeight = height
    this.maskScale = Math.min(1, MAX_MASK_SIZE / Math.max(width, height))
    this.maskTexture?.destroy(true)
    this.maskTexture = RenderTexture.create({
      width: Math.ceil(width * this.maskScale),
      height: Math.ceil(height * this.maskScale),
    })
    this.maskScene.scale.set(this.maskScale)
    this.cover.clear().rect(0, 0, width, height).fill(0xffffff)
    this.view.texture = this.maskTexture
    this.view.scale.set(1 / this.maskScale)
    for (const hole of this.holes.values()) this.drawInverse(hole)
    this.dirty = true
  }

  /** Applies a new set of Areas. Newly revealed Areas fade open; hidden ones close at once. */
  update(areas: AreaFog[]) {
    const seen = new Set<string>()
    for (const area of areas) {
      seen.add(area.id)
      let hole = this.holes.get(area.id)
      if (hole && !!hole.region !== area.inverse) {
        // Toggling Inverse keeps the fade state; only the shape of the hole changes.
        const { opening, target } = hole
        destroyHole(hole)
        hole = this.newHole(area.inverse, opening, target)
        this.holes.set(area.id, hole)
      }
      if (!hole) {
        // Areas already revealed when first seen (e.g. a Project just opened) appear open straight away.
        const open = area.fogged ? 0 : 1
        hole = this.newHole(area.inverse, open, open)
        this.holes.set(area.id, hole)
      }
      hole.polygons = area.polygons
      if (hole.display instanceof Graphics) {
        hole.display.clear()
        for (const polygon of area.polygons) {
          if (polygon.length >= 3) hole.display.poly(polygon.flatMap((p) => [p.x, p.y])).fill(0xffffff)
        }
      } else this.drawInverse(hole)
      hole.target = area.fogged ? 0 : 1
      if (area.fogged) hole.opening = 0
      else if (this.fadeMs === 0) hole.opening = 1
      hole.display.alpha = hole.opening
    }
    for (const [id, hole] of this.holes) {
      if (!seen.has(id)) {
        destroyHole(hole)
        this.holes.delete(id)
      }
    }
    this.dirty = true
  }

  private newHole(inverse: boolean, opening: number, target: number): AreaHole {
    const region = inverse ? new InverseRegion(this.renderer) : null
    const display = region ? region.sprite : new Graphics()
    display.blendMode = 'erase'
    this.maskScene.addChild(display)
    return { display, region, polygons: [], opening, target }
  }

  /** An Inverse Area's hole is bounded by the Map, at the mask's resolution. */
  private drawInverse(hole: AreaHole) {
    hole.region?.draw(hole.polygons, this.mapWidth, this.mapHeight, this.maskScale)
  }

  /** Forgets fade state, e.g. when a different Project is opened. */
  reset() {
    for (const hole of this.holes.values()) destroyHole(hole)
    this.holes.clear()
    this.dirty = true
  }

  tick(deltaMs: number) {
    this.elapsed += deltaMs / 1000
    if (this.mist) this.mist.time = this.elapsed
    for (const hole of this.holes.values()) {
      if (hole.opening < hole.target) {
        hole.opening = Math.min(hole.target, hole.opening + deltaMs / this.fadeMs)
        hole.display.alpha = easeInOut(hole.opening)
        this.dirty = true
      }
    }
    if (this.dirty && this.maskTexture) {
      this.renderer.render({ container: this.maskScene, target: this.maskTexture, clear: true })
      this.dirty = false
    }
  }
}

function destroyHole(hole: AreaHole) {
  if (hole.region) hole.region.destroy()
  else hole.display.destroy()
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
}
