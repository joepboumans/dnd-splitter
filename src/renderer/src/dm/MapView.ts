import { Application, Container, FederatedPointerEvent, Graphics, Sprite, Text, type Texture } from 'pixi.js'
import type { DmScreenModel, EffectKind, EffectMarkerView, InProgressEffectMarker, MapPixels, Point, Rect, ShapeInput } from '../../../core/types'
import type { MapImage } from '../../../shared/api'
import { api } from '../api'
import { grownExtent } from '../render/extent'
import { FogLayer } from '../render/fog'
import { dashSegments, markerContains } from '../render/geometry'
import { FEET_PER_SQUARE, pxPerFoot, snapToGrid } from '../../../core/grid'
import { InverseRegion } from '../render/inverseRegion'
import { drawGrid } from '../render/grid'
import { loadMapTexture, readMapPixels } from '../render/mapImage'
import { drawMarkers } from '../render/markers'
import { effectOutline, isMarkerChange } from '../../../core/effectMarkers'
import { isTableScale, wheelZoom, zoomLabel } from '../../../core/playerZoom'
import { draggedMarkerView, dragMarkerHandle, markerDragLabel, markerFromDrag, markerHandles, rectangleDragLabel, type MarkerHandle } from './dragSizing'
import { areaAt } from './areaHit'
import { LiveMarkerDrag } from './liveMarkerDrag'
import { emptySelection, type Selection } from './selectTool'

export type Tool = 'select' | 'viewport' | 'polygon' | 'rectangle' | 'corners' | 'marker' | 'calibrate'

export type { Selection }

export interface MapViewCallbacks {
  /** A plain click on an Area (no drag) in the Select tool. `shift` means add/remove it from the selection. */
  onAreaClick(areaId: string, shift: boolean): void
  /** A double-click on an Area in the Select tool. */
  onAreaDoubleClick(areaId: string): void
  onEmptyClick(shift: boolean): void
  onMarkerSelect(markerId: string): void
  onShapeDrawn(shape: ShapeInput): void
  onMarkerPlaced(markerId: string): void
  onCalibrationPoints(points: Point[]): void
  onError(message: string): void
}

const DRAG_THRESHOLD_PX = 4
const SELECTED_COLOUR = 0xffd34d
/** Largest side of the texture a selected Inverse Area's highlight is drawn into. */
const MAX_HIGHLIGHT_SIZE = 2048
const DEFAULT_SIZE_FT: Record<EffectKind, number> = { sphere: 20, cone: 15, line: 30, cube: 10 }
/** How wide a new Line is, in feet: one Square. Only Lines use it; other kinds ignore their width. */
const DEFAULT_LINE_WIDTH_FT = FEET_PER_SQUARE

/**
 * Gestures that drag an Effect Marker. Each is turned into the in-progress Effect Marker by `inProgressMarker`, which
 * players see live and which is committed on release; a new kind (such as a resize handle) only needs a case there.
 */
type MarkerGesture =
  /** Moving an existing Effect Marker; `origin` is already snapped to the Grid. */
  | { kind: 'marker'; markerId: string; startMap: Point; startOrigin: Point; origin: Point }
  /** Dragging out a new Effect Marker from its Origin (snapped to a Grid corner). */
  | { kind: 'create'; markerKind: EffectKind; origin: Point; startScreen: Point; isClick: boolean; cursor: Point; shift: boolean }
  /** Dragging one of the selected Effect Marker's handles; its Origin stays put. */
  | { kind: 'handle'; markerId: string; handle: MarkerHandle; cursor: Point; shift: boolean }

type Gesture =
  | { kind: 'pan'; startScreen: Point; startPos: Point; isClick: boolean; shift: boolean; mapPoint: Point }
  | { kind: 'viewport'; startMap: Point; startTopLeft: Point; lastSquare: string }
  | MarkerGesture
  | { kind: 'rectangle'; from: Point; to: Point }
  | { kind: 'corner'; areaId: string; shapeId: string; cornerIndex: number; to: Point }

const isMarkerGesture = (g: Gesture | null): g is MarkerGesture => g?.kind === 'marker' || g?.kind === 'create' || g?.kind === 'handle'

export class MapView {
  private app = new Application()
  private world = new Container()
  private mapSprite = new Sprite()
  private grid = new Graphics()
  private fog!: FogLayer
  private outlines = new Graphics()
  /** The fill over the outside of each selected Inverse Area, which is what it covers. */
  private inverseHighlights = new Container()
  private highlightRegions = new Map<string, InverseRegion>()
  private markers = new Container()
  private viewportG = new Graphics()
  private viewportLabel = new Text({ text: 'Player Viewport', style: { fill: 0x5ee0ff, fontSize: 14, fontFamily: 'system-ui, sans-serif', fontWeight: '600' } })
  private draft = new Graphics()
  /** Size label next to the cursor while dragging out an Effect Marker or a Rectangle. */
  private dragLabel = new Text({
    text: '',
    style: { fill: 0xffffff, fontSize: 14, fontFamily: 'system-ui, sans-serif', fontWeight: '600', stroke: { color: 0x000000, width: 3 } },
  })

