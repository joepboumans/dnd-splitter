// The bands along an Effect Marker's outline that its Marker Texture is drawn on: `markerBand` over the outline, for
// uploads (#285), and `outwardBand` from it outward, for the live built-in ones (#449); and `inwardFade`, its fill
// (#429). Pure geometry, no Pixi, so it can be unit-tested.
import type { EffectMarkerView, Point } from '../../../core/types'

/** How many straight pieces a sphere's circle is drawn in. */
const CIRCLE_POINTS = 96

export interface Band {
  positions: number[]
  uvs: number[]
  indices: number[]
}

/** A marker's sides, each with its length and direction; null when one has no length, as while the marker has no size yet. */
function edgesOf(points: Point[]) {
  const edges = points.map((from, i) => {
    const to = points[(i + 1) % points.length]
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    return { from, to, length, x: (to.x - from.x) / length, y: (to.y - from.y) / length }
  })
  return edges.some((e) => !(e.length > 1e-6)) ? null : edges
}

/** How much of a tile goes to a px of a band this long, so that a whole number of tiles, each about `tile` px, fits. */
const tilesPerPx = (length: number, tile: number) => Math.max(1, Math.round(length / tile)) / length

/**
 * A strip `width` wide along the middle of a marker's outline, with the texture's u running along it (1 per tile, which
 * is `aspect` times as long as the strip is wide, or a little more or less so a whole number fits) and v across it, 0 on
 * the outside. Null while the marker has no size yet.
 */
export function markerBand(marker: EffectMarkerView, width: number, aspect: number): Band | null {
  // Every outline runs clockwise on screen (see `effectOutline`), so its outside is always on the same hand.
  const points = marker.kind === 'sphere' ? circle(marker.origin, marker.radiusPx ?? 0) : marker.outline
  const edges = edgesOf(points)
  if (!edges) return null
  const perPx = tilesPerPx(edges.reduce((sum, e) => sum + e.length, 0), width * aspect)
  const half = width / 2
  // How far past the corner between two edges the outside of the band meets, and short of it the inside does.
  const mitres = edges.map((e, i) => {
    const before = edges.at(i - 1)!
    return (half * (before.x * e.y - before.y * e.x)) / (1 + before.x * e.x + before.y * e.y)
  })
  const band: Band = { positions: [], uvs: [], indices: [] }
  let along = 0
  edges.forEach((e, i) => {
    const start = mitres[i]
    const end = mitres[(i + 1) % mitres.length]
    const add = (at: number, across: 1 | -1) => {
      band.positions.push(e.from.x + e.x * at + e.y * half * across, e.from.y + e.y * at - e.x * half * across)
      band.uvs.push((along + at) * perPx, (1 - across) / 2)
    }
    add(-start, 1)
    add(start, -1)
    add(e.length + end, 1)
    add(e.length - end, -1)
    band.indices.push(...[0, 1, 2, 2, 1, 3].map((n) => i * 4 + n))
    along += e.length
  })
  return band
}

function circle({ x, y }: Point, radius: number): Point[] {
  return Array.from({ length: CIRCLE_POINTS }, (_, i) => {
    const angle = (i / CIRCLE_POINTS) * 2 * Math.PI
    return { x: x + Math.cos(angle) * radius, y: y + Math.sin(angle) * radius }
  })
}

/** How wide the band of a live Marker Texture is, in Squares, on a marker at least 10 ft across. */
const LIVE_BAND_SQUARES = 0.8

/**
 * How wide the band of a live Marker Texture is on this marker, in Squares. Less on one narrower than 10 ft, such as a
 * 5 ft line: there the full width would hide most of the Squares beside it. By its full size, also while it grows in.
 */
export function liveBandSquares({ kind, sizeFt, widthFt }: EffectMarkerView): number {
  const acrossFt = kind === 'sphere' ? sizeFt * 2 : kind === 'line' ? Math.min(sizeFt, widthFt) : sizeFt
  return LIVE_BAND_SQUARES * Math.min(1, acrossFt / 10)
}

/** The angle a round part of the band turns in one straight piece. */
const ARC_STEP = Math.PI / 180

/**
 * A strip from a marker's true boundary to `width` outside it, round at the corners. The texture's u runs along it as in
 * `markerBand`, measured halfway across, so it goes on round a corner; v is 0 on the outside and 1 on the boundary.
 * Null while the marker has no size yet.
 */
