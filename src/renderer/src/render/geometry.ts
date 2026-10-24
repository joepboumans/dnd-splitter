import type { Calibration, EffectMarkerView, Point } from '../../../core/types'

export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** Same snapping the Session core applies, used here only to preview what will be drawn. */
export function snapToGrid(p: Point, c: Calibration): Point {
  return {
    x: c.offsetX + Math.round((p.x - c.offsetX) / c.pixelsPerSquare) * c.pixelsPerSquare,
    y: c.offsetY + Math.round((p.y - c.offsetY) / c.pixelsPerSquare) * c.pixelsPerSquare,
  }
}

export function markerContains(marker: EffectMarkerView, p: Point, originRadius: number): boolean {
  if (Math.hypot(p.x - marker.origin.x, p.y - marker.origin.y) <= originRadius) return true
  if (marker.kind === 'sphere') return Math.hypot(p.x - marker.origin.x, p.y - marker.origin.y) <= (marker.radiusPx ?? 0)
  return pointInPolygon(p, marker.outline)
}
