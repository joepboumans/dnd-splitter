import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { DmViewModel } from '../src/core/types'
import { IPC } from '../src/shared/api'
import { apart, bottom, box, inside, onTopAt, right, themeColour, windowBox } from './boxes'
import { closeVault, dock, hotbar, noteEntry, notesSection, notesTree, noteWindow, openFile, openNote, openNotes, openVault, pickTool, pinOnMap, selectedDetails, sendBox, toolButton, toolOptions, vaultFold, vaultRow, vaultSearch, vaultSection, vaultWindow } from './dmPanels'
import { clickMap, mapFit, mapFollowed, mapPoint, resizeDm, settled, withApp } from './electronApp'
import { dispatch, pictureRound } from './pixels'
import { solidPng } from './pngFixture'

// The Notes section of the Vault (#399): the Notes folder's tree and all it does, Pin on Map, and J. A Note opens in an
// Item window; what the windows themselves do is in itemWindows.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/vault-notes-${name}.png` })))

/** Runs `body` with a Notes folder holding `files` (a path ending in / is a folder), and deletes it after. */
async function withNotes(files: Record<string, string | Buffer>, body: (folder: string) => Promise<void>) {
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
const setFolder = (dm: Page, path: string) => dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), path)
async function importMap(dm: Page) {
  await dm.evaluate((png) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' }), [...solidPng(1200, 800, [60, 90, 60])])
  await mapFollowed(dm)
}
const noteText = (host: Locator) => host.getByRole('textbox', { name: 'Note text' })
const title = (host: Locator) => noteText(host).getByRole('heading', { level: 1 })
const windows = (dm: Page) => dm.getByRole('dialog', { name: /^Item window / })
const pins = (dm: Page) => dm.getByRole('button', { name: /^Note Pin / })
/** Drags a tree entry to a page point, and lets go unless `hold`. */
async function dragEntry(dm: Page, name: string, to: { x: number; y: number }, { hold = false } = {}) {
  await noteEntry(dm, name).hover()
  await dm.mouse.down()
  await dm.mouse.move(to.x - 40, to.y - 20, { steps: 8 })
  await dm.mouse.move(to.x, to.y, { steps: 4 })
  if (!hold) await dm.mouse.up()
}

test('the DM opens a Note as one live view, follows a wikilink, types a heading, ticks a task and saves only what changed (#298)', { tag: '@core' }, () =>
  withNotes({ 'Session 1.md': '# Session 1\n\nThe party meets [[Bob the Barkeep|Bob]] at the inn.\n', 'NPCs/Bob the Barkeep.md': '# Bob\n\nSells  ale.\n\n- [ ] Pay Bob\n- [x] Meet Bob\n' }, (folder) =>
    withApp(async (_app, dm) => {
      await setFolder(dm, folder)
      await openNotes(dm)
      await expect(notesTree(dm).locator('.notes-entry')).toHaveText(['NPCs', 'Bob the Barkeep', 'Session 1'])

      const session = await openNote(dm, 'Session 1')
      // One view: rendered and editable at once, with no Edit button.
      await expect(title(session)).toHaveText('Session 1')
      await expect(session.getByRole('button', { name: 'Edit' })).toHaveCount(0)

      await noteText(session).getByRole('link', { name: 'Bob' }).click()
      const bob = noteWindow(dm, 'Bob the Barkeep')
      await expect(title(bob)).toHaveText('Bob')
      await bob.getByRole('button', { name: 'Back' }).click()
      await expect(title(session)).toHaveText('Session 1')
      await session.getByRole('button', { name: 'Forward' }).click()
      await expect(title(bob)).toHaveText('Bob')

      const editor = noteText(bob)
      // A tick is named by its task; aria-pressed says whether it is done.
      await expect(editor.getByRole('button', { name: 'Meet Bob' })).toHaveAttribute('aria-pressed', 'true')
      await expect(editor.getByRole('button', { name: 'Pay Bob' })).toHaveAttribute('aria-pressed', 'false')
      await editor.getByRole('button', { name: 'Pay Bob' }).click()
      await expect(editor.getByRole('button', { name: 'Pay Bob' })).toHaveAttribute('aria-pressed', 'true')
      await closeVault(dm)
      await editor.click()
      await editor.press('Control+End')
      // `## ` makes a heading at once, on the line being typed.
      await editor.pressSequentially('## Debts')
      await expect(editor.getByRole('heading', { level: 2 })).toContainText('Debts')
      await editor.press('Enter')
      await editor.pressSequentially('Owes Lila 5 gp to Jo.')
      // L and J type into the Note rather than opening the Vault.
      await expect(vaultWindow(dm)).toHaveCount(0)
      await editor.press('Control+s')
      // The file stays plain Markdown, changed only where the DM edited: the double space and the list stay as written.
      await expect.poll(() => readFileSync(join(folder, 'NPCs', 'Bob the Barkeep.md'), 'utf8')).toBe('# Bob\n\nSells  ale.\n\n- [x] Pay Bob\n- [x] Meet Bob\n## Debts\nOwes Lila 5 gp to Jo.')
    }),
  ))

for (const [width, height] of [[1280, 800], [1920, 1080]] as const)
  test(`the Notes section shows the tree in the Vault's look, whole rows with Pin on Map on Notes and images; All starts with it at ${width}x${height} (#399)`, () =>
    withNotes({ 'NPCs/Bob.md': '# Bob\n', 'NPCs/A very long name of a Note that has no room in the narrow Vault window.md': 'x', 'Letter.pdf': 'pdf', 'Map.png': solidPng(4, 4, [1, 2, 3]), 'Session 1.md': '# One\n' }, (folder) =>
      withApp(async (app, dm) => {
        await resizeDm(app, dm, width, height)
        await setFolder(dm, folder)
        await importMap(dm)
        const notes = await openNotes(dm)
        const vault = vaultWindow(dm)
        await expect(vaultSection(dm, 'Notes')).toHaveAttribute('aria-pressed', 'true')
        await expect(notesTree(dm).locator('.notes-entry')).toHaveCount(6)
        // Three Notes and images... and a file: folders are not counted.
        await expect(notes.getByRole('heading', { level: 3 })).toHaveText('Notes 5')
        const long = 'A very long name of a Note that has no room in the narrow Vault window'
        for (const name of ['Bob', long, 'Session 1', 'Map.png']) await expect(pinOnMap(dm, name)).toBeVisible()
        for (const name of ['NPCs', 'Letter.pdf']) await expect(pinOnMap(dm, name)).toHaveCount(0)

        const frame = await box(vault)
        const rows = await notesTree(dm).getByRole('listitem').evaluateAll((all) => all.map((r) => { const b = r.getBoundingClientRect(); return { x: b.x, y: b.y, width: b.width, height: b.height, fits: r.scrollWidth <= r.clientWidth && r.scrollHeight <= r.clientHeight } }))
        rows.forEach((r, i) => {
          expect(r.height, `row ${i}`).toBeGreaterThanOrEqual(24)
          expect(r.fits, `row ${i}`).toBe(true)
          expect(inside(r, frame), `row ${i}`).toBe(true)
          if (i) expect(r.y).toBeGreaterThanOrEqual(bottom(rows[i - 1]))
        })
        // The long name is cut off before its button, which is as large as any row's.
        const [entry, pin] = [await box(noteEntry(dm, long)), await box(pinOnMap(dm, long))]
        expect(right(entry)).toBeLessThanOrEqual(pin.x)
        expect(pin.width).toBe((await box(pinOnMap(dm, 'Bob'))).width)
        expect(pin.width).toBeGreaterThanOrEqual(20)
        expect((await box(noteEntry(dm, 'Bob').locator('svg'))).width).toBe(14)
        await expect(noteEntry(dm, 'Bob')).toHaveCSS('color', await themeColour(dm, 'text'))
        // Its buttons in one row in the window, and the tree down to the foot, so a drop below the last row lands in it.
        const names = ['New Note', 'New folder', 'Search all', 'Choose Notes folder']
        const buttons = await Promise.all(names.map((name) => box(notes.getByRole('button', { name, exact: true }))))
        buttons.forEach((b, i) => {
          expect(inside(b, frame), names[i]).toBe(true)
          expect(b.y, names[i]).toBe(buttons[0].y)
          if (i) expect(b.x, names[i]).toBeGreaterThanOrEqual(right(buttons[i - 1]))
        })
        expect(bottom(frame) - bottom(await box(notesTree(dm)))).toBeLessThan(24)
        await shot(dm, `section-${width}`)

        // The open Note is marked in the tree, in the Theme's gold; the next one takes the mark.
        await noteEntry(dm, 'Bob').click()
        expect(apart(await box(noteWindow(dm, 'Bob')), await box(vault))).toBe(true)
        // In the small window the Vault folded as the Note opened (#400).
        await openNotes(dm)
        await expect(noteEntry(dm, 'Bob')).toHaveAttribute('aria-current', 'page')
        await expect(noteEntry(dm, 'Bob')).toHaveCSS('color', await themeColour(dm, 'gold'))
        await shot(dm, `open-${width}`)
        await noteEntry(dm, 'Session 1').click()
        await openNotes(dm)
        await expect(noteEntry(dm, 'Session 1')).toHaveAttribute('aria-current', 'page')
        await expect(noteEntry(dm, 'Bob')).not.toHaveAttribute('aria-current', 'page')

        // All: the Notes, then the Library's kinds.
        await vaultSection(dm, 'All').click()
        await expect(vault.getByRole('heading', { level: 3 })).toHaveText([/^Notes 5/, /^Stat Blocks/, /^Spells/, /^Lair Actions/, /^Conditions/])
        await expect(noteEntry(dm, 'Bob')).toBeVisible()
        expect((await box(vault.getByRole('region', { name: 'Stat Blocks' }))).y).toBeGreaterThanOrEqual(bottom(await box(notesSection(dm))))
        await shot(dm, `all-${width}`)
        await vaultSection(dm, 'Spells').click()
        await expect(notesSection(dm)).toBeHidden()
      }),
    ))

test('the search of the Vault finds Notes by name or folder, the best name first, with every action of the tree; in All they make room for the other kinds (#397, #399)', () =>
  withNotes(Object.fromEntries(['NPCs/Old Goblin.md', 'NPCs/Lila.md', 'Goblin camp.md', 'Goblin 1.md', 'Goblin 2.md', 'Goblin 3.md', 'Goblin 4.md', 'Rumours.md'].map((path) => [path, '# Text\n'])), (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      await setFolder(dm, folder)
      await importMap(dm)
      const notes = await openNotes(dm)
      const names = () => notesTree(dm).locator('.notes-entry .cut-short').allInnerTexts()
      const heading = notes.getByRole('heading', { level: 3 })
      await expect(heading).toHaveText('Notes 8')

      // The whole tree makes way for what is found, each row with its folder, whole in the window.
      await expect(vaultSearch(dm)).toHaveAccessibleName('Search Notes')
      await vaultSearch(dm).fill('goblin')
      await expect(heading).toHaveText('Notes 6 of 8')
      expect(await names()).toEqual(['Goblin 1', 'Goblin 2', 'Goblin 3', 'Goblin 4', 'Goblin camp', 'Old Goblin'])
      const old = noteEntry(dm, 'Old Goblin NPCs')
      await expect(old.locator('.about')).toHaveText('NPCs')
      await expect(old.locator('.about')).toHaveCSS('color', await themeColour(dm, 'muted'))
      const list = await box(vaultWindow(dm).locator('.vault-rows'))
      for (const name of ['Goblin 1', 'Old Goblin NPCs']) expect(inside(await box(noteEntry(dm, name)), list)).toBe(true)
      expect(right(await box(old.locator('.cut-short')))).toBeLessThanOrEqual((await box(old.locator('.about'))).x)
      expect(right(await box(old))).toBeLessThanOrEqual((await box(pinOnMap(dm, 'Old Goblin'))).x)
      await shot(dm, 'search-1280')

      // A row there opens, is renamed, and is pinned as in the tree.
      await old.click()
      await expect(noteWindow(dm, 'Old Goblin')).toBeVisible()
      // The Vault folded with the search in it, and unfolds with it (#400).
      await openNotes(dm)
      await expect(heading).toHaveText('Notes 6 of 8')
      // The Enter that names it does not open it, which would fold the Vault.
      await old.focus()
      await dm.keyboard.press('F2')
      await notes.getByRole('textbox', { name: 'New name' }).fill('Goblin king')
      await dm.keyboard.press('Enter')
      await expect.poll(() => existsSync(join(folder, 'NPCs', 'Goblin king.md'))).toBe(true)
      await expect.poll(names).toEqual(['Goblin 1', 'Goblin 2', 'Goblin 3', 'Goblin 4', 'Goblin camp', 'Goblin king'])
      await expect(noteWindow(dm, 'Goblin king')).toBeVisible()

      // By folder, and nothing at all.
      await vaultSearch(dm).fill('npcs lila')
      await expect.poll(names).toEqual(['Lila'])
      await vaultSearch(dm).fill('xyzzy')
      const none = notes.getByText('No Note matches “xyzzy”.', { exact: true })
      await expect(none).toBeVisible()
      await expect(none).toHaveCSS('color', await themeColour(dm, 'muted'))
      expect(inside(await box(none), list)).toBe(true)

      // New Note is named in its place in the tree, so it ends the search.
      await notes.getByRole('button', { name: 'New Note', exact: true }).click()
      await expect(vaultSearch(dm)).toHaveValue('')
      await expect(notes.getByRole('textbox', { name: 'New Note name' })).toBeFocused()
      await dm.keyboard.press('Escape')
      await expect(heading).toHaveText('Notes 8')

      // In All only the first few Notes show, so the Goblin below them is in sight; the rest are one click away.
      await vaultSection(dm, 'All').click()
      await vaultSearch(dm).fill('goblin')
      await expect(heading).toHaveText('Notes 6 of 8')
      await expect.poll(names).toEqual(['Goblin 1', 'Goblin 2', 'Goblin 3', 'Goblin 4'])
      const more = notes.getByRole('button', { name: 'Show 2 more', exact: true })
      const [last, button, goblin] = [await box(noteEntry(dm, 'Goblin 4')), await box(more), await box(vaultRow(dm, 'Goblin'))]
      expect(button.y).toBeGreaterThanOrEqual(bottom(last))
      expect(goblin.y).toBeGreaterThanOrEqual(bottom(button))
      expect(inside(goblin, list)).toBe(true)
      await shot(dm, 'search-all-1280')
      await more.click()
      await expect.poll(names).toHaveLength(6)
      await notes.getByRole('button', { name: 'Show fewer', exact: true }).click()
      await expect.poll(names).toHaveLength(4)

      // Without a hit the Notes are left out of All; a Note alone is no reason to say nothing matches.
      await vaultSearch(dm).fill('fireball')
      await expect(vaultRow(dm, 'Fireball')).toBeVisible()
      await expect(notes).toBeHidden()
      await vaultSearch(dm).fill('rumours')
      await expect.poll(names).toEqual(['Rumours'])
      await expect(vaultWindow(dm).getByText(/^Nothing in the Vault matches/)).toHaveCount(0)
      await vaultSearch(dm).fill('xyzzy')
      await expect(vaultWindow(dm).getByText('Nothing in the Vault matches “xyzzy”.', { exact: true })).toBeVisible()
      await expect(notes).toBeHidden()

      // A Notes folder that is gone says so, as skipped entries do: its Notes were not searched.
      renameSync(folder, `${folder}-away`)
      await dm.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(notes.getByRole('button', { name: 'Choose Notes folder' })).toBeVisible()
      renameSync(`${folder}-away`, folder)
    }),
  ))

