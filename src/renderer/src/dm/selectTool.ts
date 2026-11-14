import type { CombatantView, CombatView, Command } from '../../../core/types'

export interface Selection {
  areaIds: string[]
  markerId: string | null
  /** The selected Token; left out when none is. */
  tokenId?: string | null
  /** A selected PC or Lair Combatant, which has no Token (ADR-0014); left out when none is. */
  combatantId?: string | null
}

/** Nothing selected. */
export const emptySelection: Selection = { areaIds: [], markerId: null }

/** Only the given Areas selected. */
export function selectAreas(areaIds: string[]): Selection {
  return { areaIds, markerId: null }
}

/** Only the given Effect Marker selected. */
export function selectMarker(markerId: string): Selection {
  return { areaIds: [], markerId }
}

/** Only the given Token selected. */
export function selectToken(tokenId: string): Selection {
  return { areaIds: [], markerId: null, tokenId }
}

/** A Combatant chosen in the Tracker Bar: a monster's Token, as a click on the Map does; a PC or the Lair itself. */
export function selectCombatant(combatant: Pick<CombatantView, 'id' | 'tokenId'>): Selection {
  if (combatant.tokenId) return selectToken(combatant.tokenId)
  return { areaIds: [], markerId: null, combatantId: combatant.id }
}

/**
 * After Next or Previous turn (ADR-0014): the new active Combatant, whatever the DM had selected, so its Combatant
 * panel opens. In a grouped turn, its first living Combatant. With nobody active the selection stays.
 */
export function followTurn(combat: CombatView | null, selection: Selection): Selection {
  const active = combat?.combatants.filter((c) => c.active) ?? []
  const next = active.find((c) => !c.dead) ?? active[0]
  return next ? selectCombatant(next) : selection
}

/** Which turn a Combat is on: its round and active Combatants. Null outside Combat. */
export function turnOf(combat: CombatView | null): string | null {
  if (!combat) return null
  return `${combat.round}:${combat.combatants
    .filter((c) => c.active)
    .map((c) => c.id)
    .join(',')}`
}

/**
 * A model arriving after Next or Previous turn was sent on `turnAtDispatch`: the selection to follow the turn
 * (see {@link followTurn}) when this model is the turn's own result, its turn having moved; null while the turn has
 * not moved yet, so an unrelated model arriving first does not take the follow.
 */
export function followTurnAfter(turnAtDispatch: string | null, combat: CombatView | null, selection: Selection): Selection | null {
  if (turnOf(combat) === turnAtDispatch) return null
  return followTurn(combat, selection)
}

/** A single click on an Area in the Select tool. Never changes Reveal State. Shift adds/removes it from the selection. */
export function clickArea(selection: Selection, areaId: string, shift: boolean): Selection {
  if (!shift) return selectAreas([areaId])
  const { areaIds } = selection
  return { ...selection, areaIds: areaIds.includes(areaId) ? areaIds.filter((id) => id !== areaId) : [...areaIds, areaId] }
}

/** A double-click on an Area in the Select tool: toggles that one Area's Reveal State and leaves it selected. */
export function doubleClickArea(selection: Selection, area: { id: string; revealed: boolean }): { selection: Selection; command: Command } {
  const command: Command = { type: 'setRevealed', areaIds: [area.id], revealed: !area.revealed }
  if (selection.areaIds.includes(area.id)) return { selection, command }
  return { selection: selectAreas([area.id]), command }
}