  private model: DmScreenModel | null = null
  private texture: Texture | null = null
  private imageId: string | null = null
  private fogSize = ''
  /** How far past the Map edge the Backdrop is drawn; grows as the DM pans and zooms out (see grownExtent). */
  private extent: Rect | null = null
  /** The Map pixels the Session samples the Backdrop colour from, decoded once per Map image. */
  private mapPixels: Promise<{ imageId: string; pixels: MapPixels } | null> | null = null
  private pixelsAskedFor: string | null = null
  private fittedImageId: string | null = null
  private tool: Tool = 'select'
  private markerKind: EffectKind = 'sphere'
  private selection: Selection = emptySelection
  private gesture: Gesture | null = null
  private polygonDraft: Point[] = []
  private calibrationPoints: Point[] = []
  private hover: Point | null = null
  private ready = false
  private destroyed = false
  private readonly liveDrag: LiveMarkerDrag
  /**
   * The Player Zoom the mouse wheel has reached before snapping, so scrolling carries on past a notch. `asked` is the
   * zoom it last asked for and `seen` the zoom it started that step from; when the model shows neither, the zoom was
   * changed some other way (keys, slider, Fit Map) and the wheel starts again from there.
   */
  private wheel: { raw: number; asked: number; seen: number } | null = null
  /** Removes the window and document listeners `init` adds. */
  private readonly listeners = new AbortController()

  constructor(
    private readonly host: HTMLElement,
    private readonly callbacks: MapViewCallbacks,
  ) {
    this.liveDrag = new LiveMarkerDrag(api.dispatch, (message) => callbacks.onError(message))
  }

