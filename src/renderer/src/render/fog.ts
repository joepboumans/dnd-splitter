import { Container, Graphics, RenderTexture, Sprite, type Renderer } from 'pixi.js'
import type { Calibration, ClearingStroke, Point, Rect } from '../../../core/types'
import { sameRect } from './extent'
import { drawGrid } from './grid'
import { InverseRegion } from './inverseRegion'
import { MistFilter } from './mistFilter'
import { holeBlend, setSoftEdgeWidth, softEdgeBlur } from './softEdge'

export interface AreaFog {
  id: string
  fogged: boolean
  /** An Inverse Area: its hole is everything outside the polygons, past the Map edge too. */
  inverse: boolean
  polygons: Point[][]
}

/** The Grid as drawn over the Backdrop: the same lines as over the Map. */
export interface BackdropGrid {
  calibration: Calibration
  colour: number
  alpha: number
}

interface AreaHole {
  /** What is erased from the Fog over the Map: the polygons themselves, or for an Inverse Area, the Map outside them. */
  display: Graphics | Sprite
  /** Set for an Inverse Area; draws `display`. */
  region: InverseRegion | null
  /** Set for an Inverse Area: past the Map edge, see `Outside`. */
  outside: OutsideHole | null
  polygons: Point[][]
  /** 0 = fully fogged, 1 = fully revealed. */
  opening: number
  target: number
}

/** An Inverse Area's region over the whole extent, drawn twice from one texture: into the Backdrop and as a Fog hole. */
interface OutsideHole {
  region: InverseRegion
  /** Adds the region to where the Backdrop is. */
  reach: Sprite
  /** Erases the region from the Fog past the Map edge, as far as the Area is revealed. */
  hole: Sprite
}

const MAX_MASK_SIZE = 2048
/** How wide an Area's Soft Edge is, as a fraction of a Square: a narrow band rather than a hard cut. */
const SOFT_EDGE_SQUARES = 0.03

/**
 * Fog over everything that is not a revealed Area or a Clearing (`setClearings`). On the Player Screen it is opaque
 * animated mist that fades out over about a second on reveal; on the DM Screen it is a still, translucent tint.
 *
 * Past the Map edge nothing is drawn, except where an Inverse Area reaches: there the Backdrop (`backdrop`, which goes
 * under the Map) shows its colour and the Grid, under Fog while that Area is hidden. That part is drawn over an extent
 * around the Map (`setExtent`) into a mask of its own, so the Fog over the Map keeps its full resolution.
 *
 * Areas have a Soft Edge (`setSquareSize`): the Fog thins out over a narrow band instead of stopping at a hard
 * line. Ordinary holes are blurred together as they are erased; an Inverse Area's region, which covers the whole Map,
 * has the blur baked into its texture, so the reveal animation does not re-blur it every frame. The Map edge itself
 * stays sharp.
 *
 * Tokens go under the Fog, so it hides them, and Effect Markers over it, as ever; yet a Token players can see is
 * drawn above a marker. So the markers are masked to leave out the parts of Tokens clear of Fog: see `clearOf`.
 */
export class FogLayer {
  readonly view = new Container()
  /** Where the shapes given to `clearOf` are clear of Fog: drawn into `clearTexture`, shown by `clearMask`. */
  private readonly clearScene = new Container()
  private clearShapes: Container | null = null
  private clearTexture: RenderTexture | null = null
  private readonly clearMask = new Sprite()
  /** The Fog, erased from the shapes in `clearScene`. */
  private readonly mapFogEraser = new Sprite()
  private readonly outsideFogEraser = new Sprite()
  /** The Backdrop past the Map edge; add it under the Map. */
  readonly backdrop = new Container()

