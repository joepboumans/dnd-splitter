// Concentrating (GLOSSARY): the mark on a Combatant holding a concentration spell, at most one each, optionally naming
// the spell and ending like a Condition. Damage to a Concentrating monster calls for a Constitution save; the mark
// ending offers the DM the Effect Markers that Combatant cast. Pure rules; the Session keeps the state.
import type { TurnBoundary } from './turnExpiry'

/** The mark on one Combatant: the spell it holds, if the DM named it, ending at `ends` if set. */
export interface Concentration {
  id: string
  combatantId: string
  spell?: string
  ends?: TurnBoundary
}

/**
 * A notice in the Combat Tracker about a Concentrating Combatant: a Concentration save to make after damage (`save`),
 * or, once the mark ended, the Effect Markers its Token cast, offered for removal (`markers`), with the id of the mark
 * whose ending raised it (`markId`, unset in Projects saved before it was kept).
 */
export type ConcentrationNotice =
  | { id: string; kind: 'save'; combatantId: string; dc: number }
  | { id: string; kind: 'markers'; combatantId: string; spell?: string; markerIds: string[]; markId?: string }

/** The Constitution save DC that `damage` calls for: half of it, rounded down, but never below 10. */
export function concentrationSaveDc(damage: number): number {
  return Math.max(10, Math.floor(damage / 2))
}

/** "Concentrating: Hold Person", or "Concentrating" without a spell named. */
export function concentrationLabel(mark: Pick<Concentration, 'spell'>): string {
  return mark.spell ? `Concentrating: ${mark.spell}` : 'Concentrating'
}
