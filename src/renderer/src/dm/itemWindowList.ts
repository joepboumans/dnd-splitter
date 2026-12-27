import type { LibraryKind } from '../../../core/libraryRefs'
import { inTrash } from '../../../core/notePins'
import type { Point, Rect } from '../../../core/types'
import type { Room, Size } from './freeArea'
import { broughtIntoView, freeSpot } from './freeSpot'
import { EMPTY_HISTORY, currentNote, moveInHistory, openInHistory, removeFromHistory, type NoteHistory } from './noteHistory'

/** Where to scroll an opened Note: a heading by name, or a line (from 1) the search found. */
export type NoteTarget = { name: string } | { line: number }

/** A Library item an Item window shows (#337). */
export interface LibraryItem {
  kind: LibraryKind
  id: string
}

/** What to open: a Note or image by its path, or a Library item. */
export type OpenItem = { path: string } | LibraryItem

/**
 * An Item window (#318, #394): one Note floating over the DM Map, with its own back/forward through the links followed in
 * it; or one Library item (#337), when `item` is set (its history is then empty).
 */
export interface ItemWindow {
  id: number
  history: NoteHistory
  item?: LibraryItem
  /** Kept open. The one window that is not is the Reading window, which the next opened item replaces. */
  kept: boolean
  /** Its top left corner in the Map host, in pixels. */
  at: Point
  size: Size
  /** Stacking order: the highest, the one last used, is on top. Kept apart from the list's order so a window's DOM never moves (that would drop the editor's focus). */
  z: number
  /** The heading the link that opened it names, or the line (from 1) the search found, to scroll to: a new object each time. */
  heading?: NoteTarget
}

const topZ = (ws: ItemWindow[]) => Math.max(0, ...ws.map((w) => w.z))
const change = (ws: ItemWindow[], id: number, to: Partial<ItemWindow>) => ws.map((w) => (w.id === id ? { ...w, ...to } : w))
/** On top even when it was already: a new `z` tells its window to take the focus. */
const toFront = (ws: ItemWindow[], id: number, to: Partial<ItemWindow> = {}) => change(ws, id, { ...to, z: topZ(ws) + 1 })

const boxOf = (w: ItemWindow): Rect => ({ ...w.at, ...w.size })
const placed = ({ x, y, width, height }: Rect) => ({ at: { x, y }, size: { width, height } })

/** To the front for an open or a link: whole in the DM View (`view`), also when the DM had dragged it partly off. */
const showAgain = (ws: ItemWindow[], win: ItemWindow, view: Size, to: Partial<ItemWindow> = {}) => toFront(ws, win.id, { ...placed(broughtIntoView(boxOf(win), view)), ...to })

export const topItemWindow = (ws: ItemWindow[]): ItemWindow | undefined => ws.find((w) => w.z === topZ(ws))

/** The DM used window `id`: it comes on top, where it is. */
export const focusItemWindow = (ws: ItemWindow[], id: number): ItemWindow[] => (topItemWindow(ws)?.id === id ? ws : toFront(ws, id))

const shows = (w: ItemWindow, what: OpenItem) => ('path' in what ? !w.item && currentNote(w.history) === what.path : w.item?.kind === what.kind && w.item.id === what.id)

/** The window that shows `path`, other than window `than`. */
const otherWindowOf = (ws: ItemWindow[], path: string | null, than: number): ItemWindow | undefined => (path === null ? undefined : ws.find((w) => w.id !== than && shows(w, { path })))

export interface OpenHow {
  /** What a new window has to fit in; it opens in a free spot there (`freeSpot`, #395). */
  room: Room
  /** What it is opened from, which it leaves in sight: a Note Pin's box. */
  from?: Rect
  /** Open it in a window that is kept open. */
  keep?: boolean
  /** The heading or line to scroll a Note to. */
  target?: NoteTarget
  /** The windows with unsaved edits, which are never replaced. */
  unsaved?: ReadonlySet<number>
}

/**
 * Opens an item (#394). One window per item: one already open comes to the front, and stays kept or not unless `keep`. Else
 * the item replaces the Reading window's, at its place and size. Either is then whole in the DM View (`broughtIntoView`). With `keep`, or without a Reading window, it opens in a
 * new window in a free spot; a Reading window with unsaved edits stays as it is, kept open from then on.
 */
