import { Application, Container, FederatedPointerEvent, Graphics, Sprite, Text, type Texture } from 'pixi.js'
import type { DmScreenModel, EffectKind, Point, ShapeInput } from '../../../core/types'
import type { MapImage } from '../../../shared/api'
import { api } from '../api'
import { FogLayer } from '../render/fog'
import { markerContains, pointInPolygon, snapToGrid } from '../render/geometry'
import { drawGrid } from '../render/grid'
import { loadMapTexture } from '../render/mapImage'
import { drawMarkers } from '../render/markers'
import { effectOutline, FEET_PER_SQUARE } from '../../../core/effectMarkers'
import { markerDragLabel, markerFromDrag, rectangleDragLabel } from './dragSizing'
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
const DEFAULT_SIZE_FT: Record<EffectKind, number> = { sphere: 20, cone: 15, line: 30, cube: 10 }

type Gesture =
  | { kind: 'pan'; startScreen: Point; startPos: Point; isClick: boolean; shift: boolean; mapPoint: Point }
  | { kind: 'viewport'; startMap: Point; startTopLeft: Point; lastSquare: string }
  | { kind: 'marker'; markerId: string; startMap: Point; startOrigin: Point; lastOrigin: string; origin: Point }
  /** Dragging out a new Effect Marker from its Origin (snapped to a Grid corner). */
  | { kind: 'create'; markerKind: EffectKind; origin: Point; startScreen: Point; isClick: boolean; cursor: Point; shift: boolean }
  | { kind: 'rectangle'; from: Point; to: Point }
  | { kind: 'corner'; areaId: string; shapeId: string; cornerIndex: number; to: Point }

export class MapView {
  private app = new Application()
  private world = new Container()
  private mapSprite = new Sprite()
  private grid = new Graphics()
  private fog!: FogLayer
  private outlines = new Graphics()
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

