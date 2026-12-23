import { randomUUID } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { NotionImportSummary } from '../../shared/api'
import type { NotesStore } from '../notesStore'
import { convertNotes } from './convertNotes'
import { linkTargets } from './linkTargets'
import { planNotes } from './planNotes'
import { readExport } from './readExport'
import { writeNotes } from './writeNotes'

export interface NotionImportOptions {
  /** A folder of the import's own for temporary files, which can be GBs. Emptied first and removed after. */
  work?: string
  /** How far the import is, from 0 to 1: at most one call per percent. */
  onProgress?: (fraction: number) => void
}

/**
 * Notion import (#289): copies the "Markdown & CSV" export in the zip at `zipPath` into a new folder of the Notes
 * folder. `zipPath` must come from main's own dialog, never from the renderer.
 */
export async function importNotionExport(
  store: NotesStore,
  zipPath: string,
  { work = join(tmpdir(), `dnd-splitter-notion-${randomUUID()}`), onProgress = () => {} }: NotionImportOptions = {},
): Promise<NotionImportSummary> {
  let percent = -1
  const report = (fraction: number) => {
    const now = Math.floor(fraction * 100)
    if (now > percent) onProgress((percent = now) / 100)
  }
  report(0)
  try {
    await rm(work, { recursive: true, force: true })
    await mkdir(work, { recursive: true })
    // Reading is the first half of the progress, writing the second.
    const entries = await readExport(zipPath, work, (fraction) => report(fraction / 2))
    const { folder, notes, files } = planNotes(entries)
    const inFolder = (path: string) => `${folder}/${path}`
    const targets = linkTargets({
      notes: new Map(notes.map(({ id, path }) => [id, inFolder(path)])),
      files: new Map(files.map(({ path, entry }) => [entry.path, inFolder(path)])),
      all: store.list().flatMap((e) => (e.folder ? [] : [e.path])),
    })
    await writeNotes(
      store,
      folder,
      convertNotes(notes, targets),
      files.map(({ path, entry }) => ({ path, bytes: () => entry.bytes })),
      (written) => report(0.5 + written / (notes.length + files.length) / 2),
    )
    return { folder, added: notes.length }
  } finally {
    await rm(work, { recursive: true, force: true })
  }
}