test('J opens the Vault at Notes, goes there from another section and closes it when Notes shows; not while typing or over a question (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n', 'Lila.md': '# Lila\n' }, (folder) =>
    withApp(async (_app, dm) => {
      await setFolder(dm, folder)
      const vault = vaultWindow(dm)
      const pressed = (name: 'All' | 'Notes' | 'Spells') => expect(vaultSection(dm, name)).toHaveAttribute('aria-pressed', 'true')
      await dm.keyboard.press('j')
      await pressed('Notes')
      await expect(noteEntry(dm, 'Bob')).toBeVisible()
      await dm.keyboard.press('j')
      await expect(vault).toHaveCount(0)
      // L opens it at the section last used, which J made Notes.
      await dm.keyboard.press('l')
      await pressed('Notes')
      for (const section of ['Spells', 'All'] as const) {
        await vaultSection(dm, section).click()
        await dm.keyboard.press('j')
        await pressed('Notes')
        await expect(vault).toBeVisible()
      }

      // Typing: in the tree's name field, in a Note and in the search.
      await notesSection(dm).getByRole('button', { name: 'New Note' }).click()
      const field = notesSection(dm).getByRole('textbox', { name: 'New Note name' })
      await field.pressSequentially('jj')
      await expect(field).toHaveValue('jj')
      await field.press('Escape')
      await expect(field).toHaveCount(0)
      await expect(vault, 'Esc in the name field is the field’s').toBeVisible()
      const bob = await openNote(dm, 'Bob')
      await expect(title(bob)).toHaveText('Bob')
      await noteText(bob).click()
      await noteText(bob).press('Control+End')
      await noteText(bob).press('j')
      await expect(noteText(bob)).toContainText('j')
      await expect(vault).toBeVisible()
      await dm.keyboard.press('Control+Space')
      await dm.getByRole('combobox', { name: 'Search Notes and the Library' }).press('j')
      await dm.keyboard.press('Escape')
      await expect(vault).toBeVisible()

      // Over the question about Bob's edits.
      await bob.getByRole('button', { name: 'Close', exact: true }).click()
      const question = dm.getByRole('alertdialog')
      await expect(question).toContainText('not saved')
      await dm.keyboard.press('j')
      await expect(vault).toBeVisible()
      await question.getByRole('button', { name: 'Leave without saving' }).click()
      await expect(windows(dm)).toHaveCount(0)
      await vault.focus()
      await dm.keyboard.press('j')
      await expect(vault).toHaveCount(0)
    }),
  ))

