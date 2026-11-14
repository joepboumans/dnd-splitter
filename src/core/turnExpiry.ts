// When something with a duration ends: at the start or end of a chosen Combatant's turn in a given Round (ADR-0013).
// Pure and shared by Conditions and Effect Markers. A thing whose boundary `isDue` after Next turn has ended; one that
// ended but is no longer due after Previous turn comes back.
import { turnGroups, type Combat } from './combat'

export type TurnEdge = 'start' | 'end'

/** The start or end of `combatantId`'s turn in `round`. */
export interface TurnBoundary {
  combatantId: string
  at: TurnEdge
  round: number
}

/** A point in the Combat's timeline: Round, turn index, then 0 for a turn's start and 1 for its end. */
type Moment = [round: number, turn: number, edge: 0 | 1]

function turnIndex(combat: Pick<Combat, 'combatants' | 'grouped'>, combatantId: string | null): number {
  return turnGroups(combat.combatants, combat.grouped).findIndex((t) => t.some((c) => c.id === combatantId))
}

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
  const target = turnIndex(combat, combatantId)
  if (target < 0) throw new Error(`No Combatant with id ${combatantId}`)
  const active = turnIndex(combat, combat.activeId)
  const first = target > active ? combat.round : combat.round + 1
  return { combatantId, at, round: first + rounds - 1 }
}

/**
 * Whether the Combat has reached `boundary`: it is at or before the start of the turn being taken, in the current turn
 * order. Never, once its Combatant has left the turn order.
 */
export function isDue(combat: Combat, boundary: TurnBoundary): boolean {
  const target = turnIndex(combat, boundary.combatantId)
  if (target < 0) return false
  const now: Moment = [combat.round, turnIndex(combat, combat.activeId), 0]
  return compare([boundary.round, target, EDGE[boundary.at]], now) <= 0
}