export function openItemWindow(ws: ItemWindow[], what: OpenItem, { room, from, keep = false, target, unsaved }: OpenHow): ItemWindow[] {
  const scroll = target && { heading: target }
  const open = ws.find((w) => shows(w, what))
  if (open) return showAgain(ws, open, room.window, { ...scroll, kept: open.kept || keep })
  const reading = keep ? undefined : ws.find((w) => !w.kept)
  const replaced = reading && !unsaved?.has(reading.id) ? reading : undefined
  const place = replaced ? broughtIntoView(boxOf(replaced), room.window) : freeSpot(room, ws.map(boxOf), from)
  const opened: ItemWindow = {
    // A replaced window's successor is a new one, so nothing of the last item (its scroll, its Edit) stays in it.
    id: Math.max(0, ...ws.map((w) => w.id)) + 1,
    ...('path' in what ? { history: openInHistory(EMPTY_HISTORY, what.path) } : { history: EMPTY_HISTORY, item: { kind: what.kind, id: what.id } }),
    kept: keep,
    ...placed(place),
    z: topZ(ws) + 1,
    ...scroll,
  }
  if (replaced) return ws.map((w) => (w === replaced ? opened : w))
  return [...(reading ? keepItemWindow(ws, reading.id) : ws), opened]
}

/** Keep open: the next item opens beside this window. */
export const keepItemWindow = (ws: ItemWindow[], id: number): ItemWindow[] => change(ws, id, { kept: true })

/** The Keep open button: keeps the Reading window; a kept window becomes the Reading window, and the one there was is kept. */
export const toggleKept = (ws: ItemWindow[], id: number): ItemWindow[] => ws.map((w) => (w.id === id ? { ...w, kept: !w.kept } : w.kept ? w : { ...w, kept: true }))

/** The window Esc closes: the one with the focus (`inside`), kept open or not; from the Map (null) the Reading window. */
export const closedByEsc = (ws: ItemWindow[], inside: number | null): number | null => ws.find((w) => (inside === null ? !w.kept : w.id === inside))?.id ?? null

export const moveItemWindow = (ws: ItemWindow[], id: number, at: Point): ItemWindow[] => change(ws, id, { at })

export const resizeItemWindow = (ws: ItemWindow[], id: number, size: Size): ItemWindow[] =>
  ws.some((w) => w.id === id && (w.size.width !== size.width || w.size.height !== size.height)) ? change(ws, id, { size }) : ws

/**
 * Where a step (a link followed, Back, Forward) takes window `win`: Back and Forward go past the Notes other windows show.
 * When every Note that way is open in another window, that window (`front`) comes to the front instead.
 */
export function stepOf(ws: ItemWindow[], win: ItemWindow, step: (h: NoteHistory) => NoteHistory): { history: NoteHistory } | { front: ItemWindow } {
  let history = step(win.history)
  const front = otherWindowOf(ws, currentNote(history), win.id)
  while (otherWindowOf(ws, currentNote(history), win.id)) {
    const next = step(history)
    if (next === history) return { front: front! }
    history = next
  }
  return { history }
}

/** Moves one window through its history, or brings the window that shows the Note to the front (`stepOf`), whole in a DM View of `view`. */
export function stepItemWindow(ws: ItemWindow[], id: number, step: (h: NoteHistory) => NoteHistory, view: Size, target?: NoteTarget): ItemWindow[] {
  const from = ws.find((w) => w.id === id)
  if (!from) return ws
  const to = stepOf(ws, from, step)
  return 'front' in to ? showAgain(ws, to.front, view, target && { heading: target }) : change(ws, id, { history: to.history, heading: target })
}

/**
 * After a Note or folder moved from `from` to `to` (into `.trash` when deleted). A window whose Note was deleted goes back to
 * the nearest earlier Note that no other window shows; one left with no Note closes.
 */
export function moveInItemWindows(ws: ItemWindow[], from: string, to: string): ItemWindow[] {
  if (!inTrash(to)) return ws.map((w) => ({ ...w, history: moveInHistory(w.history, from, to) }))
  let left = ws.map((w) => ({ ...w, history: removeFromHistory(w.history, from) }))
  for (const { id, history } of ws) {
    const win = left.find((w) => w.id === id)!
    if (win.item || currentNote(win.history) === currentNote(history)) continue
    let { at } = win.history
    while (at >= 0 && otherWindowOf(left, win.history.paths[at], id)) at--
    left = change(left, id, { history: { ...win.history, at } })
  }
  return left.filter((w) => w.item || currentNote(w.history) !== null)
}

/** After window `id`'s Library item was saved: it may have another id (a built-in Spell saved as a Library copy). */
export const showSavedItem = (ws: ItemWindow[], id: number, itemId: string): ItemWindow[] =>
  ws.map((w) => (w.id === id && w.item ? { ...w, item: { ...w.item, id: itemId } } : w))
