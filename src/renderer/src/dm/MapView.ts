import { Application, Container, FederatedPointerEvent, Graphics, Text } from 'pixi.js'
import { CONDITION_ICON_SIZE } from '../../../core/conditions'
import { PING_MS } from '../../../core/ping'
import { isTableScale, zoomLabel } from '../../../core/tableZoom'
import type { MapColours } from '../../../shared/theme'
import type { DmViewModel, FogEdge, Point, Rect, SquarePosition } from '../../../core/types'
import { api } from '../api'
import { ringsReach } from '../render/concentrationRing'
import { grownExtent } from '../render/extent'
import { FogLayer } from '../render/fog'
import { circle, INK, strokeEdged, type Line } from '../render/edgedLine'
import type { Frame } from '../render/frameRate'
import { paceFrames } from '../render/frames'
import { arrowhead, dashSegments, edgeSteps, lineFrom, segmentsIn, tickedDashes, ticksFrom } from '../render/geometry'
import { mapColour, setMapColours } from '../render/mapColours'
import { MAP_FONT, mapFontsReady } from '../render/mapFonts'
import { drawGrid } from '../render/grid'
import { InverseRegion } from '../render/inverseRegion'
import { readMapPixels } from '../render/mapImage'
import { mapDrawn } from '../render/mapDrawn'
import { MapImages } from '../render/mapImages'
import { MapPieceLayer } from '../render/mapPieces'
import { drawMarkers } from '../render/markers'
import { setMarkerTextures } from '../render/markerTextures'
import { PingLayer, type DrawnPing } from '../render/ping'
import { RulerLayer } from '../render/ruler'
import { StillLayer } from '../render/stillLayer'
import { TokenLayer } from '../render/tokens'
import { emptySelection, selectedTokenIds, type Selection } from './selectTool'
import { FIT_ROOM, freeAreaNow, inSight, SIGHT_ROOM } from './freeArea'
import type { PlacingEffect } from './placeEffect'
import { createTool, markersAsDragged, pastDragThreshold, pingAt, run, type MapTool, type MapViewCallbacks, type Placing, type ToolContext } from './tools'
import { FOG_BRUSH_FT } from './tools/fog'
import type { Tool } from './tools/rail'
import { movementReadout } from './movementReadout'

export type { MapViewCallbacks }

declare global {
  interface Window {
    /** The Pings drawn in the DM View's last frame, and whether each is the grey one players cannot see; for end-to-end tests. */
    __dmPingsDrawn?: { id: string; hidden: boolean }[]
    /** Whether the Map on the DM View has taken up the window's size and is fitted, if it is to be; for end-to-end tests. */
    __dmMapSettled?: () => boolean
  }
}

/** What the Fog tool previews in while Shift brushes Fog back. */
const FOG_BACK_COLOUR = 0xff8a65
const CALIBRATION_COLOUR = 0xff4df0
/** How far the dark edge of most lines reaches past them, in screen pixels. */
const LINE_EDGE_PX = 1.25
/** Largest side of the texture a selected Inverse Area's highlight is drawn into. */
const MAX_HIGHLIGHT_SIZE = 2048

/** Hidden Areas with more ticks in sight than this are drawn without them while the DM zooms: every step draws them all again. */
const MAX_ZOOMING_TICKS = 2000
/** How long after the last zoom step the ticks are back. */
const ZOOMED_MS = 100

const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.width <= outer.x + outer.width && inner.y + inner.height <= outer.y + outer.height

/** Puts segments on a Graphics, to stroke after. One that goes on where the last ended is joined to it: a dash round a corner. */
function segments(g: Graphics, all: [Point, Point][]) {
  let end: Point | null = null
  for (const [a, b] of all) {
    if (!end || Math.abs(a.x - end.x) + Math.abs(a.y - end.y) > 1e-6) g.moveTo(a.x, a.y)
    g.lineTo(b.x, b.y)
    end = b
  }
}

/** How a Path is drawn; lengths are in Map pixels. */
interface PathLook {
  colour: string | number
  /** How thick its dashes are, and how far their dark edge reaches past them. */
  width: number
  edge: number
  /** How far the arrowhead's tip is short of the Path's end. */
  short: number
  /** How far from the Path's start its dashes start; 0 when left out. */
  clear?: number
  /** Map pixels per screen pixel. */
  px: number
}

