// Token geometry and naming (ADR-0010): how big a Token is, where it snaps, what it is called, and whether Fog hides it.
import { circleOverlapsClearings } from './clearings'
import { circleOutsidePolygons, circleOverlapsPolygon } from './geometry'
import { fromSquares, toSquares } from './grid'
import type { CreatureSize } from './library'
import type { Calibration, ClearingStroke, Point } from './types'

/** How many Squares across a Token of each 5e size is. Tiny is 2.5 ft, centred in its Square. */
const SQUARES_ACROSS: Record<CreatureSize, number> = { tiny: 0.5, small: 1, medium: 1, large: 2, huge: 3, gargantuan: 4 }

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

/** What the Fog rules need of a revealed Area: its Shapes' corners, and whether it is Inverse. */
export type RevealedArea = { inverse?: boolean; shapes: { points: Point[] }[] }

/**
 * Whether Fog leaves some part of a Token's circle clear (ADR-0016): it overlaps a Shape of a revealed Area, or for an
 * Inverse Area some of it lies outside all of its Shapes. A circle that only touches a Shape's edge stays under Fog.
 */
export function tokenClearOfFog(centre: Point, diameter: number, revealedAreas: RevealedArea[]): boolean {
  const radius = diameter / 2
  return revealedAreas.some((area) =>
    area.inverse ? circleOutsidePolygons(centre, radius, area.shapes.map((s) => s.points)) : area.shapes.some((s) => circleOverlapsPolygon(centre, radius, s.points)),
  )
}

/** Whether Fog leaves some part of a Token's circle clear at `centre`, by the revealed Areas (ADR-0016) or a Clearing (ADR-0030). */
export function circleClearOfFog(centre: Point, diameter: number, revealedAreas: RevealedArea[], clearings: ClearingStroke[]): boolean {
  return tokenClearOfFog(centre, diameter, revealedAreas) || circleOverlapsClearings(centre, diameter / 2, clearings)
}

/** How often a Path is checked for Fog, per radius of the Token: a glimpse missed in between is under 1% of the radius deep. */
const PATH_STEPS_PER_RADIUS = 4

/** Whether some part of a Token's circle is clear of Fog somewhere along its Path, so players glimpse it passing (ADR-0026). */
export function pathClearOfFog(path: Point[], diameter: number, revealedAreas: RevealedArea[], clearings: ClearingStroke[]): boolean {
  const step = diameter / 2 / PATH_STEPS_PER_RADIUS
  return path.some((to, i) => {
    const from = path[Math.max(0, i - 1)]
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / step))
    for (let k = 1; k <= steps; k++) {
      const at = { x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps }
      if (circleClearOfFog(at, diameter, revealedAreas, clearings)) return true
    }
    return false
  })
}
