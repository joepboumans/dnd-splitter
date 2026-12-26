// What is under the Combat Tracker (#391): the turn, the Details of what is selected, or during Combat both, in two tabs.
// Pure: `useCombatTabs` holds it, App and CombatTabBar draw it.
import type { DetailView } from './combatTrackerRules'

export type CombatTab = 'turn' | 'details'

export interface CombatTabs {
  tab: CombatTab
  /** What the Details show, by its id; null while nothing with Details is selected. */
  selected: string | null
}

export const atFirst: CombatTabs = { tab: 'turn', selected: null }

/** What the Details show, by its Token, PC or, for the Lair, Combatant. */
export const detailId = (view: DetailView): string => (view.kind === 'token' ? view.token.id : view.kind === 'pc' ? view.pc.id : view.combatant.id)

/** Its name, for the Details' tab or title. */
export const detailName = (view: DetailView): string => (view.kind === 'token' ? view.token.name : view.kind === 'pc' ? view.pc.name : view.combatant.name)

/**
 * The tabs after a change of the selection or of Combat: something else selected shows its Details, nothing selected the
 * turn. The same thing selected leaves the tab, so a drag of the selected Token does, as does a turn change.
 */
export function followSelection(tabs: CombatTabs, view: DetailView | null, inCombat: boolean): CombatTabs {
  const selected = view && detailId(view)
  const tab = selected === null ? 'turn' : inCombat && selected === tabs.selected ? tabs.tab : 'details'
  return tab === tabs.tab && selected === tabs.selected ? tabs : { tab, selected }
}

/** The DM's click on a tab, or on a Combat Tracker row, which always shows its Details. */
export const pickTab = (tabs: CombatTabs, tab: CombatTab): CombatTabs => ({ ...tabs, tab })

/** What shows, given which of the two there is, and whether both have a tab: only while both are there. */
export function lowerPart(tabs: CombatTabs, there: { turn: boolean; details: boolean }): { shows: CombatTab | null; tabs: boolean } {
  if (there.turn && there.details) return { shows: tabs.tab, tabs: true }
  return { shows: there.turn ? 'turn' : there.details ? 'details' : null, tabs: false }
}