/** Draws a Path as dashes and an arrowhead, with a dark edge. Returns its line, up to the arrowhead. */
function drawPath(g: Graphics, path: Point[], { colour, width, edge, short, clear = 0, px }: PathLook): Point[] {
  const arrow = arrowhead(path, short, 16 * px)
  if (!arrow) return []
  const dashes = dashSegments(clear ? lineFrom(arrow.line, clear) : arrow.line, 10 * px, 6 * px, false)
  strokeEdged(g, edge, { draw: () => segments(g, dashes), color: colour, width })
  g.poly(arrow.corners.flatMap((p) => [p.x, p.y])).fill(colour).stroke({ color: INK, width: 1.5 * px, join: 'round' })
  return arrow.line
}

/**
 * How long after a press on the Map a second one can still make it a double-click (ms): Windows' default of 500, and some for a
 * busy computer, on which the press is handled late.
 */
export const DOUBLE_CLICK_MS = 600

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
 * The DM View's Map: draws the DM View model with pixi, moves the DM's own view (pan, zoom) and hands pointer
 * input to the active Tool (see tools/), which decides what it means.
 */
export class MapView {
  private app = new Application()
  private world = new Container()
  private images = new MapImages()
  private pieces = new MapPieceLayer(this.images, () => this.provideMapPixels())
  private grid = new Graphics()
  private fog!: FogLayer
  /** The outlines of the Areas; see `drawAreaLines`. */
  private areaLines = new Graphics()
  /** The zoom and the part of the Map `areaLines` is drawn for; null: draw it again. */
  private areaLinesFor: { px: number; within: Rect } | null = null
  /** Runs while the DM zooms, until `ZOOMED_MS` after the last step. */
  private zoomTimer: ReturnType<typeof setTimeout> | null = null
  private outlines = new Graphics()
  /** The fill over the outside of each selected Inverse Area, which is what it covers. */
  private inverseHighlights = new Container()
  private highlightRegions = new Map<string, InverseRegion>()
  private markers = new Container()
  private tokens = new TokenLayer()
  private under = new StillLayer(this.tokens.view)
  private ruler = new RulerLayer()
  private pings = new PingLayer()
  private tableViewRectG = new Graphics()
  private tableViewRectLabel = new Text({ text: 'Table View', style: { fill: INK, fontSize: 14, fontFamily: MAP_FONT, fontWeight: '600' } })
  private draft = new Graphics()
  /** Size label next to the cursor while dragging out an Effect Marker or a Rectangle. */
  private dragLabel = new Text({
    text: '',
    style: { fill: 0xffffff, fontSize: 14, fontFamily: MAP_FONT, fontWeight: '600', stroke: { color: 0x000000, width: 3 } },
  })

