// The Combat Tracker's rules (ADR-0015): when it is open, what its rows show, and how the detail window sits beside
// it. The components in CombatTracker.tsx and DetailWindow.tsx only draw what these say.

/** Whether the Combat Tracker is open, and whether the DM closed it, which keeps it closed until they open it again. */
export interface TrackerVisibility {
  open: boolean
  closedByDm: boolean
}

/** What the open/close rules look at in a DM Screen model. */
export interface TrackerModelFacts {
  tokenCount: number
  inCombat: boolean
}

export const initialTrackerVisibility: TrackerVisibility = { open: false, closedByDm: false }

/**
 * The Combat Tracker after a new model (`before` is the last one, null for the first): Combat starting always opens
 * it; otherwise it opens by itself once there is a Token, unless the DM closed it.
 */
export function trackerAfterModel(state: TrackerVisibility, before: TrackerModelFacts | null, now: TrackerModelFacts): TrackerVisibility {
  if (now.inCombat && !before?.inCombat) return { open: true, closedByDm: false }
  if (!state.open && !state.closedByDm && now.tokenCount > 0) return { open: true, closedByDm: false }
  return state
}

/** The close button. */
export function closeTracker(): TrackerVisibility {
  return { open: false, closedByDm: true }
}

/** The narrowest the Map gets for the detail window; past that the window floats over it. */
export const MIN_MAP_WIDTH = 400

/**
 * Whether the detail window floats over the Map's left edge instead of pushing it: when docking it would leave the Map
 * narrower than {@link MIN_MAP_WIDTH}. `space` is the width the Map and a docked detail window share.
 */
export function detailWindowFloats(space: number, detailWidth: number): boolean {
  return space - detailWidth < MIN_MAP_WIDTH
}

/** T: opens a closed Combat Tracker, closes an open one as its close button does. */
export function toggleTracker(state: TrackerVisibility): TrackerVisibility {
  return state.open ? closeTracker() : { open: true, closedByDm: false }
}
