import type { LibraryKind } from '../../../core/libraryRefs'
import { inTrash } from '../../../core/notePins'
import type { Point } from '../../../core/types'
import { EMPTY_HISTORY, currentNote, moveInHistory, openInHistory, removeFromHistory, type NoteHistory } from './noteHistory'

/** Where to scroll an opened Note: a heading by name, or a line (from 1) the search found. */
export type NoteTarget = { name: string } | { line: number }

/** The room a new Item window takes in the Map host: its default size (`.item-window`, 440×360) and a margin. */
export const ITEM_WINDOW_ROOM = { width: 460, height: 380 }

/** A Library item an Item window shows (#337). */
export interface LibraryItem {
  kind: LibraryKind
  id: string
}

/**
 * An Item window (#318): one Note floating over the DM Map, with its own back/forward through the links followed in it;
 * or one Library item (#337), when `item` is set (its history is then empty).
 */
export interface ItemWindow {
  id: number
  history: NoteHistory
  item?: LibraryItem
  /** Its top left corner in the Map host, in pixels. */
  at: Point
  /** Stacking order: the highest is on top. Kept apart from the list's order so a window's DOM never moves (that would drop the editor's focus). */
  z: number
  /** The heading the link that opened it names, or the line (from 1) the search found, to scroll to: a new object each time. */
  heading?: NoteTarget
}

const topZ = (ws: ItemWindow[]) => Math.max(0, ...ws.map((w) => w.z))

export const topItemWindow = (ws: ItemWindow[]): ItemWindow | undefined => ws.find((w) => w.z === topZ(ws))

export const focusItemWindow = (ws: ItemWindow[], id: number): ItemWindow[] =>
  ws.find((w) => w.id === id)?.z === topZ(ws) ? ws : ws.map((w) => (w.id === id ? { ...w, z: topZ(ws) + 1 } : w))

/**
 * Opens `path` in a new window at `at`, or brings the window already showing it to the top: one window per Note. Either
 * scrolls to `heading` (or a line), when given.
 */
/** `at`, or moved down and to the right past every open window's corner, so a new window never hides one exactly. */
function cascade(ws: ItemWindow[], at: Point): Point {
  let next = at
  while (ws.some((w) => Math.abs(w.at.x - next.x) < 10 && Math.abs(w.at.y - next.y) < 10)) next = { x: next.x + 30, y: next.y + 30 }
  return next
}

export function openItemWindow(ws: ItemWindow[], path: string, at: Point, heading?: string | { line: number }): ItemWindow[] {
  const scroll = typeof heading === 'string' ? (heading ? { heading: { name: heading } } : {}) : heading ? { heading } : {}
  const open = ws.find((w) => currentNote(w.history) === path)
  if (open) return focusItemWindow(ws, open.id).map((w) => (w.id === open.id ? { ...w, ...scroll } : w))
  const id = Math.max(0, ...ws.map((w) => w.id)) + 1
  return [...ws, { id, history: openInHistory(EMPTY_HISTORY, path), at: cascade(ws, at), z: topZ(ws) + 1, ...scroll }]
}

/** Opens a Library item in a new window at `at`, or brings the window already showing it to the top: one window per item. */
export function openLibraryWindow(ws: ItemWindow[], item: LibraryItem, at: Point): ItemWindow[] {
  const open = ws.find((w) => w.item?.kind === item.kind && w.item.id === item.id)
  if (open) return focusItemWindow(ws, open.id)
  const id = Math.max(0, ...ws.map((w) => w.id)) + 1
  return [...ws, { id, history: EMPTY_HISTORY, item, at: cascade(ws, at), z: topZ(ws) + 1 }]
}

export const closeItemWindow = (ws: ItemWindow[], id: number): ItemWindow[] => ws.filter((w) => w.id !== id)

/** Moves one window through its history (a link followed, Back, Forward). */
export const stepItemWindow = (ws: ItemWindow[], id: number, step: (h: NoteHistory) => NoteHistory): ItemWindow[] =>
  ws.map((w) => (w.id === id ? { ...w, history: step(w.history) } : w))

/** After a Note or folder moved from `from` to `to` (into `.trash` when deleted); a window left with no Note closes. */
export const moveInItemWindows = (ws: ItemWindow[], from: string, to: string): ItemWindow[] =>
  ws
    .map((w) => ({ ...w, history: inTrash(to) ? removeFromHistory(w.history, from) : moveInHistory(w.history, from, to) }))
    .filter((w) => w.item || currentNote(w.history) !== null)