  private readonly mapFog = new Sprite()
  private readonly maskScene = new Container()
  private readonly cover = new Graphics()
  /** Every ordinary Area's hole over the Map, blurred together and then erased from `cover`. */
  private readonly holeLayer = new Container()
  private readonly holeBlur = softEdgeBlur()
  private readonly holes = new Map<string, AreaHole>()
  /** The Clearings (ADR-0030): their strokes replayed in order, white where cleared, into `clearingTexture`. */
  private readonly clearingScene = new Container()
  private clearingTexture: RenderTexture | null = null
  /** The Clearings as one sprite in the hole layer, blurred with the Areas so they get the same Soft Edge. */
  private readonly clearingMask = new Sprite()
  private clearingsKey = ''
  private clearingsDirty = false
  private maskTexture: RenderTexture | null = null
  private maskScale = 1
  private dirty = true
  private readonly mist: MistFilter | null
  private elapsed = 0
  /** The Map edge, in Map pixels: the bounding rectangle of the Map Pieces (ADR-0017). */
  private mapRect: Rect = { x: 0, y: 0, width: 0, height: 0 }
  /** The Map the Fog was last shown over (see `showMap`). */
  private mapId: string | null = null

  // Past the Map edge.
  private extent: Rect | null = null
  private outsideScale = 1
  /** Where any Inverse Area reaches past the Map edge: white there, clear elsewhere and over the Map. */
  private readonly reachScene = new Container()
  private readonly mapCut = new Graphics()
  private reachTexture: RenderTexture | null = null
  /** The Fog past the Map edge: the reach, less the revealed Inverse Areas. */
  private readonly outsideScene = new Container()
  private readonly outsideCover = new Sprite()
  /** Map pixels per Square, which sets how wide the Soft Edge is. */
  private pixelsPerSquare = 0
  private outsideTexture: RenderTexture | null = null
  private readonly outsideFog = new Sprite()
  private readonly backdropFill = new Sprite()
  private readonly backdropGrid = new Graphics()
  private readonly gridMask = new Sprite()
  private backdropColour: number | null = null
  private grid: BackdropGrid | null = null
  private outsideDirty = true

  constructor(
    private readonly renderer: Renderer,
    mode: 'player' | 'dm',
    private readonly fadeMs = mode === 'player' ? 1000 : 0,
  ) {
    this.holeLayer.filters = [this.holeBlur]
    this.holeLayer.addChild(this.clearingMask)
    this.maskScene.addChild(this.cover, this.holeLayer)
    this.mapCut.blendMode = 'erase'
    this.outsideScene.addChild(this.outsideCover)
    this.view.addChild(this.mapFog, this.outsideFog)
    for (const eraser of [this.mapFogEraser, this.outsideFogEraser]) eraser.blendMode = 'erase'
    this.backdropGrid.mask = this.gridMask
    this.backdrop.addChild(this.backdropFill, this.gridMask, this.backdropGrid)
    if (mode === 'player') {
      this.mist = new MistFilter()
      // On the container, so the mist runs on unbroken across the Map edge.
      this.view.filters = [this.mist]
    } else {
      this.mist = null
      for (const fog of [this.mapFog, this.outsideFog]) {
        fog.tint = 0x0b1020
        fog.alpha = 0.55
      }
    }
    this.showOutside()
  }

  /**
   * Shows the Fog over a Map: a different Map starts afresh (`reset`), and the Map edge is set again only when Map
   * Pieces moved it. True when the Map is a different one, so the caller forgets what it kept for the old one.
   */
  showMap(map: Rect & { id: string }): boolean {
    const isNew = map.id !== this.mapId
    if (isNew) {
      this.mapId = map.id
      this.reset()
    }
    if (isNew || !sameRect(map, this.mapRect)) this.setMapRect(map)
    return isNew
  }

  /** The Map edge, in Map pixels; the Fog over the Map covers this rectangle, gaps between Map Pieces included. */
  setMapRect(rect: Rect) {
    const { x, y, width, height } = rect
    this.mapRect = { x, y, width, height }
    this.maskScale = Math.min(1, MAX_MASK_SIZE / Math.max(width, height))
    this.maskTexture?.destroy(true)
    this.maskTexture = RenderTexture.create({
      width: Math.ceil(width * this.maskScale),
      height: Math.ceil(height * this.maskScale),
    })
    this.maskScene.scale.set(this.maskScale)
    this.maskScene.position.set(-x * this.maskScale, -y * this.maskScale)
    this.cover.clear().rect(x, y, width, height).fill(0xffffff)
    this.mapFog.texture = this.maskTexture
    this.mapFog.position.set(x, y)
    this.mapFog.scale.set(1 / this.maskScale)
    this.clearingTexture?.destroy(true)
    this.clearingTexture = RenderTexture.create({ width: this.maskTexture.width, height: this.maskTexture.height })
    this.clearingScene.scale.copyFrom(this.maskScene.scale)
    this.clearingScene.position.copyFrom(this.maskScene.position)
    this.clearingMask.texture = this.clearingTexture
    this.clearingMask.position.set(x, y)
    this.clearingMask.scale.set(1 / this.maskScale)
    this.clearingsDirty = true
    for (const hole of this.holes.values()) this.drawInverse(hole)
    this.updateSoftEdge()
    this.dirty = true
    // Past the Map edge is drawn with the Map cut out of it, so that is redrawn for the new edge.
    const extent = this.extent
    this.extent = null
    if (extent) this.setExtent(extent)
    this.mirror()
  }

