import { effectMarkerView, isMarkerChange } from '../../../../core/effectMarkers'
import { FEET_PER_SQUARE, snapToGrid } from '../../../../core/grid'
import type { EffectKind, EffectMarkerView, InProgressEffectMarker, Point } from '../../../../core/types'
import { draggedMarkerView, dragMarkerHandle, markerDragLabel, markerFromDrag, markerHandles, type MarkerHandle } from './dragSizing'
import { LiveMarkerDrag } from './liveMarkerDrag'
import { samePoint, type PointerInput, type Preview, type ToolContext } from './context'

/** How far the pointer moves (screen pixels) before a press counts as a drag rather than a click. */
export const DRAG_THRESHOLD_PX = 4
/** The size a click (no drag) with an Effect Marker Tool places. */
export const DEFAULT_SIZE_FT: Record<EffectKind, number> = { sphere: 20, cone: 15, line: 30, cube: 10 }
/** How wide a new Line is, in feet: one Square. Only Lines use it; other kinds ignore their width. */
export const DEFAULT_LINE_WIDTH_FT = FEET_PER_SQUARE

/**
 * Gestures that drag an Effect Marker. Each is turned into the in-progress Effect Marker by `inProgress`, which
 * players see live and which is committed on release; a new kind of drag only needs a case there.
 */
type Gesture =
  /** Moving an existing Effect Marker; `origin` is already snapped to the Grid, unless Shift is held (`offGrid`). */
  | { kind: 'move'; markerId: string; startMap: Point; startScreen: Point; dragged: boolean; startOrigin: Point; moved: Point; origin: Point; offGrid: boolean }
  /** Dragging out a new Effect Marker from its Origin (snapped to a Grid corner, or with Shift where pressed). */
  | { kind: 'create'; markerKind: EffectKind; origin: Point; offGrid: boolean; startScreen: Point; isClick: boolean; cursor: Point; shift: boolean }
  /** Dragging one of the selected Effect Marker's handles; its Origin stays put. */
  | { kind: 'handle'; markerId: string; handle: MarkerHandle; cursor: Point; shift: boolean }

/** The flag that keeps an Origin placed with Shift off the Grid; left out otherwise, so commands stay as they were. */
const offGrid = (on: boolean) => (on ? { offGrid: true } : {})

/** The DM Screen's Effect Markers with an in-progress change to one of them applied. */
export function markersAsDragged(markers: EffectMarkerView[], dragged: InProgressEffectMarker | null, pixelsPerSquare: number): EffectMarkerView[] {
  if (!dragged || !isMarkerChange(dragged)) return markers
  return markers.map((m) => (m.id === dragged.markerId ? draggedMarkerView(m, dragged.changes, pixelsPerSquare) : m))
}

/**
 * Every Effect Marker drag on the DM Screen, shared by the Select and Effect Marker Tools: moving one, dragging one
 * out, and dragging the selected one's handles. Players watch it live (ADR 0008); releasing commits it as one
 * command, one undo step; cancelling puts it back as players saw it.
 */
export class MarkerDrag {
  private gesture: Gesture | null = null
  private readonly live: LiveMarkerDrag

  constructor(private readonly ctx: ToolContext) {
    this.live = new LiveMarkerDrag(ctx.dispatch, (message) => ctx.callbacks.onError(message))
  }

  get active(): boolean {
    return this.gesture !== null
  }

  /** Starts dragging the selected Effect Marker's handle under the pointer, if there is one. */
  pressHandle(input: PointerInput): boolean {
    const radius = 10 * this.ctx.screenPx()
    const hit = this.handles().find(({ at }) => Math.hypot(at.x - input.map.x, at.y - input.map.y) <= radius)
    const markerId = this.ctx.selection().markerId
    if (!hit || !markerId) return false
    this.gesture = { kind: 'handle', markerId, handle: hit.handle, cursor: input.map, shift: input.shift }
    return true
  }

  /** Starts moving an existing Effect Marker. */
  pressMarker(markerId: string, input: PointerInput) {
    const origin = this.ctx.model().effectMarkers.find((m) => m.id === markerId)!.origin
    this.gesture = { kind: 'move', markerId, startMap: input.map, startScreen: input.screen, dragged: false, startOrigin: origin, moved: origin, origin, offGrid: false }
  }

  /** Starts dragging out a new Effect Marker from the Grid corner nearest the pointer, or with Shift from the pointer. */
  pressCreate(markerKind: EffectKind, input: PointerInput) {
    const origin = input.shift ? input.map : snapToGrid(input.map, this.ctx.model().calibration)
    this.gesture = { kind: 'create', markerKind, origin, offGrid: input.shift, startScreen: input.screen, isClick: true, cursor: input.map, shift: input.shift }
  }

  move(input: PointerInput) {
    const g = this.gesture
    if (!g) return
    const p = input.map
    if (g.kind === 'move') {
      // A press that has not moved is a click to select: it leaves an Origin off the Grid where it is.
      if (Math.hypot(input.screen.x - g.startScreen.x, input.screen.y - g.startScreen.y) > DRAG_THRESHOLD_PX) g.dragged = true
      if (!g.dragged) return
      g.moved = { x: g.startOrigin.x + p.x - g.startMap.x, y: g.startOrigin.y + p.y - g.startMap.y }
      // Letting go of Shift mid-drag snaps it again.
      this.placeMoved(g, input.shift)
    } else {
      if (g.kind === 'create' && Math.hypot(input.screen.x - g.startScreen.x, input.screen.y - g.startScreen.y) > DRAG_THRESHOLD_PX) g.isClick = false
      g.cursor = p
      g.shift = input.shift
    }
    this.live.show(this.inProgress(), this.ctx.model().effectMarkers)
  }

