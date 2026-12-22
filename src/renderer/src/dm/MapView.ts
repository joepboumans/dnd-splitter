import { Application, Container, FederatedPointerEvent, Graphics, Text } from 'pixi.js'
import { CONDITION_ICON_SIZE } from '../../../core/conditions'
import { PING_MS } from '../../../core/ping'
import { isTableScale, zoomLabel } from '../../../core/playerZoom'
import type { DmScreenModel, FogEdge, Point, Rect, SquarePosition } from '../../../core/types'
import { api } from '../api'
import { grownExtent } from '../render/extent'
import { FogLayer } from '../render/fog'
import { dashSegments } from '../render/geometry'
import { drawGrid } from '../render/grid'
import { InverseRegion } from '../render/inverseRegion'
import { readMapPixels } from '../render/mapImage'
import { fetchMapImage, MapPieceLayer } from '../render/mapPieces'
import { drawMarkers } from '../render/markers'
import { setUploadedTextures } from '../render/markerTextures'
import { asNumber, colour, INK, inked, labelFont, lookId, onMapLook, strokeInked } from '../render/mapLook'
import { edgeWidth, markRings } from '../render/concentrationRing'
import { PingLayer, type DrawnPing } from '../render/ping'
import { RulerLayer } from '../render/ruler'
import { TokenLayer } from '../render/tokens'
import { emptySelection, type Selection } from './selectTool'
import type { PlacingEffect } from './placeEffect'
import { createTool, markersAsDragged, pastDragThreshold, pingAt, run, type MapTool, type MapViewCallbacks, type Placing, type ToolContext } from './tools'
import { FOG_BRUSH_FT } from './tools/fog'
import type { Tool } from './tools/rail'
import { keepViewInPlace, type CanvasOrigin } from './stableView'
import { movementReadout } from './movementReadout'
import { selectedTokenIds } from './selectTool'

export type { MapViewCallbacks }

declare global {
  interface Window {
    /** The Pings drawn in the DM Screen's last frame, and whether each is the grey one players cannot see; for end-to-end tests. */
    __dmPingsDrawn?: { id: string; hidden: boolean }[]
  }
}

/** What the Fog tool previews in while Shift brushes Fog back. */
const FOG_BACK_COLOUR = 0xff8a65
const CALIBRATION_COLOUR = 0xff4df0
/** Largest side of the texture a selected Inverse Area's highlight is drawn into. */
const MAX_HIGHLIGHT_SIZE = 2048

/** Ticks `length` long, `every` apart, from a polygon's edges inward (outward for an Inverse Area). */
function hachures(points: Point[], every: number, length: number, outward: boolean): [Point, Point][] {
  const edges = points.map((a, i) => [a, points[(i + 1) % points.length]] as const)
  const clockwise = edges.reduce((sum, [a, b]) => sum + (b.x - a.x) * (b.y + a.y), 0) < 0
  const side = (clockwise ? 1 : -1) * (outward ? -1 : 1)
  return edges.flatMap(([a, b]) => {
    const long = Math.hypot(b.x - a.x, b.y - a.y)
    const u = { x: (b.x - a.x) / long, y: (b.y - a.y) / long }
    return Array.from({ length: Math.max(0, Math.floor(long / every) - 1) }, (_, i): [Point, Point] => {
      const p = { x: a.x + u.x * (i + 1) * every, y: a.y + u.y * (i + 1) * every }
      return [p, { x: p.x - u.y * length * side, y: p.y + u.x * length * side }]
    })
  })
}

/** Panning the DM's own view: a right-drag anywhere, or a left-drag the active Tool declined. */
interface Pan {
  startScreen: Point
  startPos: Point
  /** A press that has not moved yet, by button; released like that, it is a click (or right-click) for the Tool. */
  click: 'primary' | 'secondary' | null
  shift: boolean
  alt: boolean
  mapPoint: Point
}

/**
 * The DM Screen's Map: draws the DM Screen model with pixi, moves the DM's own view (pan, zoom) and hands pointer
 * input to the active Tool (see tools/), which decides what it means.
 */
export class MapView {
  private app = new Application()
  private world = new Container()
  private pieces = new MapPieceLayer()
  private grid = new Graphics()
  private fog!: FogLayer
  private outlines = new Graphics()
  /** The fill over the outside of each selected Inverse Area, which is what it covers. */
  private inverseHighlights = new Container()
  private highlightRegions = new Map<string, InverseRegion>()
  private markers = new Container()
  private tokens = new TokenLayer()
  private ruler = new RulerLayer()
  private pings = new PingLayer()
  private viewportG = new Graphics()
  private viewportLabel = new Text({ text: 'Player Viewport', style: { fill: 0x5ee0ff, fontSize: 14, fontFamily: 'system-ui, sans-serif', fontWeight: '600' } })
  private draft = new Graphics()
  /** Size label next to the cursor while dragging out an Effect Marker or a Rectangle. */
  private dragLabel = new Text({
    text: '',
    style: { fill: 0xffffff, fontSize: 14, fontFamily: 'system-ui, sans-serif', fontWeight: '600', stroke: { color: 0x000000, width: 3 } },
  })

