import { useCallback, useState } from 'react'
import { NOTHING_SELECTED, followSelection, pickTab, type CombatTab, type CombatTabs } from './combatTabs'
import type { DetailView } from './combatTrackerRules'

/** The tab that is open under the Combat Tracker, and the DM's choice of one. */
export function useCombatTabs(view: DetailView | null, inCombat: boolean): [CombatTabs, (tab: CombatTab) => void] {
  const [tabs, setTabs] = useState(NOTHING_SELECTED)
  // Worked out while drawing, so something just selected never shows the turn first.
  const now = followSelection(tabs, view, inCombat)
  if (now !== tabs) setTabs(now)
  const pick = useCallback((tab: CombatTab) => setTabs((tabs) => pickTab(tabs, tab)), [])
  return [now, pick]
}
