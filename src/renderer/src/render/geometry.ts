import { pointInPolygon } from '../../../core/geometry'
import type { EffectMarkerView, Point } from '../../../core/types'

export function markerContains(marker: EffectMarkerView, p: Point, originRadius: number): boolean {
  if (Math.hypot(p.x - marker.origin.x, p.y - marker.origin.y) <= originRadius) return true
  if (marker.kind === 'sphere') return Math.hypot(p.x - marker.origin.x, p.y - marker.origin.y) <= (marker.radiusPx ?? 0)
  return pointInPolygon(p, marker.outline)
}

/**
 * The dashes of a closed polygon's outline (or with `closed` false, an open line's), as [from, to] pairs. The dash
 * pattern carries on around corners, so short edges still look dashed.
 */
export function dashSegments(polygon: Point[], dash: number, gap: number, closed = true): [Point, Point][] {
  const segments: [Point, Point][] = []
  if (!(dash > 0) || !(gap >= 0) || polygon.length < 2) return segments
  // Distance into the current dash (when drawing) or gap (when not).
  let drawing = true
  let left = dash
  for (let i = 0; i < (closed ? polygon.length : polygon.length - 1); i++) {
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
