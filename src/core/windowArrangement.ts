// The window arrangement (GLOSSARY, #401, ADR-0038): the Vault window and the Item windows as the Project saves them, so
// they come back when it is opened, also on another computer. DM-only: no undo step, no Unsent Change, never sent to players.
import { LIBRARY_KINDS } from './libraryRefs'
import { fileKind } from './noteLinks'
import type { Rect } from './types'

/** The sections of the Vault window: the Notes and every kind of the Library, in the order All has them. */
export const VAULT_SECTIONS = ['All', 'Note', ...LIBRARY_KINDS] as const
/** The supporting items (#398): what the others are made with, and the Library's import and export. Not in All. */
export const VAULT_SUPPORT = ['Feature Template', 'Marker Texture', 'Transfer'] as const
export type VaultSection = (typeof VAULT_SECTIONS)[number] | (typeof VAULT_SUPPORT)[number]

/** What the Library keeps that has an Item window: what a Library reference can name, and the Vault's supporting items (#398). */
export const ITEM_KINDS = [...LIBRARY_KINDS, 'Feature Template', 'Marker Texture'] as const
export type ItemKind = (typeof ITEM_KINDS)[number]

/** What an Item window shows: a Note or file by its path, a Library item, or a PC's Character Sheet by the PC's id. */
export type SavedItem =
  | { path: string }
  /** Its name finds it where its id does not: ids can differ between computers. */
  | { kind: ItemKind; id: string; name: string }
  | { kind: 'Character Sheet'; id: string }

/** What a Story Board's window shows of it (#530): the spot of the board in the middle of the window, and the zoom. */
export interface BoardView {
  x: number
  y: number
  /** 1 at 100%. */
  zoom: number
}

export interface SavedItemWindow {
  item: SavedItem
  /** Its place and size as the DM left it, in pixels of the DM View; a smaller DM View shows it moved and shrunk into view. */
  box: Rect
  /** Kept open. At most one is not: the Reading window. */
  kept: boolean
  /** A Story Board's; without one it opens with the whole board in view. */
  view?: BoardView
}

export interface WindowArrangement {
  vault: {
    open: boolean
    folded: boolean
    section: VaultSection
    /** Its place, with the size it unfolds to; null until it first opens. */
    box: Rect | null
    /** How many of the Item windows lie under it. */
    above: number
  }
  /** From the one at the bottom of the stack to the one last used. */
  windows: SavedItemWindow[]
  /** The Story Boards that were opened in this Project and are closed now, as they were left (#530). */
  closedBoards: SavedItemWindow[]
}

export const NO_WINDOWS: WindowArrangement = { vault: { open: false, folded: false, section: 'All', box: null, above: 0 }, windows: [], closedBoards: [] }

const fields = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {})

function usableBox(value: unknown): Rect | null {
  const { x, y, width, height } = fields(value)
  return [x, y, width, height].every(Number.isFinite) && (width as number) > 0 && (height as number) > 0 ? ({ x, y, width, height } as Rect) : null
}

function usableItem(value: unknown): SavedItem | null {
  const { path, kind, id, name } = fields(value)
  if (typeof path === 'string') return path ? { path } : null
  if (typeof id !== 'string') return null
  if (kind === 'Character Sheet') return { kind, id }
  const known = ITEM_KINDS.find((k) => k === kind)
  return known ? { kind: known, id, name: typeof name === 'string' ? name : id } : null
}

function usableView(value: unknown): BoardView | null {
  const { x, y, zoom } = fields(value)
  return [x, y, zoom].every(Number.isFinite) && (zoom as number) > 0 ? ({ x, y, zoom } as BoardView) : null
}

/** The windows in a list, with null for each that can't be used. */
const usableWindows = (list: unknown) =>
  (Array.isArray(list) ? list : []).map((w): SavedItemWindow | null => {
    const [item, box, view] = [usableItem(fields(w).item), usableBox(fields(w).box), usableView(fields(w).view)]
    return item && box && { item, box, kept: fields(w).kept !== false, ...(view && { view }) }
  })

/** What can be used of an arrangement from a window or a file, which may be hand-edited, damaged or of a newer version. */
export function usableArrangement(value: unknown): WindowArrangement {
  const saved = fields(value)
  const all = usableWindows(saved.windows)
  const windows = all.filter((w) => w !== null)
  const reading = windows.map((w) => w.kept).lastIndexOf(false)
  const vault = fields(saved.vault)
  const box = usableBox(vault.box)
  return {
    vault: {
      open: vault.open === true && box !== null,
      folded: vault.folded === true,
      section: [...VAULT_SECTIONS, ...VAULT_SUPPORT].find((s) => s === vault.section) ?? 'All',
      box,
      above: Number.isInteger(vault.above) ? all.slice(0, Math.max(0, vault.above as number)).filter((w) => w !== null).length : 0,
    },
    windows: windows.map((w, i) => ({ ...w, kept: i !== reading })),
    closedBoards: usableWindows(saved.closedBoards).filter((w): w is SavedItemWindow => w !== null && 'path' in w.item && fileKind(w.item.path) === 'Story Board'),
  }
}