  /** The frames of the last 30 seconds, for the frame rate graph (F7). */
  readonly frames: Frame[] = []
  private model: DmViewModel | null = null
  /** How far past the Map edge the Backdrop is drawn; grows as the DM pans and zooms out (see grownExtent). */
  private extent: Rect | null = null
  /** The Map Piece images whose pixels the Session asked for and is being sent (see provideMapPixels). */
  private pixelsAskedFor = new Set<string>()
  private fittedMapId: string | null = null
  private selection: Selection = emptySelection
  /** The Stat Block the Place Token tool places. */
  private placing: Placing | null = null
  /** The Note Pin on Map pins. */
  private pinning: string | null = null
  /** What the Place Area tool places. */
  private placingEffect: PlacingEffect | null = null
  /** The Fog brush's radius in feet. */
  private fogBrushFt = FOG_BRUSH_FT.start
  private fogEdgePreview: FogEdge | null = null
  /** The last pointer move over the Map, so Shift pressed or let go without a move still reaches the Tool. */
  private lastInput: ReturnType<MapView['input']> | null = null
  /** What `drawClearings` last gave the Fog. */
  private drawnClearings: DmViewModel['clearings'] | null = null
  private drewDraft = false
  private toolId: Tool = 'select'
  private tool: MapTool
  /** True between a press the active Tool took and its release. */
  private held = false
  private pan: Pan | null = null
  private ready = false
  private destroyed = false
  private resizeObserver: ResizeObserver | null = null
  /** True from fitting the Map until the DM pans or zooms: a resize of the window then fits it again (#383). */
  private fitted = false
  /** The window changed size during a press on a fitted Map, which is fitted again once that press is over. */
  private fitAfterPress = false
  /** A Map just opened: it is fitted again once the panels that come with it are drawn. */
  private fitWithPanels = false
  /** The Token to bring into sight once its Map is open. */
  private toShow: string | null = null
  /** The last press on the Map, in page coordinates: it stays a click until the pointer is dragged. */
  private press = { at: { x: 0, y: 0 }, dragged: false }
  /** Runs while the panels let clicks through; see `awaitSecondClick`. */
  private secondClickTimer: ReturnType<typeof setTimeout> | null = null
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
      pinning: () => this.pinning,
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
    const fonts = mapFontsReady()
    await this.app.init({
      resizeTo: this.host,
      background: '#101216',
      antialias: true,
      preference: 'webgl',
      autoDensity: true,
      resolution: window.devicePixelRatio || 1,
    })
    await fonts
    if (this.destroyed) {
      // Not `destroy(true)`: that also empties the pools all Pixi apps of the page share. In development the view that took this one's
      // place can be drawing by now, and it would crash on them.
      this.app.destroy()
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
    this.resizeObserver = new ResizeObserver(() => this.app.resize())
    this.resizeObserver.observe(this.host)
    this.fog = new FogLayer(this.app.renderer, 'dm')
    this.app.renderer.on('resize', () => this.onResize())
    paceFrames(this.app, this.fog, this.under, this.frames)
    void mapDrawn(this.app, this.pieces).then(api.mapDrawn)
    this.tableViewRectLabel.anchor.set(0, 1)
    // Drawing order (ADR-0010): Map (its Map Pieces, ADR-0017), Tokens, Fog, Effect Markers less the parts of Tokens
    // clear of Fog, so those Tokens show above the markers; then the Ruler, Pings, and the DM's outlines and previews on top.
    const tokensClearOfFog = this.fog.clearOf(this.tokens.shapes, this.markers)
    this.under.content.addChild(this.fog.backdrop, this.pieces.view, this.grid, this.tokens.view, this.fog.view)
    this.world.addChild(this.under.view, this.inverseHighlights, this.markers, tokensClearOfFog, this.ruler.view, this.pings.view, this.areaLines, this.outlines, this.tokens.selectedTurnsLeft, this.tableViewRectG, this.tableViewRectLabel, this.draft, this.dragLabel)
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
    // Once the DM View loses focus (Alt+Tab, another window raised, the window hidden), the release may never
    // arrive, so the drag ends there: a dragged Effect Marker goes back to how players saw it, as with Esc.
    const signal = this.listeners.signal
    window.addEventListener('blur', () => this.pointerLost(), { signal })
    for (const type of ['keydown', 'keyup'] as const) window.addEventListener(type, (e) => e.key === 'Shift' && this.shiftChanged(type === 'keydown'), { signal })
    window.addEventListener('pointermove', (e) => this.secondClickTimer !== null && pastDragThreshold(this.press.at, { x: e.clientX, y: e.clientY }) && this.noSecondClick(), { signal, capture: true })
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && this.pointerLost(), { signal })
    this.app.canvas.addEventListener('lostpointercapture', () => this.pointerLost(), { signal })
    this.app.ticker.add((t) => {
      this.fog.tick(t.deltaMS)
      this.tokens.turnRings(t.deltaMS)
      this.tokens.sharpenAtRest(t.deltaMS)
      if (this.markersUnsettled) this.drawMarkerLayer(true)
      // One more frame after the last Ping ends clears it away.
      if (this.pings.running(Date.now()) || window.__dmPingsDrawn?.length) this.drawPings()
    })
    window.__tokenLayer = this.tokens
    window.__dmMapSettled = () => {
      const { width, height } = this.app.screen
      const sized = Math.abs(width - this.host.clientWidth) < 1 && Math.abs(height - this.host.clientHeight) < 1
      return !this.fitAfterPress && !this.fitWithPanels && sized
    }
    this.ready = true
    this.app.canvas.style.setProperty('cursor', this.tool.cursor)
    this.redraw()
  }

  destroy() {
    this.resizeObserver?.disconnect()
    this.listeners.abort()
    if (this.zoomTimer !== null) clearTimeout(this.zoomTimer)
    this.noSecondClick()
    delete window.__dmMapSettled
    delete window.__changesDrawn
    this.readout.remove()
    this.rulerRemove.remove()
    this.tool.cancel()
    this.destroyed = true
    for (const region of this.highlightRegions.values()) region.destroy()
    this.highlightRegions.clear()
    this.tokens.destroy()
    this.pieces.destroy()
    if (this.ready) this.app.destroy(true, { children: true })
  }

  // ------------------------------------------------------------ inputs from React

  setModel(model: DmViewModel) {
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
   * Hands the Session the pixels of each Map Piece image it asks for, from the image the Map is drawn with, once that is in: once
   * per request, and again when a new Session (another Project opened on the same image) asks afresh.
   */
  private provideMapPixels() {
    if (!this.ready) return
    const needed = new Set(this.model?.mapPixelsNeeded ?? [])
    for (const id of this.pixelsAskedFor) if (!needed.has(id)) this.pixelsAskedFor.delete(id)
    for (const imageId of needed) {
      if (this.pixelsAskedFor.has(imageId) || !this.images.texture(imageId)) continue
      this.pixelsAskedFor.add(imageId)
      // After the next frame, the first with the image in it, which would otherwise wait for this.
      requestAnimationFrame(() => setTimeout(() => void this.providePixelsOf(imageId)))
    }
  }

  private async providePixelsOf(imageId: string) {
    const image: ImageBitmap | undefined = this.images.texture(imageId)?.source.resource
    // Freed meanwhile, as another Map was opened: asked for again once it is back.
    if (!image) return void this.pixelsAskedFor.delete(imageId)
    const pixels = await readMapPixels(image).catch(() => null)
    // Or freed while it was read.
    if (!pixels) return void this.pixelsAskedFor.delete(imageId)
    void api.dispatch({ type: 'provideMapPixels', imageId, pixels })
  }

  /** Switches to a fresh Tool; whatever the old one had in progress is dropped. */
  setTool(tool: Tool) {
    if (tool === this.toolId) return
    this.tool.cancel()
    this.endPress()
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

  /** The Note, image or Story Board Pin on Map pins, by its path; null when none is picked. */
  setPinning(path: string | null) {
    this.pinning = path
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

  /** What the Theme draws on the Map in (#422). */
  setMapColours(colours: MapColours) {
    if (!setMapColours(colours)) return
    this.redraw()
    this.drawPings()
  }

  setSelection(selection: Selection) {
    this.selection = selection
    if (this.toShow !== selection.tokenId) this.toShow = null
    this.redraw()
  }

  /** Esc: drops what is being drawn or dragged. A dragged Effect Marker goes back to how players saw it before. */
  cancelDraft() {
    // A pan goes on.
    if (this.held) this.endPress()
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

  /**
   * The window changed size, the one thing that changes the Map's (ADR-0038): a Map still fitted is fitted again, after a
   * press on it, and a view the DM panned or zoomed to stays where it is. Pixi draws at the new size right after this.
   */
  private onResize() {
    if (this.fitted && this.pressing) this.fitAfterPress = true
    if (this.fitted && !this.pressing) this.fitMap()
    else {
      this.drawOverlays()
      this.viewChanged()
    }
    // What is revealed is drawn at the pixels of the window.
    this.fog.tick(0)
  }

  /** Whether a mouse button is down on the Map. */
  private get pressing(): boolean {
    return this.held || !!this.pan
  }

  /** The press is over, released or given up. */
  private endPress() {
    if (!this.pressing) return
    this.held = false
    this.pan = null
    // Once the browser has sent the rest of the release's events, so they mean what the DM saw.
    if (this.fitAfterPress) setTimeout(() => this.fitAfterPress && !this.pressing && !this.destroyed && this.fitAgain())
  }

  private fitAgain() {
    this.fitAfterPress = false
    if (this.fitted) this.fitMap()
  }

  /**
   * The panels are drawn as the last model left them: a Map that just opened is fitted beside those that opened with it,
   * and the Token asked for is brought into sight. No other panel moves the Map.
   */
  panelsDrawn() {
    if (!this.ready) return
    if (this.fitWithPanels) {
      this.fitWithPanels = false
      if (this.fitted) this.fitMap()
    }
    this.bringIntoSight()
  }

  /** Pans so the DM sees a Token in the free area, at the zoom it has; once its Map is open, when that is another one. */
  showToken(tokenId: string) {
    this.toShow = tokenId
    this.bringIntoSight()
  }

  private bringIntoSight() {
    const token = this.model?.map && this.model.tokens.find((t) => t.id === this.toShow)
    if (!token || !this.ready) return
    this.toShow = null
    const area = freeAreaNow(SIGHT_ROOM)
    const { x, y } = this.toScreen(token.centre)
    const reach = this.bracketsAt(token) * this.zoom + LINE_EDGE_PX
    if (inSight({ x: x - reach, y: y - reach, width: 2 * reach, height: 2 * reach }, area)) return
    this.world.position.x += area.x + area.width / 2 - x
    this.world.position.y += area.y + area.height / 2 - y
    this.fitted = false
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
    this.fitted = false
    this.drawOverlays()
    this.viewChanged()
  }

  /** Shows the whole Map in the middle of the free area. */
  private fitMap() {
    const map = this.model?.map
    if (!map || !this.ready) return
    this.fitted = true
    this.fitAfterPress = false
    const area = freeAreaNow(FIT_ROOM)
    if (area.width <= 0 || area.height <= 0) return
    const zoom = Math.min(area.width / map.width, area.height / map.height) * 0.95
    this.world.scale.set(zoom)
    this.world.position.set(area.x + (area.width - map.width * zoom) / 2 - map.x * zoom, area.y + (area.height - map.height * zoom) / 2 - map.y * zoom)
    this.tokens.zoomed()
    this.drawOverlays()
    this.viewChanged()
  }

  // ------------------------------------------------------------ drawing

  private redraw() {
    if (!this.model) return
    const { map, calibration } = this.model
    // Gaps inside the Map edge that no Map Piece covers show the Backdrop colour (ADR-0017). Also while Pixi still starts, so
    // that the images load meanwhile (#513).
    this.pieces.draw(map, this.model.backdrop.colour)
    if (!this.ready) return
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
        this.fitWithPanels = true
        this.fitMap()
      }
    }
    this.areaLinesFor = null
    this.drawInverseHighlights()
    // Tokens players cannot see (hidden from them, or under Fog) are faded.
    this.tokens.draw(map ? this.model.tokens.map((t) => ({ ...t, faded: !t.visibleToPlayers, selected: t.id === this.selection.tokenId })) : [], 0, {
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
        region.sprite.alpha = 0.18
        this.inverseHighlights.addChild(region.sprite)
        this.highlightRegions.set(id, region)
      }
      region.sprite.tint = mapColour('map-selection')
      region.draw(area.shapes.map((s) => s.points), map, scale)
    }
  }

  /** The DM View's Effect Markers, with the one being moved, resized or newly placed drawn as it would be if released now. */
  private drawMarkerLayer(force = false) {
    if (!this.ready || !this.model) return
    const dragged = this.model.map ? (this.tool.draggedMarker?.() ?? null) : null
    const key = JSON.stringify([this.selection.markerId, dragged])
    if (!force && key === this.drawnMarkersKey) return
    this.drawnMarkersKey = key
    const pps = this.model.calibration.pixelsPerSquare
    setMarkerTextures(this.model.markerTextures)
    this.markersUnsettled = drawMarkers(this.markers, markersAsDragged(this.model.effectMarkers, dragged, pps), pps, { animations: this.animations, selectedId: this.selection.markerId, dm: true })
  }

  /** The part of the Map (and beyond) the DM can see now. */
  private seen(): Rect {
    const { width, height } = this.app.screen
    return { ...this.toMap({ x: 0, y: 0 }), width: width / this.world.scale.x, height: height / this.world.scale.y }
  }

  /** Takes in what the DM can see now and the Table View rectangle, so the Backdrop reaches as far as the eye. */
  private growExtent() {
    const map = this.model?.map
    if (!map) return
    const seen = this.seen()
    const r = this.model!.tableViewRect.mapRect
    const x = Math.min(seen.x, r.x)
    const y = Math.min(seen.y, r.y)
    const want = { x, y, width: Math.max(seen.x + seen.width, r.x + r.width) - x, height: Math.max(seen.y + seen.height, r.y + r.height) - y }
    this.extent = grownExtent(this.extent, map, want)
    this.fog.setExtent(this.extent)
  }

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

  /**
   * The Areas' outlines, a hidden one's with ticks on its hidden side. They are drawn for a wide margin round what the
   * DM sees, and kept while the DM pans within it: many Areas have thousands of ticks (#428). While the DM zooms, each
   * step draws them again, so only for what is seen, and without any ticks when those would be very many (#364).
   */
  private drawAreaLines(px: number) {
    const seen = this.seen()
    const last = this.areaLinesFor
    if (last?.px === px && contains(last.within, seen)) return
    const zooming = this.zoomTimer !== null
    const within = zooming ? seen : { x: seen.x - seen.width / 2, y: seen.y - seen.height / 2, width: seen.width * 2, height: seen.height * 2 }
    this.areaLinesFor = { px, within }

    const g = this.areaLines.clear()
    // The selected Areas' lines are on top.
    const looks = { revealed: [] as (() => void)[], hidden: [] as (() => void)[], selected: [] as (() => void)[] }
    const ticked: { look: 'hidden' | 'selected'; steps: [Point, Point][]; points: Point[]; others?: Point[][] }[] = []
    let count = 0
    for (const area of this.model!.areas) {
      const selected = this.selection.areaIds.includes(area.id)
      const look = selected ? 'selected' : area.revealed ? 'revealed' : 'hidden'
      const outlines = area.shapes.map((s) => s.points).filter((points) => points.length >= 2)
      for (const points of outlines) {
        // Dashed, so the DM can tell the Shapes are what an Inverse Area leaves out; long, so each carries several ticks.
        const dashed = area.inverse ? tickedDashes(points, 36 * px, 10 * px, 12 * px) : null
        const dashes = dashed && segmentsIn(dashed.dashes, within)
        looks[look].push(dashes ? () => segments(g, dashes) : () => g.poly(points.flatMap((p) => [p.x, p.y])))
        if (area.revealed || (zooming && count > MAX_ZOOMING_TICKS)) continue
        const steps = segmentsIn(dashed?.steps ?? edgeSteps(points, 14 * px), within)
        const others = area.inverse ? outlines.filter((o) => o !== points) : undefined
        ticked.push({ look: selected ? 'selected' : 'hidden', steps, points, others })
        count += steps.length
      }
    }
    const ticks = { hidden: [] as [Point, Point][], selected: [] as [Point, Point][] }
    if (!zooming || count <= MAX_ZOOMING_TICKS) {
      for (const { look, steps, points, others } of ticked) ticks[look].push(...ticksFrom(steps, points, 7 * px, 3 * px, others))
    }
    const colours = { revealed: mapColour('map-area-revealed'), hidden: mapColour('map-area-hidden'), selected: mapColour('map-selection') }
    const lines: Line[] = []
    for (const look of ['hidden', 'selected'] as const) {
      if (ticks[look].length) lines.push({ draw: () => segments(g, ticks[look]), color: colours[look], width: 1.5 * px })
    }
    for (const look of ['revealed', 'hidden', 'selected'] as const) {
      if (looks[look].length) lines.push({ draw: () => looks[look].forEach((draw) => draw()), color: colours[look], width: (look === 'selected' ? 3 : 2) * px })
    }
    strokeEdged(g, LINE_EDGE_PX * px, ...lines)
  }

  /** The DM zoomed a step: until they stop, the Areas' lines are drawn just for that step. */
  private zoomStepped() {
    if (this.zoomTimer !== null) clearTimeout(this.zoomTimer)
    this.zoomTimer = setTimeout(() => {
      this.zoomTimer = null
      if (!this.model) return
      this.areaLinesFor = null
      this.drawAreaLines(1 / this.world.scale.x)
    }, ZOOMED_MS)
  }

  /** Lines whose width stays constant on screen, so they are redrawn when zooming. */
  private drawOverlays() {
    if (!this.ready || !this.model) return
    this.growExtent()
    this.drawClearings()
    const px = 1 / this.world.scale.x
    const { tableViewRect } = this.model
    this.drawAreaLines(px)
    const g = this.outlines.clear()
    // Without a Map there is nothing for it to lie on.
    this.tableViewRectG.visible = this.tableViewRectLabel.visible = !!this.model.map

    // The selected Map Piece, while a tool that acts on Map Pieces is active (ADR-0017).
    const piece = this.toolId === 'pieces' || this.toolId === 'calibrate' ? this.model.map?.pieces.find((p) => p.id === this.selection.mapPieceId) : undefined
    if (piece) strokeEdged(g, LINE_EDGE_PX * px, { draw: () => g.rect(piece.bounds.x, piece.bounds.y, piece.bounds.width, piece.bounds.height), color: mapColour('map-selection'), width: 3 * px })

    const token = this.selection.tokenId ? this.model.tokens.find((t) => t.id === this.selection.tokenId) : undefined
    if (token) {
      // Four corner brackets round all its rings, whose own colours stay in sight.
      const { x, y } = token.centre
      const at = this.bracketsAt(token)
      const arm = Math.min(at * 0.6, Math.max(8 * px, at * 0.35))
      const corners = () => {
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) g.moveTo(x + sx * (at - arm), y + sy * at).lineTo(x + sx * at, y + sy * at).lineTo(x + sx * at, y + sy * (at - arm))
      }
      strokeEdged(g, LINE_EDGE_PX * px, { draw: corners, color: mapColour('map-selection'), width: 3 * px, cap: 'round', join: 'round' })
    }

    // Each unsent Path (ADR-0026): a dashed line with a dot at each waypoint, and an arrowhead where the Token will stop.
    for (const t of this.model.tokens) {
      if (!t.path) continue
      const colour = mapColour('map-path')
      const line = drawPath(g, t.path, { colour, width: 3 * px, edge: 1.5 * px, short: t.diameterPx / 2 + 4 * px, px })
      for (const p of line.slice(1, -1)) g.circle(p.x, p.y, 4 * px).fill(colour).stroke({ color: INK, width: 1.5 * px, alignment: 0 })
    }

    // The Table View rectangle, with the edge that is the top of the glass drawn thicker and heavy corners, as a camera
    // frame has, so it is not taken for an Area; in another colour when not at Table Scale.
    const r = tableViewRect.mapRect
    const zoomed = !isTableScale(tableViewRect.zoom)
    const colour = mapColour(zoomed ? 'map-table-view-zoomed' : 'map-table-view')
    const frame = this.tableViewRectG.clear()
    const top: [number, number, number, number] = {
      0: [r.x, r.y, r.x + r.width, r.y],
      90: [r.x, r.y + r.height, r.x, r.y],
      180: [r.x + r.width, r.y + r.height, r.x, r.y + r.height],
      270: [r.x + r.width, r.y, r.x + r.width, r.y + r.height],
    }[tableViewRect.rotation] as [number, number, number, number]
    const arm = Math.min(28 * px, r.width / 4, r.height / 4)
    const heavy = () => {
      frame.moveTo(top[0], top[1]).lineTo(top[2], top[3])
      for (const [x, dx] of [[r.x, arm], [r.x + r.width, -arm]]) for (const [y, dy] of [[r.y, arm], [r.y + r.height, -arm]]) frame.moveTo(x + dx, y).lineTo(x, y).lineTo(x, y + dy)
    }
    strokeEdged(
      frame,
      1.5 * px,
      { draw: () => frame.rect(r.x, r.y, r.width, r.height), color: colour, width: 2 * px },
      { draw: heavy, color: colour, width: 6 * px, cap: 'round', join: 'round' },
    )
    // Its text, in a tab on the frame.
    this.tableViewRectLabel.scale.set(px)
    this.tableViewRectLabel.position.set(r.x + 8 * px, r.y - 6 * px)
    this.tableViewRectLabel.text = zoomed
      ? `Table View · ${zoomLabel(tableViewRect.zoom)}, not Table Scale · top of glass = thick edge`
      : `Table View · top of glass = thick edge`
    frame.roundRect(r.x - 3 * px, r.y - 27 * px, this.tableViewRectLabel.width + 22 * px, 24 * px, 4 * px).fill(colour).stroke({ color: INK, width: 1.5 * px })

    this.drawRuler()
    this.drawPreview(px)
    this.drawReadout()
  }

  /** How far from a Token's centre each side of its selection brackets is: outside all its rings, in Map px. */
  private bracketsAt(token: DmViewModel['tokens'][number]): number {
    return ringsReach(token.diameterPx / 2, token.marks) + 5 / this.world.scale.x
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
   * speeds, and how far it moves. It stands clear of the Token's brackets and Condition Icons, where the window has room.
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
    const above = Math.max(this.bracketsAt(token), this.tokens.iconsReachUp(token.id))
    const top = this.world.toGlobal({ x: token.centre.x, y: token.centre.y - above })
    this.readout.style.left = `${top.x}px`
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
    // Lowered rather than hidden under the Map tabs, but not for a Token that is itself out of sight.
    const { y: clear } = freeAreaNow()
    const lowest = this.world.toGlobal(token.centre).y > clear ? clear + this.readout.offsetHeight + 4 : -Infinity
    this.readout.style.top = `${Math.max(top.y - 8, lowest)}px`
  }

  /** What the active Tool previews, drawn at a constant size on screen. */
  private drawPreview(px: number) {
    const d = this.draft.clear()
    const preview = this.model?.map ? this.tool.preview() : null
    this.dragLabel.visible = !!preview?.label
    if (!preview) return
    const toolColour = mapColour('map-selection')
    const colour = preview.fogBack ? FOG_BACK_COLOUR : toolColour
    for (const line of preview.lines) {
      const [first, ...rest] = line.points
      if (!first) continue
      if (line.path) {
        // Its tip is on the end itself: the Token is not there yet. It stays off the Token's label.
        drawPath(d, line.points, { colour, width: 2 * px, edge: LINE_EDGE_PX * px, short: 0, clear: line.path.clear, px })
        continue
      }
      const draw = (over: boolean) => {
        if (line.radius !== undefined) circle(d, first.x, first.y, line.radius, over)
        else if (line.closed) d.poly(line.points.flatMap((p) => [p.x, p.y]))
        else {
          d.moveTo(first.x, first.y)
          for (const p of rest) d.lineTo(p.x, p.y)
        }
      }
      strokeEdged(d, LINE_EDGE_PX * px, { draw, color: colour, width: 2 * px })
    }
    for (const { at, radius, style } of preview.dots) {
      d.circle(at.x, at.y, radius * px)
      if (style === 'ring') d.stroke({ color: toolColour, width: 1.5 * px })
      else if (style === 'faint') d.fill({ color: toolColour, alpha: 0.65 })
      else d.fill(toolColour)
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
    this.press = { at: { x: e.clientX, y: e.clientY }, dragged: false }
    if (e.button === 0) this.awaitSecondClick()
    if (e.button === 0 && this.tool.press(input)) this.held = true
    else this.pan = { startScreen: input.screen, startPos: { x: this.world.position.x, y: this.world.position.y }, click: e.button === 0 ? 'primary' : e.button === 2 ? 'secondary' : null, shift: e.shiftKey, alt: e.altKey, mapPoint: input.map }
    this.drawMarkerLayer()
    this.drawOverlays()
  }

  private onPointerMove(e: FederatedPointerEvent) {
    if (!this.model?.map) return
    const input = this.input(e)
    this.lastInput = input
    if (this.pressing && pastDragThreshold(this.press.at, { x: e.clientX, y: e.clientY })) this.press.dragged = true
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
        this.fitted = false
        this.viewChanged()
      }
    }
    this.tool.move(input)
    this.drawMarkerLayer()
    this.drawOverlays()
  }

  private onPointerUp(e: FederatedPointerEvent) {
    const { held, pan } = this
    this.endPress()
    if (!this.model?.map) return
    const input = this.input(e)
    if (pan?.click === 'primary') this.tool.click?.({ ...input, map: pan.mapPoint, shift: pan.shift || e.shiftKey, alt: pan.alt || e.altKey })
    else if (pan?.click === 'secondary') {
      if (!this.takeBack()) this.tool.contextMenu?.({ ...input, map: pan.mapPoint, screen: pan.startScreen })
    }
    else if (held) this.tool.release(input)
    this.drawOverlays()
  }

  /**
   * The first click of a double-click can open or move a panel under the pointer: an Area's details, or a Token's. The second one is
   * for the Map all the same, so for as long as it can come, and the pointer stays in its place, the panels let clicks through.
   */
  private awaitSecondClick() {
    this.noSecondClick()
    this.host.classList.add('awaits-second-click')
    this.secondClickTimer = setTimeout(() => this.noSecondClick(), DOUBLE_CLICK_MS)
  }

  private noSecondClick() {
    if (this.secondClickTimer !== null) clearTimeout(this.secondClickTimer)
    this.secondClickTimer = null
    this.host.classList.remove('awaits-second-click')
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
    const { held } = this
    this.endPress()
    if (!held) return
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

  /** The wheel zooms the DM's own view, unless the active Tool uses it (the Table View rectangle's Table Zoom). */
  private onWheel(e: WheelEvent) {
    e.preventDefault()
    const rect = this.app.canvas.getBoundingClientRect()
    const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top }
    const before = this.world.toLocal(screen)
    if (this.model?.map && this.tool.wheel?.(before, { x: e.deltaX, y: e.deltaY }, e.shiftKey)) return
    const zoom = Math.min(8, Math.max(0.02, this.world.scale.x * Math.exp(-e.deltaY * 0.0015)))
    if (zoom !== this.world.scale.x) this.fitted = false
    this.world.scale.set(zoom)
    this.world.position.set(screen.x - before.x * zoom, screen.y - before.y * zoom)
    this.tokens.zoomed()
    this.zoomStepped()
    this.drawOverlays()
    this.viewChanged()
  }
}
