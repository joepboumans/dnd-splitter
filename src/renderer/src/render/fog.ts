import { Bounds, Container, Graphics, Matrix, RenderTexture, Sprite, type Renderer } from 'pixi.js'
import { DEFAULT_FOG_EDGE } from '../../../core/fogEdge'
import type { Calibration, ClearingStroke, FogEdge, Point, Rect } from '../../../core/types'
import { DistanceField, FIELD_CHANNELS } from './distanceField'
import { sameRect } from './extent'
import { FogEdgeShader, fogEdgeDepth, type FieldOn } from './fogEdge'
import { drawGrid } from './grid'
import { MistFilter } from './mistFilter'
import { sceneChanged } from './stillLayer'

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
  /** What it reveals, white: the polygons themselves, or for an Inverse Area, all but the polygons. */
  display: Container
  inverse: boolean
  polygons: Point[][]
  /** 0 = fully fogged, 1 = fully revealed. */
  opening: number
  target: number
  /** Which reveal it last opened with: Areas revealed at once fade as one. */
  reveal: number
}

/** A rectangle's mask of what is revealed, the distances made from it, and where that is on the Map. */
interface MaskedField extends FieldOn {
  mask: RenderTexture
}

const MAX_MASK_SIZE = 2048
/** How far past the DM View's edges what is revealed is drawn (CSS pixels), so panning rarely draws it again: that costs a laptop much. */
const CLIP_MARGIN = 256
/**
 * Drawn around each Shape, in Map pixels, to close the hairlines rasterising leaves where a corner of one lies along
 * the edge of another. A twentieth of a Map pixel outward, which shows nothing.
 */
const SEAL = { width: 0.1, color: 0xffffff, join: 'bevel' } as const
/** How far past the Map edge the Map's distances go when an Inverse Area can be seen there, in Squares: see fogEdge.ts. */
const PAD_SQUARES = 2

/**
 * Fog over everything that is not a revealed Area or a Clearing (`setClearings`). On the Table View window it is opaque
 * animated mist that fades out over about a second on reveal; on the DM View it is a still, translucent tint.
 *
 * Past the Map edge nothing is drawn, but for the players' Fog on the pixels the edge runs through, and except where an
 * Inverse Area reaches: there the Backdrop (`backdrop`, which goes under the Map) shows its colour and the Grid, under
 * Fog while that Area is hidden. That part is drawn over an extent around the Map (`setExtent`) with distances of its
 * own, so the Fog over the Map keeps its full resolution.
 *
 * The Fog Edge (`setFogEdge`, ADR-0035) is drawn from how far each point is from the nearest one not revealed. Those
 * distances are only worked out when what is revealed changes. The Map edge has none: no distance counts from there.
 * As they are coarser than the screen on a large Map, what is revealed is also drawn as large as the screen (`drawClips`), and
 * any pixel outside it is under Fog: pixel for pixel for players, up to half a pixel off on the DM View.
 *
 * While Areas fade open, the distances are kept both without them and with them, and the cover goes from one to the
 * other, so every other edge stays as it is; a reveal during a fade adds another step on top.
 *
 * Tokens go under the Fog, so it hides them, and Effect Markers over it, as ever; yet a Token players can see is
 * drawn above a marker. So the markers are masked to leave out the parts of Tokens clear of Fog: see `clearOf`.
 */
export class FogLayer {
  readonly view = new Container()
  /** Whether the Fog or a mask of it changed since `beforeDraw`, in a way Pixi does not know of. */
  changed = true
  /** The same for what of it is under the Effect Markers' `StillLayer`: see `redraw`. */
  private underChanged = true
  /** Where the shapes given to `clearOf` are clear of Fog: drawn into `clearTexture`, shown by `clearMask`. */
  private readonly clearScene = new Container()
  private clearShapes: Container | null = null
  /** What leaves those shapes out, and the part of the Map `clearTexture` covers. */
  private clearFrom: Container | null = null
  private clearRect: Rect | null = null
  private clearTexture: RenderTexture | null = null
  private readonly clearMask = new Sprite()
  /** The Backdrop past the Map edge; add it under the Map. */
  readonly backdrop = new Container()

  private readonly fog = new FogEdgeShader()
  /** The Fog, erased from the shapes in `clearScene`. */
  private readonly fogEraser = this.fog.mesh()
  private edge: FogEdge = DEFAULT_FOG_EDGE

