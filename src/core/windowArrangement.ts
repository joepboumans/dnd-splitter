// The window arrangement (GLOSSARY, #401, ADR-0038): the Vault window and the Item windows as the Project saves them, so
// they come back when it is opened, also on another computer. DM-only: no undo step, no Unsent Change, never sent to players.
import { LIBRARY_KINDS, type LibraryKind } from './libraryRefs'
import type { Rect } from './types'

/** The sections of the Vault window: the Notes and every kind of the Library, in the order All has them. */
export const VAULT_SECTIONS = ['All', 'Note', ...LIBRARY_KINDS] as const
export type VaultSection = (typeof VAULT_SECTIONS)[number]

/** What an Item window shows: a Note or file by its path, a Library item, or a PC's Character Sheet by the PC's id. */
export type SavedItem =
  | { path: string }
  /** Its name finds it where its id does not: ids can differ between computers. */
  | { kind: LibraryKind; id: string; name: string }
  | { kind: 'Character Sheet'; id: string }

export interface SavedItemWindow {
  item: SavedItem
  /** Its place and size as the DM left it, in pixels of the DM View; a smaller DM View shows it moved and shrunk into view. */
  box: Rect
  /** Kept open. At most one is not: the Reading window. */
  kept: boolean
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
}

export const NO_WINDOWS: WindowArrangement = { vault: { open: false, folded: false, section: 'All', box: null, above: 0 }, windows: [] }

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
  const known = LIBRARY_KINDS.find((k) => k === kind)
  return known ? { kind: known, id, name: typeof name === 'string' ? name : id } : null
}

/** What can be used of an arrangement from a window or a file, which may be hand-edited or damaged. */
export function usableArrangement(value: unknown): WindowArrangement {
  const saved = fields(value)
  const windows = (Array.isArray(saved.windows) ? saved.windows : []).flatMap((w): SavedItemWindow[] => {
    const [item, box] = [usableItem(fields(w).item), usableBox(fields(w).box)]
    return item && box ? [{ item, box, kept: fields(w).kept !== false }] : []
  })
  const reading = windows.map((w) => w.kept).lastIndexOf(false)
  const vault = fields(saved.vault)
  const box = usableBox(vault.box)
  return {
    vault: {
      open: vault.open === true && box !== null,
      folded: vault.folded === true,
      section: VAULT_SECTIONS.find((s) => s === vault.section) ?? 'All',
      box,
      above: Number.isInteger(vault.above) ? Math.max(0, Math.min(vault.above as number, windows.length)) : 0,
    },
    windows: windows.map((w, i) => ({ ...w, kept: i !== reading })),
  }
}
