import { readFile } from 'node:fs/promises'
import { strFromU8 } from 'fflate'
import type { NotionChoice, NotionConflict, NotionImportSummary } from '../../shared/api'
import type { NotesStore } from '../notesStore'
import { compareNotes, type Seen } from './compareNotes'
import { convertPage } from './convertPage'
import { matchNotes } from './matchNotes'
import { planNotes } from './planNotes'
import { readExport } from './readExport'
import { stampNote } from './stamp'
import { writeNotes } from './writeNotes'

/** An import that is done, or one that waits for the DM's choices, by page id, with nothing written yet. */
export type NotionImportStep =
  | { summary: NotionImportSummary }
  | { conflicts: NotionConflict[]; resolve: (choices: Readonly<Record<string, NotionChoice>>) => Promise<NotionImportStep> }

/**
 * Notion import (#289): copies the "Markdown & CSV" export in the zip at `zipPath` into a folder of the Notes folder, or
 * updates the Notes an earlier import made there. Writes nothing while a Note changed on both sides has no choice.
 * `zipPath` must come from main's own dialog, never from the renderer.
 */
export async function importNotionExport(store: NotesStore, zipPath: string): Promise<NotionImportStep> {
  const { folder, notes } = planNotes(readExport(new Uint8Array(await readFile(zipPath))))

  /** Looks at the Notes folder afresh each time: the DM may have edited Notes while choosing. */
  async function attempt(choices: Readonly<Record<string, NotionChoice>>, asked: Seen | null): Promise<NotionImportStep> {
    const matches = matchNotes(store, folder, notes)
    // Every Note's final path is known here, before the first page is converted.
    const texts = new Map(matches.notes.map(({ id, entry }) => [id, stampNote(id, convertPage(strFromU8(entry.bytes)))]))
    const { changes, updated, conflicts, waiting, seen } = compareNotes(store, matches, texts, choices, asked)
    if (waiting) return { conflicts, resolve: (next) => attempt(next, seen) }
    writeNotes(store, changes)
    return { summary: { folder: matches.folder, added: matches.notes.filter((n) => n.isNew).length, updated, conflicts: conflicts.length, gone: matches.gone } }
  }
  return attempt({}, null)
}
