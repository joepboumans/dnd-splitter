// Movement in feet (ADR-0026): the 5-10-5 distance rule for Paths, drags and arrow-key steps, and a Stat Block's speeds.
import { activeCombatant, combatantGroup, type Combat, type Combatant, type MonsterCombatant } from './combat'
import { FEET_PER_SQUARE } from './grid'
import type { Calibration, Point } from './types'

/** Feet moved, and how many diagonal Squares so far: odd means the next diagonal costs 10 ft. */
export interface Movement {
  feet: number
  diagonals: number
}

export interface MeasureOptions {
  /** Measure straight lines in Squares, rounded to the nearest 5 ft, instead of Square by Square. */
  offGrid?: boolean
  /** Diagonals already moved, so the 5-10-5 alternation carries on from an earlier move. */
  diagonals?: number
}

/**
 * The length of a route through `points` (Map pixels): 5 ft per Square, every second diagonal Square 10 ft, along the
 * shortest Square route between each pair of points (Square centres). Off-Grid, the straight-line length in Squares,
 * rounded to the nearest 5 ft once for the whole route.
 */
export function pathDistance(points: Point[], c: Calibration, options: MeasureOptions = {}): Movement {
  let diagonals = options.diagonals ?? 0
  if (options.offGrid) {
    let squares = 0
    for (let i = 1; i < points.length; i++) squares += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y) / c.pixelsPerSquare
    // Feet rounded to the nearest 5 is whole Squares rounded.
    return { feet: Math.round(squares) * FEET_PER_SQUARE, diagonals }
  }
  let feet = 0
  for (let i = 1; i < points.length; i++) {
    const across = Math.abs(Math.round((points[i].x - points[i - 1].x) / c.pixelsPerSquare))
    const down = Math.abs(Math.round((points[i].y - points[i - 1].y) / c.pixelsPerSquare))
    const diagonal = Math.min(across, down)
    feet += (Math.max(across, down) - diagonal) * FEET_PER_SQUARE
    for (let d = 0; d < diagonal; d++) feet += diagonals++ % 2 === 0 ? FEET_PER_SQUARE : 2 * FEET_PER_SQUARE
  }
  return { feet, diagonals }
}

/** A named speed of a Stat Block, such as Fly 60. */
export interface Speed {
  name: 'Walk' | 'Burrow' | 'Climb' | 'Fly' | 'Swim'
  feet: number
}

const SPEED_NAMES: Record<string, Speed['name']> = { walk: 'Walk', burrow: 'Burrow', climb: 'Climb', fly: 'Fly', swim: 'Swim' }

/**
 * The speeds in a Stat Block's `speed` text, as 5etools, Open5e or the DM write it: "30 ft., fly 60 ft. (hover)" is
 * Walk 30 and Fly 60. Notes in brackets are left out, "equal to its walking speed" takes the Walk speed, and a speed
 * of 0 is no speed. Text it cannot read gives none.
 */
export function parseSpeeds(text: string): Speed[] {
  const speeds: Speed[] = []
  let walk: number | null = null
  const equalToWalk: Speed['name'][] = []
  const parts = text.replace(/\([^)]*\)/g, '').split(/[,;]/)
  for (const [i, raw] of parts.entries()) {
    const part = raw.trim().toLowerCase()
    if (!part) continue
    const mode = /^(walk|burrow|climb|fly|swim)\b/.exec(part)?.[1]
    // Only the first part may leave its mode out: it is the walking speed.
    if (!mode && i > 0) continue
    const name = SPEED_NAMES[mode ?? 'walk']
    if (mode && /equal to its walking speed/.test(part)) {
      equalToWalk.push(name)
      continue
    }
    const feet = /^(?:[a-z]+\s*)?(\d+)\s*(?:ft\.?|feet|foot)?$/.exec(part)?.[1]
    if (feet === undefined) continue
    if (name === 'Walk') walk = Number(feet)
    speeds.push({ name, feet: Number(feet) })
  }
  if (walk !== null) for (const name of equalToWalk) speeds.push({ name, feet: walk })
  const order = Object.values(SPEED_NAMES)
  return speeds.filter((s) => s.feet > 0).sort((a, b) => order.indexOf(a.name) - order.indexOf(b.name))
}

/** Movement this turn after a move through `points`, carrying the diagonal parity on from `before`. */
export function addMove(before: Movement | undefined, points: Point[], c: Calibration, offGrid: boolean): Movement {
  const from = before ?? { feet: 0, diagonals: 0 }
  const move = pathDistance(points, c, { offGrid, diagonals: from.diagonals })
  return { feet: from.feet + move.feet, diagonals: move.diagonals }
}

/** Whether it is `c`'s turn, or its Group's: the turn its moves count in (ADR-0026). */
export function takingTurn(combat: Combat, c: Combatant): boolean {
  const active = activeCombatant(combat)
  const group = combatantGroup(c)
  return !!active && (active === c || (group !== null && combatantGroup(active) === group))
}

/**
 * A turn starts or (Previous turn) is taken back, from `from` to `to`: a monster's movement this turn starts at 0, or
 * goes back to what it was. A Group's members start afresh together as its turn starts, not at each member's (ADR-0026).
 */
export function stepMovement(combat: Combat, from: Combatant | null, to: Combatant | null, forward: boolean) {
  const starting = forward ? to : from
  const other = forward ? from : to
  if (starting?.kind !== 'monster') return
  const group = starting.groupId
  if (group !== undefined && other && combatantGroup(other) === group) return
  const members = group === undefined ? [starting] : combat.combatants.filter((c): c is MonsterCombatant => c.kind === 'monster' && c.groupId === group)
  for (const c of members) {
    const restored = forward ? undefined : c.movedBefore
    if (forward && c.moved) c.movedBefore = c.moved
    else delete c.movedBefore
    if (restored) c.moved = restored
    else delete c.moved
  }
}
