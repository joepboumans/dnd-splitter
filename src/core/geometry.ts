// Plain plane geometry on Map pixels, shared by the Session and the renderers.
import type { Point, Rect } from './types'

/** Whether a point lies inside a polygon (even-odd rule). */
export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/** The distance from a point to the segment from `a` to `b`. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lengthSquared = dx * dx + dy * dy
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** Whether a circle and a polygon share some area: its centre is inside, or an edge passes closer than its radius. Touching is not overlapping. */
export function circleOverlapsPolygon(centre: Point, radius: number, polygon: Point[]): boolean {
  return pointInPolygon(centre, polygon) || edgesOf(polygon).some(([a, b]) => distanceToSegment(centre, a, b) < radius)
}

/** Whether a rectangle and a polygon share some area: an edge runs through its inside, or all of it is inside. Touching is not overlapping. */
export function rectOverlapsPolygon({ x, y, width, height }: Rect, polygon: Point[]): boolean {
  const runsThrough = ([a, b]: [Point, Point]) => {
    // The part of the edge, from 0 to 1, that is between the rectangle's sides, first left and right, then top and bottom.
    let [from, to] = [0, 1]
    for (const [at, d, low, high] of [[a.x, b.x - a.x, x, x + width], [a.y, b.y - a.y, y, y + height]]) {
      if (d === 0) {
        if (at <= low || at >= high) return false
        continue
      }
      const [t, u] = [(low - at) / d, (high - at) / d]
      from = Math.max(from, Math.min(t, u))
      to = Math.min(to, Math.max(t, u))
    }
    return from < to
  }
  return pointInPolygon({ x: x + width / 2, y: y + height / 2 }, polygon) || edgesOf(polygon).some(runsThrough)
}

/**
 * Whether some part of a circle lies outside every one of the polygons, so polygons that touch or overlap cover it
 * together. The circle and the polygon edges cut the disc into regions that each border a piece of an edge or an arc,
 * so a point just either side of the middle of every piece samples them all.
 */
export function circleOutsidePolygons(centre: Point, radius: number, polygons: Point[][]): boolean {
  const edges = polygons.flatMap(edgesOf).filter(([a, b]) => a.x !== b.x || a.y !== b.y)
  const nudge = Math.max(radius, 1) * 1e-6
  const along = (a: Point, b: Point, t: number): Point => ({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) })
  const samples: Point[] = [centre]

  const angles = edges
    .flatMap(([a, b]) => circleCrossings(centre, radius, a, b).map((t) => along(a, b, t)))
    .map((p) => Math.atan2(p.y - centre.y, p.x - centre.x))
    .sort((x, y) => x - y)
  const arcMiddles = angles.length === 0 ? [0] : angles.map((angle, i) => (i + 1 < angles.length ? (angle + angles[i + 1]) / 2 : (angle + angles[0]) / 2 + Math.PI))
  for (const angle of arcMiddles) samples.push({ x: centre.x + (radius - nudge) * Math.cos(angle), y: centre.y + (radius - nudge) * Math.sin(angle) })

  for (const [a, b] of edges) {
    const cuts = [0, 1, ...circleCrossings(centre, radius, a, b), ...edges.flatMap(([c, d]) => segmentCrossing(a, b, c, d) ?? [])].sort((x, y) => x - y)
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const normal = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
    for (let i = 0; i + 1 < cuts.length; i++) {
      if (cuts[i + 1] <= cuts[i]) continue
      const m = along(a, b, (cuts[i] + cuts[i + 1]) / 2)
      if (Math.hypot(m.x - centre.x, m.y - centre.y) >= radius) continue
      samples.push({ x: m.x + nudge * normal.x, y: m.y + nudge * normal.y }, { x: m.x - nudge * normal.x, y: m.y - nudge * normal.y })
    }
  }

  return samples.some((p) => Math.hypot(p.x - centre.x, p.y - centre.y) < radius && !polygons.some((polygon) => pointInPolygon(p, polygon)))
}

function edgesOf(polygon: Point[]): [Point, Point][] {
  return polygon.map((a, i) => [a, polygon[(i + 1) % polygon.length]])
}

/** Where along the segment from `a` to `b` (0 to 1, ends left out) it crosses the circle. */
function circleCrossings(centre: Point, radius: number, a: Point, b: Point): number[] {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const fx = a.x - centre.x
  const fy = a.y - centre.y
  const qa = dx * dx + dy * dy
  const qb = 2 * (fx * dx + fy * dy)
  const qc = fx * fx + fy * fy - radius * radius
  const discriminant = qb * qb - 4 * qa * qc
  if (qa === 0 || discriminant < 0) return []
  const root = Math.sqrt(discriminant)
  return [(-qb - root) / (2 * qa), (-qb + root) / (2 * qa)].filter((t) => t > 0 && t < 1)
}

/** Where along the segment from `a` to `b` (0 to 1, ends left out) the segment from `c` to `d` crosses it, if it does. */
function segmentCrossing(a: Point, b: Point, c: Point, d: Point): number | null {
  const rx = b.x - a.x
  const ry = b.y - a.y
  const sx = d.x - c.x
  const sy = d.y - c.y
  const denominator = rx * sy - ry * sx
  if (denominator === 0) return null
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / denominator
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / denominator
  return t > 0 && t < 1 && u >= 0 && u <= 1 ? t : null
}

/** A copy of an Off-Grid point, which must still be a real position. */
export function finitePoint(p: Point): Point {
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) throw new Error('A point must have finite coordinates')
  return { x: p.x, y: p.y }
}
