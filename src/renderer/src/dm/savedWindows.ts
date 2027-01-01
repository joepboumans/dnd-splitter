// The windows floating over the Map as the Project saves them (`WindowArrangement`, #401), and how they come back when it
// is opened. Pure; useItemWindows holds the state and useSavedWindows.ts brings the windows back and saves them.
import { fileKind } from '../../../core/noteLinks'
import type { SavedItem, WindowArrangement } from '../../../core/windowArrangement'
import { isBoardWindow, shows, topZ, type ItemWindow, type LibraryItem, type NamedItem } from './itemWindowList'
import { currentNote, EMPTY_HISTORY, openInHistory } from './noteHistory'
import { CLOSED_VAULT, type VaultWindow } from './vaultSections'

/** The windows floating over the Map: one stack. */
export interface Floating {
  windows: ItemWindow[]
  /**
   * Those not shown, as the Notes folder or the Library is not read yet or can't be found. They keep their place in the
   * stack and are saved with the others.
   */
  waiting: ItemWindow[]
  vault: VaultWindow
}

export const NO_FLOATING: Floating = { windows: [], waiting: [], vault: CLOSED_VAULT }

const highestId = (ws: readonly ItemWindow[]) => Math.max(0, ...ws.map((w) => w.id))
/** The highest place in the stack, of a window that waits too: what opens now goes above that. */
export const stackTop = ({ windows, waiting, vault }: Floating) => topZ([...windows, ...waiting], vault.z)

/** The Library item a window shows; null for a Note or a Character Sheet. */
const libraryItem = ({ item }: ItemWindow): LibraryItem | null => (item && item.kind !== 'Character Sheet' ? item : null)

/**
 * The windows with the names their Library items have now, among `entries`. One that is not there, as the DM chose another
 * Library or this one can't be read, keeps the last name it had. The same object when no name changed.
 */
export function nameLibraryItems(now: Floating, entries: readonly NamedItem[]): Floating {
  const windows = now.windows.map((w) => {
    const item = libraryItem(w)
    const name = item && entries.find((e) => e.kind === item.kind && e.id === item.id)?.name
    return item && name && name !== item.name ? { ...w, item: { ...item, name } } : w
  })
  return windows.some((w, i) => w !== now.windows[i]) ? { ...now, windows } : now
}

/** Whether it shows a new item, which is in the Library only once the DM saves it: text that is not saved does not come back. */
const isNew = ({ item }: ItemWindow) => item?.id === null

const savedItem = ({ item, history }: ItemWindow): SavedItem => {
  if (!item) return { path: currentNote(history)! }
  return item.kind === 'Character Sheet' ? { kind: item.kind, id: item.id } : { kind: item.kind, id: item.id!, name: item.name ?? item.id! }
}

/** What to save, once `nameLibraryItems` named the Library items. */
export function arrangementOf({ windows, waiting, vault }: Floating): WindowArrangement {
  const stack = [...windows, ...waiting].filter((w) => !isNew(w)).sort((a, b) => a.z - b.z)
  const { open, folded, section, box } = vault
  return {
    vault: { open, folded, section, box: box && { x: box.x, y: box.y, width: box.w, height: box.h }, above: stack.filter((w) => w.z < vault.z).length },
    windows: stack.map((w) => ({ item: savedItem(w), box: { ...w.at, ...w.size }, kept: w.kept })),
  }
}

/**
 * The windows of the Project that was opened, in place of those of the one before. The Vault window and the Character Sheets,
 * whose PCs are `pcIds`, are there at once; the others wait until their folder is read (`bringBackNotes`, `bringBackLibraryItems`).
 */
export function openedArrangement(before: Floating, { vault, windows }: WindowArrangement, pcIds: readonly string[]): Floating {
  // Ids go on from the last Project's, so nothing of a window there stays in one here.
  const id = highestId([...before.windows, ...before.waiting]) + 1
  const back = windows.map(({ item, box: { x, y, width, height }, kept }, i): ItemWindow => ({
    id: id + i,
    ...('path' in item ? { history: openInHistory(EMPTY_HISTORY, item.path) } : { history: EMPTY_HISTORY, item }),
    kept,
    at: { x, y },
    size: { width, height },
    z: i < vault.above ? i + 1 : i + 2,
    quiet: true,
  }))
  const { open, folded, section, box } = vault
  return {
    windows: back.filter((w) => w.item?.kind === 'Character Sheet' && pcIds.includes(w.item.id)),
    waiting: back.filter((w) => w.item?.kind !== 'Character Sheet'),
    vault: { open, folded, section, box: box && { x: box.x, y: box.y, w: box.width, h: box.height }, z: vault.above + 1, quiet: true },
  }
}

const sameItem = (a: ItemWindow, b: ItemWindow) => shows(a, b.item ?? { path: currentNote(b.history)! })

/** Brings back the `returning` ones of those that wait, as `found` finds them; one it does not find, or that the DM opened meanwhile, is left out. */
function bringBack(now: Floating, returning: (w: ItemWindow) => boolean, found: (w: ItemWindow) => ItemWindow | null): Floating {
  if (!now.waiting.some(returning)) return now
  let id = highestId([...now.windows, ...now.waiting])
  const windows = [...now.windows]
  for (const waited of now.waiting.filter(returning)) {
    const back = found(waited)
    if (!back || windows.some((w) => sameItem(w, back))) continue
    // There is one Reading window: the one the DM opened since.
    windows.push({ ...back, id: ++id, kept: back.kept || windows.some((w) => !w.kept), quiet: true })
  }
  return { ...now, windows, waiting: now.waiting.filter((w) => !returning(w)) }
}

/** The Notes folder was read: the Notes, images and Story Boards among its files (`paths`) come back, a Story Board always kept open. */
export function bringBackNotes(now: Floating, paths: readonly string[]): Floating {
  return bringBack(now, (w) => !w.item, (w) => {
    const path = currentNote(w.history)!
    return paths.includes(path) && fileKind(path) !== 'File' ? { ...w, kept: w.kept || isBoardWindow(w) } : null
  })
}

/** The Library was read: its items come back, each found by its id, else by kind and name. */
export function bringBackLibraryItems(now: Floating, entries: readonly NamedItem[]): Floating {
  return bringBack(now, (w) => !!libraryItem(w), (w) => {
    const item = libraryItem(w)
    const ofKind = entries.filter((e) => e.kind === item?.kind)
    const entry = ofKind.find((e) => e.id === item?.id) ?? ofKind.find((e) => e.name.toLowerCase() === item?.name?.toLowerCase())
    return entry ? { ...w, item: { kind: entry.kind, id: entry.id, name: entry.name } } : null
  })
}

/** The Notes folder can't be found any more: its windows wait for it, but not those with `unsaved` edits, which would be lost. */
export function setNotesAside(now: Floating, unsaved: ReadonlySet<number>): Floating {
  const aside = now.windows.filter((w) => !w.item && !unsaved.has(w.id))
  return aside.length ? { ...now, windows: now.windows.filter((w) => !aside.includes(w)), waiting: [...now.waiting, ...aside] } : now
}
