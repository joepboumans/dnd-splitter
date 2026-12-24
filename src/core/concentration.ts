// Concentrating (GLOSSARY): the mark on a Combatant holding a concentration spell, at most one each, optionally naming
// the spell and ending like a Condition. Damage to a Concentrating monster calls for a Constitution save; the mark
// ending offers the DM the Effect Markers that Combatant cast. Pure rules; the Session keeps the state.
import type { Combat } from './combat'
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
 * or, once the mark ended, the Effect Markers its Token or PC cast, offered for removal (`markers`), with the id of the mark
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
export function concentrationLabel(mark: { spell?: string | null }): string {
  return mark.spell ? `Concentrating: ${mark.spell}` : 'Concentrating'
}

/** A Combatant's Concentrating mark, if it has one. */
export function concentrationOf(combat: Pick<Combat, 'concentration'> | null, combatantId: string): Concentration | undefined {
  return combat?.concentration?.find((m) => m.combatantId === combatantId)
}

/** The marks with at most one per Combatant, the first kept: a mark brought back by Previous turn never stands beside one set since. */
export function oneMarkEach(marks: Concentration[]): Concentration[] {
  return marks.filter((m, i) => !marks.some((n, j) => j < i && n.combatantId === m.combatantId))
}

/** The notices without a Combatant's save notices, which go once its mark ends. */
export function withoutSaves(notices: ConcentrationNotice[], combatantId: string): ConcentrationNotice[] {
  return notices.filter((n) => !(n.kind === 'save' && n.combatantId === combatantId))
}

/** The notices without the removal offers that `marks` raised as they ended: those marks are back. */
export function withoutOffersOf(notices: ConcentrationNotice[], marks: Concentration[]): ConcentrationNotice[] {
  const back = new Set(marks.map((m) => m.id))
  return notices.filter((n) => !(n.kind === 'markers' && n.markId && back.has(n.markId)))
}
