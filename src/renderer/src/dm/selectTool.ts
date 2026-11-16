import type { CombatantView, CombatView, Command } from '../../../core/types'

export interface Selection {
  areaIds: string[]
  markerId: string | null
  /** The selected Token, the one the detail window shows; left out when none is. */
  tokenId?: string | null
  /**
   * Two or more Tokens selected together with Ctrl/Shift-click on Combat Tracker rows (ADR-0015), `tokenId` among them;
   * left out when only one is.
   */
  tokenIds?: string[]
  /** The Token row Shift-click selects from (the last one clicked without Shift); left out when none is. */
  anchorTokenId?: string
  /** A selected PC, in or out of Combat (ADR-0015); left out when none is. */
  pcId?: string | null
  /** The selected Lair Combatant, which has no Token or PC; left out when none is. */
  combatantId?: string | null
  /** The selected Map Piece (ADR-0017), which the Map Pieces and Calibrate tools act on; left out when none is. */
  mapPieceId?: string | null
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

/** Only the given Map Piece selected (ADR-0017). */
export function selectMapPiece(mapPieceId: string): Selection {
  return { areaIds: [], markerId: null, mapPieceId }
}

/** Only the given PC selected. */
export function selectPc(pcId: string): Selection {
  return { areaIds: [], markerId: null, pcId }
}

/**
 * A Combatant chosen in the Combat Tracker: a monster's Token, as a click on the Map does; a PC by its PC, so its row
 * stays selected when it joins or leaves Combat; the Lair itself.
 */
export function selectCombatant(combatant: Pick<CombatantView, 'id' | 'tokenId'> & { pcId?: string | null }): Selection {
  if (combatant.tokenId) return selectToken(combatant.tokenId)
  if (combatant.pcId) return selectPc(combatant.pcId)
  return { areaIds: [], markerId: null, combatantId: combatant.id }
}

/** Whether a Combatant is selected: a monster through its Token, a PC through its PC, the Lair itself (see {@link selectCombatant}). */
export function isCombatantSelected(selection: Selection, combatant: Pick<CombatantView, 'id' | 'tokenId'> & { pcId?: string | null }): boolean {
  if (combatant.tokenId) return selection.tokenId === combatant.tokenId
  if (combatant.pcId) return selection.pcId === combatant.pcId
  return selection.combatantId === combatant.id
}

/**
 * The selection without the Areas, Effect Marker, Token, PC and Combatant that no longer exist in `model` (after undo,
 * delete or opening another Project); the very same selection when nothing was dropped.
 */
export function pruneSelection(
  selection: Selection,
  model: {
    areas: { id: string }[]
    effectMarkers: { id: string }[]
    tokens: { id: string }[]
    pcs?: { id: string }[]
    combat?: { combatants: { id: string }[] } | null
    map?: { pieces: { id: string }[] } | null
  },
): Selection {
  const has = (items: { id: string }[] | undefined, id: string | null | undefined) => !!id && !!items?.some((x) => x.id === id)
  const areaIds = selection.areaIds.filter((id) => has(model.areas, id))
  const markerId = has(model.effectMarkers, selection.markerId) ? selection.markerId : null
  const tokenId = has(model.tokens, selection.tokenId) ? selection.tokenId! : null
  const pcId = has(model.pcs, selection.pcId) ? selection.pcId! : null
  const combatantId = has(model.combat?.combatants, selection.combatantId) ? selection.combatantId! : null
  const mapPieceId = has(model.map?.pieces, selection.mapPieceId) ? selection.mapPieceId! : null
  const tokenIds = selection.tokenIds?.filter((id) => has(model.tokens, id))
  const anchorTokenId = has(model.tokens, selection.anchorTokenId) ? selection.anchorTokenId : undefined
  const unchanged =
    (tokenIds?.length ?? 0) === (selection.tokenIds?.length ?? 0) &&
    anchorTokenId === selection.anchorTokenId &&
    areaIds.length === selection.areaIds.length &&
    markerId === selection.markerId &&
    tokenId === (selection.tokenId ?? null) &&
    pcId === (selection.pcId ?? null) &&
    combatantId === (selection.combatantId ?? null) &&
    mapPieceId === (selection.mapPieceId ?? null)
  if (unchanged) return selection
  return {
    areaIds,
    markerId,
    ...(tokenId ? { tokenId } : {}),
    ...(tokenIds && tokenIds.length > 1 ? { tokenIds } : {}),
    ...(anchorTokenId ? { anchorTokenId } : {}),
    ...(pcId ? { pcId } : {}),
    ...(combatantId ? { combatantId } : {}),
    ...(mapPieceId ? { mapPieceId } : {}),
  }
}

/**
 * After Next or Previous turn (ADR-0014): the new active Combatant, whatever the DM had selected, so its detail
 * window opens. In a Group's turn, the member taking it (ADR-0015). With nobody active the selection stays.
 */
export function followTurn(combat: CombatView | null, selection: Selection): Selection {
  const next = combat?.combatants.find((c) => c.active)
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