  constructor(
    private readonly host: HTMLElement,
    private readonly callbacks: MapViewCallbacks,
  ) {}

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
    this.world.addChild(this.mapSprite, this.grid, this.fog.view, this.outlines, this.markers, this.viewportG, this.viewportLabel, this.draft, this.dragLabel)
    this.app.stage.addChild(this.world)
    this.app.stage.eventMode = 'static'
    this.app.stage.hitArea = this.app.screen
    this.app.stage.on('pointerdown', (e) => this.onPointerDown(e))
    this.app.stage.on('globalpointermove', (e) => this.onPointerMove(e))
    this.app.stage.on('pointerup', (e) => this.onPointerUp(e))
    this.app.stage.on('pointerupoutside', (e) => this.onPointerUp(e))
    this.app.canvas.addEventListener('wheel', (e) => this.onWheel(e), { passive: false })
    this.app.canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    this.app.canvas.addEventListener('dblclick', (e) => this.onDoubleClick(e))
    this.app.ticker.add((t) => this.fog.tick(t.deltaMS))
    this.ready = true
    this.setTool(this.tool, this.markerKind)
    this.redraw()
  }

  destroy() {
    this.destroyed = true
    if (this.ready) this.app.destroy(true, { children: true })
  }

  // ------------------------------------------------------------ inputs from React

  setModel(model: DmScreenModel) {
    this.model = model
    this.redraw()
  }

  async setMapImage(image: MapImage) {
    const next = await loadMapTexture(image)
    this.texture?.destroy(true)
    this.texture = next
    this.imageId = image.imageId
    this.mapSprite.texture = next
    this.redraw()
  }

  /** `markerKind` is the Effect Marker kind the marker tool places; other tools keep the last one. */
  setTool(tool: Tool, markerKind = this.markerKind) {
    if (tool !== this.tool) {
      this.polygonDraft = []
      this.calibrationPoints = []
      this.gesture = null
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

  cancelDraft() {
    this.polygonDraft = []
    this.calibrationPoints = []
    if (this.gesture?.kind === 'rectangle' || this.gesture?.kind === 'create') this.gesture = null
    this.drawOverlays()
  }

  finishPolygon() {
    if (this.tool !== 'polygon' || this.polygonDraft.length < 3) return
    const points = this.polygonDraft
    this.polygonDraft = []
    this.callbacks.onShapeDrawn({ kind: 'polygon', points })
    this.drawOverlays()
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
      }
      this.fog.update(this.model.areas.map((a) => ({ id: a.id, fogged: !a.revealed, polygons: a.shapes.map((s) => s.points) })))
      this.grid.visible = this.model.gridOverlay.dm || this.tool === 'calibrate'
      drawGrid(this.grid, calibration, map.width, map.height, 0xffffff, 0.3)
      if (this.fittedImageId !== map.imageId) {
        this.fittedImageId = map.imageId
        this.fitMap()
      }
    }
    drawMarkers(this.markers, this.model.effectMarkers, calibration.pixelsPerSquare, { selectedId: this.selection.markerId, dm: true })
    this.drawOverlays()
  }

  /** Lines whose width stays constant on screen, so they are redrawn when zooming. */
  private drawOverlays() {
    if (!this.ready || !this.model) return
    const px = 1 / this.world.scale.x
    const { areas, viewport, calibration } = this.model

    this.outlines.clear()
    for (const area of areas) {
      const selected = this.selection.areaIds.includes(area.id)
      for (const shape of area.shapes) {
        if (shape.points.length < 2) continue
        this.outlines.poly(shape.points.flatMap((p) => [p.x, p.y]))
        this.outlines.stroke({ color: selected ? 0xffd34d : area.revealed ? 0x55d68a : 0xe0605a, width: (selected ? 3 : 1.5) * px })
      }
    }
    if (this.tool === 'corners') {
      for (const area of areas.filter((a) => this.selection.areaIds.includes(a.id))) {
        for (const shape of area.shapes) {
          for (const p of shape.points) this.outlines.circle(p.x, p.y, 6 * px).fill(0xffd34d).stroke({ color: 0x000000, width: 1.5 * px })
        }
      }
    }

    // The Player Viewport, with the edge that is the top of the glass drawn thicker.
    const r = viewport.mapRect
    this.viewportG.clear()
    this.viewportG.rect(r.x, r.y, r.width, r.height).stroke({ color: 0x5ee0ff, width: 2 * px })
    const top: [number, number, number, number] = {
      0: [r.x, r.y, r.x + r.width, r.y],
      90: [r.x, r.y + r.height, r.x, r.y],
      180: [r.x + r.width, r.y + r.height, r.x, r.y + r.height],
      270: [r.x + r.width, r.y, r.x + r.width, r.y + r.height],
    }[viewport.rotation] as [number, number, number, number]
    this.viewportG.moveTo(top[0], top[1]).lineTo(top[2], top[3]).stroke({ color: 0x5ee0ff, width: 6 * px })
    this.viewportLabel.scale.set(px)
    this.viewportLabel.position.set(r.x + 4 * px, r.y - 6 * px)
    this.viewportLabel.text = `Player Viewport · top of glass = thick edge`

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
    if (this.gesture?.kind === 'create' && !this.gesture.isClick) {
      const { markerKind, origin, cursor, shift } = this.gesture
      const pps = calibration.pixelsPerSquare
      const dragged = markerFromDrag(markerKind, origin, cursor, pps, shift)
      const sizePx = (dragged.sizeFt / FEET_PER_SQUARE) * pps
      if (markerKind === 'sphere') d.circle(origin.x, origin.y, sizePx)
      else d.poly(effectOutline(markerKind, origin, sizePx, pps, dragged.rotation).flatMap((p) => [p.x, p.y]))
      d.fill({ color: 0xffd34d, alpha: 0.2 }).stroke({ color: 0xffd34d, width: 2 * px })
      d.circle(origin.x, origin.y, 4 * px).fill(0xffd34d)
      label = { text: markerDragLabel(markerKind, dragged), at: cursor }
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
    if (this.gesture?.kind === 'marker' && this.gesture.lastOrigin !== `${this.gesture.startOrigin.x},${this.gesture.startOrigin.y}`) {
      const { startOrigin: from, origin: to } = this.gesture
      d.moveTo(from.x, from.y).lineTo(to.x, to.y).stroke({ color: 0xffffff, width: 1.5 * px, alpha: 0.7 })
      d.circle(to.x, to.y, 9 * px).stroke({ color: 0xffffff, width: 2 * px })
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
        const marker = this.markerAt(p)
        if (marker) {
          this.callbacks.onMarkerSelect(marker)
          const origin = this.model.effectMarkers.find((m) => m.id === marker)!.origin
          this.gesture = { kind: 'marker', markerId: marker, startMap: p, startOrigin: origin, lastOrigin: `${origin.x},${origin.y}`, origin }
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
      const key = `${Math.round(topLeft.x / pps)},${Math.round(topLeft.y / pps)}`
      if (key !== g.lastSquare) {
        g.lastSquare = key
        this.dispatch({ type: 'movePlayerViewport', topLeft })
      }
    } else if (g?.kind === 'marker') {
      const origin = snapToGrid({ x: g.startOrigin.x + p.x - g.startMap.x, y: g.startOrigin.y + p.y - g.startMap.y }, this.model.calibration)
      const key = `${origin.x},${origin.y}`
      // Preview only; the move is committed once on release so a drag is one undo step.
      g.lastOrigin = key
      g.origin = origin
    } else if (g?.kind === 'create') {
      if (Math.hypot(e.global.x - g.startScreen.x, e.global.y - g.startScreen.y) > DRAG_THRESHOLD_PX) g.isClick = false
      g.cursor = p
      g.shift = e.shiftKey
    } else if (g?.kind === 'rectangle' || g?.kind === 'corner') {
      g.to = p
    }
    this.drawOverlays()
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
    } else if (g.kind === 'marker') {
      if (g.origin.x !== g.startOrigin.x || g.origin.y !== g.startOrigin.y) {
        this.dispatch({ type: 'updateEffectMarker', markerId: g.markerId, changes: { origin: g.origin } })
      }
    } else if (g.kind === 'create') {
      // A click places the kind's default size; a drag sets size and rotation. Either way one command, one undo step.
      const { markerKind: kind, origin } = g
      const sized = g.isClick
        ? { sizeFt: DEFAULT_SIZE_FT[kind], rotation: 0 }
        : markerFromDrag(kind, origin, g.cursor, this.model.calibration.pixelsPerSquare, g.shift || e.shiftKey)
      this.dispatch({ type: 'addEffectMarker', marker: { kind, origin, ...sized, widthFt: 5 } }).then((id) => {
        if (id) this.callbacks.onMarkerPlaced(id)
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
    const zoom = Math.min(8, Math.max(0.02, this.world.scale.x * Math.exp(-e.deltaY * 0.0015)))
    this.world.scale.set(zoom)
    this.world.position.set(screen.x - before.x * zoom, screen.y - before.y * zoom)
    this.drawOverlays()
  }

  // ------------------------------------------------------------ hit testing

  /** The topmost Area under a point; selected Areas win so they stay easy to toggle. */
  private areaAt(p: Point): string | null {
    const areas = [...(this.model?.areas ?? [])].reverse()
    const hits = areas.filter((a) => a.shapes.some((s) => pointInPolygon(p, s.points)))
    return (hits.find((a) => this.selection.areaIds.includes(a.id)) ?? hits[0])?.id ?? null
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