  async init() {
    await this.app.init({
      resizeTo: this.host,
      background: '#101216',
      antialias: true,
      preference: 'webgl',
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    })
    if (this.destroyed) {
      this.app.destroy(true)
      return
    }
    this.host.appendChild(this.app.canvas)
    this.fog = new FogLayer(this.app.renderer, 'dm')
    this.viewportLabel.anchor.set(0, 1)
    this.world.addChild(this.fog.backdrop, this.mapSprite, this.grid, this.fog.view, this.inverseHighlights, this.outlines, this.markers, this.viewportG, this.viewportLabel, this.draft, this.dragLabel)
    this.app.stage.addChild(this.world)
    this.app.stage.eventMode = 'static'
    this.app.stage.hitArea = this.app.screen
    this.app.stage.on('pointerdown', (e) => this.onPointerDown(e))
    this.app.stage.on('globalpointermove', (e) => this.onPointerMove(e))
    this.app.stage.on('pointerup', (e) => this.onPointerUp(e))
    this.app.stage.on('pointerupoutside', (e) => this.onPointerUp(e))
    this.app.stage.on('pointercancel', () => this.cancelGesture())
    this.app.canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false })
    this.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    this.app.canvas.addEventListener('dblclick', (e) => this.onDoubleClick(e))
    // Once the DM Screen loses focus (Alt+Tab, another window raised, the window hidden), the release may never
    // arrive, so the drag ends there: a dragged Effect Marker goes back to how players saw it, as with Esc.
    const signal = this.listeners.signal
    window.addEventListener('blur', () => this.cancelGesture(), { signal })
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.cancelGesture(), { signal })
    this.app.canvas.addEventListener('lostpointercapture', () => this.cancelGesture(), { signal })
    this.app.ticker.add((t) => this.fog.tick(t.deltaMS))
    this.ready = true
    this.setTool(this.tool, this.markerKind)
    this.redraw()
  }

  destroy() {
    this.listeners.abort()
    this.liveDrag.cancel()
    this.destroyed = true
    for (const region of this.highlightRegions.values()) region.destroy()
    this.highlightRegions.clear()
    if (this.ready) this.app.destroy(true, { children: true })
  }

  // ------------------------------------------------------------ inputs from React

  setModel(model: DmScreenModel) {
    this.model = model
    // A committed change mid-drag (such as Undo) can drop the in-progress Effect Marker players see; show it again.
    this.liveDrag.resync()
    if (isMarkerGesture(this.gesture)) this.liveDrag.show(this.inProgressMarker(this.gesture), model.effectMarkers)
    this.redraw()
  }

  async setMapImage(image: MapImage) {
    const next = await loadMapTexture(image)
    this.texture?.destroy(true)
    this.texture = next
    this.imageId = image.imageId
    this.mapSprite.texture = next
    const imageId = image.imageId
    this.mapPixels = readMapPixels(image).then(
      (pixels) => ({ imageId, pixels }),
      () => null,
    )
    this.pixelsAskedFor = null
    this.redraw()
  }

  /**
   * Hands the Session the Map pixels when it asks for them: once per request, and again when a new Session (another
   * Project opened on the same Map image) asks afresh.
   */
  private provideMapPixels() {
    const map = this.model?.map
    if (!map || !this.model!.mapPixelsNeeded) {
      this.pixelsAskedFor = null
      return
    }
    if (!this.mapPixels || this.pixelsAskedFor === map.imageId) return
    this.pixelsAskedFor = map.imageId
    void this.mapPixels.then((decoded) => {
      if (decoded && decoded.imageId === map.imageId) void api.dispatch({ type: 'provideMapPixels', imageId: decoded.imageId, pixels: decoded.pixels })
    })
  }

  /** `markerKind` is the Effect Marker kind the marker tool places; other tools keep the last one. */
  setTool(tool: Tool, markerKind = this.markerKind) {
    if (tool !== this.tool) {
      this.polygonDraft = []
      this.calibrationPoints = []
      this.cancelGesture()
    }
    this.tool = tool
    this.markerKind = markerKind
    if (!this.ready) return
    this.app.canvas.style.setProperty('cursor', tool === 'select' ? 'pointer' : tool === 'viewport' ? 'move' : 'crosshair')
    this.drawOverlays()
  }

  setSelection(selection: Selection) {
    this.selection = selection
    this.redraw()
  }

  /** Esc: drops what is being drawn or dragged. A dragged Effect Marker goes back to how players saw it before. */
  cancelDraft() {
    this.polygonDraft = []
    this.calibrationPoints = []
    if (this.gesture?.kind === 'rectangle' || isMarkerGesture(this.gesture)) this.cancelGesture()
    this.drawOverlays()
  }

  /**
   * Ends the current gesture without committing it, so the pointer-up that follows does nothing: Esc, a tool change,
   * a cancelled pointer, or the DM Screen losing focus mid-drag.
   */
  private cancelGesture() {
    if (!this.gesture) return
    const wasMarker = isMarkerGesture(this.gesture)
    this.gesture = null
    this.liveDrag.cancel()
    if (wasMarker) this.drawMarkerLayer()
    this.drawOverlays()
  }

  /** Finishes the Polygon being drawn, if it has 3 or more corners. Returns whether it did. */
  finishPolygon(): boolean {
    if (this.tool !== 'polygon' || this.polygonDraft.length < 3) return false
    const points = this.polygonDraft
    this.polygonDraft = []
    this.callbacks.onShapeDrawn({ kind: 'polygon', points })
    this.drawOverlays()
    return true
  }

  /**
   * Whether something is being drawn, dragged or clicked out on the Map: a Polygon draft, a drag (other than a pan)
   * or Grid calibration clicks.
   */
  hasWorkInProgress(): boolean {
    return this.polygonDraft.length > 0 || this.calibrationPoints.length > 0 || (!!this.gesture && this.gesture.kind !== 'pan')
  }

  /** The Map point at the centre of the DM's view. */
  viewCentre(): Point {
    return this.world.toLocal({ x: this.app.screen.width / 2, y: this.app.screen.height / 2 })
  }

  fitMap() {
    const map = this.model?.map
    if (!map || !this.ready) return
    const zoom = Math.min(this.app.screen.width / map.width, this.app.screen.height / map.height) * 0.95
    this.world.scale.set(zoom)
    this.world.position.set((this.app.screen.width - map.width * zoom) / 2, (this.app.screen.height - map.height * zoom) / 2)
    this.drawOverlays()
  }

  // ------------------------------------------------------------ drawing

  private redraw() {
    if (!this.ready || !this.model) return
    const { map, calibration } = this.model
    this.mapSprite.visible = !!(map && this.texture && this.imageId === map.imageId)
    this.fog.view.visible = !!map
    if (map) {
      const size = `${map.imageId}:${map.width}x${map.height}`
      if (size !== this.fogSize) {
        this.fogSize = size
        this.fog.reset()
        this.fog.setMapSize(map.width, map.height)
        this.extent = null
      }
      this.growExtent()
      this.fog.update(this.model.areas.map((a) => ({ id: a.id, fogged: !a.revealed, inverse: a.inverse, polygons: a.shapes.map((s) => s.points) })))
      this.grid.visible = this.model.gridOverlay.dm || this.tool === 'calibrate'
      drawGrid(this.grid, calibration, { x: 0, y: 0, width: map.width, height: map.height }, 0xffffff, 0.3)
      this.fog.setBackdrop(this.model.backdrop.colour, this.grid.visible ? { calibration, colour: 0xffffff, alpha: 0.3 } : null)
      this.provideMapPixels()
      if (this.fittedImageId !== map.imageId) {
        this.fittedImageId = map.imageId
        this.fitMap()
      }
    }
    this.drawInverseHighlights()
    this.drawMarkerLayer(true)
    this.drawOverlays()
  }

  /** Selected Inverse Areas are highlighted over the region they cover: the Map outside their Shapes. */
  private drawInverseHighlights() {
    const map = this.model?.map
    const selected = new Map(
      (map ? this.model!.areas : []).filter((a) => a.inverse && this.selection.areaIds.includes(a.id)).map((a) => [a.id, a]),
    )
    for (const [id, region] of this.highlightRegions) {
      if (!selected.has(id)) {
        region.destroy()
        this.highlightRegions.delete(id)
      }
    }
    if (!map) return
    const scale = Math.min(1, MAX_HIGHLIGHT_SIZE / Math.max(map.width, map.height))
    for (const [id, area] of selected) {
      let region = this.highlightRegions.get(id)
      if (!region) {
        region = new InverseRegion(this.app.renderer)
        region.sprite.tint = SELECTED_COLOUR
        region.sprite.alpha = 0.18
        this.inverseHighlights.addChild(region.sprite)
        this.highlightRegions.set(id, region)
      }
      region.draw(area.shapes.map((s) => s.points), { x: 0, y: 0, width: map.width, height: map.height }, scale)
    }
  }

  /** What `drawMarkerLayer` last drew, so pointer moves that change nothing do not rebuild it. */
  private drawnMarkersKey: string | null = null

  /** The DM Screen's Effect Markers, with the one being moved or resized drawn as it would be if released now. */
  private drawMarkerLayer(force = false) {
    if (!this.ready || !this.model) return
    const g = this.gesture
    const dragged = isMarkerGesture(g) ? this.inProgressMarker(g) : null
    const key = JSON.stringify([this.selection.markerId, dragged])
    if (!force && key === this.drawnMarkersKey) return
    this.drawnMarkersKey = key
    const pps = this.model.calibration.pixelsPerSquare
    drawMarkers(this.markers, this.markersAsDragged(dragged), pps, { selectedId: this.selection.markerId, dm: true })
  }

  /** The DM Screen's Effect Markers with an in-progress change to one of them applied. */
  private markersAsDragged(dragged: InProgressEffectMarker | null): EffectMarkerView[] {
    const markers = this.model?.effectMarkers ?? []
    if (!dragged || !isMarkerChange(dragged)) return markers
    const pps = this.model!.calibration.pixelsPerSquare
    return markers.map((m) => (m.id === dragged.markerId ? draggedMarkerView(m, dragged.changes, pps) : m))
  }

  /** Takes in what the DM can see now and the Player Viewport, so the Backdrop reaches as far as the eye. */
  private growExtent() {
    const map = this.model?.map
    if (!map) return
    const a = this.world.toLocal({ x: 0, y: 0 })
    const b = this.world.toLocal({ x: this.app.screen.width, y: this.app.screen.height })
    const r = this.model!.viewport.mapRect
    const want = {
      x: Math.min(a.x, r.x),
      y: Math.min(a.y, r.y),
      width: Math.max(b.x, r.x + r.width) - Math.min(a.x, r.x),
      height: Math.max(b.y, r.y + r.height) - Math.min(a.y, r.y),
    }
    this.extent = grownExtent(this.extent, map, want)
    this.fog.setExtent(this.extent)
  }

  /** Lines whose width stays constant on screen, so they are redrawn when zooming. */
  private drawOverlays() {
    if (!this.ready || !this.model) return
    this.growExtent()
    const px = 1 / this.world.scale.x
    const { areas, viewport, calibration } = this.model

    this.outlines.clear()
    for (const area of areas) {
      const selected = this.selection.areaIds.includes(area.id)
      const stroke = { color: selected ? SELECTED_COLOUR : area.revealed ? 0x55d68a : 0xe0605a, width: (selected ? 3 : 1.5) * px }
      for (const shape of area.shapes) {
        if (shape.points.length < 2) continue
        if (area.inverse) {
          // Dashed, so the DM can tell the Shapes are what an Inverse Area leaves out.
          for (const [a, b] of dashSegments(shape.points, 10 * px, 6 * px)) this.outlines.moveTo(a.x, a.y).lineTo(b.x, b.y)
        } else this.outlines.poly(shape.points.flatMap((p) => [p.x, p.y]))
        this.outlines.stroke(stroke)
      }
    }
    if (this.tool === 'corners') {
      for (const area of areas.filter((a) => this.selection.areaIds.includes(a.id))) {
        for (const shape of area.shapes) {
          for (const p of shape.points) this.outlines.circle(p.x, p.y, 6 * px).fill(0xffd34d).stroke({ color: 0x000000, width: 1.5 * px })
        }
      }
    }

    // The Player Viewport, with the edge that is the top of the glass drawn thicker; amber when not at Table Scale.
    const r = viewport.mapRect
    const zoomed = !isTableScale(viewport.zoom)
    const colour = zoomed ? 0xffb347 : 0x5ee0ff
    this.viewportG.clear()
    this.viewportG.rect(r.x, r.y, r.width, r.height).stroke({ color: colour, width: 2 * px })
    const top: [number, number, number, number] = {
      0: [r.x, r.y, r.x + r.width, r.y],
      90: [r.x, r.y + r.height, r.x, r.y],
      180: [r.x + r.width, r.y + r.height, r.x, r.y + r.height],
      270: [r.x + r.width, r.y, r.x + r.width, r.y + r.height],
    }[viewport.rotation] as [number, number, number, number]
    this.viewportG.moveTo(top[0], top[1]).lineTo(top[2], top[3]).stroke({ color: colour, width: 6 * px })
    this.viewportLabel.scale.set(px)
    this.viewportLabel.position.set(r.x + 4 * px, r.y - 6 * px)
    this.viewportLabel.style.fill = colour
    this.viewportLabel.text = zoomed
      ? `Player Viewport · ${zoomLabel(viewport.zoom)}, not Table Scale · top of glass = thick edge`
      : `Player Viewport · top of glass = thick edge`

    this.drawDraft(px, calibration)
  }

  private drawDraft(px: number, calibration: DmScreenModel['calibration']) {
    const d = this.draft.clear()
    const hover = this.hover && snapToGrid(this.hover, calibration)
    if (this.tool === 'polygon' && this.polygonDraft.length > 0) {
      const pts = hover ? [...this.polygonDraft, hover] : this.polygonDraft
      d.moveTo(pts[0].x, pts[0].y)
      for (const p of pts.slice(1)) d.lineTo(p.x, p.y)
      d.stroke({ color: 0xffd34d, width: 2 * px })
      for (const p of this.polygonDraft) d.circle(p.x, p.y, 4 * px).fill(0xffd34d)
      d.circle(this.polygonDraft[0].x, this.polygonDraft[0].y, 8 * px).stroke({ color: 0xffd34d, width: 1.5 * px })
    }
    let label: { text: string; at: Point } | null = null
    if (this.gesture?.kind === 'rectangle') {
      const a = snapToGrid(this.gesture.from, calibration)
      const b = snapToGrid(this.gesture.to, calibration)
      d.rect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y)).stroke({ color: 0xffd34d, width: 2 * px })
      if (a.x !== b.x || a.y !== b.y) label = { text: rectangleDragLabel(this.gesture.from, this.gesture.to, calibration), at: this.gesture.to }
    }
    const dragged = this.gesture?.kind === 'create' ? this.inProgressMarker(this.gesture) : null
    if (this.gesture?.kind === 'create' && dragged && !isMarkerChange(dragged)) {
      const { kind, origin, sizeFt, rotation = 0, widthFt = DEFAULT_LINE_WIDTH_FT } = dragged.marker
      const perFoot = pxPerFoot(calibration.pixelsPerSquare)
      if (kind === 'sphere') d.circle(origin.x, origin.y, sizeFt * perFoot)
      else d.poly(effectOutline(kind, origin, sizeFt * perFoot, widthFt * perFoot, rotation).flatMap((p) => [p.x, p.y]))
      d.fill({ color: 0xffd34d, alpha: 0.2 }).stroke({ color: 0xffd34d, width: 2 * px })
      d.circle(origin.x, origin.y, 4 * px).fill(0xffd34d)
      label = { text: markerDragLabel(kind, { sizeFt, rotation }), at: this.gesture.cursor }
    }
    if (this.gesture?.kind === 'handle') {
      const dragged = this.draggedByHandle(this.gesture)
      if (dragged) label = { text: dragged.label, at: this.gesture.cursor }
    }
    this.dragLabel.visible = !!label
    if (label) {
      this.dragLabel.text = label.text
      this.dragLabel.scale.set(px)
      this.dragLabel.position.set(label.at.x + 14 * px, label.at.y + 14 * px)
    }
    if (this.gesture?.kind === 'corner') {
      const p = snapToGrid(this.gesture.to, calibration)
      d.circle(p.x, p.y, 8 * px).fill({ color: 0xffd34d, alpha: 0.6 })
    }
    // The selected Effect Marker's handles, following it while it is dragged.
    for (const { at } of this.selectedMarkerHandles()) {
      d.circle(at.x, at.y, 6 * px).fill(0xffd34d).stroke({ color: 0x000000, width: 1.5 * px })
    }
    if ((this.tool === 'polygon' || this.tool === 'rectangle') && hover && !this.gesture) {
      d.circle(hover.x, hover.y, 4 * px).fill({ color: 0xffd34d, alpha: 0.7 })
    }
    if (this.tool === 'calibrate') {
      for (const p of this.calibrationPoints) {
        d.moveTo(p.x - 10 * px, p.y).lineTo(p.x + 10 * px, p.y).moveTo(p.x, p.y - 10 * px).lineTo(p.x, p.y + 10 * px)
      }
      d.stroke({ color: 0xff4df0, width: 2 * px })
    }
  }

  // ------------------------------------------------------------ pointer handling

  private toMap(e: FederatedPointerEvent): Point {
    const p = this.world.toLocal(e.global)
    return { x: p.x, y: p.y }
  }

  private startPan(e: FederatedPointerEvent, isClick: boolean) {
    this.gesture = {
      kind: 'pan',
      startScreen: { x: e.global.x, y: e.global.y },
      startPos: { x: this.world.position.x, y: this.world.position.y },
      isClick,
      shift: e.shiftKey,
      mapPoint: this.toMap(e),
    }
  }

  private onPointerDown(e: FederatedPointerEvent) {
    if (!this.model?.map) return
    if (e.button !== 0) return this.startPan(e, false)
    const p = this.toMap(e)
    const { calibration } = this.model
    switch (this.tool) {
      case 'select': {
        // A handle wins over the marker body: a cone's or cube's far end is inside its outline.
        if (this.startHandleDrag(e, p)) return
        const marker = this.markerAt(p)
        if (marker) {
          this.callbacks.onMarkerSelect(marker)
          const origin = this.model.effectMarkers.find((m) => m.id === marker)!.origin
          this.gesture = { kind: 'marker', markerId: marker, startMap: p, startOrigin: origin, origin }
        } else this.startPan(e, true)
        return
      }
      case 'viewport': {
        const r = this.model.viewport.mapRect
        if (p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height) {
          const { col, row } = this.model.viewport.square
          this.gesture = { kind: 'viewport', startMap: p, startTopLeft: { x: r.x, y: r.y }, lastSquare: `${col},${row}` }
        } else this.startPan(e, false)
        return
      }
      case 'polygon': {
        const snapped = snapToGrid(p, calibration)
        const first = this.polygonDraft[0]
        if (first && this.polygonDraft.length >= 3 && first.x === snapped.x && first.y === snapped.y) return this.finishPolygon()
        const last = this.polygonDraft[this.polygonDraft.length - 1]
        if (!last || last.x !== snapped.x || last.y !== snapped.y) this.polygonDraft.push(snapped)
        this.drawOverlays()
        return
      }
      case 'rectangle':
        this.gesture = { kind: 'rectangle', from: p, to: p }
        return
      case 'corners': {
        const hit = this.cornerAt(p)
        if (hit) this.gesture = { kind: 'corner', ...hit, to: p }
        else this.startPan(e, false)
        return
      }
      case 'marker':
        // A press on the selected marker's handle resizes it; anywhere else places a new Effect Marker.
        if (this.startHandleDrag(e, p)) return
        this.gesture = {
          kind: 'create',
          markerKind: this.markerKind,
          origin: snapToGrid(p, calibration),
          startScreen: { x: e.global.x, y: e.global.y },
          isClick: true,
          cursor: p,
          shift: e.shiftKey,
        }
        return
      case 'calibrate': {
        this.calibrationPoints = [...this.calibrationPoints, p].slice(-2)
        this.callbacks.onCalibrationPoints(this.calibrationPoints)
        this.drawOverlays()
        return
      }
    }
  }

  /** Starts dragging the selected Effect Marker's handle under `p`, if there is one. */
  private startHandleDrag(e: FederatedPointerEvent, p: Point): boolean {
    const handle = this.handleAt(p)
    if (!handle) return false
    this.gesture = { kind: 'handle', markerId: this.selection.markerId!, handle, cursor: p, shift: e.shiftKey }
    return true
  }

  private onPointerMove(e: FederatedPointerEvent) {
    if (!this.model) return
    const p = this.toMap(e)
    this.hover = p
    const g = this.gesture
    const pps = this.model.calibration.pixelsPerSquare
    if (g?.kind === 'pan') {
      const dx = e.global.x - g.startScreen.x
      const dy = e.global.y - g.startScreen.y
      if (Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) g.isClick = false
      if (!g.isClick) this.world.position.set(g.startPos.x + dx, g.startPos.y + dy)
    } else if (g?.kind === 'viewport') {
      const topLeft = { x: g.startTopLeft.x + p.x - g.startMap.x, y: g.startTopLeft.y + p.y - g.startMap.y }
      // At Table Scale the Player Viewport snaps to whole Squares; zoomed, it follows the pointer (ADR 0009).
      const step = isTableScale(this.model.viewport.zoom) ? pps : 1
      const key = `${Math.round(topLeft.x / step)},${Math.round(topLeft.y / step)}`
      if (key !== g.lastSquare) {
        g.lastSquare = key
        this.dispatch({ type: 'movePlayerViewport', topLeft })
      }
    } else if (g?.kind === 'marker') {
      g.origin = snapToGrid({ x: g.startOrigin.x + p.x - g.startMap.x, y: g.startOrigin.y + p.y - g.startMap.y }, this.model.calibration)
    } else if (g?.kind === 'handle') {
      g.cursor = p
      g.shift = e.shiftKey
    } else if (g?.kind === 'create') {
      if (Math.hypot(e.global.x - g.startScreen.x, e.global.y - g.startScreen.y) > DRAG_THRESHOLD_PX) g.isClick = false
      g.cursor = p
      g.shift = e.shiftKey
    } else if (g?.kind === 'rectangle' || g?.kind === 'corner') {
      g.to = p
    }
    // Players watch the drag; it is committed once on release so the whole drag is one undo step.
    if (isMarkerGesture(g)) {
      this.liveDrag.show(this.inProgressMarker(g), this.model.effectMarkers)
      this.drawMarkerLayer()
    }
    this.drawOverlays()
  }

  /**
   * The Effect Marker a marker gesture would commit if released now, or null if releasing would change nothing.
   * A click with the marker tool (no drag yet) shows players nothing; it places the kind's default size on release.
   */
  private inProgressMarker(g: MarkerGesture, shift = false): InProgressEffectMarker | null {
    const calibration = this.model!.calibration
    switch (g.kind) {
      case 'marker': {
        const moved = g.origin.x !== g.startOrigin.x || g.origin.y !== g.startOrigin.y
        return moved ? { markerId: g.markerId, changes: { origin: g.origin } } : null
      }
      case 'create':
        if (g.isClick) return null
        return { marker: { kind: g.markerKind, origin: g.origin, ...markerFromDrag(g.markerKind, g.origin, g.cursor, calibration.pixelsPerSquare, g.shift || shift), widthFt: DEFAULT_LINE_WIDTH_FT } }
      case 'handle': {
        const dragged = this.draggedByHandle(g, shift)
        return dragged && { markerId: g.markerId, changes: dragged.changes }
      }
    }
  }

  /**
   * What a handle drag changes and the size label to show, or null if releasing now would change nothing (such as
   * a drag back to where the handle started) or the marker has gone, as after an Undo mid-drag.
   */
  private draggedByHandle(g: Extract<MarkerGesture, { kind: 'handle' }>, shift = false) {
    const marker = this.model?.effectMarkers.find((m) => m.id === g.markerId)
    if (!marker) return null
    const dragged = dragMarkerHandle(marker, g.handle, g.cursor, this.model!.calibration.pixelsPerSquare, g.shift || shift)
    const unchanged = Object.entries(dragged.changes).every(([k, v]) => marker[k as keyof typeof dragged.changes] === v)
    return unchanged ? null : dragged
  }

  private onPointerUp(e: FederatedPointerEvent) {
    const g = this.gesture
    this.gesture = null
    if (!g || !this.model) return
    if (g.kind === 'pan' && g.isClick) {
      const area = this.areaAt(g.mapPoint)
      if (area) this.callbacks.onAreaClick(area, g.shift || e.shiftKey)
      else this.callbacks.onEmptyClick(g.shift || e.shiftKey)
    } else if (g.kind === 'rectangle') {
      const a = snapToGrid(g.from, this.model.calibration)
      const b = snapToGrid(g.to, this.model.calibration)
      if (a.x !== b.x && a.y !== b.y) this.callbacks.onShapeDrawn({ kind: 'rectangle', from: g.from, to: g.to })
    } else if (isMarkerGesture(g)) {
      // A click with the marker tool places the kind's default size; a drag commits what players were watching.
      // Either way one command, one undo step.
      const placed =
        g.kind === 'create' && g.isClick
          ? { marker: { kind: g.markerKind, origin: g.origin, sizeFt: DEFAULT_SIZE_FT[g.markerKind], rotation: 0, widthFt: DEFAULT_LINE_WIDTH_FT } }
          : this.inProgressMarker(g, e.shiftKey)
      if (!placed) this.liveDrag.cancel()
      else
        void this.liveDrag.commit(placed).then((id) => {
          if (id && g.kind === 'create') this.callbacks.onMarkerPlaced(id)
          // Until now the DM Screen kept drawing the dragged marker; draw the model's (the same one, or the old one
          // if the commit was refused).
          this.drawMarkerLayer()
        })
    } else if (g.kind === 'corner') {
      this.dispatch({ type: 'moveShapeCorner', areaId: g.areaId, shapeId: g.shapeId, cornerIndex: g.cornerIndex, to: g.to })
    }
    this.drawOverlays()
  }

  /** Polygon uses double-click to finish its Shape; only the Select tool reveals on double-click. */
  private onDoubleClick(e: MouseEvent) {
    if (this.tool === 'polygon') return this.finishPolygon()
    if (this.tool !== 'select' || !this.model?.map || e.button !== 0) return
    const rect = this.app.canvas.getBoundingClientRect()
    const p = this.world.toLocal({ x: e.clientX - rect.left, y: e.clientY - rect.top })
    if (this.markerAt(p)) return
    const area = this.areaAt(p)
    if (area) this.callbacks.onAreaDoubleClick(area)
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault()
    const rect = this.app.canvas.getBoundingClientRect()
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    const before = this.world.toLocal(screen)
    if (this.zoomPlayerViewport(e, before)) return
    const zoom = Math.min(8, Math.max(0.02, this.world.scale.x * Math.exp(-e.deltaY * 0.0015)))
    this.world.scale.set(zoom)
    this.world.position.set(screen.x - before.x * zoom, screen.y - before.y * zoom)
    this.drawOverlays()
  }

  /**
   * With the Player Viewport tool, the wheel over the Player Viewport zooms it (the Player Zoom) instead of the DM's
   * own view. It snaps to notches unless Shift is held (ADR 0009). Returns whether it did.
   */
  private zoomPlayerViewport(e: WheelEvent, p: Point): boolean {
    const model = this.model
    if (this.tool !== 'viewport' || !model?.map) return false
    const r = model.viewport.mapRect
    if (p.x < r.x || p.x > r.x + r.width || p.y < r.y || p.y > r.y + r.height) return false
    const zoom = model.viewport.zoom
    const raw = this.wheel && (this.wheel.asked === zoom || this.wheel.seen === zoom) ? this.wheel.raw : zoom
    // Shift+wheel scrolls sideways on some systems, so take whichever way it moved.
    const delta = e.deltaY || e.deltaX
    const next = wheelZoom(raw, delta, e.shiftKey, model.playerZoom.min)
    this.wheel = { raw: next.raw, asked: next.zoom, seen: zoom }
    if (next.zoom !== zoom) this.dispatch({ type: 'zoomPlayerViewport', zoom: next.zoom })
    return true
  }

  // ------------------------------------------------------------ hit testing

  /** The Area under a point; see `areaAt` in areaHit.ts for which one wins. */
  private areaAt(p: Point): string | null {
    const map = this.model?.map
    return map ? areaAt(this.model!.areas, p, this.selection.areaIds, map) : null
  }

  /**
   * The handles of the selected Effect Marker, drawn as it is being dragged. The marker tools show them too: they keep
   * the marker just placed selected, so the DM can resize and turn it straight away.
   */
  private selectedMarkerHandles() {
    const id = this.selection.markerId
    if ((this.tool !== 'select' && this.tool !== 'marker') || !id || !this.model) return []
    const g = this.gesture
    const marker = this.markersAsDragged(isMarkerGesture(g) ? this.inProgressMarker(g) : null).find((m) => m.id === id)
    return marker ? markerHandles(marker, this.model.calibration.pixelsPerSquare) : []
  }

  private handleAt(p: Point): MarkerHandle | null {
    const radius = 10 / this.world.scale.x
    return this.selectedMarkerHandles().find(({ at }) => Math.hypot(at.x - p.x, at.y - p.y) <= radius)?.handle ?? null
  }

  private markerAt(p: Point): string | null {
    const markers = [...(this.model?.effectMarkers ?? [])].reverse()
    const originRadius = 10 / this.world.scale.x
    return markers.find((m) => markerContains(m, p, originRadius))?.id ?? null
  }

  private cornerAt(p: Point) {
    const radius = 10 / this.world.scale.x
    for (const area of this.model?.areas ?? []) {
      if (!this.selection.areaIds.includes(area.id)) continue
      for (const shape of area.shapes) {
        const cornerIndex = shape.points.findIndex((c) => Math.hypot(c.x - p.x, c.y - p.y) <= radius)
        if (cornerIndex >= 0) return { areaId: area.id, shapeId: shape.id, cornerIndex }
      }
    }
    return null
  }

  private async dispatch(command: Parameters<typeof api.dispatch>[0]): Promise<string | undefined> {
    const response = await api.dispatch(command)
    if (!response.ok) {
      this.callbacks.onError(response.error)
      return undefined
    }
    return response.result.createdId
  }
}
