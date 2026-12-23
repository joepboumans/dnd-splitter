import { readFile } from 'node:fs/promises'
import type { NotionImportSummary } from '../../shared/api'
import type { NotesStore } from '../notesStore'
import { convertNotes } from './convertNotes'
import { linkTargets } from './linkTargets'
import { planNotes } from './planNotes'
import { readExport } from './readExport'

import { writeNotes } from './writeNotes'

/**
 * Notion import (#289): copies the "Markdown & CSV" export in the zip at `zipPath` into a new folder of the Notes
 * folder. `zipPath` must come from main's own dialog, never from the renderer.
 */
export async function importNotionExport(store: NotesStore, zipPath: string): Promise<NotionImportSummary> {
  const entries = readExport(new Uint8Array(await readFile(zipPath)))
  const { folder, notes, files } = planNotes(entries)
  const inFolder = (path: string) => `${folder}/${path}`
  const targets = linkTargets({
    notes: new Map(notes.map(({ id, path }) => [id, inFolder(path)])),
    files: new Map(files.map(({ path, entry }) => [entry.path, inFolder(path)])),
    all: store.list().flatMap((e) => (e.folder ? [] : [e.path])),
  })

  writeNotes(
    store,
    folder,
    [...convertNotes(notes, targets)].map(({ note, text }) => ({ path: note.path, text })),
    files.map(({ path, entry }) => ({ path, bytes: () => entry.bytes })),
  )
  return { folder, added: notes.length }
}
