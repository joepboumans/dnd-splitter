/**
 * The shape every Library converter shares (ADR-0011): an outside format, such as 5etools or Open5e, turned into
 * Stat Blocks and Spells and back (ADR-0028). A converter is pure: file text in, Stat Blocks and Spells plus a
 * per-entry report out, and the reverse. All of a format's quirks stay inside its converter; the Library, IPC and UI
 * only see this interface.
 */
import type { Spell, StatBlock } from '../library'
import type { SpellFields } from '../spellDraft'

/** What happened to one entry of an imported file: the Stat Block or Spell made from it, or why it was skipped. */
export type ConvertedEntry = {
  /** Position of the entry in the file: its list's entries come after those of the lists before it. */
  index: number
  /** The entry's name when it has one, to tell the DM which entry this is. */
  label: string
  /** Things worth knowing about an imported entry, such as data folded into its notes or left out. */
  notes: string[]
} & (
  | { kind: 'statBlock'; statBlock: StatBlock; spell?: never; skipped?: never }
  /** A spell entry (ADR-0028). */
  | { kind: 'spell'; spell: SpellFields; statBlock?: never; skipped?: never }
  /** Why the entry was skipped, such as `NO_AREA`; `kind` is the list it came from. */
  | { kind: 'statBlock' | 'spell'; skipped: string; statBlock?: never; spell?: never }
)

export type ConverterImport =
  | { ok: true; entries: ConvertedEntry[] }
  /** The whole file is unusable: not JSON, or not this format. */
  | { ok: false; error: string }

/** Why a spell is skipped when neither its fields nor its text give it an area (ADR-0028). */
export const NO_AREA = 'No area'

export interface ConverterExport {
  /** The file's text, ready to write. */
  text: string
  /** Per Stat Block or Spell, what the format could not hold. */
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
  /** The Stat Blocks, and the Spells next to them (ADR-0028), as one file. */
  exportFile(statBlocks: StatBlock[], spells?: Spell[]): ConverterExport
}

/** What an import did, entry by entry, for the DM to read. */
export interface ImportReport {
  /** Imported entries; `name` differs from `label` when the entry was added as a copy. `kind` is `spell` for a Spell. */
  added: { index: number; label: string; kind?: 'spell'; id: string; name: string; notes: string[] }[]
  /**
   * `duplicate` says the entry was identical to one in the Library (ADR-0020), and whether it filled in its source
   * (ADR-0023) or, for a Spell, details that one lacked, which `reason` names (ADR-0041).
   */
  skipped: { index: number; label: string; kind?: 'spell'; reason: string; duplicate?: 'already' | 'sourceAdded' | 'filledIn' }[]
}

/** One file the DM picked to import: its name (without the folder), and its text or why it could not be read. */
export type PickedFile = { name: string } & ({ text: string } | { error: string })

/** What an import of several files did with one of them (ADR-0020): its per-entry report, or why the whole file was unusable. */
export type FileImportReport = { name: string } & ({ ok: true; report: ImportReport } | { ok: false; error: string })
