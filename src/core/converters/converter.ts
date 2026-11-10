/**
 * The shape every Library converter shares (ADR-0011): an outside format, such as 5etools or Open5e, turned into
 * Stat Blocks and back. A converter is pure: file text in, Stat Blocks plus a per-entry report out, and the reverse.
 * All of a format's quirks stay inside its converter; the Library, IPC and UI only see this interface.
 */
import type { StatBlock } from '../library'

/** What happened to one entry of an imported file. */
export interface ConvertedEntry {
  /** Position of the entry in the file's list. */
  index: number
  /** The entry's name when it has one, to tell the DM which entry this is. */
  label: string
  /** The Stat Block made from the entry; left out when the entry was skipped. */
  statBlock?: StatBlock
  /** Why the entry was skipped; set exactly when there is no Stat Block. */
  skipped?: string
  /** Things worth knowing about an imported entry, such as data folded into its notes or left out. */
  notes: string[]
}

export type ConverterImport =
  | { ok: true; entries: ConvertedEntry[] }
  /** The whole file is unusable: not JSON, or not this format. */
  | { ok: false; error: string }

export interface ConverterExport {
  /** The file's text, ready to write. */
  text: string
  /** Per Stat Block, what the format could not hold. */
  notes: { label: string; message: string }[]
}

export interface LibraryConverter {
  /** Stable id, used over IPC. */
  id: string
  /** Shown to the DM, such as "5etools". */
  name: string
  /** File extensions the open and save dialogs offer, without the dot. */
  extensions: string[]
  importFile(text: string): ConverterImport
  exportFile(statBlocks: StatBlock[]): ConverterExport
}

/** What an import did, entry by entry, for the DM to read. */
export interface ImportReport {
  /** Imported entries; `name` differs from `label` when the entry was added as a copy. */
  added: { index: number; label: string; id: string; name: string; notes: string[] }[]
  skipped: { index: number; label: string; reason: string }[]
}

/**
 * Imported Stat Blocks made safe to add next to `taken` (the Library's names and ids): a name already in use is
 * added as a copy, "Goblin (copy)", then "Goblin (copy 2)", so the DM's own entry is never overwritten. Ids are
 * made from the final name and kept unique.
 */
export function asCopies(taken: { id: string; name: string }[], incoming: StatBlock[]): StatBlock[] {
  const names = new Set(taken.map((t) => t.name.toLowerCase()))
  const ids = new Set(taken.map((t) => t.id))
  return incoming.map((statBlock) => {
    let name = statBlock.name
    for (let n = 1; names.has(name.toLowerCase()); n++) name = `${statBlock.name} (copy${n === 1 ? '' : ` ${n}`})`
    let id = idFromName(name)
    for (let n = 2; ids.has(id); n++) id = `${idFromName(name)}-${n}`
    names.add(name.toLowerCase())
    ids.add(id)
    return { ...statBlock, id, name }
  })
}

/** An id for a Stat Block made from its name, such as "young-red-dragon". */
export function idFromName(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'stat-block'
}
