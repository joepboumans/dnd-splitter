import { existsSync, mkdtempSync, rmdirSync, rmSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import type { NotesStore } from '../notesStore'
import { takeTurns } from './takeTurns'

/** A Note to write: a new one, or one that is still `before`. */
export interface NoteChange {
  path: string
  before: Buffer | null
  after: string | Buffer
}

/** An image or attachment to add; its bytes are read only when its turn comes. */
export interface NewFile {
  path: string
  bytes: () => Uint8Array
}

/**
 * The last step: writes the Notes and adds the files, all or nothing. A Note that is no longer `before` stops it. When it
 * stops, every Note is put back as it was; the old Notes wait in a hidden folder until then, which stays (and the error
 * names it) if one can't be. The app gets its turns meanwhile, so the DM can edit Notes. `onWritten` gets how many are
 * written.
 */
export async function writeNotes(store: NotesStore, changes: NoteChange[], files: NewFile[], onWritten: (count: number) => void = () => {}) {
  const turn = takeTurns()
  let count = 0
  const news: NewFile[] = [...changes.filter((c) => !c.before).map(({ path, after }) => ({ path, bytes: () => Buffer.from(after) })), ...files]
  const updates = changes.flatMap(({ before, ...c }, i) => (before ? [{ ...c, before, old: `${i} ${basename(c.path)}` }] : []))
  const isNow = (path: string, bytes: Buffer) => Buffer.from(store.readBytes(path)).equals(bytes)
  let backup: string | null = null
  const madeFolders: string[] = []
  const made: NewFile[] = []
  const written: typeof updates = []
  try {
    if (updates.length) {
      const folder = (backup = mkdtempSync(join(store.folder, '.notion-import-')))
      for (const { old, before } of updates) {
        writeFileSync(join(folder, old), before)
        await turn()
      }
    }
    for (const note of news) {
      for (let folder = dirname(note.path), at = madeFolders.length; folder !== '.' && !existsSync(join(store.folder, folder)); folder = dirname(folder)) madeFolders.splice(at, 0, folder)
      if (existsSync(join(store.folder, note.path))) throw new Error(`${note.path} already exists`)
      made.push(note)
      store.createNote(note.path, note.bytes())
      onWritten(++count)
      await turn()
    }
    for (const note of updates) {
      if (!isNow(note.path, note.before)) throw new Error(`${note.path} was changed during the import`)
      written.push(note)
      store.write(note.path, note.after)
      onWritten(++count)
      await turn()
    }
  } catch (error) {
    let lost = false
    for (const { path, before, after, old } of written) {
      try {
        if (isNow(path, before)) continue
        // Changed again since: that is the DM's too, so both stay.
        if (!isNow(path, Buffer.from(after))) lost = true
        else renameSync(join(backup!, old), join(store.folder, path))
      } catch {
        lost = true
      }
    }
    for (const { path, bytes } of made) {
      try {
        // A full disk leaves the start of a Note. Anything else there is the DM's.
        const now = Buffer.from(store.readBytes(path))
        if (Buffer.from(bytes()).subarray(0, now.length).equals(now)) rmSync(join(store.folder, path))
      } catch {
        // It was never made.
      }
    }
    for (const folder of madeFolders.reverse()) {
      try {
        rmdirSync(join(store.folder, folder))
      } catch {
        // Never made, or the DM put something in it.
      }
    }
    if (backup && !lost) removeBackup(backup)
    const why = (error as Error).message
    throw new Error(lost ? `${why}. Not every Note could be put back; as they were before the import, they are in ${backup}.` : `${why}; nothing was imported.`, { cause: error })
  }
  if (backup) removeBackup(backup)
}

/** The Notes are as they should be, so a leftover copy is no reason to fail. */
function removeBackup(folder: string) {
  try {
    rmSync(folder, { recursive: true, force: true })
  } catch {
    // Held open by another program.
  }
}
