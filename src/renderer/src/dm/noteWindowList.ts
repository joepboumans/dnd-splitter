import type { LibraryKind } from '../../../core/libraryRefs'
import { inTrash } from '../../../core/notePins'
import type { Point } from '../../../core/types'
import { EMPTY_HISTORY, currentNote, moveInHistory, openInHistory, removeFromHistory, type NoteHistory } from './noteHistory'

/** Where to scroll an opened Note: a heading by name, or a line (from 1) the search found. */
export type NoteTarget = { name: string } | { line: number }

/** The room a new Note window takes in the Map host: its default size (`.note-window`, 440×360) and a margin. */
export const NOTE_WINDOW_ROOM = { width: 460, height: 380 }

/** A Library item a Note window shows (#337). */
export interface LibraryItem {
  kind: LibraryKind
  id: string
}

/**
 * A Note window (#318): one Note floating over the DM Map, with its own back/forward through the links followed in it;
 * or one Library item (#337), when `item` is set (its history is then empty).
 */
export interface NoteWindow {
  id: number
  history: NoteHistory
  item?: LibraryItem
  /** Its top left corner in the Map host, in pixels. */
  at: Point
  /** Stacking order: the highest is on top. Kept apart from the list's order so a window's DOM never moves (that would drop the editor's focus). */
  z: number
  /** PROTOTYPE (#355), D: the one window the next item replaces, until it is pinned; and the size it opens at. */
  reader?: boolean
  size?: { w: number; h: number }
  /** Its `z` when it came back after a restart: until it is touched it does not take the focus, so Esc cannot close it. */
  restoredZ?: number
  /** The heading the link that opened it names, or the line (from 1) the search found, to scroll to: a new object each time. */
  heading?: NoteTarget
}

const topZ = (ws: NoteWindow[]) => Math.max(0, ...ws.map((w) => w.z))

export const topNoteWindow = (ws: NoteWindow[]): NoteWindow | undefined => ws.find((w) => w.z === topZ(ws))

export const focusNoteWindow = (ws: NoteWindow[], id: number): NoteWindow[] =>
  ws.find((w) => w.id === id)?.z === topZ(ws) ? ws : ws.map((w) => (w.id === id ? { ...w, z: topZ(ws) + 1 } : w))

/**
 * Opens `path` in a new window at `at`, or brings the window already showing it to the top: one window per Note. Either
 * scrolls to `heading` (or a line), when given.
 */
/** `at`, or moved down and to the right past every open window's corner, so a new window never hides one exactly. */
function cascade(ws: NoteWindow[], at: Point): Point {
  let next = at
  while (ws.some((w) => Math.abs(w.at.x - next.x) < 10 && Math.abs(w.at.y - next.y) < 10)) next = { x: next.x + 30, y: next.y + 30 }
  return next
}

export function openNoteWindow(ws: NoteWindow[], path: string, at: Point, heading?: string | { line: number }): NoteWindow[] {
  const scroll = typeof heading === 'string' ? (heading ? { heading: { name: heading } } : {}) : heading ? { heading } : {}
  const open = ws.find((w) => currentNote(w.history) === path)
  if (open) return focusNoteWindow(ws, open.id).map((w) => (w.id === open.id ? { ...w, ...scroll } : w))
  const id = Math.max(0, ...ws.map((w) => w.id)) + 1
  return [...ws, { id, history: openInHistory(EMPTY_HISTORY, path), at: cascade(ws, at), z: topZ(ws) + 1, ...scroll }]
}

/** Opens a Library item in a new window at `at`, or brings the window already showing it to the top: one window per item. */
export function openLibraryWindow(ws: NoteWindow[], item: LibraryItem, at: Point): NoteWindow[] {
  const open = ws.find((w) => w.item?.kind === item.kind && w.item.id === item.id)
  if (open) return focusNoteWindow(ws, open.id)
  const id = Math.max(0, ...ws.map((w) => w.id)) + 1
  return [...ws, { id, history: EMPTY_HISTORY, item, at: cascade(ws, at), z: topZ(ws) + 1 }]
}

/** PROTOTYPE (#355), D: pins window `id`: the next item no longer replaces it. */
export const keepNoteWindow = (ws: NoteWindow[], id: number | undefined): NoteWindow[] => ws.map((w) => (w.id === id && w.reader ? { ...w, reader: false } : w))

export const closeNoteWindow = (ws: NoteWindow[], id: number): NoteWindow[] => ws.filter((w) => w.id !== id)

/** Moves one window through its history (a link followed, Back, Forward). */
export const stepNoteWindow = (ws: NoteWindow[], id: number, step: (h: NoteHistory) => NoteHistory): NoteWindow[] =>
  ws.map((w) => (w.id === id ? { ...w, history: step(w.history) } : w))

/** After a Note or folder moved from `from` to `to` (into `.trash` when deleted); a window left with no Note closes. */
export const moveInNoteWindows = (ws: NoteWindow[], from: string, to: string): NoteWindow[] =>
  ws
    .map((w) => ({ ...w, history: inTrash(to) ? removeFromHistory(w.history, from) : moveInHistory(w.history, from, to) }))
    .filter((w) => w.item || currentNote(w.history) !== null)