  /**
   * What is revealed: the Clearings and the Areas, white, then past the Map edge only what Inverse Areas reveal. Those
   * are red, so green is what the rest reveals.
   */
  private readonly maskScene = new Container()
  /** The Clearings (ADR-0030): their strokes replayed in order, white where cleared. */
  private readonly clearings = new Container()
  private readonly areas = new Container()
  private readonly pastMapEdge = new Graphics()
  private readonly inverseAreas = new Container()
  private readonly mapCut = new Graphics()
  private readonly holes = new Map<string, AreaHole>()
  private edgeKey = ''
  private clearingsKey = ''
  private areasKey = ''
  /** Over the Map, and a little past its edge when there is an Inverse Area. */
  private onMap: MaskedField | null = null
  /** The reveals that were fading when the distances were last drawn, oldest first; channel k + 1 includes `drawn[k]`. */
  private drawn: number[] = []
  private revealsOutside: boolean[] = []
  private reveals = 0
  private dirty = true
  /** Whether the distances past the Map edge are out of date too: brushing a Clearing far from the edge keeps them. */
  private outsideDirty = true
  private readonly mist: MistFilter | null
  private elapsed = 0
  /** The moving Fog Edges' own time, which their speed stretches; it stands still on the DM View. */
  private edgeTime = 0
  /** The Map edge, in Map pixels: the bounding rectangle of the Map Pieces (ADR-0017). */
  private mapRect: Rect = { x: 0, y: 0, width: 0, height: 0 }
  /** The Map the Fog was last shown over (see `showMap`). */
  private mapId: string | null = null
  /** All that is drawn lies within this far of the Map edge, in Map pixels. */
  private far = 0
  /** Map pixels per Square. */
  private pixelsPerSquare = 1

  /** What each channel of the distances reveals, at the pixels of the screen; null when they are out of date. */
  private clips: RenderTexture[] = []
  private clipMatrix: Matrix | null = null

  // Past the Map edge.
  private extent: Rect | null = null
  private outside: MaskedField | null = null
  /** Where any Inverse Area reaches past the Map edge: white there, clear elsewhere and over the Map. */
  private reached: RenderTexture | null = null
  private readonly backdropFill = new Sprite()
  private readonly backdropGrid = new Graphics()
  private backdropColour: number | null = null
  private grid: BackdropGrid | null = null
  private reachedDirty = true

  constructor(
    private readonly renderer: Renderer,
    mode: 'player' | 'dm',
    private readonly fadeMs = mode === 'player' ? 1000 : 0,
  ) {
    this.mapCut.blendMode = 'erase'
    this.inverseAreas.blendMode = 'add'
    this.maskScene.addChild(this.clearings, this.areas, this.pastMapEdge, this.inverseAreas, this.mapCut)
    const fogMesh = this.fog.mesh()
    this.view.addChild(fogMesh)
    this.fogEraser.blendMode = 'erase'
    this.backdrop.addChild(this.backdropFill, this.backdropGrid)
    if (mode === 'player') {
      this.mist = new MistFilter()
      this.view.filters = [this.mist]
    } else {
      this.mist = null
      fogMesh.tint = 0x0b1020
      fogMesh.alpha = 0.55
    }
    this.fog.setEdge(this.edge)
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
    this.layOut()
  }

  /** The Grid's Map pixels per Square, so the Fog Edge covers the same part of a Square at any Map resolution. */
  setSquareSize(pixelsPerSquare: number) {
    if (pixelsPerSquare === this.pixelsPerSquare) return
    this.pixelsPerSquare = pixelsPerSquare
    this.layOut()
  }

  /** How the Fog ends along Areas and Clearings. */
  setFogEdge(edge: FogEdge) {
    // Every model brings one, also each step of a dragged Effect Marker.
    const key = JSON.stringify(edge)
    if (key === this.edgeKey) return
    this.edgeKey = key
    if (fogEdgeDepth(edge) !== fogEdgeDepth(this.edge)) this.dirty = this.outsideDirty = true
    this.edge = edge
    this.fog.setEdge(edge)
    this.redraw()
  }

  /**
   * How far past the Map edge Inverse Areas, the Backdrop and its Grid are drawn, in Map pixels (see grownExtent).
   * Until it is set, nothing is drawn past the Map edge.
   */
  setExtent(extent: Rect) {
    if (sameRect(extent, this.extent)) return
    this.extent = extent
    if (this.reachesOutside) this.layOut()
    this.drawBackdropGrid()
  }

  /** Whether the Backdrop and Fog past the Map edge are drawn: only Inverse Areas draw anything there. */
  private get reachesOutside(): boolean {
    return !!this.extent && [...this.holes.values()].some((h) => h.inverse)
  }

