import { DAMAGE_TYPES } from '../../../core/areaEffects'
import { capitalise } from '../../../core/library'
import type { LibraryFeatureTemplate } from '../../../core/libraryFeatureTemplates'
import { libraryEntries } from '../../../core/libraryRefs'
import { fileKind } from '../../../core/noteLinks'
import { inTrash } from '../../../core/notePins'
import type { Point, Rect } from '../../../core/types'
import type { BoardView, ItemKind } from '../../../core/windowArrangement'
import { clampFloat } from '../../../shared/floatRect'
import type { Room, Size } from './freeArea'
import { boardSpot, freeSpot } from './freeSpot'
import { EMPTY_HISTORY, currentNote, moveInHistory, openInHistory, removeFromHistory, type NoteHistory } from './noteHistory'

/** Where to scroll an opened Note: a heading by name, or a line (from 1) the search found. */
export type NoteTarget = { name: string } | { line: number }

/** The least an Item window can be used at, and the window of a Story Board. */
const ITEM_WINDOW_LEAST = { w: 280, h: 180 }
const BOARD_WINDOW_LEAST = { w: 420, h: 300 }

export type { ItemKind }

/** An item of the Library by which its window is found: a Library reference's entry is one. */
export interface NamedItem {
  kind: ItemKind
  id: string
  name: string
}

/** Everything in `library` that has an Item window. */
export const libraryItems = (library: Parameters<typeof libraryEntries>[0] & { featureTemplates: readonly LibraryFeatureTemplate[] }): NamedItem[] => [
  ...libraryEntries(library),
  ...library.featureTemplates.map(({ id, name }): NamedItem => ({ kind: 'Feature Template', id, name })),
  ...DAMAGE_TYPES.map((type): NamedItem => ({ kind: 'Marker Texture', id: type, name: capitalise(type) })),
]

/** What the button and the editor for a new item of `kind` are called. */
export const newItemName = (kind: ItemKind) => `New ${kind === 'Condition' ? 'Custom Condition' : kind}`

/** The question before unsaved edits of a `kind` are lost; a Library item is saved only by its editor's own button. */
export const unsavedItem = (kind: string) => `${kind === 'Lair Actions' ? 'These Lair Actions have' : `This ${kind} has`} edits you have not saved. Leave without saving?`

/** A Library item an Item window shows (#337). */
export interface LibraryItem {
  kind: ItemKind
  /** Null for a new item, until it is saved; a Feature Template's id (`featureTemplateId`), a Marker Texture's damage type. */
  id: string | null
  /** The last name the Library had for it, by which its window is found where its id is another (#401); its window shows the one it has now. */
  name?: string
}

/** A PC's Character Sheet an Item window shows (#402), by the PC's id: no item of the Vault. */
export interface SheetItem {
  kind: 'Character Sheet'
  id: string
}

/** What to open: a Note or image by its path, a Library item or a Character Sheet. */
export type OpenItem = { path: string } | LibraryItem | SheetItem

/**
 * An Item window (#318, #394): one Note floating over the DM Map, with its own back/forward through the links followed in
 * it; or one Library item (#337) or Character Sheet (#402), when `item` is set (its history is then empty).
 */
export interface ItemWindow {
  id: number
  history: NoteHistory
  item?: LibraryItem | SheetItem
  /** Kept open. The one window that is not is the Reading window, which the next opened item replaces. */
  kept: boolean
  /** Its top left corner in the Map host, in pixels. */
  at: Point
  size: Size
  /** Stacking order: the highest, the one last used, is on top. Kept apart from the list's order so a window's DOM never moves (that would drop the editor's focus). */
  z: number
  /** The heading the link that opened it names, or the line (from 1) the search found, to scroll to: a new object each time. */
  heading?: NoteTarget
  /** It came to the front without taking the focus, which stays on the row of the Notes tree the DM clicked, or where it was when the window came back with its Project (#401). */
  quiet?: boolean
  /** Where a Story Board is moved and zoomed to; none until it is drawn. */
  view?: BoardView
  /** It fills the DM View, a Story Board only (#530); `at` and `size` are those of the window it goes back to. */
  full?: boolean
}

/**
 * The highest place in the stack, with `othersZ`, the highest of what is in the stack but not in `ws`: the Vault, or a window that
 * waits unseen for its folder (`Floating.waiting`). Every function that stacks a window asks for it, or that could end up under those.
 */
export const topZ = (ws: ItemWindow[], othersZ: number) => Math.max(othersZ, ...ws.map((w) => w.z))
const change = (ws: ItemWindow[], id: number, to: Partial<ItemWindow>) => ws.map((w) => (w.id === id ? { ...w, ...to } : w))
/** On top even when it was already: a new `z` tells its window to take the focus, unless `quiet`. */
const toFront = (ws: ItemWindow[], id: number, othersZ: number, to: Partial<ItemWindow> = {}) => change(ws, id, { quiet: false, ...to, z: topZ(ws, othersZ) + 1 })

