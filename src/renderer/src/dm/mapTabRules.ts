import type { Command, DmScreenModel, MapTabView } from '../../../core/types'

/**
 * The Send button's warning when players see another Map than the open one, so Send switches them: "Send: players
 * switch to Cave". Null while players see the open Map, or nothing yet (a black Player Screen).
 */
export function sendWarning(model: Pick<DmScreenModel, 'maps' | 'openMapId' | 'shownMapId'>): string | null {
  const name = switchTo(model)
  return name && `Send: players switch to ${name}`
}

/** The open Map's name when players see another Map, so Send switches them to it; null otherwise. */
export function switchTo(model: Pick<DmScreenModel, 'maps' | 'openMapId' | 'shownMapId'>): string | null {
  if (!model.shownMapId || model.shownMapId === model.openMapId) return null
  return model.maps.find((m) => m.id === model.openMapId)?.name ?? null
}

/**
 * The question Delete in a Map tab's menu asks first: "Delete Cave and its 6 Tokens (2 in Combat) and 3 Areas?". The
 * Combatants of its Tokens leave Combat at once, while players keep seeing the Map until the next Send.
 */
export function deleteMapQuestion(tab: MapTabView): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  const inCombat = tab.inCombatCount > 0 ? ` (${tab.inCombatCount} in Combat)` : ''
  const parts = [tab.tokenCount > 0 && plural(tab.tokenCount, 'Token') + inCombat, tab.areaCount > 0 && plural(tab.areaCount, 'Area')].filter(Boolean)
  return parts.length > 0 ? `Delete ${tab.name} and its ${parts.join(' and ')}?` : `Delete ${tab.name}?`
}

/** Move left (-1) or Move right (1) in a Map tab's menu; null at that end of the tab row. */
export function moveMapCommand(maps: MapTabView[], mapId: string, by: -1 | 1): Command | null {
  const index = maps.findIndex((m) => m.id === mapId)
  const toIndex = index + by
  if (index < 0 || toIndex < 0 || toIndex >= maps.length) return null
  return { type: 'reorderMaps', mapId, toIndex }
}

/** One choice of Move to Map: a Map other than the open one, and the command that moves the Token there. */
export interface MoveToMapChoice {
  name: string
  command: Command
}

/** What Move to Map offers for a Token on the open Map: every other Map, in tab order; none in a Project of one Map. */
export function moveToMapChoices(model: Pick<DmScreenModel, 'maps' | 'openMapId'>, tokenId: string): MoveToMapChoice[] {
  return model.maps.filter((m) => m.id !== model.openMapId).map((m) => ({ name: m.name, command: { type: 'moveTokenToMap', tokenId, mapId: m.id } }))
}