test('a click on a Note opens it in the Reading window, the next in its place; a double click or Ctrl+click keeps it open; any other file opens in its own app (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n', 'Lila.md': '# Lila\n', 'Cave.png': solidPng(40, 30, [40, 90, 160]), 'Letter.pdf': 'pdf' }, (folder) =>
    withApp(async (app, dm) => {
      await app.evaluate(({ shell }) => {
        ;(globalThis as { opened?: string[] }).opened = []
        shell.openPath = async (path: string) => ((globalThis as { opened?: string[] }).opened!.push(path), '')
      })
      await setFolder(dm, folder)
      const kept = (name: string) => noteWindow(dm, name).getByRole('button', { name: 'Keep open' })
      await openNote(dm, 'Bob')
      await expect(kept('Bob')).toHaveAttribute('aria-pressed', 'false')
      const place = await box(noteWindow(dm, 'Bob'))
      await openNote(dm, 'Lila')
      await expect(windows(dm)).toHaveCount(1)
      expect(await box(noteWindow(dm, 'Lila'))).toEqual(place)
      await noteEntry(dm, 'Bob').dblclick()
      await expect(kept('Bob')).toHaveAttribute('aria-pressed', 'true')
      await expect(windows(dm)).toHaveCount(1)
      await noteEntry(dm, 'Lila').click({ modifiers: ['Control'] })
      await expect(kept('Lila')).toHaveAttribute('aria-pressed', 'true')
      await expect(windows(dm)).toHaveCount(2)
      await noteEntry(dm, 'Cave.png').click()
      await expect.poll(() => noteWindow(dm, 'Cave.png').getByRole('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(40)
      await noteEntry(dm, 'Letter.pdf').click()
      await expect.poll(() => app.evaluate(() => (globalThis as { opened?: string[] }).opened)).toEqual([join(folder, 'Letter.pdf')])
      await expect(windows(dm)).toHaveCount(3)
    }),
  ))

test('under 1600 px wide the Vault folds when a Note opens from it, and the Note, right under its bar, has the focus; from there on the row keeps it (#399, #400)', () =>
  withNotes({ 'Bob.md': '# Bob\n', 'Lila.md': '# Lila\n' }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      await setFolder(dm, folder)
      await importMap(dm)
      await openNotes(dm)
      await noteEntry(dm, 'Bob').click()
      const bob = noteWindow(dm, 'Bob')
      await expect(title(bob)).toHaveText('Bob')
      await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'false')
      await expect(notesTree(dm)).toBeHidden()
      const [bar, under] = [await box(vaultWindow(dm)), await box(bob)]
      expect(bar.height).toBeLessThan(50)
      expect(right(under)).toBe(right(bar))
      expect(under.y - bottom(bar)).toBeGreaterThan(0)
      expect(under.y - bottom(bar)).toBeLessThan(24)
      // Its row is out of sight, so the keys are the window's: Del deletes nothing, and Esc closes it.
      await expect.poll(() => bob.evaluate((el) => el.contains(document.activeElement))).toBe(true)
      await shot(dm, 'folded-1280')
      await dm.keyboard.press('Delete')
      await expect(question(dm)).toHaveCount(0)
      await dm.keyboard.press('Escape')
      await expect(bob).toHaveCount(0)
      expect(existsSync(join(folder, 'Bob.md'))).toBe(true)

      // A double click folds it at the first, and keeps the Note open.
      await dm.keyboard.press('j')
      await noteEntry(dm, 'Lila').dblclick()
      await expect(noteWindow(dm, 'Lila').getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')

      await resizeDm(app, dm, 1700, 900)
      await openNotes(dm)
      await noteEntry(dm, 'Bob').click()
      await expect(bob).toBeVisible()
      await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'true')
      await expect(noteEntry(dm, 'Bob')).toBeFocused()
    }),
  ))

test('Pin on Map pins a Note with the next click on the Map, through the faded windows, once; Esc cancels only that (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n', 'Cave.png': solidPng(40, 30, [40, 90, 160]) }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1700, 900)
      await setFolder(dm, folder)
      await importMap(dm)
      const bob = await openNote(dm, 'Bob')
      const vault = vaultWindow(dm)
      await pickTool(dm, 'Polygon')
      await pinOnMap(dm, 'Bob').click()
      for (const w of [bob, vault]) await expect(w).toHaveCSS('opacity', '0.25')
      await expect(toolOptions(dm, 'Pin on Map')).toContainText('Bob')
      await shot(dm, 'pinning-1700')
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      for (const w of [bob, vault]) await expect(w).toHaveCSS('opacity', '1')
      await clickMap(dm, 100, 700)
      await expect(pins(dm)).toHaveCount(0)

      // Under Bob's window: the click goes through it.
      const fit = await mapFit(dm)
      const over = await box(bob)
      const spot = { x: over.x + over.width / 2, y: over.y + over.height / 2 }
      await pinOnMap(dm, 'Bob').click()
      await dm.mouse.click(spot.x, spot.y)
      await expect(pins(dm)).toHaveCount(1)
      const slip = await box(dm.getByRole('button', { name: 'Note Pin Bob' }).locator('.pin-slip'))
      expect(Math.abs(slip.x + slip.width / 2 - spot.x)).toBeLessThan(2)
      expect(Math.abs(slip.y + slip.height / 2 - spot.y)).toBeLessThan(2)
      // One pin, and the windows are back.
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      for (const w of [bob, vault]) await expect(w).toHaveCSS('opacity', '1')
      const bare = fit.onPage(100, 700)
      await dm.mouse.click(bare.x, bare.y)
      await expect(pins(dm)).toHaveCount(1)
      await pinOnMap(dm, 'Cave.png').click()
      await dm.mouse.click(bare.x, bare.y)
      await expect(pins(dm).locator('.pin-label')).toHaveText(['Bob', 'Cave.png'])
    }),
  ))

