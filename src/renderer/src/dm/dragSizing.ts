import { effectOutline, FEET_PER_SQUARE, normaliseRotation } from '../../../core/effectMarkers'
import type { Calibration, EffectKind, EffectMarkerChanges, EffectMarkerView, Point } from '../../../core/types'
import { snapToGrid } from '../render/geometry'

const ROTATION_STEP_DEG = 15

export interface DraggedMarker {
  /** Sphere radius, cone length, line length or cube side, in feet. */
  sizeFt: number
  /** Degrees clockwise from pointing right, 0 to 360. */
  rotation: number
}

/** The size and rotation of an Effect Marker dragged out from its Origin to `cursor`, both in Map pixels. */
export function markerFromDrag(kind: EffectKind, origin: Point, cursor: Point, pixelsPerSquare: number, freeRotation: boolean): DraggedMarker {
  const dx = cursor.x - origin.x
  const dy = cursor.y - origin.y
  const squares = Math.hypot(dx, dy) / pixelsPerSquare
  const deg = (Math.atan2(dy, dx) * 180) / Math.PI
  const step = freeRotation ? 1 : ROTATION_STEP_DEG
  return {
    sizeFt: Math.max(1, Math.round(squares)) * FEET_PER_SQUARE,
    // A sphere has no direction. `|| 0` turns -0 into 0.
    rotation: kind === 'sphere' ? 0 : normaliseRotation(Math.round(deg / step) * step) || 0,
  }
}

/** The label shown near the cursor while dragging out an Effect Marker, e.g. "20 ft · 4 sq · 45°". */
export function markerDragLabel(kind: EffectKind, marker: DraggedMarker): string {
  const size = `${marker.sizeFt} ft · ${marker.sizeFt / FEET_PER_SQUARE} sq`
  return kind === 'sphere' ? size : `${size} · ${marker.rotation}°`
}

/** What a handle needs to know about the Effect Marker it belongs to. */
export type HandledMarker = Pick<EffectMarkerView, 'kind' | 'origin' | 'sizeFt' | 'rotation' | 'widthFt'>

/**
 * The handles a selected Effect Marker shows on the DM Screen. `size` sits at the far end (a cone's base, a line's
 * end, a cube's far face; a sphere's edge) and sets size and direction from the fixed Origin. `width`, on a Line
 * only, sits at the middle of one long side and sets how wide it is, about its centre line.
 */
export type MarkerHandle = 'size' | 'width'

/** Where each handle of an Effect Marker is, in Map pixels. A sphere's edge handle sits to the right of its Origin. */
export function markerHandles(marker: HandledMarker, pixelsPerSquare: number): { handle: MarkerHandle; at: Point }[] {
  const pxPerFoot = pixelsPerSquare / FEET_PER_SQUARE
  const sizePx = marker.sizeFt * pxPerFoot
  const rad = marker.kind === 'sphere' ? 0 : (marker.rotation * Math.PI) / 180
  const d = { x: Math.cos(rad), y: Math.sin(rad) }
  const handles: { handle: MarkerHandle; at: Point }[] = [
    { handle: 'size', at: { x: marker.origin.x + d.x * sizePx, y: marker.origin.y + d.y * sizePx } },
  ]
  if (marker.kind === 'line') {
    // Half way along, half the width out on the side the outline's normal points to (below the Line at 0°).
    const along = sizePx / 2
    const across = (marker.widthFt * pxPerFoot) / 2
    handles.push({ handle: 'width', at: { x: marker.origin.x + d.x * along - d.y * across, y: marker.origin.y + d.y * along + d.x * across } })
  }
  return handles
}

/**
 * A Line's width from its width handle dragged to `cursor` (Map pixels): twice the cursor's distance from the
 * centre line, either side, in 5 ft steps and at least 5 ft. How far along the Line the cursor is does not matter.
 */
function lineWidthFromDrag(marker: HandledMarker, cursor: Point, pixelsPerSquare: number): number {
  const rad = (marker.rotation * Math.PI) / 180
  const across = -(cursor.x - marker.origin.x) * Math.sin(rad) + (cursor.y - marker.origin.y) * Math.cos(rad)
  return Math.max(1, Math.round((2 * Math.abs(across)) / pixelsPerSquare)) * FEET_PER_SQUARE
}

/**
 * The changes from dragging one of an Effect Marker's handles to `cursor` (Map pixels), and the size label to show.
 * Dragging the size handle is dragging the marker out again from its Origin, with the same snapping; a sphere has
 * no direction, so only its radius changes. Dragging a Line's width handle changes only its width.
 */
export function dragMarkerHandle(
  marker: HandledMarker,
  handle: MarkerHandle,
  cursor: Point,
  pixelsPerSquare: number,
  freeRotation: boolean,
): { changes: Pick<EffectMarkerChanges, 'sizeFt' | 'rotation' | 'widthFt'>; label: string } {
  switch (handle) {
    case 'size': {
      const dragged = markerFromDrag(marker.kind, marker.origin, cursor, pixelsPerSquare, freeRotation)
      return {
        changes: marker.kind === 'sphere' ? { sizeFt: dragged.sizeFt } : dragged,
        label: markerDragLabel(marker.kind, dragged),
      }
    }
    case 'width': {
      const widthFt = lineWidthFromDrag(marker, cursor, pixelsPerSquare)
      return { changes: { widthFt }, label: `${widthFt} ft wide` }
    }
  }
}

/**
 * How the DM Screen draws an Effect Marker mid-drag: the marker with the drag's changes applied, so a moved or
 * resized marker looks like itself rather than a placeholder. The Session works out the real one on commit.
 */
export function draggedMarkerView(marker: EffectMarkerView, changes: EffectMarkerChanges, pixelsPerSquare: number): EffectMarkerView {
  const next = { ...marker, ...changes, origin: { ...(changes.origin ?? marker.origin) } }
  const pxPerFoot = pixelsPerSquare / FEET_PER_SQUARE
  return {
    ...next,
    ...(next.kind === 'sphere' ? { radiusPx: next.sizeFt * pxPerFoot } : {}),
    outline: effectOutline(next.kind, next.origin, next.sizeFt * pxPerFoot, next.widthFt * pxPerFoot, next.rotation),
  }
}

/** The label shown while dragging a Rectangle: Squares across × down, e.g. "2 × 6". */
export function rectangleDragLabel(from: Point, to: Point, calibration: Calibration): string {
  const a = snapToGrid(from, calibration)
  const b = snapToGrid(to, calibration)
  const squares = (d: number) => Math.round(Math.abs(d) / calibration.pixelsPerSquare)
  return `${squares(b.x - a.x)} × ${squares(b.y - a.y)}`
}