  private model: DmScreenModel | null = null
  /** How far past the Map edge the Backdrop is drawn; grows as the DM pans and zooms out (see grownExtent). */
  private extent: Rect | null = null
  /** The Map Piece images whose pixels the Session asked for and is being sent (see provideMapPixels). */
  private pixelsAskedFor = new Set<string>()
  private fittedMapId: string | null = null
  private selection: Selection = emptySelection
  /** The Stat Block the Place Token tool places. */
  private placing: Placing | null = null
  /** What the Place Area tool places. */
  private placingEffect: PlacingEffect | null = null
  /** The Fog brush's radius in feet. */
  private fogBrushFt = FOG_BRUSH_FT.start
  private fogEdgePreview: FogEdge | null = null
  /** The last pointer move over the Map, so Shift pressed or let go without a move still reaches the Tool. */
  private lastInput: ReturnType<MapView['input']> | null = null
  /** What `drawClearings` last gave the Fog. */
  private drawnClearings: DmScreenModel['clearings'] | null = null
  private drewDraft = false
  private toolId: Tool = 'select'
  private tool: MapTool
  /** True between a press the active Tool took and its release. */
  private held = false
  private pan: Pan | null = null
  private ready = false
  private destroyed = false
  private resizeObserver: ResizeObserver | null = null
  /** Where the canvas was on the page at the last resize, to keep the Map in place when it moves. */
  private canvasOrigin: CanvasOrigin | null = null
  /** What `drawMarkerLayer` last drew, so pointer moves that change nothing do not rebuild it. */
  private drawnMarkersKey: string | null = null
  /** Whether Effect Markers animate (#285). */
  private animations = true
  /** What `drawMarkers` last returned: an Effect Marker is growing in, or its upload being read (#285, #286). */
  private markersUnsettled = false
  /** Removes the window and document listeners `init` adds. */
  private readonly listeners = new AbortController()
  /** Told after each pan, zoom or host resize, for what is drawn in HTML over the Map. */
  private readonly viewListeners = new Set<() => void>()
  private readonly toolContext: ToolContext
  /** The movement readout above a Token (ADR-0026): HTML over the canvas, so it reads crisply at any zoom. */
  private readonly readout = document.createElement('div')
  /** The ✕ by the selected Ruler's distance. */
  private readonly rulerRemove = document.createElement('button')

