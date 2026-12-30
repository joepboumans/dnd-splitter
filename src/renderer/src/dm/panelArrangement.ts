// What is open where on the DM View, and how wide: what is under the Dock and the Combat Tracker. What the Details under
// the tracker show, and so whether they are open, follows the selection (`detailView` in combatTrackerRules.ts). Pure;
// usePanelArrangement.ts holds it, App.tsx draws it.
import { DEFAULT_PANEL_WIDTHS, maxPanelWidth, MIN_PANEL_WIDTH, type PanelWidths, type ResizablePanel } from '../../../shared/panelWidths'
import { HOTBAR_WIDTH, MARGIN, OPTIONS_ROOM } from './hotbarPlace'

/** What can be open under the Dock (GLOSSARY), one thing at a time (ADR-0038). */
export type UnderDock = 'area' | 'onThisMap' | 'fogEdge'

/** The remembered width each has; the Fog Edge and Backdrop menu has one of its own, which the DM can't change. */
export const UNDER_DOCK_WIDTH: Record<UnderDock, ResizablePanel | null> = { area: 'rightPanel', onThisMap: 'rightPanel', fogEdge: null }

export interface PanelArrangement {
  /** What the DM opened under the Dock: "On this Map", or the Fog Edge and Backdrop menu. */
  panel: 'onThisMap' | 'fogEdge' | null
  /** Whether Areas are selected, whose details cover what is open there, or are behind what the DM opened after that. */
  area: 'front' | 'behind' | null
  /** Whether the Combat Tracker is open, and whether the DM closed it, which keeps it closed until they open it again. */
  tracker: { open: boolean; closedByDm: boolean }
  /** The panels' widths, open or not: the app's remembered ones, or the one being dragged. */
  widths: PanelWidths
}

export const initialArrangement: PanelArrangement = {
  panel: null,
  area: null,
  tracker: { open: false, closedByDm: false },
  widths: DEFAULT_PANEL_WIDTHS,
}

/** What shows under the Dock, if anything: what the DM did last. */
export function underDock(now: PanelArrangement): UnderDock | null {
  return now.area && (now.area === 'front' || !now.panel) ? 'area' : now.panel
}

/** Brings what was just opened in front of a selected Area. */
const inFront = (now: PanelArrangement): PanelArrangement => ({ ...now, area: now.area && 'behind' })

/** Areas were selected, or nothing of the kind is any more: their details cover what is open, and give it back. */
export function showSelectedAreas(now: PanelArrangement, selected: boolean): PanelArrangement {
  return { ...now, area: selected ? 'front' : null }
}

const openPanel = (now: PanelArrangement, panel: 'onThisMap' | 'fogEdge'): PanelArrangement => inFront({ ...now, panel })

/** The Dock's "On this Map" button. */
export function toggleOnThisMap(now: PanelArrangement): PanelArrangement {
  return underDock(now) === 'onThisMap' ? closePanel(now) : openPanel(now, 'onThisMap')
}

export function openFogEdge(now: PanelArrangement): PanelArrangement {
  return openPanel(now, 'fogEdge')
}

/** Closes "On this Map" or the Fog Edge and Backdrop menu. */
export function closePanel(now: PanelArrangement): PanelArrangement {
  return { ...now, panel: null }
}

/**
 * After a new model: the Combat Tracker opens by itself once there is a Token, unless the DM closed it (ADR-0015).
 * Combat coming back by Undo or Redo does not open it; only Start combat does ({@link openTracker}).
 */
export function trackerAfterModel(now: PanelArrangement, { tokenCount }: { tokenCount: number }): PanelArrangement {
  return !now.tracker.open && !now.tracker.closedByDm && tokenCount > 0 ? openTracker(now) : now
}

/** Opens the Combat Tracker: T on a closed one, and Start combat, which opens it even after the DM closed it. */
export function openTracker(now: PanelArrangement): PanelArrangement {
  return { ...now, tracker: { open: true, closedByDm: false } }
}

/** The Combat Tracker's close button. */
export function closeTracker(now: PanelArrangement): PanelArrangement {
  return { ...now, tracker: { open: false, closedByDm: true } }
}

/** T: opens a closed Combat Tracker, closes an open one as its close button does. */
export function toggleTracker(now: PanelArrangement): PanelArrangement {
  return now.tracker.open ? closeTracker(now) : openTracker(now)
}

export function resizePanel(now: PanelArrangement, panel: ResizablePanel, width: number): PanelArrangement {
  return { ...now, widths: { ...now.widths, [panel]: width } }
}

/** What the Combat column takes beside its own width: its margin and border (px). */
const COLUMN_EDGES = 12

/**
 * How wide each panel can be at most in a `windowWidth` wide window with `room` px right of the Combat column, so none covers
 * another: what is under the Dock leaves a tool's options their room, and the column ends just before the Hotbar in the middle of
 * the window, which leaves more than the least of both.
 */
export function widestPanels(windowWidth: number, room: number): PanelWidths {
  const within = (panel: ResizablePanel, most: number) => Math.max(MIN_PANEL_WIDTH, Math.min(maxPanelWidth(panel), most))
  const under = room - OPTIONS_ROOM - MARGIN
  return {
    rightPanel: within('rightPanel', under),
    combatColumn: within('combatColumn', Math.floor((windowWidth - HOTBAR_WIDTH) / 2 - MARGIN - COLUMN_EDGES)),
  }
}

/**
 * The widths to draw: those the DM chose, as far as there is room
 * ({@link widestPanels}). The chosen ones are kept, for when there is.
 */
export function shownWidths({ widths }: PanelArrangement, windowWidth: number, room: number): PanelWidths {
  const widest = widestPanels(windowWidth, room)
  const shown = (panel: ResizablePanel) => Math.min(widths[panel], widest[panel])
  return { rightPanel: shown('rightPanel'), combatColumn: shown('combatColumn') }
}
