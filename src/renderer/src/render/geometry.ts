import { pointInPolygon } from '../../../core/geometry'
import type { EffectMarkerView, Point, Rect } from '../../../core/types'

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

/** The edges of a closed polygon cut into equal steps of about `every`. Of a run of shorter edges, one per `every`. */
export function edgeSteps(polygon: Point[], every: number): [Point, Point][] {
  const steps: [Point, Point][] = []
  let short = every / 2
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    const length = Math.hypot(b.x - a.x, b.y - a.y)
    const count = Math.round(length / every)
    for (let k = 0; k < count; k++) steps.push([lerp(a, b, k / count), lerp(a, b, (k + 1) / count)])
    if (count > 0) return
    short += length
    if (short < every) return
    short -= every
    steps.push([a, b])
  })
  return steps
}

/**
 * A closed polygon's outline in dashes of about `dash` and `gap`, fitted so a whole number goes round, and never fewer
 * than four, so a very small one still looks dashed. `steps` are for `ticksFrom`: several to a dash, about `every`
 * apart, and none in the gaps.
 */
export function tickedDashes(polygon: Point[], dash: number, gap: number, every: number): { dashes: [Point, Point][]; steps: [Point, Point][] } {
  const edges = polygon.map((a, i): [Point, Point] => [a, polygon[(i + 1) % polygon.length]])
  const lengths = edges.map(([a, b]) => Math.hypot(b.x - a.x, b.y - a.y))
  const round = lengths.reduce((sum, l) => sum + l, 0)
  if (!(round > 0)) return { dashes: [], steps: [] }
  const count = Math.max(4, Math.round(round / (dash + gap)))
  const period = round / count
  const long = (period * dash) / (dash + gap)
  const ticks = Math.max(1, Math.round(long / every))
  const steps: [Point, Point][] = []
  let edge = 0
  let before = 0
  for (let k = 0; k < count * ticks; k++) {
    const at = Math.floor(k / ticks) * period + (((k % ticks) + 0.5) * long) / ticks
    while (edge < edges.length - 1 && before + lengths[edge] < at) before += lengths[edge++]
    const [a, b] = edges[edge]
    const length = lengths[edge]
    // Clear of the edge's ends: from a corner itself, a tick would lie along the next edge.
    const clear = Math.min(every / 4, length / 2)
    const middle = Math.min(length - clear, Math.max(clear, at - before))
    if (length > 0) steps.push([lerp(a, b, (middle - every / 2) / length), lerp(a, b, (middle + every / 2) / length)])
  }
  return { dashes: dashSegments(polygon, long, period - long), steps }
}

/**
 * Ticks square on a polygon's outline, one from the middle of each of `steps` (of `edgeSteps` or `tickedDashes`). They
 * point inside; or, given the `others` of an Inverse Area's Shapes, outside, and not into one of those. Each is
 * `length` long, or reaches halfway to the outline's other side where that is nearer; one shorter than `shortest` is
 * left out.
 */
export function ticksFrom(steps: [Point, Point][], polygon: Point[], length: number, shortest: number, others?: Point[][]): [Point, Point][] {
  return steps.flatMap(([a, b]): [Point, Point][] => {
    const step = Math.hypot(b.x - a.x, b.y - a.y)
    if (step < shortest) return []
    const foot = lerp(a, b, 0.5)
    let n = { x: (a.y - b.y) / step, y: (b.x - a.x) / step }
    // An odd number of edges ahead is inside, also where the outline crosses itself.
    if ((edgesAhead(foot, n, polygon).length % 2 === 1) !== !others) n = { x: -n.x, y: -n.y }
    const ahead = edgesAhead(foot, n, polygon)
    // An outline without an inside, such as a flat one.
    if (!others && ahead.length === 0) return []
    const reach = Math.min(length, Math.min(...ahead) / 2)
    const tip = { x: foot.x + n.x * reach, y: foot.y + n.y * reach }
    return reach < shortest || others?.some((o) => pointInPolygon(tip, o)) ? [] : [[foot, tip]]
  })
}

/** How far a ray from `p` along the unit vector `n` goes to each edge of a polygon it crosses, less the edge `p` is on. */
function edgesAhead(p: Point, n: Point, polygon: Point[]): number[] {
  const crossed: number[] = []
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i]
    const b = polygon[(i + 1) % polygon.length]
    // How far each end lies to the side of the ray.
    const sa = (a.x - p.x) * n.y - (a.y - p.y) * n.x
    const sb = (b.x - p.x) * n.y - (b.y - p.y) * n.x
    if (sa > 0 === sb > 0) continue
    const at = lerp(a, b, sa / (sa - sb))
    const ahead = (at.x - p.x) * n.x + (at.y - p.y) * n.y
    if (ahead > 1e-6) crossed.push(ahead)
  }
  return crossed
}

/** The segments whose bounds touch `view`: any other cannot show in it. */
export function segmentsIn(segments: [Point, Point][], view: Rect): [Point, Point][] {
  return segments.filter(
    ([a, b]) => Math.max(a.x, b.x) >= view.x && Math.min(a.x, b.x) <= view.x + view.width && Math.max(a.y, b.y) >= view.y && Math.min(a.y, b.y) <= view.y + view.height,
  )
}

/** A line from where it first leaves the circle of radius `clear` round its own start; empty when it never does. */
export function lineFrom(line: Point[], clear: number): Point[] {
  const [start] = line
  const out = line.findIndex((p) => Math.hypot(p.x - start.x, p.y - start.y) > clear)
  if (out < 1) return []
  const [a, b] = [line[out - 1], line[out]]
  // Where |a + (b - a) t - start| is `clear`: a is inside the circle and b outside, so once between them.
  const [d, f] = [{ x: b.x - a.x, y: b.y - a.y }, { x: a.x - start.x, y: a.y - start.y }]
  const [dd, df, ff] = [d.x * d.x + d.y * d.y, d.x * f.x + d.y * f.y, f.x * f.x + f.y * f.y]
  return [lerp(a, b, (-df + Math.sqrt(df * df - dd * (ff - clear * clear))) / dd), ...line.slice(out)]
}

/**
 * The arrowhead at the end of a Path and the line up to its back. Its tip (the first of `corners`) is `short` of the
 * Path's end, where the Token's edge is, but the whole arrowhead stays on the last stretch where it fits. Null for a
 * Path that goes nowhere.
 */
export function arrowhead(path: Point[], short: number, length: number): { line: Point[]; corners: [Point, Point, Point] } | null {
  const end = path[path.length - 1]
  let from = path.length - 2
  while (from >= 0 && path[from].x === end.x && path[from].y === end.y) from--
  if (from < 0) return null
  const start = path[from]
  const stretch = Math.hypot(end.x - start.x, end.y - start.y)
  const u = { x: (end.x - start.x) / stretch, y: (end.y - start.y) / stretch }
  const on = (d: number, aside = 0): Point => ({ x: start.x + u.x * d - u.y * aside, y: start.y + u.y * d + u.x * aside })
  const tip = Math.min(stretch, Math.max(stretch - short, length))
  const back = tip - length
  return { line: [...path.slice(0, from + 1), on(Math.max(0, back))], corners: [on(tip), on(back, length * 0.55), on(back, -length * 0.55)] }
}
