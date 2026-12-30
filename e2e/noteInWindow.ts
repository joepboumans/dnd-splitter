import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { box } from './boxes'
import { makeRoomFor, noteWindow } from './dmPanels'
import { resizeDm, settled, withApp } from './electronApp'
import { importMap, setFolder, withNotes, type NotesFiles } from './notesFolder'

// A Note's own window: opening one, giving it a size and reading how it is drawn. What the specs of its text and of its header and formatting bar share.

/** Runs `body` with the app open on a Notes folder holding `files`, and a Map. */
export const withNotesInApp = (files: NotesFiles, body: (dm: Page, folder: string, app: ElectronApplication) => Promise<void>) =>
  withNotes(files, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1500, 900)
      await setFolder(dm, folder)
      await importMap(dm)
      await body(dm, folder, app)
    }),
  )

/** The text of a Note, to type in. */
export const text = (host: Locator) => host.getByRole('textbox', { name: 'Note text' })

/** The lines of a Note that hold these words, of those the editor draws. */
export const line = (host: Locator, words: string) => text(host).locator('.cm-line', { hasText: words })

export const saveButton = (win: Locator) => win.getByRole('button', { name: 'Save', exact: true })

/** Saves the edits made in this window with Ctrl+S, and waits until they are written. */
export async function save(win: Locator): Promise<void> {
  await expect(saveButton(win)).toBeVisible()
  await win.page().keyboard.press('Control+s')
  await expect(saveButton(win)).toBeHidden()
}

/** The text of a Note's file in the Notes folder `folder`, as it is on disk. */
export const onDisk = (folder: string, name: string) => readFileSync(join(folder, `${name}.md`), 'utf8')

/** Opens a Note, an image or a Library item in an Item window, from Search all. */
export async function openFromSearch(dm: Page, name: string): Promise<Locator> {
  await dm.keyboard.press('Control+Space')
  const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
  await search.getByRole('combobox', { name: 'Search Notes and the Library' }).pressSequentially(name)
  await expect(search.getByRole('option', { selected: true })).toContainText(name)
  await dm.keyboard.press('Enter')
  const win = noteWindow(dm, name)
  await expect(win).toBeVisible()
  return win
}

/** Opens a Note in an Item window, from Search all, and waits for its text. */
export async function openWindow(dm: Page, name: string): Promise<Locator> {
  const win = await openFromSearch(dm, name)
  await expect(text(win)).toBeVisible()
  return win
}

/** The first line of a Note that holds these words. The editor draws only the lines near what shows, so it scrolls on until that one is there: to the end, then again from the top. */
export async function drawnLine(win: Locator, holds: string): Promise<Locator> {
  const line = text(win).locator('.cm-line', { hasText: holds }).first()
  const on = () => win.locator('.item-window-body').evaluate((b) => void (b.scrollTop = b.scrollTop + b.clientHeight >= b.scrollHeight - 2 ? 0 : b.scrollTop + 400))
  await expect.poll(async () => (await line.count()) || (await on(), await settled(win.page()), await line.count()), { message: holds, intervals: [0] }).toBeGreaterThan(0)
  return line
}

/** Gives an Item window this size, as its corner does; its top left corner stays where it is, unless the edge of the DM View would stop it: then it moves left first. */
export async function size(win: Locator, width: number, height: number): Promise<void> {
  await makeRoomFor(win.page(), win, width)
  await win.evaluate((el, [w, h]) => Object.assign(el.style, { width: `${w}px`, height: `${h}px` }), [width, height])
  await expect.poll(async () => (await win.boundingBox())!).toMatchObject({ width, height })
  // The app follows it a frame later, and until then would drag the window at its old size.
  await settled(win.page())
}

/** Drags an Item window by its name until its top left corner is at this page point. */
export async function moveTo(win: Locator, x: number, y: number): Promise<void> {
  const { mouse } = win.page()
  const [name, at] = [await box(win.locator('.item-window-title')), await box(win)]
  const from = { x: name.x + name.width / 2, y: name.y + name.height / 2 }
  await mouse.move(from.x, from.y)
  await mouse.down()
  await mouse.move(from.x + x - at.x, from.y + y - at.y, { steps: 4 })
  await mouse.up()
  await expect.poll(() => box(win)).toMatchObject({ x, y })
}

/** The computed styles of an element. */
export const look = <K extends string>(l: Locator, ...names: K[]): Promise<Record<K, string>> =>
  l.evaluate((el, names) => {
    const s = getComputedStyle(el)
    return Object.fromEntries(names.map((n) => [n, s.getPropertyValue(n)])) as never
  }, names as string[]) as Promise<Record<K, string>>
