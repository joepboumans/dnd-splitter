import type { Command } from '../../../core/types'

export interface Selection {
  areaIds: string[]
  markerId: string | null
  /** The selected Token; left out when none is. */
  tokenId?: string | null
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
