// What is open where on the DM View, and how wide: the drawer in the right panel's place, the Combat Tracker, the Fog
// Edge and Backdrop menu, and the Detail window's room. What the Detail window shows, and so whether it is open, follows
// the selection (`detailView` in combatTrackerRules.ts). Pure; usePanelArrangement.ts holds it, App.tsx draws it.
import { DEFAULT_NOTES_PANE, type NotesPane } from '../../../shared/notesPane'
import { DEFAULT_PANEL_WIDTHS, notesDrawerWidth, type PanelWidths, type ResizablePanel } from '../../../shared/panelWidths'

/** The drawers that open in the right panel's place (ADR-0033). */
export type Drawer = 'library' | 'notes'

export interface PanelArrangement {
  /** The open drawer, one at a time. */
  drawer: Drawer | null
  /** Where the Notes drawer sits when open: docked in the right panel's place, or floating over the Map. */
  notesPane: NotesPane
  /** Whether the Fog Edge and Backdrop menu is open; it leaves the Map in use. */
  fogEdge: boolean
  /** Whether the Combat Tracker is open, and whether the DM closed it, which keeps it closed until they open it again. */
  tracker: { open: boolean; closedByDm: boolean }
  /** The panels' widths, open or not: the app's remembered ones, or the one being dragged. */
  widths: PanelWidths
}

export const initialArrangement: PanelArrangement = {
  drawer: null,
  notesPane: DEFAULT_NOTES_PANE,
  fogEdge: false,
  tracker: { open: false, closedByDm: false },
  widths: DEFAULT_PANEL_WIDTHS,
}

/** L, J, a drawer's button, its ✕ and Esc: opens a closed drawer, in the other one's place, and closes an open one. */
export function toggleDrawer(now: PanelArrangement, drawer: Drawer): PanelArrangement {
  return { ...now, drawer: now.drawer === drawer ? null : drawer }
}

export function openDrawer(now: PanelArrangement, drawer: Drawer): PanelArrangement {
  return { ...now, drawer }
}

export function closeDrawer(now: PanelArrangement): PanelArrangement {
  return { ...now, drawer: null }
}

/** Docks the Notes drawer or floats it over the Map, whether or not it is open. */
export function placeNotes(now: PanelArrangement, notesPane: NotesPane): PanelArrangement {
  return { ...now, notesPane }
}

export function setFogEdge(now: PanelArrangement, fogEdge: boolean): PanelArrangement {
  return { ...now, fogEdge }
}

/** The one panel on the right of the Map: a docked drawer, else the right panel. A drawer there hides the tool options. */
export function rightPlace({ drawer, notesPane }: PanelArrangement): 'rightPanel' | 'libraryDrawer' | 'notesDrawer' {
  if (drawer === 'library') return 'libraryDrawer'
  return drawer === 'notes' && !notesPane.floating ? 'notesDrawer' : 'rightPanel'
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

/** The widths to draw in a `windowWidth` wide window: the Notes drawer is about half of it until the DM resizes it. */
export function shownWidths({ widths }: PanelArrangement, windowWidth: number): PanelWidths {
  return { ...widths, notesDrawer: notesDrawerWidth(widths.notesDrawer, windowWidth) }
}

/** The least room the Detail window leaves for the boxes on the Map; past that it floats over that room. */
const MIN_MAP_WIDTH = 400

/**
 * Whether the Detail window floats over the room between the panels instead of narrowing it for the boxes there: when
 * docking it would leave less than {@link MIN_MAP_WIDTH}. `space` is the width of that room. The Map never moves for it.
 */
export function detailFloats({ widths }: PanelArrangement, space: number): boolean {
  return space - widths.detailWindow < MIN_MAP_WIDTH
}
