// When something with a duration ends: at the start or end of a chosen Combatant's turn in a given Round (ADR-0013).
// Pure and shared by Conditions and Effect Markers: `stepTurnEnds` ends a thing whose boundary `isDue` after Next turn,
// and brings back one that ended but is no longer due after Previous turn.
import { turnIndexOf, type Combat } from './combat'

export type TurnEdge = 'start' | 'end'

/** The start or end of `combatantId`'s turn in `round`. */
export interface TurnBoundary {
  combatantId: string
  at: TurnEdge
  round: number
  /**
   * The Rounds chosen when it was set, which `turnsLeft` never exceeds: set on the ending Combatant's own turn, the end
   * of the turn being taken is not counted. Unset in boundaries saved before it was kept.
   */
  rounds?: number
}

/** A point in the Combat's timeline: Round, turn index, then 0 for a turn's start and 1 for its end. */
type Moment = [round: number, turn: number, edge: 0 | 1]

function compare(a: Moment, b: Moment): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}

const EDGE = { start: 0, end: 1 } as const

/**
 * The `rounds`-th start or end of `combatantId`'s turn after the turn being taken: with 1, its next turn. On the active
 * Combatant's own turn that is its turn in the next Round, so "until the end of its next turn" outlasts this one.
 */
export function boundaryAfter(combat: Combat, combatantId: string, at: TurnEdge, rounds: number): TurnBoundary {
  if (!Number.isInteger(rounds) || rounds < 1) throw new Error('A duration is a whole number of Rounds, 1 or more')
  const target = turnIndexOf(combat, combatantId)
  if (target < 0) throw new Error(`No Combatant with id ${combatantId}`)
  const active = turnIndexOf(combat, combat.activeId)
  const first = target > active ? combat.round : combat.round + 1
  return { combatantId, at, round: first + rounds - 1, rounds }
}

/**
 * Whether the Combat has reached `boundary`: it is at or before the start of the turn being taken, in the current turn
 * order. Never, once its Combatant has left the turn order.
 */
export function isDue(combat: Combat, boundary: TurnBoundary): boolean {
  const target = turnIndexOf(combat, boundary.combatantId)
  if (target < 0) return false
  const now: Moment = [combat.round, turnIndexOf(combat, combat.activeId), 0]
  return compare([boundary.round, target, EDGE[boundary.at]], now) <= 0
}

/** Things with an optional end: those still going, and those that ended in this Combat, kept for Previous turn. */
export interface TurnEnds<T> {
  live: T[]
  ended: T[]
}

/**
 * After Next turn (`forward`), the live things whose end `isDue` end, and are returned as `justEnded` for the
 * tracker's notice; after Previous turn, ended ones that are no longer due come back. The one rule for Conditions and
 * Effect Markers alike.
 */
export function stepTurnEnds<T>(combat: Combat, forward: boolean, things: TurnEnds<T>, endsOf: (thing: T) => TurnBoundary | undefined): TurnEnds<T> & { justEnded: T[] } {
  const due = (t: T) => {
    const ends = endsOf(t)
    return !!ends && isDue(combat, ends)
  }
  if (forward) {
    const justEnded = things.live.filter(due)
    return { live: things.live.filter((t) => !justEnded.includes(t)), ended: [...things.ended, ...justEnded], justEnded }
  }
  const back = things.ended.filter((t) => !due(t))
  return { live: [...things.live, ...back], ended: things.ended.filter((t) => !back.includes(t)), justEnded: [] }
}

/**
 * How many more times `boundary`'s turn edge must come round, counting the one at which it ends: "Petrified (5)". It
 * reads the Rounds chosen when set, and drops by one each time that edge passes; at 1 the next one ends it. Set at the
 * end of the ending Combatant's own turn while taking it, the end of that turn does not count. Null once its Combatant
 * has left the turn order, as it then never ends.
 */
export function turnsLeft(combat: Combat, boundary: TurnBoundary): number | null {
  const target = turnIndexOf(combat, boundary.combatantId)
  if (target < 0) return null
  const now: Moment = [combat.round, turnIndexOf(combat, combat.activeId), 0]
  const firstRound = compare([combat.round, target, EDGE[boundary.at]], now) > 0 ? combat.round : combat.round + 1
  const left = Math.max(0, boundary.round - firstRound + 1)
  return boundary.rounds === undefined ? left : Math.min(boundary.rounds, left)
}
