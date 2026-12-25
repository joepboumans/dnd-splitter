// Token geometry and naming (ADR-0010): how big a Token is, where it snaps, what it is called, and whether Fog hides it.
import { circleOverlapsClearings } from './clearings'
import { circleOutsidePolygons, circleOverlapsPolygon, rectOverlapsPolygon } from './geometry'
import { fromSquares, toSquares } from './grid'
import type { CreatureSize } from './library'
import type { Calibration, ClearingStroke, Point, Rect } from './types'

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

/** All that Fog leaves clear: the revealed Areas and the Clearings. They go together, so no check of the Fog forgets one. */
export interface ClearGround {
  revealedAreas: RevealedArea[]
  clearings: ClearingStroke[]
}

/**
 * Whether Fog leaves some part of a Token's circle clear at `centre`: it overlaps a Shape of a revealed Area, or for an
 * Inverse Area some of it lies outside all of its Shapes (ADR-0016), or it overlaps a Clearing (ADR-0030). A circle that
 * only touches an edge stays under Fog.
 */
export function circleClearOfFog(centre: Point, diameter: number, { revealedAreas, clearings }: ClearGround): boolean {
  const radius = diameter / 2
  const inArea = revealedAreas.some((area) =>
    area.inverse ? circleOutsidePolygons(centre, radius, area.shapes.map((s) => s.points)) : area.shapes.some((s) => circleOverlapsPolygon(centre, radius, s.points)),
  )
  return inArea || circleOverlapsClearings(centre, radius, clearings)
}

/**
 * Whether some of `bounds` lies past the Map edge where no Fog covers it: inside the Shapes of every Inverse Area,
 * revealed or hidden, as only outside those there is Fog or Backdrop past that edge. Where several Inverse Areas have
 * Shapes past the same side of the Map, they count as overlapping there.
 */
export function bareOfFogPastMapEdge(bounds: Rect, map: Rect, inverseAreas: RevealedArea[]): boolean {
  const { x, y, width, height } = bounds
  const past = [
    { ...bounds, width: Math.min(width, map.x - x) },
    { ...bounds, height: Math.min(height, map.y - y) },
    { ...bounds, x: Math.max(x, map.x + map.width), width: Math.min(width, x + width - map.x - map.width) },
    { ...bounds, y: Math.max(y, map.y + map.height), height: Math.min(height, y + height - map.y - map.height) },
  ]
  return past.some((side) => side.width > 0 && side.height > 0 && inverseAreas.every((a) => a.shapes.some((s) => rectOverlapsPolygon(side, s.points))))
}

/** How often a Path is checked for Fog, per radius of the Token: a glimpse missed in between is under 1% of the radius deep. */
const PATH_STEPS_PER_RADIUS = 4

/** Whether some part of a Token's circle is clear of Fog somewhere along its Path, so players glimpse it passing (ADR-0026). */
export function pathClearOfFog(path: Point[], diameter: number, ground: ClearGround): boolean {
  const step = diameter / 2 / PATH_STEPS_PER_RADIUS
  return path.some((to, i) => {
    const from = path[Math.max(0, i - 1)]
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / step))
    for (let k = 1; k <= steps; k++) {
      const at = { x: from.x + ((to.x - from.x) * k) / steps, y: from.y + ((to.y - from.y) * k) / steps }
      if (circleClearOfFog(at, diameter, ground)) return true
    }
    return false
  })
}