test('a Note dragged from the tree is pinned where it is dropped on the Map, also under an Item window; the Vault stays, for its folders (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n', 'Lila.md': '# Lila\n', 'NPCs/': '' }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1700, 900)
      await setFolder(dm, folder)
      await importMap(dm)
      const bob = await openNote(dm, 'Bob')
      const over = await box(bob)
      const spot = { x: over.x + over.width / 2, y: over.y + over.height / 2 }
      await dragEntry(dm, 'Lila', spot, { hold: true })
      await expect(bob).toHaveCSS('opacity', '0.25')
      await expect(vaultWindow(dm)).toHaveCSS('opacity', '1')
      // A real drag tells the Map where it is all the time; the mouse here only when it moves, and the hint goes 0.2 s after that.
      await expect(async () => {
        await dm.mouse.move(spot.x + 1, spot.y)
        await dm.mouse.move(spot.x, spot.y)
        await expect(dm.getByText('Drop to pin here')).toBeVisible({ timeout: 150 })
      }).toPass({ timeout: 5000 })
      await dm.mouse.up()
      await expect(pins(dm).locator('.pin-label')).toHaveText(['Lila'])
      await expect(bob).toHaveCSS('opacity', '1')
      const slip = await box(dm.getByRole('button', { name: 'Note Pin Lila' }).locator('.pin-slip'))
      expect(Math.abs(slip.x + slip.width / 2 - spot.x)).toBeLessThan(2)
      // The pin follows its Note into a folder.
      await noteEntry(dm, 'Lila').dragTo(noteEntry(dm, 'NPCs'))
      await expect.poll(() => existsSync(join(folder, 'NPCs', 'Lila.md'))).toBe(true)
      await expect(pins(dm).locator('.pin-label')).toHaveText(['Lila'])
    }),
  ))

test('editing a CRLF Note keeps its CRLF line endings; Ctrl+S with no edits writes nothing', () =>
  withNotes({ 'Inn.md': '# The Inn\r\n\r\nAle is cheap.\r\n' }, (folder) =>
    withApp(async (_app, dm) => {
      const file = join(folder, 'Inn.md')
      await setFolder(dm, folder)
      const inn = await openNote(dm, 'Inn')
      const editor = noteText(inn)
      await expect(title(inn)).toHaveText('The Inn')

      const written = statSync(file).mtimeMs
      await editor.click()
      await editor.press('Control+s')
      await dm.waitForTimeout(300)
      expect(statSync(file).mtimeMs).toBe(written)

      await editor.press('Control+End')
      await editor.pressSequentially('Rooms: 2 sp.')
      await editor.press('Enter')
      await editor.pressSequentially('Stables.')
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(file, 'utf8')).toBe('# The Inn\r\n\r\nAle is cheap.\r\nRooms: 2 sp.\r\nStables.')
    }),
  ))

test('unsaved edits survive a move, and a Note with edits is not replaced by the next one opened', () =>
  withNotes({ 'NPCs/Bob.md': '# Bob\n\nSee [[Lila]].\n', 'Lila.md': '# Lila\n' }, (folder) =>
    withApp(async (_app, dm) => {
      await setFolder(dm, folder)
      const bob = await openNote(dm, 'Bob')
      const editor = noteText(bob)
      await expect(title(bob)).toHaveText('Bob')

      // Ctrl+Enter follows the link holding the cursor.
      await editor.click()
      await editor.press('Control+End')
      await editor.press('ArrowUp')
      await editor.press('End')
      for (let i = 0; i < 3; i++) await editor.press('ArrowLeft')
      await editor.press('Control+Enter')
      await expect(title(noteWindow(dm, 'Lila'))).toHaveText('Lila')
      await noteWindow(dm, 'Lila').getByRole('button', { name: 'Back' }).click()
      await expect(title(bob)).toHaveText('Bob')

      // Unsaved edits, then the tree: Lila opens beside Bob, who keeps them.
      await editor.click()
      await editor.press('Control+End')
      await editor.pressSequentially('Owes 5 gp.')
      await openNote(dm, 'Lila')
      await expect(bob).toBeVisible()
      await expect(editor).toContainText('Owes 5 gp.')

      // Moving the folder holding Bob saves the edits first rather than dropping them.
      await noteEntry(dm, 'NPCs').click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'Rename', exact: true }).click()
      const name = notesSection(dm).getByRole('textbox', { name: 'New name' })
      await name.fill('People')
      await name.press('Enter')
      const moved = join(folder, 'People', 'Bob.md')
      await expect.poll(() => existsSync(moved) && readFileSync(moved, 'utf8')).toBe('# Bob\n\nSee [[Lila]].\nOwes 5 gp.')
      await expect(editor).toContainText('Owes 5 gp.')
    }),
  ))

test('renaming or moving an open Note keeps its window at its place, and the links in the other windows lead to it (#399)', () =>
  withNotes({ 'NPCs/': '', 'Lila.md': '# Lila\n', 'Plans.md': '# Plans\n\nMeet [[Lila]] and [the elf](Lila.md).\n\n![[Lila]]\n' }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1920, 1080)
      await setFolder(dm, folder)
      const lila = await openNote(dm, 'Lila')
      await lila.getByRole('button', { name: 'Keep open' }).click()
      const at = await box(lila)
      const plans = await openNote(dm, 'Plans')
      await expect(noteText(plans).getByRole('link', { name: 'Lila', exact: true }).first()).toBeVisible()

      await noteEntry(dm, 'Lila').focus()
      await dm.keyboard.press('F2')
      const name = notesSection(dm).getByRole('textbox', { name: 'New name' })
      await name.fill('Lila the Elf')
      await name.press('Enter')
      const elf = noteWindow(dm, 'Lila the Elf')
      await expect(title(elf)).toHaveText('Lila')
      expect(await box(elf)).toEqual(at)
      await expect(elf.getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')
      await expect(windows(dm)).toHaveCount(2)
      const link = noteText(plans).getByRole('link', { name: 'Lila the Elf', exact: true }).first()
      await expect(link).toBeVisible()
      await expect(noteText(plans).locator('.cm-lp-missing')).toHaveCount(0)
      await expect(noteText(plans).locator('.note-embed')).toContainText('Lila')
      await expect(noteText(plans).locator('.note-embed-missing')).toHaveCount(0)

      // Into a folder: the wikilink stays as written and still finds it, the Markdown link is rewritten.
      await noteEntry(dm, 'Lila the Elf').dragTo(noteEntry(dm, 'NPCs'))
      await expect.poll(() => readFileSync(join(folder, 'Plans.md'), 'utf8')).toContain('[the elf](NPCs/Lila')
      await expect(noteText(plans).locator('.cm-lp-missing')).toHaveCount(0)
      expect(await box(elf)).toEqual(at)
      await noteText(plans).getByRole('link', { name: 'the elf', exact: true }).click()
      // Its window comes to the front rather than a second one opening.
      await expect(windows(dm)).toHaveCount(2)
      await expect.poll(() => elf.evaluate((el) => el.contains(document.activeElement))).toBe(true)
      await shot(dm, 'renamed-1920')

      // Deleted: its window closes; Undo brings the Note back, and the link with it.
      await noteEntry(dm, 'Lila the Elf').focus()
      await dm.keyboard.press('Delete')
      await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await expect(elf).toHaveCount(0)
      await expect(noteText(plans).locator('.cm-lp-missing').first()).toBeVisible()
      await notesSection(dm).getByRole('button', { name: 'Undo' }).click()
      await expect(noteEntry(dm, 'Lila the Elf')).toBeVisible()
      await expect(noteText(plans).locator('.cm-lp-missing')).toHaveCount(0)
    }),
  ))

