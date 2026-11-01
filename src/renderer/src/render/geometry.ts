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

/**
 * The dashes of a closed polygon's outline, as [from, to] pairs. The dash pattern carries on around corners, so short
 * edges still look dashed.
 */
export function dashSegments(polygon: Point[], dash: number, gap: number): [Point, Point][] {
  const segments: [Point, Point][] = []
  if (!(dash > 0) || !(gap >= 0) || polygon.length < 2) return segments
  // Distance into the current dash (when drawing) or gap (when not).
  let drawing = true
  let left = dash
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    let at = 0
    while (at < length) {
      const step = Math.min(left, length - at)
      if (drawing) segments.push([lerp(a, b, at / length), lerp(a, b, (at + step) / length)])
      at += step
      left -= step
      if (left <= 1e-9) {
        drawing = !drawing
        left = drawing ? dash : gap
      }
    }
  }
  return segments
}

function lerp(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }
}
