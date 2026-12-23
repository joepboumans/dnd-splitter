import { randomUUID } from 'node:crypto'
import { mkdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { NotionChoice, NotionConflict, NotionImportSummary } from '../../shared/api'
import type { NotesStore } from '../notesStore'
import { compareNotes, type Answers } from './compareNotes'
import { noteConverter } from './convertNotes'
import { keepLinks } from './keepLinks'
import { fileKey, linkTargets } from './linkTargets'
import { matchFiles } from './matchFiles'
import { matchNotes, type MatchedNote } from './matchNotes'
import { pageSource, type PageSource } from './pageSource'
import { planNotes } from './planNotes'
import { readExport } from './readExport'
import { stampNote } from './stamp'
import { takeTurns } from './takeTurns'
import { writeNotes } from './writeNotes'

export { NotPutBackError } from './writeNotes'

export interface NotionImportOptions {
  /** A folder of the import's own for temporary files, which can be GBs. Emptied first and removed after. */
  work?: string
  /** How far the import is, from 0 to 1: at most one call per percent. */
  onProgress?: (fraction: number) => void
  /** Stops the import, which puts everything back as it was and fails with the signal's reason. */
  signal?: AbortSignal
}

/**
 * An import that is done, or one that waits for the DM's choices, by page id, with nothing written yet. A waiting one
 * keeps its temporary files until `resolve` or `cancel`.
 */
export type NotionImportStep =
  | { summary: NotionImportSummary }
  | {
      conflicts: NotionConflict[]
      /** `signal` is as in `NotionImportOptions`. */
      resolve: (choices: Readonly<Record<string, NotionChoice>>, signal?: AbortSignal) => Promise<NotionImportStep>
      cancel: () => Promise<void>
    }

/**
 * Notion import (#289): copies the "Markdown & CSV" export in the zip at `zipPath` into a folder of the Notes folder, or
 * updates the Notes an earlier import made there. Writes nothing while a Note changed on both sides has no choice.
 * `zipPath` must come from main's own dialog, never from the renderer.
 */
export async function importNotionExport(
  store: NotesStore,
  zipPath: string,
  { work = join(tmpdir(), `dnd-splitter-notion-${randomUUID()}`), onProgress = () => {}, signal }: NotionImportOptions = {},
): Promise<NotionImportStep> {
  let percent = -1
  const report = (fraction: number) => {
    const now = Math.floor(fraction * 100)
    if (now > percent) onProgress((percent = now) / 100)
  }
  const cancel = () => rm(work, { recursive: true, force: true })
  /** Removes the temporary files, unless `run` ends with the DM's turn. */
  async function step(run: () => Promise<NotionImportStep>): Promise<NotionImportStep> {
    let waiting = false
    try {
      const next = await run()
      waiting = 'conflicts' in next
      return next
    } finally {
      if (!waiting) await cancel()
    }
  }

  report(0)
  return step(async () => {
    await cancel()
    await mkdir(work, { recursive: true })
    // Reading is the first half of the progress, writing the second.
    const read = (fraction: number) => {
      signal?.throwIfAborted()
      report(fraction / 2)
    }
    const plan = planNotes(await readExport(zipPath, work, read))
    const { notes, files } = plan
    const turn = takeTurns(signal)
    const hashes = new Map(files.map(({ entry }) => [fileKey(entry.path), entry.hash]))
    const ids = new Set(notes.map((note) => note.id))
    const sources = new Map<string, PageSource>()
    const convert = noteConverter(notes)
    for (const note of notes) {
      sources.set(note.id, pageSource((targets) => convert(note, targets), ids, hashes))
      await turn()
    }

    /** Looks at the Notes folder afresh each time: the DM may have edited Notes while choosing. */
    async function attempt(answers: Answers, signal?: AbortSignal): Promise<NotionImportStep> {
      const matches = await matchNotes(store, plan)
      const matchedFiles = await matchFiles(store, matches, files, sources)
      // Where every Note and file is, is known before the first page is converted.
      const targets = linkTargets({
        notes: new Map(matches.notes.map(({ id, path }) => [id, path])),
        files: new Map(matchedFiles.map(({ file, path }) => [file.entry.path, path])),
        all: store.list().flatMap((e) => (e.folder ? [] : [e.path])),
      })
      const textOf = (note: MatchedNote) => stampNote(note.id, convert(note, targets), sources.get(note.id)!.stamp)
      const { changes: compared, written, kept, updated, conflicts, waiting, seen } = await compareNotes(store, matches, { textOf, sources }, answers)
      signal?.throwIfAborted()
      if (waiting) return { conflicts, resolve: (choices, signal) => step(() => attempt({ choices, asked: seen }, signal)), cancel }
      const wanted = matchedFiles.filter(({ isNew, pages }) => isNew && (!pages.length || pages.some((id) => written.has(id))))
      const changes = await keepLinks(store, [...kept, ...matches.gone], compared, wanted.map(({ path }) => path))
      signal?.throwIfAborted()
      const total = changes.length + wanted.length
      await writeNotes(store, changes, wanted.map(({ path, file }) => ({ path, from: file.entry.file })), { onWritten: (count) => report(0.5 + count / total / 2), signal })
      report(1)
      return { summary: { folder: matches.folder, added: matches.notes.filter((n) => n.isNew).length, updated, conflicts: conflicts.length, gone: matches.gone } }
    }
    return attempt({ choices: {}, asked: null }, signal)
  })
}
