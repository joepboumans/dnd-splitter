// The Ruler: a distance the DM measures on the Map, live on both screens and never saved.
import { finitePoint } from './geometry'
import { FEET_PER_SQUARE, snapToHalfSquare } from './grid'
import { pathDistance } from './movement'
import type { Calibration, RulerInput, RulerPoint, RulerView } from './types'

/** Feet between two bars across a Ruler. */
const BAR_FT = 15

/**
 * A Ruler as both screens draw it: each end at the nearest half-Square point unless it is Off-Grid, and the distance
 * (ADR-0026), along the shortest Square route with a started Square counting whole, or in a straight line to 0.1 ft when
 * an end is Off-Grid. Null when both ends are one point.
 */
export function rulerView({ a, b }: RulerInput, c: Calibration): RulerView | null {
  const end = (p: RulerPoint): RulerPoint => (p.offGrid ? { ...finitePoint(p), offGrid: true } : snapToHalfSquare(finitePoint(p), c))
  const ends = { a: end(a), b: end(b) }
  if (ends.a.x === ends.b.x && ends.a.y === ends.b.y) return null
  if (a.offGrid || b.offGrid) {
    const feet = (Math.hypot(ends.b.x - ends.a.x, ends.b.y - ends.a.y) / c.pixelsPerSquare) * FEET_PER_SQUARE
    return { ...ends, feet: Math.round(feet * 10) / 10 }
  }
  // Rounded to half Squares first, so float noise never starts another Square.
  const wholeSquares = (px: number) => Math.ceil(Math.round((Math.abs(px) / c.pixelsPerSquare) * 2) / 2) * c.pixelsPerSquare
  const across = { x: wholeSquares(ends.b.x - ends.a.x), y: wholeSquares(ends.b.y - ends.a.y) }
  return { ...ends, feet: pathDistance([{ x: 0, y: 0 }, across], c).feet }
}

/** Where the bars across a Ruler go, as fractions of its length: both ends, and every 15 ft below the total. */
export function rulerBars(feet: number): number[] {
  const bars = [0]
  for (let at = BAR_FT; at < feet; at += BAR_FT) bars.push(at / feet)
  return [...bars, 1]
}