export function outwardBand(marker: EffectMarkerView, width: number, aspect: number): Band | null {
  const band: Band = { positions: [], uvs: [], indices: [] }
  let along = 0
  /** Adds a piece between two inner points, `length` long halfway across, given the directions outward from them. */
  const add = (inner: [Point, Point], outward: [Point, Point], length: number) => {
    const first = band.positions.length / 2
    // At a corner the inner points are one, which gets the middle of the piece.
    const corner = inner[0] === inner[1]
    inner.forEach((p, i) => {
      band.positions.push(p.x + outward[i].x * width, p.y + outward[i].y * width, p.x, p.y)
      band.uvs.push(along + i * length, 0, along + (corner ? 0.5 : i) * length, 1)
    })
    band.indices.push(...[0, 1, 2, 2, 1, 3].map((n) => first + n))
    along += length
  }
  /** Adds a round part, `radius` from `centre` on the inside: 0 for a corner. */
  const arc = (centre: Point, radius: number, from: number, turn: number) => {
    const steps = Math.ceil(turn / ARC_STEP)
    const direction = (i: number) => ({ x: Math.cos(from + (turn * i) / steps), y: Math.sin(from + (turn * i) / steps) })
    const inner = (d: Point) => (radius ? { x: centre.x + d.x * radius, y: centre.y + d.y * radius } : centre)
    for (let i = 0; i < steps; i++) {
      const [a, b] = [direction(i), direction(i + 1)]
      add([inner(a), inner(b)], [a, b], (turn / steps) * (radius + width / 2))
    }
  }

  if (marker.kind === 'sphere') {
    const radius = marker.radiusPx ?? 0
    if (!(radius > 1e-6)) return null
    arc(marker.origin, radius, 0, 2 * Math.PI)
  } else {
    // Every outline is convex and runs clockwise on screen (see `effectOutline`).
    const edges = edgesOf(marker.outline)
    if (!edges) return null
    edges.forEach(({ from, to, length, x, y }, i) => {
      const outward = { x: y, y: -x }
      add([from, to], [outward, outward], length)
      const next = edges[(i + 1) % edges.length]
      const turn = Math.atan2(x * next.y - y * next.x, x * next.x + y * next.y)
      arc(to, 0, Math.atan2(outward.y, outward.x), turn)
    })
  }
  const perPx = tilesPerPx(along, width * aspect)
  band.uvs = band.uvs.map((uv, i) => (i % 2 ? uv : uv * perPx))
  return band
}

/**
 * All of a marker's inside, for a fill that changes from its boundary inward: u is the distance to the nearest edge, 0
 * on the boundary and 1 at `depth` from it, more past that. Null while the marker has no size yet.
 */
export function inwardFade(marker: EffectMarkerView, depth: number): Band | null {
  const fade: Band = { positions: [], uvs: [], indices: [] }
  const add = (p: Point, distance: number) => {
    fade.positions.push(p.x, p.y)
    fade.uvs.push(distance / depth, 0.5)
  }
  if (marker.kind === 'sphere') {
    const radius = marker.radiusPx ?? 0
    if (!(radius > 1e-6)) return null
    add(marker.origin, radius)
    for (const p of circle(marker.origin, radius)) add(p, 0)
    for (let i = 0; i < CIRCLE_POINTS; i++) fade.indices.push(0, 1 + i, 1 + ((i + 1) % CIRCLE_POINTS))
    return fade
  }
  // Every outline is convex and runs clockwise on screen (see `effectOutline`). Each side gets the part of the inside
  // that is nearer to it than to any other, across which the distance changes evenly.
  const edges = edgesOf(marker.outline)
  if (!edges) return null
  const distance = (e: (typeof edges)[number], p: Point) => (p.y - e.from.y) * e.x - (p.x - e.from.x) * e.y
  for (const edge of edges) {
    let part = marker.outline
    for (const other of edges) if (other !== edge) part = whereAtLeastZero(part, (p) => distance(other, p) - distance(edge, p))
    const first = fade.positions.length / 2
    for (const p of part) add(p, distance(edge, p))
    for (let i = 2; i < part.length; i++) fade.indices.push(first, first + i - 1, first + i)
  }
  return fade
}

/** The part of a convex polygon where `value`, which changes evenly across it, is not below 0. */
function whereAtLeastZero(polygon: Point[], value: (p: Point) => number): Point[] {
  return polygon.flatMap((a, i) => {
    const b = polygon[(i + 1) % polygon.length]
    const [va, vb] = [value(a), value(b)]
    const kept = va >= 0 ? [a] : []
    if (va * vb >= 0) return kept
    const t = va / (va - vb)
    return [...kept, { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }]
  })
}
