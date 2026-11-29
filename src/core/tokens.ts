// Token geometry and naming (ADR-0010): how big a Token is, where it snaps, what it is called, and whether Fog hides it.
import { circleOutsidePolygons, circleOverlapsPolygon } from './geometry'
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

/** Whether `p` is where a Token of `size` snaps to: a Token there is on the Grid, not Off-Grid. */
export function isOnGrid(p: Point, size: CreatureSize, c: Calibration): boolean {
  const snapped = snapTokenCentre(p, size, c)
  return Math.abs(snapped.x - p.x) <= 1e-6 && Math.abs(snapped.y - p.y) <= 1e-6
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

/**
 * Whether Fog leaves some part of a Token's circle clear (ADR-0016): it overlaps a Shape of a revealed Area, or for an
 * Inverse Area some of it lies outside all of its Shapes. A circle that only touches a Shape's edge stays under Fog.
 */
/** What the Fog rules need of a revealed Area: its Shapes' corners, and whether it is Inverse. */
export type RevealedArea = { inverse?: boolean; shapes: { points: Point[] }[] }

export function tokenClearOfFog(centre: Point, diameter: number, revealedAreas: RevealedArea[]): boolean {
  const radius = diameter / 2
  return revealedAreas.some((area) =>
    area.inverse ? circleOutsidePolygons(centre, radius, area.shapes.map((s) => s.points)) : area.shapes.some((s) => circleOverlapsPolygon(centre, radius, s.points)),
  )
}