test('the DM manages Notes in the tree: New Note here named in place, drag into a folder, Move to…, Delete to .trash, and Undo (#308)', () =>
  withNotes({ 'NPCs/': '', 'Places/': '', 'Inbox.md': '# Inbox\n', 'Session 1.md': 'See [the inbox](Inbox.md).\n' }, (folder) =>
    withApp(async (_app, dm) => {
      const at = (path: string) => join(folder, path)
      await setFolder(dm, folder)
      const notes = await openNotes(dm)

      // Right-click a folder, New Note here, and type its name in place.
      await noteEntry(dm, 'NPCs').click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'New Note here' }).click()
      await notes.getByRole('textbox', { name: 'New Note name' }).fill('Bob')
      await notes.getByRole('textbox', { name: 'New Note name' }).press('Enter')
      await expect.poll(() => existsSync(at('NPCs/Bob.md'))).toBe(true)
      await expect(noteWindow(dm, 'Bob').getByTitle('NPCs/Bob.md')).toBeVisible()

      // Drag a Note onto a folder.
      await noteEntry(dm, 'Inbox').dragTo(noteEntry(dm, 'Places'))
      await expect.poll(() => existsSync(at('Places/Inbox.md'))).toBe(true)
      expect(existsSync(at('Inbox.md'))).toBe(false)
      await expect.poll(() => readFileSync(at('Session 1.md'), 'utf8')).toBe('See [the inbox](Places/Inbox.md).\n')

      // Move to… picks a folder by typing.
      await noteEntry(dm, 'Bob').click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'Move to…' }).click()
      await dm.getByRole('textbox', { name: 'Search folders' }).fill('plac')
      await dm.getByRole('textbox', { name: 'Search folders' }).press('Enter')
      await expect.poll(() => existsSync(at('Places/Bob.md'))).toBe(true)
      expect(existsSync(at('NPCs/Bob.md'))).toBe(false)

      // Del deletes into .trash after the app's own question; Ctrl+Z in the tree brings it back.
      await noteEntry(dm, 'Session 1').focus()
      await dm.keyboard.press('Delete')
      await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await expect.poll(() => existsSync(at('.trash/Session 1.md'))).toBe(true)
      expect(existsSync(at('Session 1.md'))).toBe(false)
      await expect(noteEntry(dm, 'Session 1')).toHaveCount(0)

      // What the tree did can still be undone after a look in another section.
      await vaultSection(dm, 'Spells').click()
      await openNotes(dm)
      await vaultSection(dm, 'Notes').click()
      await noteEntry(dm, 'Places').focus()
      await dm.keyboard.press('Control+z')
      await expect.poll(() => existsSync(at('Session 1.md'))).toBe(true)
      expect(existsSync(at('.trash/Session 1.md'))).toBe(false)

      // Undo again takes back the Move to…, then the drag.
      await dm.keyboard.press('Control+z')
      await expect.poll(() => existsSync(at('NPCs/Bob.md'))).toBe(true)
      await dm.keyboard.press('Control+z')
      await expect.poll(() => existsSync(at('Inbox.md'))).toBe(true)
      await expect.poll(() => readFileSync(at('Session 1.md'), 'utf8')).toBe('See [the inbox](Inbox.md).\n')

      // Onto the empty part of the tree: the top level. A folder made there too.
      await dragEntry(dm, 'Bob', await notesTree(dm).boundingBox().then((b) => ({ x: b!.x + 120, y: b!.y + b!.height - 10 })))
      await expect.poll(() => existsSync(at('Bob.md'))).toBe(true)
      await notesTree(dm).click({ button: 'right', position: { x: 120, y: (await box(notesTree(dm))).height - 10 } })
      await dm.getByRole('menuitem', { name: 'New folder here' }).click()
      await notes.getByRole('textbox', { name: 'New folder name' }).fill('Lore')
      await notes.getByRole('textbox', { name: 'New folder name' }).press('Enter')
      await expect.poll(() => existsSync(at('Lore'))).toBe(true)
    }),
  ))

test('Undo of a New Note never loses text, and the tree forgets its Undo when the Notes folder changes', () =>
  withNotes({ 'Inbox.md': '# Inbox\n' }, (folder) =>
    withNotes({ 'Gone.md': '' }, (other) =>
      withApp(async (_app, dm) => {
        await setFolder(dm, folder)
        const notes = await openNotes(dm)
        const newNote = async (name: string) => {
          await noteEntry(dm, 'Inbox').click({ button: 'right' })
          await dm.getByRole('menuitem', { name: 'New Note here' }).click()
          await notes.getByRole('textbox', { name: 'New Note name' }).fill(name)
          await notes.getByRole('textbox', { name: 'New Note name' }).press('Enter')
          await expect(noteWindow(dm, name)).toBeVisible()
        }
        const undoInTree = async () => {
          await noteEntry(dm, 'Inbox').focus()
          await dm.keyboard.press('Control+z')
        }

        // Still empty: Undo takes the new Note back without asking.
        await newNote('Empty')
        await undoInTree()
        await expect.poll(() => existsSync(join(folder, '.trash', 'Empty.md'))).toBe(true)
        expect(existsSync(join(folder, 'Empty.md'))).toBe(false)

        // Written in, even unsaved: Undo asks as Delete does, and Cancel keeps the text.
        await newNote('Lila')
        const editor = noteText(noteWindow(dm, 'Lila'))
        await editor.click()
        await editor.pressSequentially('Owes 5 gp.')
        await undoInTree()
        await dm.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
        await expect.poll(() => readFileSync(join(folder, 'Lila.md'), 'utf8')).toBe('Owes 5 gp.')

        // A Note made before the folder changed: Undo in the new folder touches nothing there.
        await newNote('Gone')
        await setFolder(dm, other)
        await expect(noteEntry(dm, 'Inbox')).toHaveCount(0)
        await noteEntry(dm, 'Gone').focus()
        await dm.keyboard.press('Control+z')
        await dm.waitForTimeout(500)
        expect(existsSync(join(other, 'Gone.md'))).toBe(true)
        expect(existsSync(join(other, '.trash'))).toBe(false)
      }),
    ),
  ))

test('the tree’s menu and Move to… open whole and over everything, though the Vault is narrow and at the window’s edge; Esc closes only them (#399)', () =>
  withNotes({ 'NPCs/': '', 'Bob [old].md': '# Bob\n' }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      await setFolder(dm, folder)
      await importMap(dm)
      await openNotes(dm)
      const vault = vaultWindow(dm)
      // Into the corner beside the Send box, where a menu at the pointer has the least room.
      const bar = await box(vault.getByText('Vault', { exact: true }))
      const at = await box(vault)
      await dm.mouse.move(bar.x + 5, bar.y + 5)
      await dm.mouse.down()
      await dm.mouse.move(bar.x + 400, bar.y + 600, { steps: 6 })
      await dm.mouse.up()
      expect((await box(vault)).y).toBeGreaterThan(at.y)
      const tree = await box(notesTree(dm))
      const menu = dm.getByRole('menu', { name: 'Notes tree menu' })
      const row = await box(noteEntry(dm, 'Bob [old]'))
      const whole = async () => {
        const m = await box(menu)
        expect(inside(m, await windowBox(dm))).toBe(true)
        for (const spot of [{ x: m.x + 6, y: m.y + 6 }, { x: right(m) - 6, y: bottom(m) - 6 }]) expect(await onTopAt(menu, spot)).toBe(true)
        await expect(menu).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      }
      await dm.mouse.click(right(row) - 4, row.y + row.height / 2, { button: 'right' })
      await whole()
      await shot(dm, 'menu-1280')
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(vault).toBeVisible()
      // The empty tree, as low as the Send box over it leaves.
      await dm.mouse.click(right(tree) - 10, bottom(tree) - 80, { button: 'right' })
      await whole()
      await dm.keyboard.press('Escape')

      await noteEntry(dm, 'Bob [old]').click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'Move to…' }).click()
      const picker = dm.getByRole('dialog', { name: 'Move Bob [old] to…' })
      const p = await box(picker)
      expect(inside(p, await windowBox(dm))).toBe(true)
      expect(await onTopAt(picker, { x: p.x + p.width / 2, y: p.y + p.height / 2 })).toBe(true)
      await expect(picker.getByRole('textbox', { name: 'Search folders' })).toBeFocused()
      await dm.keyboard.press('Escape')
      await expect(picker).toHaveCount(0)
      await expect(vault).toBeVisible()
    }),
  ))