const isBoardPath = (path: string | null) => path !== null && fileKind(path) === 'Story Board'
/** Whether window `w` shows a Story Board (#524): always kept open, as it is no Note to read and go on from. */
export const isBoardWindow = (w: Pick<ItemWindow, 'item' | 'history'>) => !w.item && isBoardPath(currentNote(w.history))
/** The Story Board that fills the DM View; of several the one last used, which covers the others. */
export const coveringBoard = (ws: readonly ItemWindow[]): ItemWindow | undefined => ws.filter((w) => w.full).sort((a, b) => b.z - a.z)[0]
/** Where window `w` is drawn in the stack: in full screen under all the others and the Vault, whatever was used last. */
export const drawnZ = (w: ItemWindow) => (w.full ? w.z - 1_000_000 : w.z)
/** The least window `w` can be used at. */
export const leastOf = (w: ItemWindow) => (isBoardWindow(w) ? BOARD_WINDOW_LEAST : ITEM_WINDOW_LEAST)

/** Where window `w` is drawn in the `room` there is now (`FloatingBox`), which the place the DM left it at may lie partly outside. */
const drawnBox = (win: ItemWindow, { window, top }: Room): Rect => {
  const { at, size } = win
  const { x, y, w: width, h: height } = clampFloat({ ...at, w: size.width, h: size.height }, { y: top, width: window.width, height: window.height - top }, leastOf(win))
  return { x, y, width, height }
}

/** The window on top; undefined when the Vault or a window that waits is. */
export const topItemWindow = (ws: ItemWindow[], othersZ: number): ItemWindow | undefined => ws.find((w) => w.z === topZ(ws, othersZ))

/** The DM used window `id`: it comes on top, the Vault included. */
export const focusItemWindow = (ws: ItemWindow[], id: number, othersZ: number): ItemWindow[] => (topItemWindow(ws, othersZ)?.id === id ? ws : toFront(ws, id, othersZ))

const placed = ({ x, y, width, height }: Rect) => ({ at: { x, y }, size: { width, height } })

/** Whether window `w` shows `what`. */
export const shows = (w: ItemWindow, what: OpenItem) => ('path' in what ? !w.item && currentNote(w.history) === what.path : w.item?.kind === what.kind && w.item.id === what.id)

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
  /** Leave the focus where it is. */
  quiet?: boolean
  /** The windows with unsaved edits, which are never replaced. */
  unsaved?: ReadonlySet<number>
  /** The highest place in the stack of the Vault and the windows that wait (`topZ`); the opened window goes above it. */
  othersZ: number
  /** The Story Boards that are closed, as they were left (`Floating.closed`): one of them opens there again. */
  closed?: readonly ItemWindow[]
}

/**
 * Opens an item (#394). One window per item: one already open comes to the front, and stays kept or not unless `keep`. Else
 * the item replaces the Reading window's, at its place and size, and a Note there goes on from the Notes read before it (Back). With `keep`, or without a Reading window, it opens in a new window
 * in a free spot; a Reading window with unsaved edits stays as it is, kept open from then on. A Story Board's window is always kept open, and large (`boardSpot`) or as it was left.
 */
export function openItemWindow(ws: ItemWindow[], what: OpenItem, { room, from, keep: asked = false, target, quiet = false, unsaved, othersZ, closed }: OpenHow): ItemWindow[] {
  const board = 'path' in what && isBoardPath(what.path)
  const keep = asked || board
  const scroll = target && { heading: target }
  const open = ws.find((w) => shows(w, what))
  if (open) return toFront(ws, open.id, othersZ, { ...scroll, quiet, kept: open.kept || keep })
  const reading = keep ? undefined : ws.find((w) => !w.kept)
  const replaced = reading && !unsaved?.has(reading.id) ? reading : undefined
  const left = closed?.find((w) => shows(w, what))
  const place = left ? { at: left.at, size: left.size, view: left.view } : replaced ? { at: replaced.at, size: replaced.size } : placed(board ? boardSpot(room, BOARD_WINDOW_LEAST) : freeSpot(room, ws.map((w) => drawnBox(w, room)), from))
  const opened: ItemWindow = {
    // A replaced window's successor is a new one, so nothing of the last item (its scroll, its Edit) stays in it.
    id: Math.max(0, ...ws.map((w) => w.id)) + 1,
    ...('path' in what ? { history: openInHistory(replaced?.history ?? EMPTY_HISTORY, what.path) } : { history: EMPTY_HISTORY, item: what }),
    kept: keep,
    ...place,
    z: topZ(ws, othersZ) + 1,
    quiet,
    ...scroll,
  }
  if (replaced) return ws.map((w) => (w === replaced ? opened : w))
  return [...(reading ? keepItemWindow(ws, reading.id) : ws), opened]
}