  /** The Grid's Map pixels per Square, so the Soft Edge covers the same part of a Square at any Map resolution. */
  setSquareSize(pixelsPerSquare: number) {
    if (pixelsPerSquare === this.pixelsPerSquare) return
    this.pixelsPerSquare = pixelsPerSquare
    this.updateSoftEdge()
    this.dirty = true
    this.outsideDirty = true
  }

  /** How wide the Soft Edge is, in Map pixels. */
  private get softEdgePx(): number {
    return this.pixelsPerSquare * SOFT_EDGE_SQUARES
  }

  /** The blur is in mask texels. Inverse Areas bake the Soft Edge into their regions, so those are redrawn too. */
  private updateSoftEdge() {
    setSoftEdgeWidth(this.holeBlur, this.softEdgePx * this.maskScale)
    this.clearingMask.blendMode = holeBlend(this.holeBlur)
    for (const hole of this.holes.values()) {
      if (hole.region) this.drawInverse(hole)
      else hole.display.blendMode = holeBlend(this.holeBlur)
    }
  }

  /**
   * How far past the Map edge Inverse Areas, the Backdrop and its Grid are drawn, in Map pixels (see grownExtent).
   * Until it is set, nothing is drawn past the Map edge.
   */
  setExtent(extent: Rect) {
    if (sameRect(extent, this.extent)) return
    this.extent = extent
    this.outsideScale = Math.min(1, MAX_MASK_SIZE / Math.max(extent.width, extent.height))
    const width = Math.ceil(extent.width * this.outsideScale)
    const height = Math.ceil(extent.height * this.outsideScale)
    this.reachTexture?.destroy(true)
    this.outsideTexture?.destroy(true)
    this.reachTexture = RenderTexture.create({ width, height })
    this.outsideTexture = RenderTexture.create({ width, height })
    for (const scene of [this.reachScene, this.outsideScene]) {
      scene.scale.set(this.outsideScale)
      scene.position.set(-extent.x * this.outsideScale, -extent.y * this.outsideScale)
    }
    this.outsideCover.texture = this.reachTexture
    for (const sprite of [this.outsideCover, this.outsideFog, this.backdropFill, this.gridMask]) {
      sprite.position.set(extent.x, extent.y)
      sprite.scale.set(1 / this.outsideScale)
    }
    this.outsideFog.texture = this.outsideTexture
    this.backdropFill.texture = this.reachTexture
    this.gridMask.texture = this.reachTexture
    // The Map is cut out a texel short of its edge, so the Fog past it overlaps the Fog over it instead of leaving a gap.
    const inset = 1 / this.outsideScale
    this.mapCut
      .clear()
      .rect(this.mapRect.x + inset, this.mapRect.y + inset, Math.max(0, this.mapRect.width - 2 * inset), Math.max(0, this.mapRect.height - 2 * inset))
      .fill(0xffffff)
    for (const hole of this.holes.values()) this.drawInverse(hole)
    this.updateSoftEdge()
    this.drawBackdropGrid()
    this.outsideDirty = true
    this.mirror()
  }

  /** The Backdrop colour (null draws none) and the Grid over it (null when the Grid overlay is off). */
  setBackdrop(colour: string | null, grid: BackdropGrid | null) {
    const value = colour ? parseInt(colour.slice(1), 16) : null
    const gridChanged = JSON.stringify(grid) !== JSON.stringify(this.grid)
    this.backdropColour = value
    this.grid = grid
    if (value !== null) this.backdropFill.tint = value
    if (gridChanged) this.drawBackdropGrid()
    this.showOutside()
  }