test('without a Notes folder the section offers Choose Notes folder and the Vault does the rest; a folder that is gone says so and comes back (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n' }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      const notes = await openNotes(dm)
      const choose = notes.getByRole('button', { name: 'Choose Notes folder' })
      await expect(notes).toContainText('This Project has no Notes folder yet.')
      await expect(choose).toBeVisible()
      await expect(notesTree(dm)).toHaveCount(0)
      expect(inside(await box(choose), await box(vaultWindow(dm)))).toBe(true)
      await expect(choose).toHaveCSS('background-color', await themeColour(dm, 'primary'))
      await shot(dm, 'no-folder-1280')
      await openVault(dm, 'All')
      await expect(choose).toBeVisible()
      await expect(vaultWindow(dm).getByRole('button', { name: 'Open Goblin', exact: true })).toBeVisible()

      await app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
      }, folder)
      await choose.click()
      await expect(noteEntry(dm, 'Bob')).toBeVisible()

      // Gone while the app runs, as a drive that is unplugged.
      await openNotes(dm)
      renameSync(folder, `${folder}-away`)
      await dm.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(notesTree(dm)).toHaveCount(0)
      await expect(choose).toBeVisible()
      await expect(notes).not.toContainText('no Notes folder yet')
      await shot(dm, 'folder-gone-1280')
      renameSync(`${folder}-away`, folder)
      await dm.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(noteEntry(dm, 'Bob')).toBeVisible()
    }),
  ))

test('in an Obsidian vault a Note’s menu opens it in Obsidian; Search all is a button on the section (#399)', () =>
  withNotes({ '.obsidian/': '', 'NPCs/Bob.md': '# Bob\n' }, (folder) =>
    withNotes({ 'Lila.md': '# Lila\n' }, (plain) =>
      withApp(async (app, dm) => {
        await app.evaluate(({ shell }) => {
          shell.openExternal = async (url: string) => void ((globalThis as { url?: string }).url = url)
        })
        await setFolder(dm, folder)
        const notes = await openNotes(dm)
        const item = dm.getByRole('menuitem', { name: 'Open in Obsidian' })
        await noteEntry(dm, 'Bob').click({ button: 'right' })
        await item.click()
        await expect.poll(() => app.evaluate(() => (globalThis as { url?: string }).url)).toBe(`obsidian://open?path=${encodeURIComponent(join(folder, 'NPCs', 'Bob.md'))}`)
        await noteEntry(dm, 'NPCs').click({ button: 'right' })
        await expect(dm.getByRole('menuitem', { name: 'Rename', exact: true })).toBeVisible()
        await expect(item).toHaveCount(0)
        await dm.keyboard.press('Escape')

        // The open Note has it too, on its title bar beside its other buttons, also in the narrowest window.
        await app.evaluate(() => void delete (globalThis as { url?: string }).url)
        const bob = await openNote(dm, 'Bob')
        const button = bob.getByRole('button', { name: 'Open in Obsidian' })
        const barFits = async () => {
          const frame = await box(bob)
          const all = await Promise.all((await bob.locator('.floating-bar').getByRole('button').all()).map(box))
          for (const b of all) expect(inside(b, frame)).toBe(true)
          all.sort((m, n) => m.x - n.x).forEach((b, i) => i && expect(apart(b, all[i - 1])).toBe(true))
          const name = await box(bob.locator('.item-window-title'))
          expect(name.width).toBeGreaterThan(15)
          for (const b of all) expect(apart(name, b)).toBe(true)
          expect((await box(button.locator('svg'))).width).toBe(16)
        }
        await expect(button).toBeVisible()
        await barFits()
        await shot(dm, 'obsidian-button')
        const corner = await box(bob)
        await dm.mouse.move(right(corner) - 4, bottom(corner) - 4)
        await dm.mouse.down()
        await dm.mouse.move(corner.x + 60, corner.y + 60, { steps: 6 })
        await dm.mouse.up()
        await expect.poll(async () => (await box(bob)).width).toBe(280)
        await barFits()
        await button.click()
        await expect.poll(() => app.evaluate(() => (globalThis as { url?: string }).url)).toBe(`obsidian://open?path=${encodeURIComponent(join(folder, 'NPCs', 'Bob.md'))}`)

        await setFolder(dm, plain)
        await openNote(dm, 'Lila')
        await expect(dm.getByRole('button', { name: 'Open in Obsidian' })).toHaveCount(0)
        await noteEntry(dm, 'Lila').click({ button: 'right' })
        await expect(dm.getByRole('menuitem', { name: 'Rename', exact: true })).toBeVisible()
        await expect(item).toHaveCount(0)
        await dm.keyboard.press('Escape')

        await notes.getByRole('button', { name: 'Search all' }).click()
        await expect(dm.getByRole('combobox', { name: 'Search Notes and the Library' })).toBeFocused()
      }),
    ),
  ))

/** The DM View's model now. */
const modelNow = (dm: Page) =>
  dm.evaluate(() => new Promise<DmViewModel>((done) => {
    const stop = window.dndSplitter.onDmModel((m) => (stop(), done(m)))
    window.dndSplitter.ready()
  }))
/** A Token at a Map point, selected with a click there. */
async function selectedGoblin(dm: Page, at: { x: number; y: number }) {
  await dispatch(dm, { type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }, at })
  await clickMap(dm, at.x, at.y)
  await expect(selectedDetails(dm)).toBeVisible()
}
const question = (dm: Page) => dm.getByRole('alertdialog')

test('a click on a Note keeps the focus on its row, so F2, Del and Ctrl+Z are the tree’s; Del in a window or the Vault never removes a Token; Esc closes the Reading window, then the Vault (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n', 'Lila.md': '# Lila\n', 'Cave.png': solidPng(40, 30, [40, 90, 160]) }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1920, 1080)
      await setFolder(dm, folder)
      await importMap(dm)
      await openNotes(dm)
      // Low on the Map, clear of the Item windows, which open from the top right: two of them are still open at the end.
      const goblin = { x: 665, y: 665 }
      await selectedGoblin(dm, goblin)
      const tokens = async () => (await modelNow(dm)).tokens.length

      await noteEntry(dm, 'Bob').click()
      await expect(title(noteWindow(dm, 'Bob'))).toHaveText('Bob')
      await expect(noteEntry(dm, 'Bob')).toBeFocused()
      await dm.keyboard.press('F2')
      const name = notesSection(dm).getByRole('textbox', { name: 'New name' })
      await expect(name).toBeFocused()
      // Left as it was, the row has the focus again.
      await dm.keyboard.press('Escape')
      await expect(noteEntry(dm, 'Bob')).toBeFocused()
      await dm.keyboard.press('Delete')
      await expect(question(dm)).toContainText('Bob.md')
      await dm.keyboard.press('Escape')
      await expect(question(dm)).toHaveCount(0)
      await dm.keyboard.press('Delete')
      await question(dm).getByRole('button', { name: 'Delete' }).click()
      await expect(noteEntry(dm, 'Bob')).toHaveCount(0)
      await dm.keyboard.press('Control+z')
      await expect(noteEntry(dm, 'Bob')).toBeFocused()
      expect(existsSync(join(folder, 'Bob.md'))).toBe(true)
      expect(await tokens()).toBe(1)

      // The focus on the Vault itself, on an Item window itself and on a button of each.
      await noteEntry(dm, 'Cave.png').click()
      const cave = noteWindow(dm, 'Cave.png')
      const places = [vaultWindow(dm).getByText('Vault', { exact: true }), vaultSection(dm, 'Notes'), cave.getByText('Cave.png', { exact: true }), cave.getByRole('button', { name: 'Keep open' })]
      for (const place of places) {
        await place.click()
        for (const key of ['Delete', 'Backspace']) await dm.keyboard.press(key)
        expect(await tokens()).toBe(1)
      }

      // Esc from the row: the Reading window, then the Vault; a window kept open from the tree stays.
      await noteEntry(dm, 'Bob').click()
      await noteEntry(dm, 'Lila').click({ modifiers: ['Control'] })
      await expect(noteEntry(dm, 'Lila')).toBeFocused()
      await expect(windows(dm)).toHaveCount(3)
      await dm.keyboard.press('Escape')
      await expect(noteWindow(dm, 'Bob')).toHaveCount(0)
      await expect(vaultWindow(dm)).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(vaultWindow(dm)).toHaveCount(0)
      await expect(windows(dm)).toHaveCount(2)
      // On the Map Del is the Map's again.
      expect(await onTopAt(dm.locator('.map-host canvas'), await mapPoint(dm, goblin.x, goblin.y)), 'no window lies over the Token').toBe(true)
      await clickMap(dm, goblin.x, goblin.y)
      await dm.keyboard.press('Delete')
      await expect.poll(tokens).toBe(0)
    }),
  ))

