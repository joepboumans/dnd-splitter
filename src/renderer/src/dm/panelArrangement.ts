// What is open where on the DM View, and how wide: what is under the Dock and the Combat Tracker. What the Details under
// the tracker show, and so whether they are open, follows the selection (`detailView` in combatTrackerRules.ts). Pure;
// usePanelArrangement.ts holds it, App.tsx draws it.
import { DEFAULT_NOTES_PANE, type NotesPane } from '../../../shared/notesPane'
import { DEFAULT_PANEL_WIDTHS, maxPanelWidth, MIN_PANEL_WIDTH, notesDrawerWidth, type PanelWidths, type ResizablePanel } from '../../../shared/panelWidths'
import { HOTBAR_WIDTH, MARGIN, OPTIONS_ROOM } from './hotbarPlace'

/** The drawers the Dock opens (ADR-0033); the Notes can also float. */
export type Drawer = 'library' | 'notes'

/** What can be open under the Dock (GLOSSARY), one thing at a time (ADR-0038). */
export type UnderDock = 'area' | 'onThisMap' | 'fogEdge' | Drawer

/** The remembered width each has; the Fog Edge and Backdrop menu has one of its own, which the DM can't change. */
export const UNDER_DOCK_WIDTH: Record<UnderDock, ResizablePanel | null> = { area: 'rightPanel', onThisMap: 'rightPanel', library: 'libraryDrawer', notes: 'notesDrawer', fogEdge: null }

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
export function showSelectedAreas(now: PanelArrangement, selected: boolean): PanelArrangement {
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
    libraryDrawer: within('libraryDrawer', under),
    notesDrawer: within('notesDrawer', under),
    combatColumn: within('combatColumn', Math.floor((windowWidth - HOTBAR_WIDTH) / 2 - MARGIN - COLUMN_EDGES)),
  }
}

/**
 * The widths to draw: those the DM chose, the Notes drawer about half the window until they do, as far as there is room
 * ({@link widestPanels}). The chosen ones are kept, for when there is.
 */
export function shownWidths({ widths }: PanelArrangement, windowWidth: number, room: number): PanelWidths {
  const chosen = { ...widths, notesDrawer: notesDrawerWidth(widths.notesDrawer, windowWidth) }
  const widest = widestPanels(windowWidth, room)
  const shown = (panel: ResizablePanel) => Math.min(chosen[panel], widest[panel])
  return { rightPanel: shown('rightPanel'), libraryDrawer: shown('libraryDrawer'), notesDrawer: shown('notesDrawer'), combatColumn: shown('combatColumn') }
}