  private drawBackdropGrid() {
    if (this.grid && this.extent) drawGrid(this.backdropGrid, this.grid.calibration, this.extent, this.grid.colour, this.grid.alpha)
    else this.backdropGrid.clear()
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
        this.destroyHole(hole)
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
      this.setOpening(hole, hole.opening)
    }
    for (const [id, hole] of this.holes) {
      if (!seen.has(id)) {
        this.destroyHole(hole)
        this.holes.delete(id)
      }
    }
    this.showOutside()
    this.dirty = true
    this.outsideDirty = true
  }

  /**
   * Applies the Clearings: the Fog tool's strokes in order, each clearing Fog or brushing it back over earlier
   * Clearings, never over a revealed Area's hole (ADR-0030). They show at once, without a fade.
   */
  setClearings(strokes: ClearingStroke[]) {
    const key = JSON.stringify(strokes)
    if (key === this.clearingsKey) return
    this.clearingsKey = key
    for (const child of this.clearingScene.removeChildren()) child.destroy()
    for (const stroke of strokes) {
      const g = new Graphics()
      if (stroke.kind === 'rectangle') g.rect(stroke.x, stroke.y, stroke.width, stroke.height).fill(0xffffff)
      else if (stroke.kind === 'circle' || stroke.points.length === 1) {
        const centre = stroke.kind === 'circle' ? stroke.centre : stroke.points[0]
        g.circle(centre.x, centre.y, stroke.radius).fill(0xffffff)
      } else {
        const [first, ...rest] = stroke.points
        g.moveTo(first.x, first.y)
        for (const p of rest) g.lineTo(p.x, p.y)
        g.stroke({ width: stroke.radius * 2, color: 0xffffff, cap: 'round', join: 'round' })
      }
      if (stroke.op === 'fog') g.blendMode = 'erase'
      this.clearingScene.addChild(g)
    }
    this.clearingsDirty = true
  }

  private newHole(inverse: boolean, opening: number, target: number): AreaHole {
    const region = inverse ? new InverseRegion(this.renderer) : null
    const display = region ? region.sprite : new Graphics()
    if (region) {
      // Its Soft Edge is baked in already: erased straight from the Fog.
      display.blendMode = 'erase'
      this.maskScene.addChild(display)
    } else {
      display.blendMode = holeBlend(this.holeBlur)
      this.holeLayer.addChild(display)
    }
    let outside: OutsideHole | null = null
    if (inverse) {
      outside = { region: new InverseRegion(this.renderer), reach: new Sprite(), hole: new Sprite() }
      outside.hole.blendMode = 'erase'
      // Every reach goes before the Map is cut out of them.
      this.reachScene.addChildAt(outside.reach, Math.max(0, this.reachScene.children.indexOf(this.mapCut)))
      if (!this.mapCut.parent) this.reachScene.addChild(this.mapCut)
      this.outsideScene.addChild(outside.hole)
    }
    return { display, region, outside, polygons: [], opening, target }
  }

  private setOpening(hole: AreaHole, alpha: number) {
    hole.display.alpha = alpha
    if (hole.outside) hole.outside.hole.alpha = alpha
  }

  /** An Inverse Area's hole: the Map outside its Shapes at the mask's resolution, and the same past the Map edge. */
  private drawInverse(hole: AreaHole) {
    hole.region?.draw(hole.polygons, this.mapRect, this.maskScale, this.softEdgePx)
    const outside = hole.outside
    if (!outside || !this.extent) return
    outside.region.draw(hole.polygons, this.extent, this.outsideScale, this.softEdgePx)
    const texture = outside.region.texture
    for (const sprite of [outside.reach, outside.hole]) {
      if (texture) sprite.texture = texture
      sprite.position.copyFrom(outside.region.sprite.position)
      sprite.scale.copyFrom(outside.region.sprite.scale)
    }
    this.outsideDirty = true
  }

  private destroyHole(hole: AreaHole) {
    if (hole.region) hole.region.destroy()
    else hole.display.destroy()
    if (hole.outside) {
      hole.outside.reach.destroy()
      hole.outside.hole.destroy()
      hole.outside.region.destroy()
    }
  }

  /** Past the Map edge only Inverse Areas draw anything. */
  private showOutside() {
    const reaches = !!this.extent && [...this.holes.values()].some((h) => h.outside)
    this.outsideFog.visible = reaches
    this.backdrop.visible = reaches
    this.backdropFill.visible = this.backdropColour !== null
    this.backdropGrid.visible = !!this.grid
    this.mirror()
  }

  /**
   * A mask of where `shapes` (filled white, in Map pixels) are clear of Fog, kept up to date by `tick`: e.g. the Tokens'
   * discs (`TokenLayer.discs`), to leave the Tokens players can see out of the Effect Markers with an inverse mask.
   * Add the mask to the scene; `shapes` is drawn into it, so it goes nowhere else.
   */
  clearOf(shapes: Container): Sprite {
    this.clearShapes = shapes
    this.clearScene.removeChildren()
    this.clearScene.addChild(shapes, this.mapFogEraser, this.outsideFogEraser)
    return this.clearMask
  }

  /** Draws `clearMask` again, over the shapes' bounds, at up to two texels per Map pixel. */
  private drawClearMask() {
    const shapes = this.clearShapes
    if (!shapes) return
    const bounds = shapes.getLocalBounds()
    const scale = Math.min(2, MAX_MASK_SIZE / Math.max(bounds.width, bounds.height, 1))
    const width = Math.max(1, Math.ceil(bounds.width * scale))
    const height = Math.max(1, Math.ceil(bounds.height * scale))
    if (this.clearTexture?.width !== width || this.clearTexture.height !== height) {
      this.clearTexture?.destroy(true)
      this.clearTexture = RenderTexture.create({ width, height })
      this.clearMask.texture = this.clearTexture
    }
    this.clearScene.scale.set(scale)
    this.clearScene.position.set(-bounds.x * scale, -bounds.y * scale)
    this.clearMask.position.set(bounds.x, bounds.y)
    this.clearMask.scale.set(1 / scale)
    this.renderer.render({ container: this.clearScene, target: this.clearTexture, clear: true })
  }

  /** Keeps the Fog erased from `clearOf`'s shapes as it is drawn. */
  private mirror() {
    for (const [from, to] of [
      [this.mapFog, this.mapFogEraser],
      [this.outsideFog, this.outsideFogEraser],
    ]) {
      to.texture = from.texture
      to.position.copyFrom(from.position)
      to.scale.copyFrom(from.scale)
      to.visible = from.visible
    }
  }

  /** Forgets fade state and the extent, e.g. when a different Project or Map is opened. */
  reset() {
    for (const hole of this.holes.values()) this.destroyHole(hole)
    this.holes.clear()
    this.setClearings([])
    this.extent = null
    this.showOutside()
    this.dirty = true
    this.outsideDirty = true
  }

  tick(deltaMs: number) {
    this.elapsed += deltaMs / 1000
    if (this.mist) this.mist.time = this.elapsed
    for (const hole of this.holes.values()) {
      if (hole.opening < hole.target) {
        hole.opening = Math.min(hole.target, hole.opening + deltaMs / this.fadeMs)
        this.setOpening(hole, easeInOut(hole.opening))
        this.dirty = true
        if (hole.outside) this.outsideDirty = true
      }
    }
    if (this.clearingsDirty && this.clearingTexture) {
      this.renderer.render({ container: this.clearingScene, target: this.clearingTexture, clear: true })
      this.clearingsDirty = false
      this.dirty = true
    }
    if (this.dirty && this.maskTexture) {
      this.renderer.render({ container: this.maskScene, target: this.maskTexture, clear: true })
      this.dirty = false
    }
    if (this.outsideDirty && this.reachTexture && this.outsideTexture && this.backdrop.visible) {
      this.renderer.render({ container: this.reachScene, target: this.reachTexture, clear: true })
      this.renderer.render({ container: this.outsideScene, target: this.outsideTexture, clear: true })
      this.outsideDirty = false
    }
    // Every frame: Tokens move without the Fog knowing.
    this.drawClearMask()
  }
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
}
