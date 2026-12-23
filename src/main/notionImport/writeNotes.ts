import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { NotesStore } from '../notesStore'

/**
 * Step 4: writes the Notes into `folder`, a new folder of the Notes folder. All or nothing: refuses when the DM already
 * has that folder, so none of their Notes is overwritten, and takes the folder away again when a Note can't be written.
 */
export function writeNotes(store: NotesStore, folder: string, notes: { path: string; text: string }[]) {
  if (existsSync(join(store.folder, folder))) {
    throw new Error(`The Notes folder already has a folder “${folder}”. Rename it or move it away, then import again; nothing was imported.`)
  }
  store.createFolder(folder)
  try {
    for (const note of notes) store.createNote(`${folder}/${note.path}`, note.text)
  } catch (error) {
    rmSync(join(store.folder, folder), { recursive: true, force: true })
    throw error
  }
}