  /** Lays out what is drawn for the Map edge, the Square size, the extent and whether an Inverse Area reaches past the edge. */
  private layOut() {
    const outside = this.reachesOutside ? this.extent : null
    this.fog.setRects(outside ?? this.mapRect, this.mapRect)
    const pad = outside ? PAD_SQUARES * this.pixelsPerSquare : 0
    const { x, y, width, height } = this.mapRect
    this.onMap = fieldOn(this.renderer, { x: x - pad, y: y - pad, width: width + 2 * pad, height: height + 2 * pad }, this.onMap, true)
    if (outside) {
      this.outside = fieldOn(this.renderer, outside, this.outside, false)
      const { mask, rect, scale } = this.outside
      this.reached ??= RenderTexture.create({ dynamic: true })
      this.reached.resize(mask.width, mask.height)
      this.backdropFill.texture = this.reached
      this.backdropFill.position.set(rect.x, rect.y)
      this.backdropFill.scale.set(1 / scale)
      // Cut out a texel short of the Map edge, so the Backdrop and the Fog over it leave no gap there.
      const inset = 1 / scale
      this.mapCut
        .clear()
        .rect(x + inset, y + inset, Math.max(0, width - 2 * inset), Math.max(0, height - 2 * inset))
        .fill(0xffffff)
    }
    const far = (this.far = 2 * pad + Math.max(width, height) + (outside ? Math.max(outside.width, outside.height) : 0))
    this.pastMapEdge
      .clear()
      .rect(x - far, y - far, width + 2 * far, far)
      .rect(x - far, y + height, width + 2 * far, far)
      .rect(x - far, y, far, height)
      .rect(x + width, y, far, height)
      .fill(0xffffff)
    for (const hole of this.holes.values()) if (hole.inverse) this.drawHole(hole)
    this.drawBackdropGrid()
    this.dirty = this.outsideDirty = this.reachedDirty = true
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

  /** Its lines are drawn through `reached`: a mask, as large as the window, costs a laptop more than all else that is drawn. */
  private drawBackdropGrid() {
    const { grid, extent, outside, reached } = this
    if (!grid || !extent || !outside || !reached) return void this.backdropGrid.clear()
    const { rect, scale } = outside
    const matrix = new Matrix(1 / scale, 0, 0, 1 / scale, rect.x, rect.y)
    drawGrid(this.backdropGrid, grid.calibration, extent, grid.colour, grid.alpha, { texture: reached, textureSpace: 'global', matrix })
  }

  /** Applies a new set of Areas. Newly revealed Areas fade open, or are at once with `snap`; hidden ones close at once. */
  update(areas: AreaFog[], { snap = false } = {}) {
    // A hidden Area's Shapes show nothing, but a hidden Inverse Area puts Fog past the Map edge.
    const key = JSON.stringify(areas.map((a) => [a.id, a.fogged, a.inverse, a.fogged && !a.inverse ? null : a.polygons]))
    if (key === this.areasKey) return
    this.areasKey = key
    const reached = this.reachesOutside
    const reveal = ++this.reveals
    const seen = new Set<string>()
    for (const area of areas) {
      seen.add(area.id)
      const was = this.holes.get(area.id)
      // Areas already revealed when first seen (e.g. a Project just opened) appear open straight away.
      const open = area.fogged ? 0 : 1
      const hole = was?.inverse === area.inverse ? was : this.newHole(area.inverse, was?.opening ?? open, was?.reveal ?? reveal)
      // Toggling Inverse keeps the fade state; only the shape of the hole changes.
      if (was && was !== hole) destroyHole(was)
      this.holes.set(area.id, hole)
      hole.polygons = area.polygons
      this.drawHole(hole)
      if (open > hole.target && hole.opening === 0) hole.reveal = reveal
      hole.target = open
      if (area.fogged) hole.opening = 0
      else if (snap || this.fadeMs === 0) hole.opening = 1
    }
    for (const [id, hole] of this.holes) {
      if (!seen.has(id)) {
        destroyHole(hole)
        this.holes.delete(id)
      }
    }
    if (this.reachesOutside !== reached) this.layOut()
    this.showOutside()
    this.dirty = this.outsideDirty = this.reachedDirty = true
  }

  /**
   * Applies the Clearings: the Fog tool's strokes in order, each clearing Fog or brushing it back over earlier
   * Clearings, never over a revealed Area's hole (ADR-0030). They show at once, without a fade.
   */
  setClearings(strokes: ClearingStroke[]) {
    const key = JSON.stringify(strokes)
    if (key === this.clearingsKey) return
    this.clearingsKey = key
    const hadEdge = this.clearingsNearMapEdge()
    for (const child of this.clearings.removeChildren()) child.destroy()
    for (const stroke of strokes) {
      const g = new Graphics()
      if (stroke.kind === 'rectangle') g.rect(stroke.x, stroke.y, stroke.width, stroke.height).fill(0xffffff).stroke(SEAL)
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
      this.clearings.addChild(g)
    }
    this.dirty = true
    if (hadEdge || this.clearingsNearMapEdge()) this.outsideDirty = true
  }

  /** Whether Clearings are near enough to the Map edge to matter past it: no Fog Edge goes further than a Square. */
  private clearingsNearMapEdge(): boolean {
    const { x, y, width, height } = this.mapRect
    const { left, top, right, bottom } = this.clearings.getLocalBounds()
    return Math.min(left - x, top - y, x + width - right, y + height - bottom) < 2 * this.pixelsPerSquare
  }

  private newHole(inverse: boolean, opening: number, reveal: number): AreaHole {
    const display = inverse ? new Container() : new Graphics()
    ;(inverse ? this.inverseAreas : this.areas).addChild(display)
    return { display, inverse, polygons: [], opening, target: opening > 0 ? 1 : 0, reveal }
  }

  private drawHole(hole: AreaHole) {
    const polygons = hole.polygons.filter((p) => p.length >= 3)
    const fill = (g: Graphics) => {
      for (const polygon of polygons) g.poly(polygon.flatMap((p) => [p.x, p.y])).fill(0xffffff)
    }
    if (hole.display instanceof Graphics) {
      fill(hole.display.clear())
      for (const polygon of polygons) hole.display.poly(polygon.flatMap((p) => [p.x, p.y])).stroke(SEAL)
      return
    }
    for (const child of hole.display.removeChildren()) child.destroy()
    const { x, y, width, height } = this.mapRect
    const { far } = this
    const all = new Graphics().rect(x - far, y - far, width + 2 * far, height + 2 * far).fill(0xffffff)
    hole.display.addChild(all)
    if (polygons.length === 0) return
    const left = new Graphics()
    fill(left)
    hole.display.addChild(left)
    all.setMask({ mask: left, inverse: true })
  }

  /** Past the Map edge only Inverse Areas draw anything. */
  private showOutside() {
    this.backdrop.visible = this.reachesOutside
    this.backdropFill.visible = this.backdropColour !== null
    this.backdropGrid.visible = !!this.grid
  }

  /**
   * Leaves `shapes` (filled white, in Map pixels) out of `from` where they are clear of Fog, kept up to date by `beforeDraw`:
   * e.g. the Tokens with their marks (`TokenLayer.shapes`) that players can see, out of the Effect Markers. Returns the
   * mask, to add to the scene beside `from`; `shapes` is drawn into it, so it goes nowhere else.
   */
  clearOf(shapes: Container, from: Container): Sprite {
    this.clearShapes = shapes
    this.clearFrom = from
    from.setMask({ mask: this.clearMask, inverse: true })
    this.clearScene.removeChildren()
    this.clearScene.addChild(shapes, this.fogEraser)
    return this.clearMask
  }

  /** Draws `clearMask` again if it changed, only where the shapes and what leaves them out meet, at up to two texels per Map pixel. */
  private drawClearMask() {
    const { clearShapes: shapes, clearFrom: from } = this
    if (!shapes || !from?.children.length) return void (this.clearRect = null)
    const a = shapes.getLocalBounds()
    // Of what is in it: Pixi cuts a container's own bounds down to its mask, which is this one.
    const b = new Bounds()
    for (const child of from.children) {
      child.updateLocalTransform()
      b.addBounds(child.getLocalBounds(), child.localTransform)
    }
    const [x, y] = [Math.max(a.left, b.left), Math.max(a.top, b.top)]
    const bounds = { x, y, width: Math.max(0, Math.min(a.right, b.right) - x), height: Math.max(0, Math.min(a.bottom, b.bottom) - y) }
    // Tokens move without the Fog knowing, and so does a Fog Edge that drifts.
    if (sameRect(bounds, this.clearRect) && !this.changed && !(this.drifting && this.edge.style !== 'plain') && !sceneChanged(this.clearScene)) return
    this.clearRect = bounds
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

  /** Forgets fade state and the extent, e.g. when a different Project or Map is opened. */
  reset() {
    for (const hole of this.holes.values()) destroyHole(hole)
    this.holes.clear()
    this.areasKey = ''
    this.setClearings([])
    this.extent = null
    this.layOut()
    this.showOutside()
  }

  /** Whether this is the Fog on the Table View window: mist, which hides the Map to the pixel. */
  private get forPlayers(): boolean {
    return !!this.mist
  }

  /** Whether mist is shown, which looks different each moment; there is none before the first Send. */
  get drifting(): boolean {
    return !!this.mist && this.view.visible && !!this.view.parent?.visible
  }

  /** Draws what only a frame that is drawn needs: the mist as it is now, and `clearMask`. Returns whether what stands still under the Effect Markers changed. */
  beforeDraw(): boolean {
    if (this.drifting) this.mist?.draw(this.renderer, this.elapsed)
    this.drawClearMask()
    const { underChanged } = this
    this.changed = this.underChanged = false
    return underChanged
  }

  /**
   * Has the next frame drawn. All of the Fog stands still under the Effect Markers on the DM View, but on the Table View window it
   * drifts, so only the Backdrop does there.
   */
  private redraw(backdropToo = false) {
    this.changed = true
    if (backdropToo || !this.forPlayers) this.underChanged = true
  }

  /** Whether an Area is still fading open. */
  get fading(): boolean {
    return [...this.holes.values()].some((h) => h.opening < h.target)
  }

  /** Call it once everything that is drawn, the view it is drawn in included, is in place for the frame. */
  tick(deltaMs: number) {
    this.elapsed += deltaMs / 1000
    if (this.mist) {
      this.edgeTime += (deltaMs / 1000) * this.edge.speed
      this.fog.time = this.edgeTime
    }
    const fading = [...this.holes.values()].filter((h) => h.opening < h.target)
    // Every reveal that is fading has a channel of its own. One more than fits waits, fully under Fog, for a free one.
    const reveals = [...new Set(fading.map((h) => h.reveal))].sort((a, b) => a - b).slice(0, FIELD_CHANNELS - 1)
    if (this.dirty || reveals.some((r) => !this.drawn.includes(r))) this.drawFields(reveals)
    for (const hole of fading) {
      if (this.drawn.includes(hole.reveal)) hole.opening = Math.min(hole.target, hole.opening + deltaMs / this.fadeMs)
    }
    if (fading.length) this.redraw()
    this.weighFields()
    this.drawClips()
  }

  /** Works out the distances of what is revealed: without the Areas that are fading open, then with each reveal added. */
  private drawFields(reveals: number[]) {
    const { onMap, reached } = this
    const outside = this.reachesOutside ? this.outside : null
    if (!onMap || this.mapRect.width <= 0) return
    const outsideToo = this.outsideDirty || reveals.join() !== this.drawn.join()
    this.drawn = reveals
    this.dirty = this.outsideDirty = false
    const count = reveals.length + 1
    this.revealsOutside = Array.from({ length: count }, (_, k) => [...this.holes.values()].some((h) => h.inverse && this.inChannel(h, k)))
    for (const on of outside && outsideToo && this.revealsOutside.includes(true) ? [onMap, outside] : [onMap]) {
      const { x, y, width, height } = this.mapRect
      const [left, top, right, bottom] = [x - on.rect.x, y - on.rect.y, x + width - on.rect.x, y + height - on.rect.y].map((v) => v * on.scale)
      const edge = new Float32Array([Math.ceil(left), Math.ceil(top), Math.floor(right) - 1, Math.floor(bottom) - 1])
      on.field.draw(count, fogEdgeDepth(this.edge) * this.pixelsPerSquare * on.scale, edge, (k) => {
        const anyRevealed = this.clearings.children.length > 0 || [...this.holes.values()].some((h) => this.inChannel(h, k))
        if (on === outside ? !this.revealsOutside[k] : !anyRevealed) return null
        this.showChannel(k)
        return this.drawMask(on, on.mask)
      })
    }
    const backdropToo = !!outside && !!reached && this.reachedDirty
    if (backdropToo) {
      this.reachedDirty = false
      this.clearings.visible = this.areas.visible = this.pastMapEdge.visible = false
      this.mapCut.visible = true
      this.inverseAreas.tint = 0xffffff
      for (const hole of this.holes.values()) hole.display.visible = hole.inverse
      this.drawMask(outside, reached)
    }
    this.fog.setFields(onMap, outside, reached?.source ?? null, this.pixelsPerSquare)
    this.fog.revealsOutside = this.revealsOutside
    this.clipMatrix = null
    this.redraw(backdropToo)
  }

  private inChannel(hole: AreaHole, k: number): boolean {
    return hole.target === 1 && (hole.opening === 1 || this.drawn.slice(0, k).includes(hole.reveal))
  }

  /** Puts only what a channel of the distances reveals in the mask's scene. */
  private showChannel(k: number) {
    this.mapCut.visible = false
    this.inverseAreas.tint = 0xff0000
    this.clearings.visible = this.areas.visible = this.pastMapEdge.visible = true
    // Where no Inverse Area is revealed nothing past the Map edge is, yet that is no edge for what is on the Map.
    this.pastMapEdge.blendMode = this.revealsOutside[k] ? 'erase' : 'normal'
    for (const hole of this.holes.values()) hole.display.visible = this.inChannel(hole, k)
  }

  /**
   * Draws what each channel reveals over the screen, as the Fog is drawn there; only when that changed. The DM View keeps
   * it while it pans within the margin, at most half a pixel off, as only players must never see under the Fog.
   */
  private drawClips() {
    const { screen, resolution } = this.renderer
    const matrix = this.view.getGlobalTransform(new Matrix(), false)
    const margin = this.forPlayers ? 0 : CLIP_MARGIN
    const [width, height] = [screen.width + 2 * margin, screen.height + 2 * margin]
    const size = [width, height].map((v) => Math.round(v * resolution))
    const [first] = this.clips
    const was = this.clipMatrix
    const sameScale = was?.a === matrix.a && was.b === matrix.b && was.c === matrix.c && was.d === matrix.d
    const kept = sameScale && Math.abs(was.tx - margin - matrix.tx) <= margin && Math.abs(was.ty - margin - matrix.ty) <= margin
    if (kept && first.source.pixelWidth === size[0] && first.source.pixelHeight === size[1]) return
    if (!this.onMap || this.mapRect.width <= 0) return
    this.clipMatrix = matrix.translate(margin, margin)
    this.redraw()
    for (let k = 0; k <= this.drawn.length; k++) {
      const clip = (this.clips[k] ??= RenderTexture.create({ dynamic: true }))
      clip.resize(width, height, resolution)
      this.showChannel(k)
      // White there is for the distances only: a pixel with its middle on the Map edge would show hidden Map.
      this.pastMapEdge.visible = this.revealsOutside[k]
      this.renderMaskScene(matrix, clip)
    }
    this.fog.setClips(this.clips.map((c) => c.source), matrix.clone().scale(resolution, resolution), this.forPlayers)
  }

  private drawMask({ rect, scale }: FieldOn, target: RenderTexture): RenderTexture {
    return this.renderMaskScene(new Matrix(scale, 0, 0, scale, -rect.x * scale, -rect.y * scale), target)
  }

  private renderMaskScene(matrix: Matrix, target: RenderTexture): RenderTexture {
    this.maskScene.setFromMatrix(matrix)
    this.renderer.render({ container: this.maskScene, target, clear: true })
    return target
  }

  /** Each reveal takes the cover from the channel before it to its own, so it counts by its own opening alone. */
  private weighFields() {
    const openings = this.drawn.map((r) => {
      const hole = [...this.holes.values()].find((h) => h.reveal === r && h.target === 1)
      return easeInOut(hole?.opening ?? 1)
    })
    this.fog.weights = [1, ...openings].map((opening, k) => opening - (openings[k] ?? 0))
  }
}

function destroyHole(hole: AreaHole) {
  hole.display.destroy({ children: true })
}

/** What is needed to draw the Fog over `rect`, with the textures of `was`; `fine` makes a mask that misses little thinner than a texel. */
function fieldOn(renderer: Renderer, rect: Rect, was: MaskedField | null, fine: boolean): MaskedField {
  const scale = Math.min(1, MAX_MASK_SIZE / Math.max(rect.width, rect.height, 1))
  const width = Math.max(1, Math.ceil(rect.width * scale))
  const height = Math.max(1, Math.ceil(rect.height * scale))
  const field = was?.field ?? new DistanceField(renderer)
  const mask = was?.mask ?? RenderTexture.create({ dynamic: true, antialias: fine })
  field.resize(width, height)
  mask.resize(width, height)
  // The texture's last texels can end a little past `rect`.
  return { field, mask, rect: { x: rect.x, y: rect.y, width: width / scale, height: height / scale }, scale }
}

function easeInOut(t: number) {
  return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2
}
