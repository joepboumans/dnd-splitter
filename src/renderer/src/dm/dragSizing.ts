import { FEET_PER_SQUARE, normaliseRotation } from '../../../core/effectMarkers'
import type { Calibration, EffectKind, Point } from '../../../core/types'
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

/** The label shown while dragging a Rectangle: Squares across × down, e.g. "2 × 6". */
export function rectangleDragLabel(from: Point, to: Point, calibration: Calibration): string {
  const a = snapToGrid(from, calibration)
  const b = snapToGrid(to, calibration)
  const squares = (d: number) => Math.round(Math.abs(d) / calibration.pixelsPerSquare)
  return `${squares(b.x - a.x)} × ${squares(b.y - a.y)}`
}
