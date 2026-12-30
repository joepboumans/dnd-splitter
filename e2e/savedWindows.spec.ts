// The Vault and the Item windows are saved in the Project and come back when it is opened (#401).
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { SavedItemWindow, WindowArrangement } from '../src/core/windowArrangement'
import { apart, box, inside, themeColour, windowBox, type Box } from './boxes'
import { dock, folderSetting, notesSection, openFile, openNotes, openSettingsPage, openVault, selectedDetails, vaultFold, vaultSection, vaultWindow } from './dmPanels'
import { followSends, mapFollowed, resizeDm, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { dispatch } from './pixels'
import { solidPng } from './pngFixture'
import { pickFile, withSheets } from './sheets'

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png` })))

let work: string
let notes: string
let userData: string
test.beforeEach(() => {
  work = mkdtempSync(join(tmpdir(), 'dnd-splitter-saved-windows-'))
  notes = mkdtempSync(join(tmpdir(), 'dnd-splitter-saved-windows-notes-'))
  userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  writeFileSync(join(notes, 'Cave.md'), '# The Cave\n\nIt is dark, and [[Bob]] waits.\n')
  writeFileSync(join(notes, 'Bob.md'), '# Bob\n\nSells ale.\n')
})
test.afterEach(() => {
  for (const folder of [work, notes, userData]) rmSync(folder, { recursive: true, force: true })
})

const windows = (dm: Page) => dm.getByRole('dialog', { name: /^Item window / })
const win = (dm: Page, name: string) => dm.getByRole('dialog', { name: `Item window ${name}`, exact: true })
/** The window of an item by the name in its title bar, or the Vault's. */
const hostOf = (dm: Page, name: string) => (name === 'Vault' ? vaultWindow(dm) : win(dm, name))
const keepOpen = (host: Locator) => host.getByRole('button', { name: 'Keep open' })
const noteText = (host: Locator) => host.getByRole('textbox', { name: 'Note text' })
const question = (dm: Page) => dm.getByRole('alertdialog')
const onDmView = (dm: Page) => dm.evaluate(() => document.activeElement === document.body)

/** Opens an item from Search all, kept open with Shift+Enter. */
async function search(dm: Page, name: string, key = 'Shift+Enter') {
  await dm.keyboard.press('Control+Space')
  const all = dm.getByRole('dialog', { name: 'Search all', exact: true })
  await all.getByRole('combobox', { name: 'Search Notes and the Library' }).pressSequentially(name)
  await expect(all.getByRole('option', { selected: true })).toContainText(name)
  await dm.keyboard.press(key)
  await expect(win(dm, name)).toBeVisible()
}

/** Puts a window's top left corner at `to`, by its name in the title bar. */
async function moveTo(dm: Page, host: Locator, to: { x: number; y: number }) {
  const [at, title] = [await box(host), await box(host.locator('.item-window-title, .vault-title'))]
  const [x, y] = [title.x + 8, title.y + title.height / 2]
  await dm.mouse.move(x, y)
  await dm.mouse.down()
  await dm.mouse.move(x + to.x - at.x, y + to.y - at.y, { steps: 5 })
  await dm.mouse.up()
  await expect.poll(async () => (await box(host)).x).toBe(to.x)
}

/** Drags a window's corner until it is `width` px wide and `height` high. */
async function resizeTo(dm: Page, host: Locator, width: number, height: number) {
  const at = await box(host)
  await dm.mouse.move(at.x + at.width - 4, at.y + at.height - 4)
  await dm.mouse.down()
  await dm.mouse.move(at.x + width - 4, at.y + height - 4, { steps: 4 })
  await dm.mouse.up()
  await expect.poll(async () => Math.abs((await box(host)).width - width)).toBeLessThan(2)
}

/** The names of the windows and the Vault that show, the topmost last. */
const stack = (dm: Page) =>
  dm.locator('.item-windows > [role=dialog]').evaluateAll((all) =>
    all.sort((a, b) => Number(getComputedStyle(a).zIndex) - Number(getComputedStyle(b).zIndex)).map((w) => w.getAttribute('aria-label')!.replace('Item window ', '')),
  )

const boxes = async (dm: Page, ...names: string[]): Promise<Record<string, Box>> =>
  Object.fromEntries(await Promise.all(names.map(async (name) => [name, await box(hostOf(dm, name))] as const)))

/** The Project file the app last had open. */
const projectPath = (): string => JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8')).lastProjectPath
const savedState = (path = projectPath()) => JSON.parse(strFromU8(unzipSync(readFileSync(path))['project.json'])).state as { windowArrangement: WindowArrangement; prep: { pcs: unknown[] } }
const saved = (path?: string) => savedState(path).windowArrangement
const nameOf = ({ item }: SavedItemWindow) => ('path' in item ? item.path : item.id)
/** The saved window of an item, by its path or id. */
const windowOf = (arrangement: WindowArrangement, name: string) => arrangement.windows.find((w) => nameOf(w) === name)!
/** The saved window of the one Character Sheet, whose PC has another id in each run. */
const sheetOf = (arrangement: WindowArrangement) => arrangement.windows.find((w) => 'kind' in w.item && w.item.kind === 'Character Sheet')!
/** Where the Project file has the window of an item now. */
const savedBox = (name: string) => windowOf(saved(), name).box
/** Changes the JSON in the Project file, as another computer or a text editor would. */
function edit(change: (state: ReturnType<typeof savedState>) => void) {
  const path = projectPath()
  const files = unzipSync(readFileSync(path))
  const json = JSON.parse(strFromU8(files['project.json']))
  change(json.state)
  writeFileSync(path, zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
}

/** Every file the DM is asked to save to from now on is `path`. */
const saveTo = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
  }, path)
const setNotes = (dm: Page) => dispatch(dm, { type: 'setNotesFolder', path: notes })
/** The DM comes back to the app, which then reads the Notes folder again. */
const backToTheApp = (dm: Page) => dm.evaluate(() => window.dispatchEvent(new Event('focus')))
async function importMap(dm: Page) {
  await dm.evaluate((png) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' }), [...solidPng(1200, 800, [60, 90, 60])])
  await mapFollowed(dm)
  // A new Project has no file until its first autosave.
  await expect(() => expect(projectPath()).toBeTruthy()).toPass({ timeout: 10_000 })
}

/** Lays out the Vault at Spells, Cave, Goblin and Bran's Character Sheet, kept open, and Bob in the Reading window, on 1920×1080. */
async function layOut(app: ElectronApplication, dm: Page) {
  await setNotes(dm)
  await importMap(dm)
  await withSheets(app, dm, { pdf: join(work, 'bran.pdf'), size: [1920, 1080] })
  await search(dm, 'Cave')
  await moveTo(dm, win(dm, 'Cave'), { x: 420, y: 90 })
  await resizeTo(dm, win(dm, 'Cave'), 520, 300)
  await search(dm, 'Goblin')
  await moveTo(dm, win(dm, 'Goblin'), { x: 700, y: 330 })
  await selectedDetails(dm).getByRole('button', { name: 'Open sheet', exact: true }).click()
  await moveTo(dm, win(dm, 'Bran'), { x: 1480, y: 460 })
  await openVault(dm, 'Spells')
  await moveTo(dm, vaultWindow(dm), { x: 1000, y: 100 })
  await search(dm, 'Bob', 'Enter')
  await moveTo(dm, win(dm, 'Bob'), { x: 330, y: 420 })
}
const LAID_OUT = ['Cave', 'Goblin', 'Bran', 'Vault', 'Bob']

test('after a restart the Vault and every Item window are back at the same places, sizes and order, and none has the focus', async () => {
  let before: Record<string, Box>
  await withApp(async (app, dm) => {
    await layOut(app, dm)
    // Text the DM did not save, and Back, stay behind.
    await noteText(win(dm, 'Cave')).locator('.cm-line').last().click()
    await dm.keyboard.type('Never saved.')
    await moveTo(dm, win(dm, 'Bob'), { x: 340, y: 430 })
    await noteText(win(dm, 'Bob')).press('Control+Home')
    before = await boxes(dm, ...LAID_OUT)
    await shot(dm, 'before-restart-1920')
  }, userData)
  await withApp(async (app, dm) => {
    await resizeDm(app, dm, 1920, 1080)
    for (const name of LAID_OUT.filter((name) => name !== 'Vault')) await expect(win(dm, name)).toBeVisible()
    await expect(windows(dm)).toHaveCount(4)
    await expect(vaultWindow(dm)).toBeVisible()
    expect(await onDmView(dm)).toBe(true)
    await expect.poll(() => boxes(dm, ...LAID_OUT)).toEqual(before)
    expect(await stack(dm)).toEqual(['Goblin', 'Bran', 'Vault', 'Cave', 'Bob'])
    await expect(vaultSection(dm, 'Spells')).toHaveAttribute('aria-pressed', 'true')
    for (const name of ['Cave', 'Goblin', 'Bran']) await expect(keepOpen(win(dm, name))).toHaveAttribute('aria-pressed', 'true')
    await expect(keepOpen(win(dm, 'Bob'))).toHaveAttribute('aria-pressed', 'false')

    // Each shows its item as it always looks.
    await expect(noteText(win(dm, 'Cave')).getByRole('heading', { level: 1 })).toHaveText('The Cave')
    await expect(noteText(win(dm, 'Cave'))).not.toContainText('Never saved.')
    await expect(win(dm, 'Cave').locator('.item-window-title')).toHaveText('Cave')
    await expect(win(dm, 'Bob').getByRole('button', { name: 'Back', exact: true })).toHaveCount(0)
    await expect(win(dm, 'Goblin')).toContainText('Armor Class')
    await expect(win(dm, 'Bran').getByRole('article', { name: 'Character Sheet of Bran' })).toBeVisible()
    for (const name of LAID_OUT) {
      const host = hostOf(dm, name)
      expect(inside(await box(host), await windowBox(dm)), `${name} is in the DM View`).toBe(true)
      await expect(host).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      await expect(host).toHaveCSS('opacity', '1')
    }
    expect(await onDmView(dm)).toBe(true)
    await shot(dm, 'after-restart-1920')

    // Esc is the Map's: the Reading window goes, then the Vault, and no window that is kept open.
    await dm.keyboard.press('Escape')
    await expect(win(dm, 'Bob')).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await expect(vaultWindow(dm)).toHaveCount(0)
    await expect(windows(dm)).toHaveCount(3)
  }, userData)
  // What was closed stays closed, and a folded Vault folded.
  await withApp(async (_app, dm) => {
    await expect(windows(dm)).toHaveCount(3)
    await expect(vaultWindow(dm)).toHaveCount(0)
    await openVault(dm)
    await expect(vaultSection(dm, 'Spells')).toHaveAttribute('aria-pressed', 'true')
    await vaultFold(dm).click()
    await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'false')
  }, userData)
  await withApp(async (_app, dm) => {
    await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'false')
    expect((await box(vaultWindow(dm))).height).toBeLessThan(45)
    expect(await onDmView(dm)).toBe(true)
  }, userData)
})

test('arranging windows is no undo step and no Unsent Change, players never get it, and Revert leaves it alone', () =>
  withApp(async (app, dm) => {
    await setNotes(dm)
    await importMap(dm)
    await showTableViewWindow(dm)
    const table = await windowFor(app, 'player.html')
    const sentArrived = await followSends(app, table)
    const send = async () => {
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(unsent(dm)).toHaveText('Players see everything')
      await sentArrived()
    }
    await send()
    await search(dm, 'Cave')
    await moveTo(dm, win(dm, 'Cave'), { x: 420, y: 90 })
    await openVault(dm)
    await expect.poll(() => saved().windows.map(nameOf)).toEqual(['Cave.md'])
    expect(savedBox('Cave.md')).toMatchObject({ x: 420, y: 90 })
    expect(saved().vault.open).toBe(true)
    await expect(unsent(dm)).toHaveText('Players see everything')
    await expect(dm.getByRole('button', { name: /^Undo/ })).toBeDisabled()

    // The Area says that this is the model of a Send after the windows were saved.
    const addArea = async (name: string) => {
      await dispatch(dm, { type: 'addArea', name, shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 300, y: 200 } }] })
      await expect(unsent(dm)).toHaveText('1 Unsent Change')
    }
    await addArea('Hall')
    await send()
    expect(await table.evaluate(() => window.__playerModel!.areas.length)).toBe(1)
    const players = await table.evaluate(() => JSON.stringify(window.__playerModel))
    expect(players).not.toContain('Cave.md')
    expect(players).not.toContain('windowArrangement')

    await addArea('Cellar')
    await dispatch(dm, { type: 'revert' })
    await expect(unsent(dm)).toHaveText('Players see everything')
    expect(await box(win(dm, 'Cave'))).toMatchObject({ x: 420, y: 90 })
    await expect(vaultWindow(dm)).toBeVisible()
  }, userData))

test('on a smaller DM View all windows are in view; the saved places change only for one the DM moves or resizes', async () => {
  await withApp(async (app, dm) => {
    await layOut(app, dm)
  }, userData)
  const big = saved()
  await withApp(async (app, dm) => {
    await expect(windows(dm)).toHaveCount(4)
    await resizeDm(app, dm, 1000, 700)
    // The page follows its window a moment later.
    await expect.poll(async () => (await windowBox(dm)).width).toBeLessThanOrEqual(1000)
    const view = await windowBox(dm)
    for (const name of LAID_OUT) await expect.poll(async () => inside(await box(hostOf(dm, name)), view), `${name} is in view`).toBe(true)
    const shown = await boxes(dm, ...LAID_OUT)
    for (const [name, b] of Object.entries(shown)) {
      expect(apart(b, await box(dock(dm))), `${name} is below the Dock`).toBe(true)
      expect(Math.min(b.width, b.height), `${name} can be used`).toBeGreaterThan(170)
    }
    // Moved there from the right and the bottom of the large screen.
    expect(shown.Bran.x + shown.Bran.width).toBe(view.width)
    await shot(dm, 'smaller-1000')

    // A click on a title bar is no move, though its window is shown elsewhere than it was left.
    const title = await box(win(dm, 'Bran').locator('.item-window-title'))
    await dm.mouse.move(title.x + 5, title.y + 5)
    await dm.mouse.down()
    await dm.mouse.move(title.x + 5, title.y + 5)
    await dm.mouse.up()
    await expect.poll(() => nameOf(saved().windows.at(-1)!)).toBe(nameOf(sheetOf(big)))
    for (const w of big.windows) expect(savedBox(nameOf(w)), nameOf(w)).toEqual(w.box)
    expect(saved().vault.box).toEqual(big.vault.box)

    await moveTo(dm, win(dm, 'Bran'), { x: 300, y: 90 })
    const moved = await box(win(dm, 'Bran'))
    expect(moved.x).toBe(300)
    const bran = nameOf(sheetOf(big))
    await expect.poll(() => savedBox(bran)).toEqual(moved)
    for (const w of big.windows) if (nameOf(w) !== bran) expect(savedBox(nameOf(w)), nameOf(w)).toEqual(w.box)
  }, userData)
  // Back on the large one the others are where they were left there.
  await withApp(async (app, dm) => {
    await resizeDm(app, dm, 1920, 1080)
    await expect(windows(dm)).toHaveCount(4)
    await expect.poll(() => box(win(dm, 'Cave'))).toEqual(windowOf(big, 'Cave.md').box)
    await expect.poll(async () => (await box(win(dm, 'Bran'))).x).toBe(300)
  }, userData)
})

test('what no longer exists is left out, and a Library item with another id is found by its name', async () => {
  await withApp((app, dm) => layOut(app, dm), userData)
  rmSync(join(notes, 'Cave.md'))
  edit((state) => {
    state.prep.pcs = []
    const goblin = windowOf(state.windowArrangement, 'goblin')
    goblin.item = { kind: 'Stat Block', id: 'its-id-elsewhere', name: 'Goblin' }
    state.windowArrangement.windows.push({ ...goblin, item: { kind: 'Spell', id: 'nowhere', name: 'Nowhere' } })
  })
  await withApp(async (_app, dm) => {
    await expect(win(dm, 'Goblin')).toContainText('Armor Class')
    await expect(win(dm, 'Bob')).toBeVisible()
    await expect(windows(dm)).toHaveCount(2)
    await expect(dm.getByRole('alert')).toHaveCount(0)
    await expect.poll(() => saved().windows.map(nameOf).sort()).toEqual(['Bob.md', 'goblin'])
  }, userData)
})

test('while the Notes folder can’t be found its windows are not shown but stay in the file, and come back with the folder', async () => {
  await withApp((app, dm) => layOut(app, dm), userData)
  const before = saved()
  const away = `${notes}-away`
  renameSync(notes, away)
  try {
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1920, 1080)
      await expect(win(dm, 'Goblin')).toBeVisible()
      await expect(win(dm, 'Bran')).toBeVisible()
      await openNotes(dm)
      await expect(notesSection(dm).getByRole('button', { name: 'Choose Notes folder' })).toBeVisible()
      await expect(windows(dm)).toHaveCount(2)
      await shot(dm, 'no-notes-folder-1920')
      // A change is saved with the windows that wait.
      await moveTo(dm, win(dm, 'Goblin'), { x: 720, y: 350 })
      await expect.poll(() => savedBox('goblin')).toMatchObject({ x: 720, y: 350 })
      for (const path of ['Cave.md', 'Bob.md']) expect(savedBox(path)).toEqual(windowOf(before, path).box)

      // It comes back while the app runs, as a drive that is plugged in.
      const focused = () => dm.evaluate(() => document.activeElement?.closest('[role=dialog]')?.getAttribute('aria-label') ?? null)
      const had = await focused()
      renameSync(away, notes)
      await backToTheApp(dm)
      await expect(noteText(win(dm, 'Cave')).getByRole('heading', { level: 1 })).toHaveText('The Cave')
      await expect.poll(() => box(win(dm, 'Cave'))).toEqual(windowOf(before, 'Cave.md').box)
      await expect(windows(dm)).toHaveCount(4)
      expect(await focused()).toBe(had)

      // And it goes while the app runs: its windows wait again, but not the one with unsaved edits.
      await noteText(win(dm, 'Cave')).locator('.cm-line').last().click()
      await dm.keyboard.type('Not saved yet.')
      renameSync(notes, away)
      await backToTheApp(dm)
      await expect(win(dm, 'Bob')).toHaveCount(0)
      await expect(noteText(win(dm, 'Cave'))).toContainText('Not saved yet.')
      await expect.poll(() => saved().windows.map(nameOf)).toContain('Bob.md')
    }, userData)

    // On another computer the folder is elsewhere: the DM picks it there.
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1920, 1080)
      await openNotes(dm)
      await expect(windows(dm)).toHaveCount(2)
      await pickFile(app, away)
      await notesSection(dm).getByRole('button', { name: 'Choose Notes folder' }).click()
      await expect(noteText(win(dm, 'Cave')).getByRole('heading', { level: 1 })).toHaveText('The Cave')
      await expect(windows(dm)).toHaveCount(4)
      await expect.poll(() => box(win(dm, 'Bob'))).toEqual(windowOf(before, 'Bob.md').box)
    }, userData)
  } finally {
    rmSync(away, { recursive: true, force: true })
  }
})

test('while the Library can’t be read its windows wait in the file too, and a Character Sheet needs neither', async () => {
  await withApp((app, dm) => layOut(app, dm), userData)
  const library = join(userData, 'library', 'library.json')
  const text = readFileSync(library)
  writeFileSync(library, 'not a Library')
  await withApp(async (app, dm) => {
    await resizeDm(app, dm, 1920, 1080)
    await expect(win(dm, 'Bran')).toBeVisible()
    await expect(win(dm, 'Cave')).toBeVisible()
    await moveTo(dm, win(dm, 'Bran'), { x: 1400, y: 440 })
    await expect.poll(() => sheetOf(saved()).box.x).toBe(1400)
    await expect(win(dm, 'Goblin')).toHaveCount(0)
    expect(savedBox('goblin')).toMatchObject({ x: 700, y: 330 })
  }, userData)
  writeFileSync(library, text)
  await withApp(async (app, dm) => {
    await resizeDm(app, dm, 1920, 1080)
    await expect(win(dm, 'Goblin')).toContainText('Armor Class')
    await expect.poll(() => box(win(dm, 'Goblin'))).toMatchObject({ x: 700, y: 330 })
  }, userData)
})

test('opening another Project shows its windows in place of these, after asking about unsaved edits', () =>
  withApp(async (app, dm) => {
    const [cave, inn] = [join(work, 'cave.dndsplit'), join(work, 'inn.dndsplit')]
    const saveAs = async (path: string) => {
      await saveTo(app, path)
      await dm.evaluate(() => window.dndSplitter.saveProjectAs())
    }
    const open = async (path: string) => {
      await pickFile(app, path)
      await (await openFile(dm)).getByRole('button', { name: 'Open…' }).click()
    }
    await resizeDm(app, dm, 1920, 1080)
    await setNotes(dm)
    await importMap(dm)
    await search(dm, 'Cave')
    await openVault(dm, 'Conditions')
    await saveAs(cave)
    // A new Project starts without any.
    await (await openFile(dm)).getByRole('button', { name: 'New Project' }).click()
    await expect(windows(dm)).toHaveCount(0)
    await expect(vaultWindow(dm)).toHaveCount(0)
    await setNotes(dm)
    await importMap(dm)
    await search(dm, 'Bob')
    await search(dm, 'Goblin')
    const goblin = await box(win(dm, 'Goblin'))
    await saveAs(inn)

    await noteText(win(dm, 'Bob')).locator('.cm-line').last().click()
    await dm.keyboard.type('Not saved.')
    await open(cave)
    await expect(question(dm)).toContainText('not saved')
    await question(dm).getByRole('button', { name: 'Cancel' }).click()
    await expect(win(dm, 'Goblin')).toBeVisible()
    await open(cave)
    await question(dm).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(win(dm, 'Cave')).toBeVisible()
    await expect(windows(dm)).toHaveCount(1)
    await expect(vaultSection(dm, 'Conditions')).toHaveAttribute('aria-pressed', 'true')

    await open(inn)
    await expect(win(dm, 'Bob')).toBeVisible()
    await expect(windows(dm)).toHaveCount(2)
    await expect(vaultWindow(dm)).toHaveCount(0)
    await expect.poll(() => box(win(dm, 'Goblin'))).toEqual(goblin)
    await expect(noteText(win(dm, 'Bob'))).not.toContainText('Not saved.')
    // Neither file got the other's windows.
    expect(saved(cave).windows.map(nameOf)).toEqual(['Cave.md'])
    expect(saved(inn).windows.map(nameOf)).toEqual(['goblin', 'Bob.md'])
  }, userData))

test('a Library item keeps its name in the file when the DM chooses another Library, where that name finds it after a restart', async () => {
  const elsewhere = join(work, 'library')
  await withApp(async (app, dm) => {
    await importMap(dm)
    await search(dm, 'Goblin')
    await expect.poll(() => saved().windows.map((w) => w.item)).toEqual([{ kind: 'Stat Block', id: 'goblin', name: 'Goblin' }])

    const library = JSON.parse(readFileSync(join(userData, 'library', 'library.json'), 'utf8'))
    library.statBlocks.find((s: { id: string }) => s.id === 'goblin').id = 'its-id-elsewhere'
    mkdirSync(elsewhere)
    writeFileSync(join(elsewhere, 'library.json'), JSON.stringify(library))
    await pickFile(app, elsewhere)
    await openSettingsPage(dm, 'Folders')
    await folderSetting(dm, 'Library folder').getByRole('button', { name: 'Choose…' }).click()
    await expect(win(dm, 'goblin')).toContainText('Not in the Library any more.')
    await dm.keyboard.press('Escape')
    await moveTo(dm, win(dm, 'goblin'), { x: 420, y: 90 })
    await expect.poll(() => savedBox('goblin')).toMatchObject({ x: 420, y: 90 })
    expect(saved().windows[0].item).toEqual({ kind: 'Stat Block', id: 'goblin', name: 'Goblin' })
  }, userData)
  await withApp(async (_app, dm) => {
    await expect(win(dm, 'Goblin')).toContainText('Armor Class')
    await expect.poll(async () => (await box(win(dm, 'Goblin'))).x).toBe(420)
    await expect.poll(() => saved().windows.map(nameOf)).toEqual(['its-id-elsewhere'])
  }, userData)
})

test('importing the first Map keeps the Vault and the windows as the DM laid them out, after asking about unsaved edits', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1920, 1080)
    await openNotes(dm)
    await pickFile(app, notes)
    await notesSection(dm).getByRole('button', { name: 'Choose Notes folder' }).click()
    await search(dm, 'Cave')
    await moveTo(dm, win(dm, 'Cave'), { x: 420, y: 90 })
    await resizeTo(dm, win(dm, 'Cave'), 520, 300)
    await openVault(dm, 'Conditions')
    await moveTo(dm, vaultWindow(dm), { x: 1000, y: 100 })
    await search(dm, 'Goblin', 'Enter')
    await moveTo(dm, win(dm, 'Goblin'), { x: 380, y: 420 })
    await noteText(win(dm, 'Cave')).locator('.cm-line').last().click()
    await dm.keyboard.type('Not saved.')
    const names = ['Vault', 'Goblin', 'Cave']
    expect(await stack(dm)).toEqual(names)
    const before = await boxes(dm, ...names)

    const [map, project] = [join(work, 'cellar.png'), join(work, 'cellar.dndsplit')]
    writeFileSync(map, solidPng(1200, 800, [60, 90, 60]))
    await pickFile(app, map)
    await saveTo(app, project)
    const first = dm.getByRole('button', { name: 'Import a Map (PNG, JPG or .dd2vtt)' })
    const importFirst = async () => (await openFile(dm)).getByRole('button', { name: 'Import Map…' }).click()
    await importFirst()
    await expect(question(dm)).toContainText('not saved')
    await question(dm).getByRole('button', { name: 'Cancel' }).click()
    await expect(first).toBeVisible()
    await expect(noteText(win(dm, 'Cave'))).toContainText('Not saved.')
    await importFirst()
    await question(dm).getByRole('button', { name: 'Leave without saving' }).click()
    await expect(first).toHaveCount(0)
    await mapFollowed(dm)

    await expect(noteText(win(dm, 'Cave')).getByRole('heading', { level: 1 })).toHaveText('The Cave')
    await expect(noteText(win(dm, 'Cave'))).not.toContainText('Not saved.')
    await expect(win(dm, 'Goblin')).toContainText('Armor Class')
    await expect(windows(dm)).toHaveCount(2)
    await expect(vaultSection(dm, 'Conditions')).toHaveAttribute('aria-pressed', 'true')
    await expect.poll(() => boxes(dm, ...names)).toEqual(before)
    expect(await stack(dm)).toEqual(names)
    await expect(keepOpen(win(dm, 'Cave'))).toHaveAttribute('aria-pressed', 'true')
    await expect(keepOpen(win(dm, 'Goblin'))).toHaveAttribute('aria-pressed', 'false')
    await shot(dm, 'first-map-1920')
    expect(saved(project).windows.map(nameOf)).toEqual(['goblin', 'Cave.md'])

    // Only here: a new Project starts with the Vault closed and no windows.
    await (await openFile(dm)).getByRole('button', { name: 'New Project' }).click()
    await expect(first).toBeVisible()
    await expect(windows(dm)).toHaveCount(0)
    await expect(vaultWindow(dm)).toHaveCount(0)
  }, userData))
