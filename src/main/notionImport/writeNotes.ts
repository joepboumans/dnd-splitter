import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import type { NotesStore } from '../notesStore'

/**
 * Step 4: writes the Notes into `folder`, a new folder of the Notes folder. All or nothing: refuses when the DM already
 * has that folder, so none of their Notes is overwritten, and takes the folder away again when a Note can't be written.
 * The app gets a turn every few Notes, so it doesn't freeze. `onWritten` gets how many are written.
 */
export async function writeNotes(
  store: NotesStore,
  folder: string,
  notes: Iterable<{ path: string; text: string }>,
  onWritten: (count: number) => void = () => {},
) {
  if (existsSync(join(store.folder, folder))) {
    throw new Error(`The Notes folder already has a folder “${folder}”. Rename it or move it away, then import again; nothing was imported.`)
  }
  store.createFolder(folder)
  try {
    let count = 0
    let turn = performance.now()
    for (const note of notes) {
      store.createNote(`${folder}/${note.path}`, note.text)
      onWritten(++count)
      if (performance.now() - turn < 10) continue
      await setImmediate()
      turn = performance.now()
    }
  } catch (error) {
    rmSync(join(store.folder, folder), { recursive: true, force: true })
    throw error
  }
}
