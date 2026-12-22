// The Ruler: a distance the DM measures on the Map, live on both screens and never saved.
import { finitePoint } from './geometry'
import { pathDistance } from './movement'
import { snapTokenCentre } from './tokens'
import type { Calibration, RulerInput, RulerPoint, RulerView } from './types'

/** Feet between two bars across a Ruler. */
const BAR_FT = 15

/**
 * A Ruler as both screens draw it: each end at its Square's centre unless it is Off-Grid, and the distance (ADR-0026),
 * along the shortest Square route, or in a straight line when an end is Off-Grid. Null when both ends are one point.
 */
export function rulerView({ a, b }: RulerInput, c: Calibration): RulerView | null {
  // A Medium Token covers one Square, so it snaps to a Square's centre.
  const end = (p: RulerPoint): RulerPoint => (p.offGrid ? { ...finitePoint(p), offGrid: true } : snapTokenCentre(finitePoint(p), 'medium', c))
  const ends = { a: end(a), b: end(b) }
  if (ends.a.x === ends.b.x && ends.a.y === ends.b.y) return null
  return { ...ends, feet: pathDistance([ends.a, ends.b], c, { offGrid: !!(a.offGrid || b.offGrid) }).feet }
}

/** Where the bars across a Ruler go, as fractions of its length: both ends, and every 15 ft below the total. */
export function rulerBars(feet: number): number[] {
  const bars = [0]
  for (let at = BAR_FT; at < feet; at += BAR_FT) bars.push(at / feet)
  return [...bars, 1]
}
