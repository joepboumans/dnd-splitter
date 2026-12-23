import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { setImmediate } from 'node:timers/promises'
import type { NotesStore } from '../notesStore'

/**
 * Step 4: writes the Notes and `files` into `folder`, a new folder of the Notes folder. All or nothing: refuses when the
 * DM already has that folder, so none of their Notes is overwritten, and takes the folder away again when one can't be
 * written. `notes` and `files` are read one at a time, each file's bytes only when its turn comes. The app gets a turn
 * every few, so it doesn't freeze. `onWritten` gets how many are written.
 */
export async function writeNotes(
  store: NotesStore,
  folder: string,
  notes: Iterable<{ path: string; text: string }>,
  files: Iterable<{ path: string; bytes: () => Uint8Array }>,
  onWritten: (count: number) => void = () => {},
) {
  if (existsSync(join(store.folder, folder))) {
    throw new Error(`The Notes folder already has a folder “${folder}”. Rename it or move it away, then import again; nothing was imported.`)
  }
  let count = 0
  let turn = performance.now()
  const written = async () => {
    onWritten(++count)
    if (performance.now() - turn < 10) return
    await setImmediate()
    turn = performance.now()
  }
  store.createFolder(folder)
  try {
    for (const note of notes) {
      store.createNote(`${folder}/${note.path}`, note.text)
      await written()
    }
    for (const { path, bytes } of files) {
      const full = `${folder}/${path}`
      const slash = full.lastIndexOf('/')
      store.addFile(full.slice(0, slash), full.slice(slash + 1), bytes())
      await written()
    }
  } catch (error) {
    rmSync(join(store.folder, folder), { recursive: true, force: true })
    throw error
  }
}
