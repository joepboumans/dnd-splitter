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
  /** `duplicate` says the entry was identical to one in the Library (ADR-0020), and whether it filled in its source (ADR-0023). */
  skipped: { index: number; label: string; reason: string; duplicate?: 'already' | 'sourceAdded' }[]
}

/** One file the DM picked to import: its name (without the folder), and its text or why it could not be read. */
export type PickedFile = { name: string } & ({ text: string } | { error: string })

/** What an import of several files did with one of them (ADR-0020): its per-entry report, or why the whole file was unusable. */
export type FileImportReport = { name: string } & ({ ok: true; report: ImportReport } | { ok: false; error: string })