  /** A click with an Effect Marker Tool places the kind's default size; a drag commits what players were watching. */
  release(input: PointerInput) {
    const g = this.gesture
    if (!g) return
    // What Shift says at release wins, even without a move since it changed.
    if (g.kind === 'move' && g.dragged) this.placeMoved(g, input.shift)
    const placed =
      g.kind === 'create' && g.isClick
        ? { marker: { kind: g.markerKind, origin: g.origin, ...offGrid(g.offGrid), sizeFt: DEFAULT_SIZE_FT[g.markerKind], rotation: 0, widthFt: DEFAULT_LINE_WIDTH_FT } }
        : this.inProgress(input.shift)
    this.gesture = null
    if (!placed) return this.live.cancel()
    void this.live.commit(placed).then((id) => {
      if (id && g.kind === 'create') this.ctx.callbacks.onMarkerPlaced(id)
      // Until now the DM Screen kept drawing the dragged marker; draw the model's (the same one, or the old one if
      // the commit was refused).
      this.ctx.refresh()
    })
  }

  /** Shift keeps a moved Origin Off-Grid; without it, it snaps. */
  private placeMoved(g: Extract<Gesture, { kind: 'move' }>, shift: boolean) {
    g.offGrid = shift
    g.origin = shift ? g.moved : snapToGrid(g.moved, this.ctx.model().calibration)
  }

  /** Drops the drag; a dragged Effect Marker goes back to how players saw it before. */
  cancel() {
    this.gesture = null
    this.live.cancel()
  }

  /** A committed change mid-drag (such as Undo) can drop the in-progress Effect Marker players see; show it again. */
  modelChanged() {
    this.live.resync()
    if (this.gesture) this.live.show(this.inProgress(), this.ctx.model().effectMarkers)
  }

  /**
   * The Effect Marker the drag would commit if released now, or null if releasing would change nothing. A click with
   * an Effect Marker Tool (no drag yet) shows players nothing; it places the kind's default size on release.
   */
  inProgress(shift = false): InProgressEffectMarker | null {
    const g = this.gesture
    if (!g) return null
    const { pixelsPerSquare } = this.ctx.model().calibration
    switch (g.kind) {
      case 'move':
        return samePoint(g.origin, g.startOrigin) ? null : { markerId: g.markerId, changes: { origin: g.origin, ...offGrid(g.offGrid) } }
      case 'create':
        if (g.isClick) return null
        return { marker: { kind: g.markerKind, origin: g.origin, ...offGrid(g.offGrid), ...markerFromDrag(g.markerKind, g.origin, g.cursor, pixelsPerSquare, g.shift || shift), widthFt: DEFAULT_LINE_WIDTH_FT } }
      case 'handle': {
        const dragged = this.draggedByHandle(g, shift)
        return dragged && { markerId: g.markerId, changes: dragged.changes }
      }
    }
  }

  /** Adds the drag's preview: a marker being dragged out, the size label, and the selected marker's handles. */
  addPreview(preview: Preview) {
    const g = this.gesture
    const dragged = g?.kind === 'create' ? this.inProgress() : null
    if (g?.kind === 'create' && dragged && !isMarkerChange(dragged)) {
      const { kind, origin, sizeFt, rotation = 0, widthFt = DEFAULT_LINE_WIDTH_FT } = dragged.marker
      // Only its shape matters: the preview is drawn in the Tool colour.
      const view = effectMarkerView(
        { id: '', kind, origin, sizeFt, widthFt, rotation, colour: '', label: '', hiddenFromPlayers: false },
        this.ctx.model().calibration.pixelsPerSquare,
      )
      preview.lines.push(
        kind === 'sphere' ? { points: [origin], closed: true, fill: true, radius: view.radiusPx } : { points: view.outline, closed: true, fill: true },
      )
      preview.dots.push({ at: origin, radius: 4, style: 'solid' })
      preview.label = { text: markerDragLabel(kind, { sizeFt, rotation }), at: g.cursor }
    }
    if (g?.kind === 'handle') {
      const byHandle = this.draggedByHandle(g)
      if (byHandle) preview.label = { text: byHandle.label, at: g.cursor }
    }
    for (const { at } of this.handles()) preview.dots.push({ at, radius: 6, style: 'handle' })
  }

  /** The selected Effect Marker's handles, following it while it is dragged. */
  private handles(): { handle: MarkerHandle; at: Point }[] {
    const id = this.ctx.selection().markerId
    if (!id) return []
    const { effectMarkers, calibration } = this.ctx.model()
    const marker = markersAsDragged(effectMarkers, this.inProgress(), calibration.pixelsPerSquare).find((m) => m.id === id)
    return marker ? markerHandles(marker, calibration.pixelsPerSquare) : []
  }

  /**
   * What a handle drag changes and the size label to show, or null if releasing now would change nothing (such as a
   * drag back to where the handle started) or the marker has gone, as after an Undo mid-drag.
   */
  private draggedByHandle(g: Extract<Gesture, { kind: 'handle' }>, shift = false) {
    const marker = this.ctx.model().effectMarkers.find((m) => m.id === g.markerId)
    if (!marker) return null
    const dragged = dragMarkerHandle(marker, g.handle, g.cursor, this.ctx.model().calibration.pixelsPerSquare, g.shift || shift)
    const unchanged = Object.entries(dragged.changes).every(([k, v]) => marker[k as keyof typeof dragged.changes] === v)
    return unchanged ? null : dragged
  }
}
