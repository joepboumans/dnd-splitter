// When something tied to a turn boundary ends (ADR-0013): an Effect Marker's duration, and the same rule Conditions
// use. Pure; keyed by Combatant rather than by place in the order, so dragging Combatants around never moves it.
import { turnGroups, type Combat } from './combat'

/** Ends at the start or end of a Combatant's turn in a given Round. */
export interface TurnExpiry {
  combatantId: string
  at: 'start' | 'end'
  round: number
}

/**
 * Whether the boundary has passed with the turn now being taken: the start of the active turn has happened, and so
 * has the end of every turn before it. False when its Combatant is no longer in the turn order.
 */
export function hasExpired(expiry: TurnExpiry, combat: Pick<Combat, 'round' | 'activeId' | 'combatants' | 'grouped'>): boolean {
  const turns = turnGroups(combat.combatants, combat.grouped)
  const turnOf = (id: string | null) => turns.findIndex((t) => t.some((c) => c.id === id))
  const turn = turnOf(expiry.combatantId)
  const active = turnOf(combat.activeId)
  if (turn < 0 || active < 0) return false
  // Each turn has two boundaries, start then end; compare positions in the whole Combat.
  const position = (round: number, index: number, end: boolean) => (round * turns.length + index) * 2 + (end ? 1 : 0)
  return position(expiry.round, turn, expiry.at === 'end') <= position(combat.round, active, false)
}

/** The boundary `rounds` Rounds from now at the start of a Combatant's turn, as a spell's duration counts. */
export function startOfTurnAfter(combat: Pick<Combat, 'round'>, combatantId: string, rounds: number): TurnExpiry {
  return { combatantId, at: 'start', round: combat.round + rounds }
}

/** The end of the turn being taken: when an instantaneous effect is done. Null with nobody's turn. */
export function endOfActiveTurn(combat: Pick<Combat, 'round' | 'activeId'>): TurnExpiry | null {
  return combat.activeId ? { combatantId: combat.activeId, at: 'end', round: combat.round } : null
}