test('Ctrl+Z right after an action of the tree takes that back, whatever it was, and never a change to the Map (#399)', () =>
  withNotes({ 'NPCs/': '', 'Bob.md': '# Bob\n', 'Lila [old].md': '# Lila\n' }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1920, 1080)
      await setFolder(dm, folder)
      await importMap(dm)
      const notes = await openNotes(dm)
      await selectedGoblin(dm, { x: 105, y: 105 })
      const there = (path: string, is: boolean) => expect.poll(() => existsSync(join(folder, path)), path).toBe(is)
      const menu = async (name: string, item: string) => {
        await noteEntry(dm, name).click({ button: 'right' })
        await dm.getByRole('menuitem', { name: item, exact: true }).click()
      }
      const typed = async (field: string, text: string) => {
        await expect(notes.getByRole('textbox', { name: field })).toBeFocused()
        await dm.keyboard.type(text)
        await dm.keyboard.press('Enter')
      }
      /** Runs an action that makes `made`, and Ctrl+Z after it. */
      const undone = async (what: string, act: () => Promise<unknown>, made: string) =>
        test.step(what, async () => {
          await act()
          await there(made, true)
          await expect(notes.locator('.notes-undo')).toBeVisible()
          await dm.keyboard.press('Control+z')
          await there(made, false)
          await expect(notes.locator('.notes-undo')).toHaveCount(0)
          for (const path of ['Bob.md', 'Lila [old].md', 'NPCs']) await there(path, true)
          expect((await modelNow(dm)).tokens).toHaveLength(1)
        })

      await undone('F2', async () => {
        await noteEntry(dm, 'Bob').click()
        await dm.keyboard.press('F2')
        await typed('New name', 'Robert')
      }, 'Robert.md')
      await undone('Del', async () => {
        await noteEntry(dm, 'Bob').click()
        await dm.keyboard.press('Delete')
        await question(dm).getByRole('button', { name: 'Delete' }).click()
      }, '.trash/Bob.md')
      await undone('Rename in the menu', async () => {
        await menu('NPCs', 'Rename')
        await typed('New name', 'People')
      }, 'People')
      await undone('Rename to fix links', () => menu('Lila [old]', 'Rename to fix links'), 'Lila (old).md')
      await undone('Delete in the menu', async () => {
        await menu('Bob', 'Delete')
        await question(dm).getByRole('button', { name: 'Delete' }).click()
      }, '.trash/Bob.md')
      await undone('Move to…', async () => {
        await menu('Bob', 'Move to…')
        await dm.keyboard.type('npc')
        await dm.keyboard.press('Enter')
      }, 'NPCs/Bob.md')
      await undone('a drag', () => noteEntry(dm, 'Bob').dragTo(noteEntry(dm, 'NPCs')), 'NPCs/Bob.md')
      await undone('New Note', async () => {
        await notes.getByRole('button', { name: 'New Note' }).click()
        await typed('New Note name', 'Inn')
        await expect(noteWindow(dm, 'Inn')).toBeVisible()
      }, 'Inn.md')
      await undone('New folder on the empty tree', async () => {
        await notesTree(dm).click({ button: 'right', position: { x: 120, y: (await box(notesTree(dm))).height - 10 } })
        await dm.getByRole('menuitem', { name: 'New folder here' }).click()
        await typed('New folder name', 'Lore')
      }, 'Lore')
      // Several in a row, the last first; then nothing is left, and the Map's undo is still not touched.
      await noteEntry(dm, 'Bob').dragTo(noteEntry(dm, 'NPCs'))
      await there('NPCs/Bob.md', true)
      await expect(notes.locator('.notes-undo')).toContainText('Moved Bob')
      await menu('NPCs', 'Rename')
      await typed('New name', 'People')
      await there('People/Bob.md', true)
      await expect(notes.locator('.notes-undo')).toContainText('Renamed')
      await dm.keyboard.press('Control+z')
      await there('NPCs/Bob.md', true)
      await expect(notes.locator('.notes-undo')).toContainText('Moved Bob')
      await dm.keyboard.press('Control+z')
      await there('Bob.md', true)
      await dm.keyboard.press('Control+z')
      await dm.waitForTimeout(200)
      expect((await modelNow(dm)).tokens).toHaveLength(1)
    }),
  ))

test('the tree keeps the focus after an action also when the Notes folder is listed again meanwhile, so Ctrl+Z is still the tree’s (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n' }, (folder) =>
    withApp(async (app, dm) => {
      await setFolder(dm, folder)
      await importMap(dm)
      await openNotes(dm)
      await selectedGoblin(dm, { x: 105, y: 105 })
      // A slow disk, and the word that the list changed comes after the rename's own answer: its list is then not the last one asked for.
      await app.evaluate(({ ipcMain, BrowserWindow }, { list, changed, folder }) => {
        const windows = BrowserWindow.getAllWindows()
        let first = true
        ipcMain.removeHandler(list)
        ipcMain.handle(list, async () => {
          if (first) setTimeout(() => windows.forEach((w) => w.webContents.send(changed)), 50)
          first = false
          const { readdirSync } = process.getBuiltinModule('node:fs')
          await new Promise((done) => setTimeout(done, 300))
          return { ok: true, value: readdirSync(folder).filter((name) => !name.startsWith('.')).map((path) => ({ path, folder: false })) }
        })
      }, { list: IPC.listNotes, changed: IPC.notesListChanged, folder })
      await noteEntry(dm, 'Bob').click()
      await dm.keyboard.press('F2')
      await dm.keyboard.type('Robert')
      await dm.keyboard.press('Enter')
      await expect(noteEntry(dm, 'Robert')).toBeFocused()
      await dm.keyboard.press('Control+z')
      await expect.poll(() => existsSync(join(folder, 'Bob.md'))).toBe(true)
      expect((await modelNow(dm)).tokens).toHaveLength(1)
    }),
  ))

test('Back in the Reading window goes to the Notes read in it before, also those opened from the tree; the tree’s Alt+← is the window’s (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n', 'Lila.md': '# Lila\n', 'Inn.md': '# Inn\n' }, (folder) =>
    withApp(async (_app, dm) => {
      await setFolder(dm, folder)
      await openNote(dm, 'Bob')
      const lila = await openNote(dm, 'Lila')
      await lila.getByRole('button', { name: 'Back' }).click()
      await expect(title(noteWindow(dm, 'Bob'))).toHaveText('Bob')
      await expect(windows(dm)).toHaveCount(1)
      await noteEntry(dm, 'Inn').click()
      await expect(title(noteWindow(dm, 'Inn'))).toHaveText('Inn')
      await dm.keyboard.press('Alt+ArrowLeft')
      await expect(title(noteWindow(dm, 'Bob'))).toHaveText('Bob')
      await dm.keyboard.press('Alt+ArrowRight')
      await expect(title(noteWindow(dm, 'Inn'))).toHaveText('Inn')
    }),
  ))

