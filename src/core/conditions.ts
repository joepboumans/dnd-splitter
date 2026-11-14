// Conditions on Combatants (ADR-0013): the 15 5e conditions and the DM's free-text tags, each with an optional duration.
import type { TurnBoundary } from './turnExpiry'

/** The 15 conditions of the 5e rules, by id; players see these as icons on the Turn Order Strip. */
export const FIVE_E_CONDITIONS = [
  'blinded',
  'charmed',
  'deafened',
  'exhaustion',
  'frightened',
  'grappled',
  'incapacitated',
  'invisible',
  'paralyzed',
  'petrified',
  'poisoned',
  'prone',
  'restrained',
  'stunned',
  'unconscious',
] as const
export type FiveECondition = (typeof FIVE_E_CONDITIONS)[number]

export function isFiveECondition(id: unknown): id is FiveECondition {
  return (FIVE_E_CONDITIONS as readonly unknown[]).includes(id)
}

/** "Blinded" for `blinded`. */
export function fiveELabel(id: FiveECondition): string {
  return id[0].toUpperCase() + id.slice(1)
}

/** A Condition on one Combatant: a 5e condition or a free-text tag (DM-only), ending at `ends` if set. */
export type Condition = { id: string; combatantId: string; ends?: TurnBoundary } & ({ kind: '5e'; condition: FiveECondition } | { kind: 'tag'; tag: string })

export function conditionLabel(c: Condition): string {
  return c.kind === '5e' ? fiveELabel(c.condition) : c.tag
}
