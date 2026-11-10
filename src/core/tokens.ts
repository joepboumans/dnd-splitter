// Token geometry and naming (ADR-0010): how big a Token is, where it snaps, what it is called, and whether Fog hides it.
import { fromSquares, toSquares } from './grid'
import type { CreatureSize } from './library'
import type { Calibration, Point } from './types'

/** How many Squares across a Token of each 5e size is. Tiny is 2.5 ft, centred in its Square. */
const SQUARES_ACROSS: Record<CreatureSize, number> = { tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 }

export const DEFAULT_TOKEN_COLOUR = '#b33a3a'

export function tokenSquares(size: CreatureSize): number {
  return SQUARES_ACROSS[size]
}

/**
 * Where a Token placed at `p` goes: the centre of the Square under it, or for a 2x2 or 4x4 Token the nearest Grid
 * intersection, so it covers whole Squares. A Tiny Token is centred in its Square like a Small one.
 */
export function snapTokenCentre(p: Point, size: CreatureSize, c: Calibration): Point {
  const across = Math.max(1, tokenSquares(size))
  const half = across % 2 === 1 ? 0.5 : 0
  const { col, row } = toSquares(p, c)
  return fromSquares({ col: Math.round(col - half) + half, row: Math.round(row - half) + half }, c)
}

/** The Token Label for the `number`th Token of a Stat Block: its initials and the number, such as G1 or GB2. */
export function tokenLabel(name: string, number: number): string {
  const initials = name
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase())
    .join('')
    .slice(0, 3)
  return `${initials}${number}`
}

export function pointInPolygon(p: Point, polygon: Point[]): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]
    const b = polygon[j]
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside
  }
  return inside
}

/**
 * Whether Fog leaves a point clear: it lies in a revealed Area, that is inside one of its Shapes, or for an Inverse
 * Area outside all of them. Everywhere else is under Fog.
 */
export function clearOfFog(p: Point, revealedAreas: { inverse?: boolean; shapes: { points: Point[] }[] }[]): boolean {
  return revealedAreas.some((area) => {
    const inShape = area.shapes.some((s) => pointInPolygon(p, s.points))
    return area.inverse ? !inShape : inShape
  })
}