  constructor(
    private readonly host: HTMLElement,
    callbacks: MapViewCallbacks,
  ) {
    this.toolContext = {
      model: () => this.model as ReturnType<ToolContext['model']>,
      selection: () => this.selection,
      screenPx: () => 1 / this.world.scale.x,
      placing: () => this.placing,
      placingEffect: () => this.placingEffect,
      fogBrushFt: () => this.fogBrushFt,
      dispatch: api.dispatch,
      // The Stack picker opens at a page point; Tools only know canvas points.
      callbacks: {
        ...callbacks,
        onStackPicker: (items, screen) => callbacks.onStackPicker(items, this.pagePoint(screen)),
        onTokenMenu: (tokenId, screen) => callbacks.onTokenMenu(tokenId, this.pagePoint(screen)),
      },
      refresh: () => {
        this.drawMarkerLayer()
        this.drawOverlays()
      },
    }
    this.tool = createTool(this.toolId, this.toolContext)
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
    this.readout.className = 'token-readout'
    this.readout.setAttribute('role', 'status')
    this.readout.setAttribute('aria-label', 'Movement')
    this.readout.hidden = true
    this.host.appendChild(this.readout)
    this.rulerRemove.className = 'ruler-remove'
    this.rulerRemove.textContent = '✕'
    this.rulerRemove.title = 'Remove the Ruler (Delete)'
    this.rulerRemove.setAttribute('aria-label', 'Remove the Ruler')
    this.rulerRemove.hidden = true
    this.rulerRemove.addEventListener('click', () => void run(this.toolContext, { type: 'clearRuler' }))
    this.rulerRemove.addEventListener('wheel', (e) => this.onWheel(e), { passive: false })
    this.host.appendChild(this.rulerRemove)
    // The host also changes size without the window resizing: the Combat Tracker or a docked detail window opens or
    // closes, or the DM drags a panel's edge. The Map stays where it was on screen, as on a window resize.
    this.canvasOrigin = this.hostOrigin()
    this.resizeObserver = new ResizeObserver(() => this.onHostResize())
    this.resizeObserver.observe(this.host)
    this.fog = new FogLayer(this.app.renderer, 'dm')
    this.viewportLabel.anchor.set(0, 1)
    // Drawing order (ADR-0010): Map (its Map Pieces, ADR-0017), Tokens, Fog, Effect Markers less the parts of Tokens
    // clear of Fog, so those Tokens show above the markers; then the Ruler, Pings, and the DM's outlines and previews on top.
    const tokensClearOfFog = this.fog.clearOf(this.tokens.discs)
    this.markers.setMask({ mask: tokensClearOfFog, inverse: true })
    this.world.addChild(this.fog.backdrop, this.pieces.view, this.grid, this.tokens.view, this.fog.view, this.inverseHighlights, this.markers, tokensClearOfFog, this.ruler.view, this.pings.view, this.outlines, this.viewportG, this.viewportLabel, this.draft, this.dragLabel)
    this.app.stage.addChild(this.world)
    this.app.stage.eventMode = 'static'
    this.app.stage.hitArea = this.app.screen
    this.app.stage.on('pointerdown', (e) => this.onPointerDown(e))
    this.app.stage.on('globalpointermove', (e) => this.onPointerMove(e))
    this.app.stage.on('pointerup', (e) => this.onPointerUp(e))
    this.app.stage.on('pointerupoutside', (e) => this.onPointerUp(e))
    this.app.stage.on('pointercancel', () => this.pointerLost())
    this.app.canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false })
    this.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    this.app.canvas.addEventListener('dblclick', (e) => this.onDoubleClick(e))
    // Once the DM Screen loses focus (Alt+Tab, another window raised, the window hidden), the release may never
    // arrive, so the drag ends there: a dragged Effect Marker goes back to how players saw it, as with Esc.
    const signal = this.listeners.signal
    window.addEventListener('blur', () => this.pointerLost(), { signal })
    for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, (e) => e.key === 'Shift' && this.shiftChanged(type === 'keydown'), { signal })
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.pointerLost(), { signal })
    this.app.canvas.addEventListener('lostpointercapture', () => this.pointerLost(), { signal })
    this.app.ticker.add((t) => {
      this.fog.tick(t.deltaMS)
      this.tokens.tick(t.deltaMS)
      if (this.markersUnsettled) this.drawMarkerLayer(true)
      // One more frame after the last Ping ends clears it away.
      if (this.pings.running(Date.now()) || window.__dmPingsDrawn?.length) this.drawPings()
    })
    window.__tokenLayer = this.tokens
    this.ready = true
    const stop = onMapLook(() => {
      this.viewportLabel.style.fontFamily = this.dragLabel.style.fontFamily = labelFont()
      this.redraw()
    })
    signal.addEventListener('abort', stop)
    this.viewportLabel.style.fontFamily = this.dragLabel.style.fontFamily = labelFont()
    this.app.canvas.style.setProperty('cursor', this.tool.cursor)
    this.redraw()
  }

  destroy() {
    this.resizeObserver?.disconnect()
    this.listeners.abort()
    this.readout.remove()
    this.rulerRemove.remove()
    this.tool.cancel()
    this.destroyed = true
    for (const region of this.highlightRegions.values()) region.destroy()
    this.highlightRegions.clear()
    if (this.ready) this.app.destroy(true, { children: true })
  }

  // ------------------------------------------------------------ inputs from React

  setModel(model: DmScreenModel) {
    this.model = model
    this.tool.modelChanged?.()
    this.redraw()
    this.drawPings()
  }

  /**
   * Draws the Pings at the clock time, each on its Token where it is now or its point, sized like a Medium Token. One
   * players cannot see is drawn grey.
   */
  private drawPings() {
    if (!this.ready) return
    const model = this.model
    const now = Date.now()
    const tokens = new Map((model?.tokens ?? []).map((t) => [t.id, t]))
    const shown = (model?.map ? model.pings : []).flatMap((p): DrawnPing[] => {
      const hidden = !p.seenByPlayers
      if ('point' in p.target) return [{ id: p.id, centre: p.target.point, radius: model!.calibration.pixelsPerSquare / 2, startedAt: p.startedAt, hidden }]
      const token = tokens.get(p.target.tokenId)
      return token ? [{ id: p.id, centre: token.centre, radius: token.diameterPx / 2, startedAt: p.startedAt, hidden }] : []
    })
    this.pings.draw(shown, now)
    window.__dmPingsDrawn = shown.filter((p) => now - p.startedAt < PING_MS).map((p) => ({ id: p.id, hidden: !!p.hidden }))
  }

  /**
   * Hands the Session the pixels of each Map Piece image it asks for: once per request, and again when a new Session
   * (another Project opened on the same image) asks afresh.
   */
  private provideMapPixels() {
    const needed = new Set(this.model?.mapPixelsNeeded ?? [])
    for (const id of this.pixelsAskedFor) if (!needed.has(id)) this.pixelsAskedFor.delete(id)
    for (const piece of this.model?.map?.pieces ?? []) {
      const { imageId, mime } = piece
      if (!needed.has(imageId) || this.pixelsAskedFor.has(imageId)) continue
      this.pixelsAskedFor.add(imageId)
      fetchMapImage(imageId, mime)
        .then(readMapPixels)
        .then(
          (pixels) => void api.dispatch({ type: 'provideMapPixels', imageId, pixels }),
          () => {},
        )
    }
  }

  /** Switches to a fresh Tool; whatever the old one had in progress is dropped. */
  setTool(tool: Tool) {
    if (tool === this.toolId) return
    this.tool.cancel()
    this.held = false
    this.pan = null
    this.toolId = tool
    this.tool = createTool(tool, this.toolContext)
    if (!this.ready) return
    this.app.canvas.style.setProperty('cursor', this.tool.cursor)
    this.redraw()
  }

  /** What the Place Token tool places; null when no Stat Block is picked. */
  setPlacing(placing: Placing | null) {
    this.placing = placing
    this.drawOverlays()
  }

  /** The Fog brush's radius in feet (ADR-0030). */
  setFogBrushFt(ft: number) {
    this.fogBrushFt = ft
    this.drawOverlays()
  }

  /** What the Place Area tool places; null when nothing is picked. */
  setPlacingEffect(placing: PlacingEffect | null) {
    this.placingEffect = placing
    this.drawMarkerLayer()
    this.drawOverlays()
  }

  /** The Fog Edge being dragged out in its menu, shown instead of the Map's own; null: none. */
  setFogEdgePreview(edge: FogEdge | null) {
    this.fogEdgePreview = edge
    this.drawFogEdge()
  }

  private drawFogEdge() {
    const edge = this.fogEdgePreview ?? this.model?.fogEdge
    if (this.ready && edge) this.fog.setFogEdge(edge)
  }

  /** Whether Effect Markers grow in and have a Marker Texture (#285). */
  setAnimations(on: boolean) {
    this.animations = on
    this.drawMarkerLayer(true)
  }

  setSelection(selection: Selection) {
    this.selection = selection
    this.redraw()
  }

  /** Esc: drops what is being drawn or dragged. A dragged Effect Marker goes back to how players saw it before. */
  cancelDraft() {
    this.held = false
    this.tool.cancel()
    this.drawMarkerLayer()
    this.drawOverlays()
  }

  /** Enter: finishes what the active Tool is drawing (a Polygon with 3 or more corners). Returns whether it did. */
  finishPolygon(): boolean {
    const finished = this.tool.finish?.() ?? false
    if (finished) this.drawOverlays()
    return finished
  }

  /** Ctrl+Z: the Tool takes back the last step of what it is drawing (a Path's waypoint). Returns whether it did. */
  undoDraft(): boolean {
    const taken = this.tool.undoDraft?.() ?? false
    if (taken) this.drawOverlays()
    return taken
  }

  /** Right-click or Backspace: the Tool takes back the last thing clicked out, such as a Polygon corner. */
  takeBack(): boolean {
    const taken = this.tool.takeBack?.() ?? false
    if (taken) this.drawOverlays()
    return taken
  }

  /** Whether something is being drawn, dragged or clicked out on the Map, so Enter must not Send over it. */
  hasWorkInProgress(): boolean {
    return this.tool.busy()
  }

  private hostOrigin(): CanvasOrigin {
    const { left, top } = this.host.getBoundingClientRect()
    return { left, top }
  }

  private onHostResize() {
    const origin = this.hostOrigin()
    if (this.canvasOrigin) {
      const { x, y } = keepViewInPlace(this.world.position, this.canvasOrigin, origin)
      this.world.position.set(x, y)
    }
    this.canvasOrigin = origin
    this.app.resize()
    this.drawOverlays()
    this.viewChanged()
  }

  /** Map points to points on the Map's host element and back, and the zoom, for the Note Pins drawn in HTML over the Map (#317). */
  toScreen(p: Point): Point {
    const { x, y } = this.world.toGlobal(p)
    return { x, y }
  }
  toMap(p: Point): Point {
    const { x, y } = this.world.toLocal(p)
    return { x, y }
  }
  get zoom(): number {
    return this.world.scale.x
  }
  /** Calls `listener` after each pan, zoom or host resize; returns its removal. */
  onViewChange(listener: () => void): () => void {
    this.viewListeners.add(listener)
    return () => this.viewListeners.delete(listener)
  }
  private viewChanged() {
    for (const listener of this.viewListeners) listener()
  }

  /** The arrow keys with nothing selected: moves the DM's view `by` Squares (Calibration's Squares at the current zoom). */
  panBySquares(by: SquarePosition) {
    if (!this.model?.map || !this.ready) return
    const step = this.model.calibration.pixelsPerSquare * this.world.scale.x
    this.world.position.set(this.world.position.x - by.col * step, this.world.position.y - by.row * step)
    this.drawOverlays()
    this.viewChanged()
  }

  fitMap() {
    const map = this.model?.map
    if (!map || !this.ready) return
    const zoom = Math.min(this.app.screen.width / map.width, this.app.screen.height / map.height) * 0.95
    this.world.scale.set(zoom)
    this.world.position.set((this.app.screen.width - map.width * zoom) / 2 - map.x * zoom, (this.app.screen.height - map.height * zoom) / 2 - map.y * zoom)
    this.tokens.zoomed()
    this.drawOverlays()
    this.viewChanged()
  }

  // ------------------------------------------------------------ drawing

  private redraw() {
    if (!this.ready || !this.model) return
    const { map, calibration } = this.model
    // Gaps inside the Map edge that no Map Piece covers show the Backdrop colour (ADR-0017).
    this.pieces.draw(map, this.model.backdrop.colour)
    this.fog.view.visible = !!map
    if (map) {
      if (this.fog.showMap(map)) this.extent = null
      this.growExtent()
      this.fog.setSquareSize(calibration.pixelsPerSquare)
      this.fog.update(this.model.areas.map((a) => ({ id: a.id, fogged: !a.revealed, inverse: a.inverse, polygons: a.shapes.map((s) => s.points) })))
      this.drawClearings()
      this.drawFogEdge()
      this.grid.visible = this.model.gridOverlay.dm || !!this.tool.showsGrid
      drawGrid(this.grid, calibration, map, 0xffffff, 0.3)
      this.fog.setBackdrop(this.model.backdrop.colour, this.grid.visible ? { calibration, colour: 0xffffff, alpha: 0.3 } : null)
      this.provideMapPixels()
      if (this.fittedMapId !== map.id) {
        this.fittedMapId = map.id
        this.fitMap()
      }
    }
    this.drawInverseHighlights()
    // Tokens players cannot see (hidden from them, or under Fog) are faded.
    this.tokens.draw(map ? this.model.tokens.map((t) => ({ ...t, faded: !t.visibleToPlayers })) : [], 0, {
      square: calibration.pixelsPerSquare,
      size: this.model.display.conditionIconSize ?? CONDITION_ICON_SIZE.default,
    })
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
        region.sprite.tint = asNumber(colour('selection'))
        region.sprite.alpha = 0.18
        this.inverseHighlights.addChild(region.sprite)
        this.highlightRegions.set(id, region)
      }
      region.draw(area.shapes.map((s) => s.points), map, scale)
    }
  }

  /** The DM Screen's Effect Markers, with the one being moved, resized or newly placed drawn as it would be if released now. */
  private drawMarkerLayer(force = false) {
    if (!this.ready || !this.model) return
    const dragged = this.model.map ? (this.tool.draggedMarker?.() ?? null) : null
    const key = JSON.stringify([this.selection.markerId, dragged])
    if (!force && key === this.drawnMarkersKey) return
    this.drawnMarkersKey = key
    const pps = this.model.calibration.pixelsPerSquare
    setUploadedTextures(this.model.markerTextures)
    this.markersUnsettled = drawMarkers(this.markers, markersAsDragged(this.model.effectMarkers, dragged, pps), pps, { animations: this.animations, selectedId: this.selection.markerId, dm: true })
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
  /** The open Map's Clearings, with the Fog tool's stroke being drawn as if let go now (ADR-0030). */
  private drawClearings() {
    const clearings = this.model?.clearings ?? []
    const draft = this.model?.map ? this.tool.draftClearing?.() : null
    // Pointer moves without a stroke being drawn change nothing, so they skip comparing every stroke.
    if (!draft && !this.drewDraft && clearings === this.drawnClearings) return
    this.drawnClearings = clearings
    this.drewDraft = !!draft
    this.fog.setClearings(draft ? [...clearings, draft] : clearings)
  }

  private drawOverlays() {
    if (!this.ready || !this.model) return
    this.growExtent()
    this.drawClearings()
    const px = 1 / this.world.scale.x
    const { areas, viewport } = this.model

    this.outlines.clear()
    for (const area of areas) {
      const selected = this.selection.areaIds.includes(area.id)
      const stroke = { color: selected ? colour('selection') : colour(area.revealed ? 'revealed' : 'hidden'), width: (selected ? 3 : inked() ? 2 : 1.5) * px }
      for (const shape of area.shapes) {
        if (shape.points.length < 2) continue
        const outline = () => {
          if (area.inverse) {
            // Dashed, so the DM can tell the Shapes are what an Inverse Area leaves out.
            for (const [a, b] of dashSegments(shape.points, 10 * px, 6 * px)) this.outlines.moveTo(a.x, a.y).lineTo(b.x, b.y)
          } else this.outlines.poly(shape.points.flatMap((p) => [p.x, p.y]))
        }
        strokeInked(this.outlines, outline, stroke, 1.25 * px)
        // C: short ticks into a hidden Area, as a cliff on a paper map, so hidden and revealed differ by shape too.
        if (lookId() === 'c' && !area.revealed) {
          const ticks = hachures(shape.points, 14 * px, 7 * px, area.inverse)
          strokeInked(this.outlines, () => ticks.forEach(([a, b]) => this.outlines.moveTo(a.x, a.y).lineTo(b.x, b.y)), { ...stroke, width: 1.5 * px }, 1 * px)
        }
      }
    }

    // The selected Map Piece, while a tool that acts on Map Pieces is active (ADR-0017).
    const piece = this.toolId === 'pieces' || this.toolId === 'calibrate' ? this.model.map?.pieces.find((p) => p.id === this.selection.mapPieceId) : undefined
    if (piece) this.outlines.rect(piece.bounds.x, piece.bounds.y, piece.bounds.width, piece.bounds.height).stroke({ color: colour('selection'), width: 3 * px })

    const token = this.selection.tokenId ? this.model.tokens.find((t) => t.id === this.selection.tokenId) : undefined
    if (token) {
      const r = token.diameterPx / 2
      const { x, y } = token.centre
      if (!inked()) this.outlines.circle(x, y, r + 3 * px).stroke({ color: colour('selection'), width: 3 * px })
      else {
        // Outside every mark, where today's ring runs over the HP ring.
        const marks = token.marks
        const rings = marks && markRings(r, { hpRing: 'hp' in marks, concentrating: !!marks.concentrating })
        const outer = !rings ? r + edgeWidth(r) / 2 : marks.active ? rings.halo.at + rings.halo.width : rings.concentration ? rings.concentration.at + rings.concentration.outline / 2 : rings.hp ? rings.hp.at + rings.hp.width / 2 : r
        const at = outer + 5 * px
        const g = this.outlines
        const stroke = { color: colour('selection'), width: 3 * px, cap: 'round', join: 'round' } as const
        if (lookId() === 'b') strokeInked(g, () => g.circle(x, y, at), stroke, 1.5 * px)
        else {
          const arm = Math.max(8 * px, at * 0.35)
          const corners = () => [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sy]) => g.moveTo(x + sx * (at - arm), y + sy * at).lineTo(x + sx * at, y + sy * at).lineTo(x + sx * at, y + sy * (at - arm)))
          strokeInked(g, corners, stroke, 1.5 * px)
        }
      }
    }

    // Each unsent Path (ADR-0026): a dashed line with a dot at each waypoint.
    for (const t of this.model.tokens) {
      if (!t.path) continue
      const path = t.path
      const g = this.outlines
      strokeInked(g, () => dashSegments(path, 10 * px, 6 * px, false).forEach(([a, b]) => g.moveTo(a.x, a.y).lineTo(b.x, b.y)), { color: colour('path'), width: (inked() ? 3 : 2) * px }, 1.5 * px)
      const forged = lookId() === 'c'
      const stops = forged ? path.slice(1, -1) : path.slice(1)
      if (inked()) for (const p of stops) g.circle(p.x, p.y, 6 * px).fill(INK)
      for (const p of stops) g.circle(p.x, p.y, 4 * px).fill(colour('path'))
      // C: an arrowhead where it ends, so the direction shows.
      if (forged && path.length > 1) {
        const [from, to] = path.slice(-2)
        const a = Math.atan2(to.y - from.y, to.x - from.x)
        const end = { x: to.x - Math.cos(a) * (t.diameterPx / 2 + 4 * px), y: to.y - Math.sin(a) * (t.diameterPx / 2 + 4 * px) }
        const wing = (turn: number) => [end.x - Math.cos(a + turn) * 16 * px, end.y - Math.sin(a + turn) * 16 * px]
        g.poly([end.x, end.y, ...wing(0.5), ...wing(-0.5)]).fill(colour('path')).stroke({ color: INK, width: 1.5 * px, join: 'round' })
      }
    }

    // The Player Viewport, with the edge that is the top of the glass drawn thicker; amber when not at Table Scale.
    const r = viewport.mapRect
    const zoomed = !isTableScale(viewport.zoom)
    const edge = colour(zoomed ? 'viewportZoomed' : 'viewport')
    this.viewportG.clear()
    strokeInked(this.viewportG, () => this.viewportG.rect(r.x, r.y, r.width, r.height), { color: edge, width: 2 * px }, 1.5 * px)
    const top: [number, number, number, number] = {
      0: [r.x, r.y, r.x + r.width, r.y],
      90: [r.x, r.y + r.height, r.x, r.y],
      180: [r.x + r.width, r.y + r.height, r.x, r.y + r.height],
      270: [r.x + r.width, r.y, r.x + r.width, r.y + r.height],
    }[viewport.rotation] as [number, number, number, number]
    strokeInked(this.viewportG, () => this.viewportG.moveTo(top[0], top[1]).lineTo(top[2], top[3]), { color: edge, width: 6 * px }, 1.5 * px)
    if (lookId() === 'c') {
      // Heavy corners, as a camera frame, so it is not taken for an Area.
      const arm = Math.min(28 * px, r.width / 4, r.height / 4)
      const [l, t, rr, b] = [r.x, r.y, r.x + r.width, r.y + r.height]
      const corners = () => ([[l, t, 1, 1], [rr, t, -1, 1], [rr, b, -1, -1], [l, b, 1, -1]] as const).forEach(([x, y, sx, sy]) => this.viewportG.moveTo(x + sx * arm, y).lineTo(x, y).lineTo(x, y + sy * arm))
      strokeInked(this.viewportG, corners, { color: edge, width: 6 * px, cap: 'round', join: 'round' }, 1.5 * px)
    }
    this.viewportLabel.scale.set(px)
    this.viewportLabel.position.set(r.x + 4 * px, r.y - 6 * px)
    this.viewportLabel.style.fill = lookId() === 'c' ? INK : edge
    this.viewportLabel.style.stroke = lookId() === 'b' ? { color: INK, width: 4, join: 'round' } : { width: 0 }
    const name = lookId() === 'today' ? 'Player Viewport' : 'Table view'
    this.viewportLabel.text = zoomed
      ? `${name} · ${zoomLabel(viewport.zoom)}, not Table Scale · top of glass = thick edge`
      : `${name} · top of glass = thick edge`
    if (lookId() === 'c') {
      // A tab on the frame.
      this.viewportLabel.position.set(r.x + 8 * px, r.y - 5 * px)
      this.viewportG.roundRect(r.x - 3 * px, r.y - 26 * px, this.viewportLabel.width + 22 * px, 24 * px, 4 * px).fill(edge).stroke({ color: INK, width: 1.5 * px })
    }

    this.drawRuler()
    this.drawPreview(px)
    this.drawReadout()
  }

  /** The Ruler, as dragged while it is; selected in the Select tool and at rest, with a ✕ by its distance. */
  private drawRuler() {
    const model = this.model!
    const dragged = model.map ? (this.tool.draggedRuler?.() ?? null) : null
    this.ruler.draw(dragged ?? (model.map ? model.ruler : null), model.calibration.pixelsPerSquare)
    const beside = this.ruler.besideLabel
    this.rulerRemove.hidden = !beside || !this.selection.ruler || this.toolId !== 'select' || !!dragged
    if (!beside) return
    const { x, y } = this.world.toGlobal(beside.at)
    this.rulerRemove.style.left = `${x}px`
    this.rulerRemove.style.top = `${y}px`
    this.rulerRemove.dataset.side = beside.side
  }

  /**
   * The movement readout (ADR-0026) above the Token being dragged or given a Path, else the one selected Token: its
   * speeds, and how far it moves.
   */
  private drawReadout() {
    const model = this.model
    const moving = model?.map ? (this.tool.movingToken?.() ?? null) : null
    const ids = selectedTokenIds(this.selection)
    const id = moving?.tokenId ?? (ids.length === 1 ? ids[0] : null)
    const token = model?.map && id ? model.tokens.find((t) => t.id === id) : undefined
    const readout = token && movementReadout(token, moving?.points ?? null, model!.calibration)
    this.readout.hidden = !readout
    if (!token || !readout) return
    const top = this.world.toGlobal({ x: token.centre.x, y: token.centre.y - token.diameterPx / 2 })
    this.readout.style.left = `${top.x}px`
    this.readout.style.top = `${top.y - 8}px`
    this.readout.replaceChildren()
    if (readout.speeds.length) {
      const line = document.createElement('div')
      readout.speeds.forEach((s, i) => {
        if (i > 0) line.append(' · ')
        const span = document.createElement('span')
        span.className = `speed ${s.level}`
        span.textContent = s.text
        line.append(span)
      })
      this.readout.append(line)
    }
    if (readout.moved) {
      const line = document.createElement('div')
      line.className = 'moved'
      line.textContent = readout.moved
      this.readout.append(line)
    }
  }

  /** What the active Tool previews, drawn at a constant size on screen. */
  private drawPreview(px: number) {
    const d = this.draft.clear()
    const preview = this.model?.map ? this.tool.preview() : null
    this.dragLabel.visible = !!preview?.label
    if (!preview) return
    const toolColour = preview.fogBack ? FOG_BACK_COLOUR : colour('selection')
    for (const line of preview.lines) {
      const [first, ...rest] = line.points
      if (!first) continue
      const draw = () => {
        if (line.radius !== undefined) d.circle(first.x, first.y, line.radius)
        else if (line.dashed) for (const [a, b] of dashSegments(line.points, 10 * px, 6 * px, false)) d.moveTo(a.x, a.y).lineTo(b.x, b.y)
        else if (line.closed) d.poly(line.points.flatMap((p) => [p.x, p.y]))
        else {
          d.moveTo(first.x, first.y)
          for (const p of rest) d.lineTo(p.x, p.y)
        }
      }
      strokeInked(d, draw, { color: toolColour, width: 2 * px }, 1.25 * px)
    }
    for (const { at, radius, style } of preview.dots) {
      d.circle(at.x, at.y, radius * px)
      if (style === 'ring') d.stroke({ color: colour('selection'), width: 1.5 * px })
      else if (style === 'faint') d.fill({ color: colour('selection'), alpha: 0.65 })
      else d.fill(colour('selection'))
      if (style === 'handle') d.stroke({ color: 0x000000, width: 1.5 * px })
    }
    if (preview.crosses.length > 0) {
      for (const p of preview.crosses) d.moveTo(p.x - 10 * px, p.y).lineTo(p.x + 10 * px, p.y).moveTo(p.x, p.y - 10 * px).lineTo(p.x, p.y + 10 * px)
      d.stroke({ color: CALIBRATION_COLOUR, width: 2 * px })
    }
    if (preview.label) {
      this.dragLabel.text = preview.label.text
      this.dragLabel.scale.set(px)
      this.dragLabel.position.set(preview.label.at.x + 14 * px, preview.label.at.y + 14 * px)
    }
  }

  // ------------------------------------------------------------ pointer handling

  private input(e: FederatedPointerEvent) {
    const p = this.world.toLocal(e.global)
    return { map: { x: p.x, y: p.y }, screen: { x: e.global.x, y: e.global.y }, shift: e.shiftKey, alt: e.altKey }
  }

  /** A canvas point as a page point. */
  private pagePoint(screen: Point): Point {
    const rect = this.app.canvas.getBoundingClientRect()
    return { x: rect.left + screen.x, y: rect.top + screen.y }
  }

  private onPointerDown(e: FederatedPointerEvent) {
    if (!this.model?.map) return
    const input = this.input(e)
    // Ctrl+click (Cmd+click on macOS) pings in any Tool, and does nothing else: no select, place or drag.
    if (e.button === 0 && (e.ctrlKey || e.metaKey)) {
      pingAt(this.toolContext, input.map)
      return
    }
    if (e.button === 0 && this.tool.press(input)) this.held = true
    else this.pan = { startScreen: input.screen, startPos: { x: this.world.position.x, y: this.world.position.y }, click: e.button === 0 ? 'primary' : e.button === 2 ? 'secondary' : null, shift: e.shiftKey, alt: e.altKey, mapPoint: input.map }
    this.drawMarkerLayer()
    this.drawOverlays()
  }

  private onPointerMove(e: FederatedPointerEvent) {
    if (!this.model?.map) return
    const input = this.input(e)
    this.lastInput = input
    // With one mouse button down, another going down or up arrives as a move that names it.
    if (this.held && e.button === 2 && e.buttons & 2) this.tool.turnDragged?.()
    if (this.held && e.button === 0 && !(e.buttons & 1)) return this.onPointerUp(e)
    const pan = this.pan
    if (pan) {
      const dx = input.screen.x - pan.startScreen.x
      const dy = input.screen.y - pan.startScreen.y
      if (pastDragThreshold(pan.startScreen, input.screen)) pan.click = null
      if (!pan.click) {
        this.world.position.set(pan.startPos.x + dx, pan.startPos.y + dy)
        this.viewChanged()
      }
    }
    this.tool.move(input)
    this.drawMarkerLayer()
    this.drawOverlays()
  }

  private onPointerUp(e: FederatedPointerEvent) {
    const pan = this.pan
    this.pan = null
    if (!this.model?.map) return
    const input = this.input(e)
    if (pan?.click === 'primary') this.tool.click?.({ ...input, map: pan.mapPoint, shift: pan.shift || e.shiftKey, alt: pan.alt || e.altKey })
    else if (pan?.click === 'secondary') {
      if (!this.takeBack()) this.tool.contextMenu?.({ ...input, map: pan.mapPoint, screen: pan.startScreen })
    }
    else if (this.held) {
      this.held = false
      this.tool.release(input)
    }
    this.drawOverlays()
  }

  /** Shift pressed or let go: the Tool sees it as a move where the pointer is, e.g. the Fog tool's outline colour. */
  private shiftChanged(shift: boolean) {
    if (!this.model?.map || !this.lastInput || this.lastInput.shift === shift) return
    this.lastInput = { ...this.lastInput, shift }
    this.tool.move(this.lastInput)
    this.drawMarkerLayer()
    this.drawOverlays()
  }

  /** The release may never come (focus lost, pointer cancelled): end the pan and the Tool's drag without committing. */
  private pointerLost() {
    this.pan = null
    if (!this.held) return
    this.held = false
    if (this.tool.endDrag) this.tool.endDrag()
    else this.tool.cancel()
    this.drawMarkerLayer()
    this.drawOverlays()
  }

  private onDoubleClick(e: MouseEvent) {
    // Two quick Ctrl+clicks are two Pings, not a double-click for the Tool.
    if (!this.model?.map || e.button !== 0 || e.ctrlKey || e.metaKey) return
    const rect = this.app.canvas.getBoundingClientRect()
    this.tool.doubleClick?.(this.world.toLocal({ x: e.clientX - rect.left, y: e.clientY - rect.top }))
    this.drawOverlays()
  }

  /** The wheel zooms the DM's own view, unless the active Tool uses it (the Player Viewport's Player Zoom). */
  private onWheel(e: WheelEvent) {
    e.preventDefault()
    const rect = this.app.canvas.getBoundingClientRect()
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    const before = this.world.toLocal(screen)
    if (this.model?.map && this.tool.wheel?.(before, { x: e.deltaX, y: e.deltaY }, e.shiftKey)) return
    const zoom = Math.min(8, Math.max(0.02, this.world.scale.x * Math.exp(-e.deltaY * 0.0015)))
    this.world.scale.set(zoom)
    this.world.position.set(screen.x - before.x * zoom, screen.y - before.y * zoom)
    this.tokens.zoomed()
    this.drawOverlays()
    this.viewChanged()
  }
}