test('the tree’s Undo outlives the Vault’s window and a Notes folder that is gone for a moment, and has a file dropped on a Note with the Vault closed; it is the folder’s own (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n', 'Cave.md': 'Drop here.' }, (folder) =>
    withNotes({ 'Other.md': 'x' }, (other) =>
      withApp(async (app, dm) => {
        await resizeDm(app, dm, 1280, 800)
        await setFolder(dm, folder)
        const notes = await openNotes(dm)
        const bar = notes.locator('.notes-undo')
        const cave = await openNote(dm, 'Cave')
        await openNotes(dm)
        await noteEntry(dm, 'Bob').click({ button: 'right' })
        await dm.getByRole('menuitem', { name: 'Delete', exact: true }).click()
        await question(dm).getByRole('button', { name: 'Delete' }).click()
        await expect(bar).toContainText('Deleted Bob')
        await closeVault(dm)

        await noteText(cave).getByText('Drop here.').evaluate((el, bytes) => {
          const data = new DataTransfer()
          data.items.add(new File([new Uint8Array(bytes)], 'Map.png', { type: 'image/png' }))
          const b = el.getBoundingClientRect()
          const at = { clientX: b.right - 2, clientY: b.top + b.height / 2, bubbles: true, cancelable: true, dataTransfer: data }
          for (const type of ['dragenter', 'dragover', 'drop']) el.dispatchEvent(new DragEvent(type, at))
        }, [...solidPng(4, 4, [200, 30, 30])])
        await expect.poll(() => existsSync(join(folder, 'Map.png'))).toBe(true)
        await openNotes(dm)
        await expect(bar).toContainText('Added Map.png')

        // The bar: whole at the foot of the Vault, over the rows, its name beside its button.
        const [b, frame, button, label] = [await box(bar), await box(vaultWindow(dm)), await box(bar.getByRole('button', { name: 'Undo' })), await box(bar.locator('span'))]
        expect(inside(b, frame)).toBe(true)
        expect(bottom(frame) - bottom(b)).toBeLessThan(24)
        expect(inside(button, b)).toBe(true)
        expect(right(label)).toBeLessThanOrEqual(button.x)
        expect(button.height).toBeGreaterThanOrEqual(20)
        await expect(bar).toHaveCSS('background-color', await themeColour(dm, 'panel'))
        await shot(dm, 'undo-1280')

        renameSync(folder, `${folder}-away`)
        await dm.evaluate(() => window.dispatchEvent(new Event('focus')))
        await expect(notesTree(dm)).toHaveCount(0)
        renameSync(`${folder}-away`, folder)
        await dm.evaluate(() => window.dispatchEvent(new Event('focus')))
        await expect(bar).toContainText('Added Map.png')

        // Another folder has none of it; back in this one it is still there.
        await setFolder(dm, other)
        await expect(noteEntry(dm, 'Other')).toBeVisible()
        await expect(bar).toHaveCount(0)
        await setFolder(dm, folder)
        await expect(noteEntry(dm, 'Cave')).toBeVisible()
        await bar.getByRole('button', { name: 'Undo' }).click()
        await question(dm).getByRole('button', { name: 'Delete' }).click()
        await expect.poll(() => existsSync(join(folder, 'Map.png'))).toBe(false)
        // Taking back an add that asked is a delete, with its own Undo.
        await expect(bar).toContainText('Deleted Map.png')
      }),
    ),
  ))

test('Pin on Map waits for a Map, and ends when the DM opens another Project or Notes folder (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n' }, (folder) =>
    withNotes({ 'Bob.md': '# Another Bob\n' }, (other) =>
      withApp(async (app, dm) => {
        await resizeDm(app, dm, 1280, 800)
        await setFolder(dm, folder)
        await openNotes(dm)
        await expect(pinOnMap(dm, 'Bob')).toBeDisabled()
        await expect(pinOnMap(dm, 'Bob')).toHaveAttribute('title', /Map first/)
        expect(Number(await pinOnMap(dm, 'Bob').evaluate((el) => getComputedStyle(el).opacity))).toBeLessThan(1)
        await importMap(dm)
        await expect(pinOnMap(dm, 'Bob')).toBeEnabled()

        await pinOnMap(dm, 'Bob').click()
        await expect(toolOptions(dm, 'Pin on Map')).toBeVisible()
        await setFolder(dm, other)
        await expect(toolOptions(dm, 'Pin on Map')).toHaveCount(0)
        await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
        await expect(vaultWindow(dm)).toHaveCSS('opacity', '1')

        // Another Project, which starts with the Notes folder last chosen: the same one.
        await app.evaluate(({ dialog }, path) => {
          dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
        }, folder)
        await notesSection(dm).getByRole('button', { name: 'Choose Notes folder' }).click()
        await expect.poll(async () => (await modelNow(dm)).notesFolder).toBe(folder)
        await pinOnMap(dm, 'Bob').click()
        await expect(toolOptions(dm, 'Pin on Map')).toBeVisible()
        await (await openFile(dm)).getByRole('button', { name: 'New Project' }).click()
        await question(dm).getByRole('button', { name: 'New Project' }).click()
        await expect(dm.getByText('No Map yet.')).toBeVisible()
        expect((await modelNow(dm)).notesFolder).toBe(folder)
        await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
        await expect(vaultWindow(dm)).toHaveCSS('opacity', '1')
      }),
    ),
  ))

test('the Pin on Map options stand whole above the Hotbar, clear of the panels, and the Map says at the pointer what will be pinned (#399)', () =>
  withNotes({ 'Bob.md': '# Bob\n' }, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      await setFolder(dm, folder)
      await importMap(dm)
      await openNotes(dm)
      await pinOnMap(dm, 'Bob').click()
      const options = toolOptions(dm, 'Pin on Map')
      await expect(options).toBeVisible()
      await settled(dm)
      const o = await box(options)
      expect(inside(o, await windowBox(dm))).toBe(true)
      for (const place of [hotbar(dm), sendBox(dm), dock(dm)]) expect(apart(o, await box(place))).toBe(true)
      const bar = await box(hotbar(dm))
      expect(bar.y - bottom(o)).toBeLessThan(24)
      expect(Math.abs(o.x + o.width / 2 - bar.x - bar.width / 2)).toBeLessThan(2)
      expect(o.width).toBeGreaterThan(120)
      expect(await onTopAt(options, { x: o.x + o.width / 2, y: o.y + o.height / 2 })).toBe(true)
      await expect(options.getByText('Bob', { exact: true })).toHaveCSS('color', await themeColour(dm, 'text'))
      await expect(options).toHaveCSS('background-color', await themeColour(dm, 'panel'))

      // The label, right below the pointer: its white letters on the plain green Map, gone once the pin is there.
      const { onPage } = await mapFit(dm)
      const at = onPage(300, 200)
      const light = async () => (await pictureRound(dm, dm, { x: at.x + 60, y: at.y + 24 }, 60, { partOnly: false })).where((c) => Math.min(...c) > 200)
      expect(await light()).toHaveLength(0)
      await dm.mouse.move(at.x - 5, at.y)
      await dm.mouse.move(at.x, at.y)
      await expect.poll(async () => (await light()).length).toBeGreaterThan(40)
      const letters = await light()
      expect(Math.min(...letters.map((p) => p.x)) - at.x).toBeGreaterThan(5)
      expect(Math.max(...letters.map((p) => p.x)) - Math.min(...letters.map((p) => p.x))).toBeGreaterThan(50)
      await shot(dm, 'pin-label-1280')
      await dm.mouse.click(at.x, at.y)
      await expect(pins(dm)).toHaveCount(1)
      await dm.mouse.move(at.x, at.y + 200)
      await expect(options).toHaveCount(0)
    }),
  ))
