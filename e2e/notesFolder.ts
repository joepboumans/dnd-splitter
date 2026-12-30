import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { noteEntry } from './dmPanels'
import { mapFollowed } from './electronApp'
import { solidPng } from './pngFixture'

// A Notes folder on disk and in the app: what the specs of the Vault's Notes start from.

/** What a Notes folder holds: each path with its text or bytes. A path ending in / is a folder. */
export type NotesFiles = Record<string, string | Buffer>

/** Runs `body` with a Notes folder holding `files`, and deletes it after. */
export async function withNotes(files: NotesFiles, body: (folder: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(folder, path.endsWith('/') ? path : join(path, '..')), { recursive: true })
    if (!path.endsWith('/')) writeFileSync(join(folder, path), text)
  }
  try {
    await body(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
/** Makes it the app's Notes folder. */
export const setFolder = (dm: Page, path: string) => dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), path)
/** Imports a plain Map, and waits until it is in its place. */
export async function importMap(dm: Page) {
  await dm.evaluate((png) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' }), [...solidPng(1200, 800, [60, 90, 60])])
  await mapFollowed(dm)
}
/** Lists the folder again, as when the DM comes back to the app. */
export const comeBack = (dm: Page) => dm.evaluate(() => window.dispatchEvent(new Event('focus')))
/** Drags a tree entry to a page point, and lets go unless `hold`. */
export async function dragEntry(dm: Page, name: string, to: { x: number; y: number }, { hold = false } = {}) {
  await noteEntry(dm, name).hover()
  await dm.mouse.down()
  await dm.mouse.move(to.x - 40, to.y - 20, { steps: 8 })
  await dm.mouse.move(to.x, to.y, { steps: 4 })
  if (!hold) await dm.mouse.up()
}