/** Keep open: the next item opens beside this window. */
export const keepItemWindow = (ws: ItemWindow[], id: number): ItemWindow[] => change(ws, id, { kept: true })

/** The Keep open button: keeps the Reading window; a kept window becomes the Reading window, and the one there was is kept. */
export const toggleKept = (ws: ItemWindow[], id: number): ItemWindow[] => ws.map((w) => (w.id === id ? { ...w, kept: !w.kept } : w.kept ? w : { ...w, kept: true }))

/**
 * What Esc closes: the window with the focus (`inside`), kept open or not; from the Map or the Vault (null) the Reading window, then an
 * open Vault, then the Story Board they lay over. That or any other in full screen only goes back to its window.
 */
export const closedByEsc = (ws: ItemWindow[], inside: number | null, vaultOpen = false): number | 'vault' | null =>
  inside !== null ? (ws.find((w) => w.id === inside)?.id ?? null) : (ws.find((w) => !w.kept)?.id ?? (vaultOpen ? 'vault' : (coveringBoard(ws)?.id ?? null)))

/** The DM moved or resized window `id`. */
export const placeItemWindow = (ws: ItemWindow[], id: number, at: Point, size: Size): ItemWindow[] => change(ws, id, { at, size })

/** The DM moved or zoomed the Story Board in window `id`. */
export const viewBoard = (ws: ItemWindow[], id: number, view: BoardView): ItemWindow[] =>
  ws.some((w) => w.id === id && JSON.stringify(w.view) !== JSON.stringify(view)) ? change(ws, id, { view }) : ws

/** The Story Board in window `id` fills the DM View, or goes back to its window. */
export const toggleFullScreen = (ws: ItemWindow[], id: number): ItemWindow[] => ws.map((w) => (w.id === id ? { ...w, full: !w.full } : w))

/**
 * Where a step (a link followed, Back, Forward) takes window `win`: Back and Forward go past the Notes other windows show.
 * When every Note that way is open in another window, that window (`front`) comes to the front instead.
 */
export function stepOf(ws: ItemWindow[], win: ItemWindow, step: (h: NoteHistory) => NoteHistory): { history: NoteHistory } | { front: number } {
  let history = step(win.history)
  const front = otherWindowOf(ws, currentNote(history), win.id)
  while (otherWindowOf(ws, currentNote(history), win.id)) {
    const next = step(history)
    if (next === history) return { front: front!.id }
    history = next
  }
  return { history }
}

/** Moves one window through its history, or brings the window that shows the Note to the front (`stepOf`). */
export function stepItemWindow(ws: ItemWindow[], id: number, step: (h: NoteHistory) => NoteHistory, othersZ: number, target?: NoteTarget): ItemWindow[] {
  const from = ws.find((w) => w.id === id)
  if (!from) return ws
  const to = stepOf(ws, from, step)
  return 'front' in to ? toFront(ws, to.front, othersZ, target && { heading: target }) : change(ws, id, { history: to.history, heading: target })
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

/** The Note of the Item window with a Note last used, which the Notes tree marks; null without one. */
export const lastUsedNote = (ws: ItemWindow[]): string | null => {
  const last = ws.reduce<ItemWindow | null>((top, w) => (w.item || (top && top.z > w.z) ? top : w), null)
  return last && currentNote(last.history)
}

/** Closes the windows whose PC is not among `pcIds`, those with a Character Sheet now (#402). */
export function closeGoneSheets(ws: ItemWindow[], pcIds: string[]): ItemWindow[] {
  const left = ws.filter((w) => w.item?.kind !== 'Character Sheet' || pcIds.includes(w.item.id))
  return left.length === ws.length ? ws : left
}

/** After window `id`'s Library item was saved: it may have another id (a new item, or a built-in Spell saved as a Library copy). */
export const showSavedItem = (ws: ItemWindow[], id: number, itemId: string): ItemWindow[] =>
  ws.map((w) => (w.id === id && w.item ? { ...w, item: { ...w.item, id: itemId } } : w))

/** After `item` was deleted from the Library: its window closes. */
export const closeDeletedItem = (ws: ItemWindow[], item: LibraryItem): ItemWindow[] => ws.filter((w) => !shows(w, item))

/** After the DM chose another Library: a new item was for the one that went. */
export const closeOnLibrarySwitch = (ws: ItemWindow[]): ItemWindow[] => ws.filter((w) => !w.item || w.item.id !== null)
