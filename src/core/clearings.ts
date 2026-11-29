// Clearings (ADR-0030): Fog the DM cleared by hand, kept as an ordered list of clear and fog-back strokes.
import { distanceToSegment } from './geometry'
import type { ClearingStroke, Point } from './types'

/** Checks a stroke from the DM Screen: finite numbers, a radius above zero, a rectangle with some size. */
export function validStroke(stroke: ClearingStroke): ClearingStroke {
  const finite = (...ns: number[]) => ns.every(Number.isFinite)
  const ok =
    (stroke.op === 'clear' || stroke.op === 'fog') &&
    (stroke.kind === 'brush'
      ? stroke.points.length > 0 && stroke.points.every((p) => finite(p.x, p.y)) && finite(stroke.radius) && stroke.radius > 0
      : stroke.kind === 'circle'
        ? finite(stroke.centre.x, stroke.centre.y, stroke.radius) && stroke.radius > 0
        : stroke.kind === 'rectangle' && finite(stroke.x, stroke.y, stroke.width, stroke.height) && stroke.width > 0 && stroke.height > 0)
  if (!ok) throw new Error('Not a Fog tool stroke')
  return stroke
}

/** Whether a stroke covers `p`. */
function covers(stroke: ClearingStroke, p: Point): boolean {
  switch (stroke.kind) {
    case 'rectangle':
      return p.x >= stroke.x && p.x <= stroke.x + stroke.width && p.y >= stroke.y && p.y <= stroke.y + stroke.height
    case 'circle':
      return Math.hypot(p.x - stroke.centre.x, p.y - stroke.centre.y) <= stroke.radius
    case 'brush': {
      const [first, ...rest] = stroke.points
      if (Math.hypot(p.x - first.x, p.y - first.y) <= stroke.radius) return true
      return rest.some((b, i) => distanceToSegment(p, stroke.points[i], b) <= stroke.radius)
    }
  }
}

/** The stroke's bounding box, as [left, top, right, bottom]. */
function bounds(stroke: ClearingStroke): [number, number, number, number] {
  if (stroke.kind === 'rectangle') return [stroke.x, stroke.y, stroke.x + stroke.width, stroke.y + stroke.height]
  const points = stroke.kind === 'circle' ? [stroke.centre] : stroke.points
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  const r = stroke.radius
  return [Math.min(...xs) - r, Math.min(...ys) - r, Math.max(...xs) + r, Math.max(...ys) + r]
}

/** Whether `p` is in a Clearing: the last stroke over it clears. */
function cleared(strokes: ClearingStroke[], p: Point): boolean {
  for (let i = strokes.length - 1; i >= 0; i--) if (covers(strokes[i], p)) return strokes[i].op === 'clear'
  return false
}

/** Whether `p` lies in a Clearing (ADR-0030). */
export function pointInClearings(p: Point, strokes: ClearingStroke[]): boolean {
  return cleared(strokes, p)
}

/** Sample points across a Token's circle, per radius: fine enough that a Clearing a tenth of a Token wide is found. */
const SAMPLES_PER_RADIUS = 10

/**
 * Whether some part of a circle (a Token) lies in a Clearing (ADR-0030, extending ADR-0016). A circle that only
 * touches a Clearing's edge stays under Fog.
 * shortcut: samples the circle on a grid rather than intersecting shapes exactly, so a sliver of Clearing thinner than
 * a tenth of the radius can be missed; exact geometry if a DM ever notices.
 */
export function circleOverlapsClearings(centre: Point, radius: number, strokes: ClearingStroke[]): boolean {
  const near = strokes.filter((s) => {
    const [l, t, r, b] = bounds(s)
    return l < centre.x + radius && r > centre.x - radius && t < centre.y + radius && b > centre.y - radius
  })
  if (!near.some((s) => s.op === 'clear')) return false
  const step = radius / SAMPLES_PER_RADIUS
  // Just inside the edge, so touching is not overlapping.
  const inside = radius * 0.999
  for (let dy = -SAMPLES_PER_RADIUS; dy <= SAMPLES_PER_RADIUS; dy++) {
    for (let dx = -SAMPLES_PER_RADIUS; dx <= SAMPLES_PER_RADIUS; dx++) {
      if (Math.hypot(dx * step, dy * step) > inside) continue
      if (cleared(near, { x: centre.x + dx * step, y: centre.y + dy * step })) return true
    }
  }
  // The rim too, where a Clearing only reaches the Token's edge between grid samples.
  for (let k = 0; k < 64; k++) {
    const a = (k / 64) * 2 * Math.PI
    if (cleared(near, { x: centre.x + Math.cos(a) * inside, y: centre.y + Math.sin(a) * inside })) return true
  }
  return false
}
