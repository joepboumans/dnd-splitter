// What is open where on the DM View, and how wide: what is under the Dock and the Combat Tracker. What the Details under
// the tracker show, and so whether they are open, follows the selection (`detailView` in combatTrackerRules.ts). Pure;
// usePanelArrangement.ts holds it, App.tsx draws it.
import { DEFAULT_NOTES_PANE, type NotesPane } from '../../../shared/notesPane'
import { DEFAULT_PANEL_WIDTHS, notesDrawerWidth, type PanelWidths, type ResizablePanel } from '../../../shared/panelWidths'

/** The drawers the Dock opens (ADR-0033); the Notes can also float. */
export type Drawer = 'library' | 'notes'

/** What can be open under the Dock (GLOSSARY), one thing at a time (ADR-0038). */
export type UnderDock = 'area' | 'onThisMap' | 'fogEdge' | Drawer

export interface PanelArrangement {
  /** The open drawer, one at a time. */
  drawer: Drawer | null
  /** Where the Notes drawer sits when open: docked under the Dock, or floating over the Map. */
  notesPane: NotesPane
  /** What else is open under the Dock: "On this Map", or the Fog Edge and Backdrop menu. Never with a docked drawer. */
  panel: 'onThisMap' | 'fogEdge' | null
  /** Whether Areas are selected, whose details cover what is open there, or are behind what the DM opened after that. */
  area: 'front' | 'behind' | null
  /** Whether the Combat Tracker is open, and whether the DM closed it, which keeps it closed until they open it again. */
  tracker: { open: boolean; closedByDm: boolean }
  /** The panels' widths, open or not: the app's remembered ones, or the one being dragged. */
  widths: PanelWidths
}

export const initialArrangement: PanelArrangement = {
  drawer: null,
  notesPane: DEFAULT_NOTES_PANE,
  panel: null,
  area: null,
  tracker: { open: false, closedByDm: false },
  widths: DEFAULT_PANEL_WIDTHS,
}

const docked = ({ drawer, notesPane }: PanelArrangement): Drawer | null => (drawer === 'notes' && notesPane.floating ? null : drawer)

/** What shows under the Dock, if anything: what the DM did last. Floating Notes are not there. */
export function underDock(now: PanelArrangement): UnderDock | null {
  const opened = docked(now) ?? now.panel
  return now.area && (now.area === 'front' || !opened) ? 'area' : opened
}

/** Brings what was just opened in front of a selected Area. */
const inFront = (now: PanelArrangement): PanelArrangement => ({ ...now, area: now.area && 'behind' })

/** Areas were selected, or nothing of the kind is any more: their details cover what is open, and give it back. */
export function selectAreas(now: PanelArrangement, selected: boolean): PanelArrangement {
  return { ...now, area: selected ? 'front' : null }
}

/** L, J, a drawer's button, its ✕ and Esc: closes a drawer that shows, else opens it, in the other one's place. */
export function toggleDrawer(now: PanelArrangement, drawer: Drawer): PanelArrangement {
  const shows = now.drawer === drawer && (docked(now) === null || underDock(now) === drawer)
  return shows ? { ...now, drawer: null } : openDrawer(now, drawer)
}

export function openDrawer(now: PanelArrangement, drawer: Drawer): PanelArrangement {
  const next = { ...now, drawer }
  return docked(next) ? inFront({ ...next, panel: null }) : next
}

const openPanel = (now: PanelArrangement, panel: 'onThisMap' | 'fogEdge'): PanelArrangement => inFront({ ...now, panel, drawer: docked(now) ? null : now.drawer })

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

/** Docks the Notes drawer or floats it over the Map, whether or not it is open. */
export function placeNotes(now: PanelArrangement, notesPane: NotesPane): PanelArrangement {
  const next = { ...now, notesPane }
  const docks = now.drawer === 'notes' && now.notesPane.floating && !notesPane.floating
  return docks ? openDrawer(next, 'notes') : next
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
