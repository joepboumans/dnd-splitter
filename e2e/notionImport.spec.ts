import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { settled, withApp } from './electronApp'
import { pickFile, themeColour } from './notionExport'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** Opens the Note at `path` in a Note window, from a Note Pin on a Map. */
async function openInWindow(dm: Page, path: string, name: string): Promise<Locator> {
  await dm.evaluate(
    async ({ path, png }) => {
      await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
      await window.dndSplitter.dispatch({ type: 'addNotePin', path, x: 60, y: 60 })
    },
    { path, png: [...solidPng(600, 400, [60, 90, 60])] },
  )
  await dm.getByRole('button', { name: `Note Pin ${name}` }).click()
  const win = dm.getByRole('dialog', { name: `Note window ${name}` })
  await expect(win).toBeVisible()
  return win
}

const ROOT = 'Export-0b8f1c2e-1111-4222-8333-444455556666'
const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const C = 'c'.repeat(32)
const EXPORT = zipSync({
  [`${ROOT}-Part-1.zip`]: zipSync({
    [`${ROOT}/index.html`]: strToU8('<ul></ul>'),
    [`${ROOT}/Campaign ${A}.md`]: strToU8('# Campaign\n\nWelcome to the valley.'),
    [`${ROOT}/Campaign ${A}/Goblin ${B}.md`]: strToU8('# Goblin\n\nRude.'),
    [`${ROOT}/Campaign ${A}/Goblin ${C}.md`]: strToU8('# Goblin\n\nPolite.'),
  }),
})

test('the DM imports a Notion export from the Notes tree’s menu, and a wrong file writes nothing (#368)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  writeFileSync(join(folder, 'NPCs', 'Bob.md'), '# Bob')
  writeFileSync(join(computer, 'export.zip'), EXPORT)
  writeFileSync(join(computer, 'photo.zip'), 'not a zip')
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const theme = (name: string) => themeColour(dm, name)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await expect(tree.getByRole('button', { name: 'Bob' })).toBeVisible()

      // In the menu, under Add files here…, on one line like its neighbours.
      const menu = dm.getByRole('menu', { name: 'Notes tree menu' })
      await tree.click({ button: 'right', position: { x: 40, y: 200 } })
      const item = menu.getByRole('menuitem', { name: 'Import from Notion…' })
      const above = menu.getByRole('menuitem', { name: 'Add files here…' })
      await expect(item).toBeVisible()
      const itemBox = (await item.boundingBox())!
      const aboveBox = (await above.boundingBox())!
      expect(itemBox.y).toBeGreaterThanOrEqual(aboveBox.y + aboveBox.height)
      expect(itemBox.height).toBe(aboveBox.height)
      expect(await item.evaluate((el) => getComputedStyle(el).color)).toBe(await above.evaluate((el) => getComputedStyle(el).color))
      if (shots) await dm.screenshot({ path: `${shots}/menu.png` })
      await item.click()

      // The box: how to export, numbered steps one under the other, in the theme's colours and inside the window.
      const box = dm.getByRole('dialog', { name: 'Import from Notion' })
      const steps = box.getByRole('listitem')
      await expect(steps).toHaveCount(3)
      await expect(steps.nth(0)).toContainText('•••')
      await expect(steps.nth(0)).toContainText('Export')
      await expect(steps.nth(1)).toContainText('Markdown & CSV')
      await expect(steps.nth(1)).toContainText('subpages')
      await expect(box.getByRole('checkbox')).toHaveCount(0)
      await settled(dm)
      await expect(box).toHaveCSS('background-color', await theme('--panel'))
      const looks = async () => {
        const outer = (await box.boundingBox())!
        const window = await dm.evaluate(() => ({ width: innerWidth, height: innerHeight }))
        expect(outer.width).toBeGreaterThan(300)
        expect(outer.width).toBeLessThanOrEqual(480)
        expect(Math.abs(outer.x + outer.width / 2 - window.width / 2)).toBeLessThan(2)
        expect(outer.y).toBeGreaterThan(0)
        expect(outer.y + outer.height).toBeLessThan(window.height)
        // Everything in the box sits inside it, one under the other.
        let bottom = outer.y
        for (const part of await box.locator('h2, li, .modal-body > p, .modal-body > .row').all()) {
          const b = (await part.boundingBox())!
          expect(b.y).toBeGreaterThanOrEqual(bottom)
          expect(b.height).toBeGreaterThan(12)
          expect(b.x).toBeGreaterThan(outer.x)
          expect(b.x + b.width).toBeLessThan(outer.x + outer.width)
          bottom = b.y + b.height
        }
        expect(bottom).toBeLessThan(outer.y + outer.height)
      }
      await looks()
      const pick = box.getByRole('button', { name: 'Pick the zip…' })
      await expect(pick).toHaveCSS('background-color', await theme('--primary'))
      if (shots) await box.screenshot({ path: `${shots}/box.png` })

      // Cancel in the file dialog changes nothing; a wrong file says why, in the error colour.
      await pickFile(app, null)
      await pick.click()
      await expect(pick).toBeEnabled()
      await expect(box.getByRole('alert')).toHaveCount(0)
      await pickFile(app, join(computer, 'photo.zip'))
      await pick.click()
      const alert = box.getByRole('alert')
      await expect(alert).toHaveText('This file is not a zip, or it is damaged, so nothing was imported.')
      await expect(alert).toHaveCSS('color', await theme('--danger-text'))
      await looks()
      if (shots) await box.screenshot({ path: `${shots}/wrong-file.png` })
      expect(readdirSync(folder)).toEqual(['NPCs'])

      // The export: a summary in place of the steps, and the Notes in the tree behind it.
      await pickFile(app, join(computer, 'export.zip'))
      await pick.click()
      await expect(box.getByRole('status')).toHaveText('Campaign: 3 new, 0 updated, 0 conflicts, 0 no longer in Notion.')
      await expect(box.getByRole('alert')).toHaveCount(0)
      await expect(steps).toHaveCount(0)
      await expect(box.getByRole('status')).toHaveCSS('color', await theme('--text'))
      await looks()
      if (shots) await dm.screenshot({ path: `${shots}/summary.png` })
      await box.getByRole('button', { name: 'Close' }).click()
      await expect(box).toHaveCount(0)
      await expect(tree.getByRole('button', { name: 'Goblin (2)' })).toBeVisible()
      await tree.getByRole('button', { name: 'Goblin', exact: true }).click()
      await expect(drawer.getByRole('textbox', { name: 'Note text' })).toContainText('Rude.')
      if (shots) await dm.screenshot({ path: `${shots}/note.png` })
      const written = readFileSync(join(folder, 'Campaign', 'Campaign', 'Goblin (2).md'), 'utf8')
      expect(written).toContain(`notion-id: ${C}`)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(computer, { recursive: true, force: true })
  }
})

test('an imported Note reads as in Notion: its link opens the other Note, its image shows, its attachment opens and its callout is a callout (#369)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  const page = [
    '# Campaign',
    `Rude: [Goblin King](Campaign%20${A}/Goblin%20King%20${B}.md).`,
    `![Lair map.png](Campaign%20${A}/Lair%20map.png)`,
    `Read the [rules](Campaign%20${A}/rules.pdf) first.`,
    '<aside>\n💡 Bring dice.\n\n</aside>',
    'The end.',
  ].join('\n\n')
  writeFileSync(
    join(computer, 'export.zip'),
    zipSync({
      [`${ROOT}-Part-1.zip`]: zipSync({
        [`${ROOT}/Campaign ${A}.md`]: strToU8(page),
        [`${ROOT}/Campaign ${A}/Goblin King ${B}.md`]: strToU8('# Goblin King\n\nHe spits.'),
        [`${ROOT}/Campaign ${A}/Lair map.png`]: new Uint8Array(solidPng(120, 80, [200, 30, 30])),
        [`${ROOT}/Campaign ${A}/rules.pdf`]: strToU8('%PDF-1.4'),
      }),
    }),
  )
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await app.evaluate(({ shell }) => {
        const opened: string[] = ((globalThis as { opened?: string[] }).opened = [])
        shell.openPath = async (path: string) => (opened.push(path), '')
      })
      await pickFile(app, join(computer, 'export.zip'))
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await tree.click({ button: 'right', position: { x: 40, y: 200 } })
      await dm.getByRole('menuitem', { name: 'Import from Notion…' }).click()
      const box = dm.getByRole('dialog', { name: 'Import from Notion' })
      await box.getByRole('button', { name: 'Pick the zip…' }).click()
      await expect(box.getByRole('status')).toHaveText('Campaign: 2 new, 0 updated, 0 conflicts, 0 no longer in Notion.')
      await box.getByRole('button', { name: 'Close' }).click()
      await tree.locator('button:not([aria-expanded])').filter({ hasText: /^Campaign$/ }).click()

      // The same in the drawer and in a Note window.
      const looks = async (host: Locator, shot: string) => {
        const editor = host.getByRole('textbox', { name: 'Note text' })
        const link = editor.getByRole('link', { name: 'Goblin King', exact: true })
        const file = editor.getByRole('link', { name: 'rules', exact: true })
        await expect(link).toBeVisible()
        // The attachment is not shown as a missing image.
        await expect(editor).not.toContainText('Missing image')
        await expect(file).toBeVisible()
        // The image itself, at its own shape, between the lines around it and inside the drawer.
        const image = editor.locator('img.cm-lp-image')
        await expect(image).toHaveCount(1)
        await expect.poll(() => image.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([120, 80])
        await settled(dm)
        const at = async (l: typeof link) => (await l.boundingBox())!
        const [linkBox, imageBox, fileBox, hostBox] = [await at(link), await at(image), await at(file), await at(host)]
        expect(imageBox.width / imageBox.height).toBeCloseTo(1.5, 1)
        expect(imageBox.width).toBeGreaterThan(50)
        expect(imageBox.y).toBeGreaterThanOrEqual(linkBox.y + linkBox.height)
        expect(fileBox.y).toBeGreaterThanOrEqual(imageBox.y + imageBox.height)
        expect(imageBox.x + imageBox.width).toBeLessThan(hostBox.x + hostBox.width)
        // The attachment is a link like the other.
        expect(fileBox.height).toBe(linkBox.height)
        expect(await file.evaluate((el) => getComputedStyle(el).color)).toBe(await link.evaluate((el) => getComputedStyle(el).color))
        // The callout: its emoji as the title, the text under it in the same frame, and the next line outside it.
        const callout = editor.locator('.cm-lp-callout-note')
        await expect(callout).toHaveText(['💡', 'Bring dice.'])
        await expect(callout.first()).toHaveClass(/cm-lp-callout-title/)
        const [title, body, end] = [await at(callout.nth(0)), await at(callout.nth(1)), await at(editor.locator('.cm-line', { hasText: 'The end.' }))]
        expect(title.y).toBeGreaterThanOrEqual(fileBox.y + fileBox.height)
        expect(Math.abs(body.y - (title.y + title.height))).toBeLessThan(2)
        expect(end.y).toBeGreaterThanOrEqual(body.y + body.height)
        const background = (l: typeof link) => l.evaluate((el) => getComputedStyle(el).backgroundColor)
        expect(await background(callout.nth(1))).toBe(await background(callout.nth(0)))
        expect(await background(callout.nth(0))).not.toBe(await background(editor.locator('.cm-line', { hasText: 'The end.' })))
        if (shots) await dm.screenshot({ path: `${shots}/${shot}.png` })
        return { link, file }
      }
      const opened = () => app.evaluate(() => (globalThis as { opened?: string[] }).opened)
      const rules = join(folder, 'Campaign', 'Campaign', 'rules.pdf')

      const inDrawer = await looks(drawer, 'imported-note')
      await inDrawer.file.click()
      await expect.poll(opened).toEqual([rules])
      await inDrawer.link.click()
      await expect(drawer.getByRole('region', { name: 'Note Campaign/Campaign/Goblin King.md' })).toBeVisible()
      await expect(drawer.getByRole('textbox', { name: 'Note text' })).toContainText('He spits.')

      const inWindow = await looks(await openInWindow(dm, 'Campaign/Campaign.md', 'Campaign'), 'imported-note-window')
      await inWindow.file.click()
      await expect.poll(opened).toEqual([rules, rules])
      await inWindow.link.click()
      await expect(dm.getByRole('dialog', { name: 'Note window Goblin King' }).getByRole('textbox', { name: 'Note text' })).toContainText('He spits.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(computer, { recursive: true, force: true })
  }
})

/** Makes main's reads of files past `position` wait until the returned function is called, to look at an import half way. */
async function holdReads(app: ElectronApplication, position: number): Promise<() => Promise<void>> {
  await app.evaluate((_electron, position) => {
    const fs = process.getBuiltinModule('node:fs/promises')
    const open = fs.open
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    Object.assign(globalThis, { releaseReads: release })
    fs.open = async (...args: Parameters<typeof open>) => {
      const file = await open(...args)
      const read = file.read.bind(file) as (...args: unknown[]) => Promise<unknown>
      const size = (await file.stat()).size
      // Not the zip's list of files, which is at its end and read first.
      const held = async (buffer: Uint8Array, at: number, length: number, from: number) => {
        if (from > position && from < size * 0.9) await released
        return read(buffer, at, length, from)
      }
      return Object.assign(file, { read: held })
    }
    process.getBuiltinModule('node:module').syncBuiltinESMExports()
  }, position)
  return () => app.evaluate(() => (globalThis as unknown as { releaseReads: () => void }).releaseReads())
}

test('while an export imports the box shows how far it is, out of the way, and the DM Screen stays usable (#372)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  const image = randomBytes(4_000_000)
  writeFileSync(
    join(computer, 'export.zip'),
    zipSync({
      [`${ROOT}-Part-1.zip`]: [zipSync({ [`${ROOT}/Campaign ${A}.md`]: strToU8('# Campaign'), [`${ROOT}/Campaign ${A}/map.png`]: image }, { level: 0 }), { level: 0 }],
      [`${ROOT}-Part-2.zip`]: [zipSync({ [`${ROOT}/Campaign ${A}/Goblin ${B}.md`]: strToU8('# Goblin') }), { level: 0 }],
    }),
  )
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const notes = dm.getByRole('button', { name: 'Notes', exact: true })
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await notes.click()
      await tree.click({ button: 'right', position: { x: 40, y: 20 } })
      await dm.getByRole('menuitem', { name: 'Import from Notion…' }).click()
      await pickFile(app, join(computer, 'export.zip'))
      const release = await holdReads(app, 2_000_000)
      const box = dm.getByRole('dialog', { name: 'Import from Notion' })
      await box.getByRole('button', { name: 'Pick the zip…' }).click()

      // Half the zip is read, which is a quarter of the work.
      const bar = box.getByRole('progressbar', { name: 'Import progress' })
      await expect(bar).toBeVisible()
      await expect.poll(() => bar.evaluate((el: HTMLProgressElement) => el.value)).toBeGreaterThan(0.2)
      expect(await bar.evaluate((el: HTMLProgressElement) => el.value / el.max)).toBeLessThan(0.35)
      const percent = box.getByText(/^\d+% imported/)
      await expect(percent).toBeVisible()
      await expect(box.getByRole('button')).toHaveCount(0)
      await settled(dm)

      // The bar fills the box's width over its text; the box is at the bottom, inside the window, in the theme's colours.
      const boxBox = (await box.boundingBox())!
      const barBox = (await bar.boundingBox())!
      const textBox = (await percent.boundingBox())!
      const view = await dm.evaluate(() => ({ width: innerWidth, height: innerHeight }))
      expect(barBox.width).toBeGreaterThan(boxBox.width * 0.8)
      expect(barBox.x + barBox.width).toBeLessThan(boxBox.x + boxBox.width)
      expect(barBox.height).toBeGreaterThan(5)
      expect(textBox.y).toBeGreaterThanOrEqual(barBox.y + barBox.height)
      expect(textBox.y + textBox.height).toBeLessThan(boxBox.y + boxBox.height)
      expect(boxBox.y).toBeGreaterThan(view.height * 0.7)
      expect(boxBox.y + boxBox.height).toBeLessThan(view.height)
      expect(boxBox.width).toBeLessThanOrEqual(480)
      await expect(box).toHaveCSS('background-color', await themeColour(dm, '--panel'))
      if (shots) await dm.screenshot({ path: `${shots}/progress.png` })

      // The DM Screen works meanwhile: clicks and Esc reach it, and closing the Notes drawer keeps the import.
      await drawer.getByRole('button', { name: 'Close Notes' }).click()
      await expect(drawer).toHaveCount(0)
      await dm.keyboard.press('?')
      const help = dm.getByRole('dialog', { name: 'Help', exact: true })
      await expect(help).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(help).toHaveCount(0)
      await expect(bar).toBeVisible()
      await notes.click()
      await expect(drawer).toBeVisible()
      expect(readdirSync(folder)).toEqual([])

      await release()
      await expect(box.getByRole('status')).toHaveText('Campaign: 2 new, 0 updated, 0 conflicts, 0 no longer in Notion.')
      // A last progress message can come in after the import's answer: the summary stays.
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('notes:notion-progress', 1)))
      await settled(dm)
      await expect(box.getByRole('status')).toBeVisible()
      await expect(bar).toHaveCount(0)
      await expect(tree.getByRole('button', { name: 'Goblin' })).toBeVisible()
      await box.getByRole('button', { name: 'Close' }).click()
      await expect(box).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(computer, { recursive: true, force: true })
  }
})

/** Makes main's copying of attachments wait until the returned function is called, to quit half way through one. */
async function holdCopies(app: ElectronApplication): Promise<() => Promise<void>> {
  await app.evaluate(() => {
    const fs = process.getBuiltinModule('node:fs/promises')
    const open = fs.open
    let release = () => {}
    const released = new Promise<void>((resolve) => (release = resolve))
    Object.assign(globalThis, { releaseCopies: release })
    fs.open = async (...args: Parameters<typeof open>) => {
      const file = await open(...args)
      if (args[1] !== 'a') return file
      const append = file.appendFile.bind(file)
      return Object.assign(file, { appendFile: async (...piece: Parameters<typeof append>) => (await append(...piece), await released) })
    }
    process.getBuiltinModule('node:module').syncBuiltinESMExports()
  })
  return () => app.evaluate(() => (globalThis as unknown as { releaseCopies: () => void }).releaseCopies())
}

test('closing the app during an import first puts the Notes folder back as it was, then quits (#372)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  writeFileSync(join(folder, 'Mine.md'), 'mine')
  writeFileSync(
    join(computer, 'export.zip'),
    zipSync({ [`${ROOT}/Campaign ${A}.md`]: strToU8(`![](Campaign%20${A}/map.png)`), [`${ROOT}/Campaign ${A}/map.png`]: randomBytes(300_000) }),
  )
  const map = join(folder, 'Campaign', 'Campaign', 'map.png')
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const tree = dm.getByRole('complementary', { name: 'Notes' }).getByRole('list', { name: 'Notes folder' })
      await tree.click({ button: 'right', position: { x: 40, y: 200 } })
      await dm.getByRole('menuitem', { name: 'Import from Notion…' }).click()
      await pickFile(app, join(computer, 'export.zip'))
      const release = await holdCopies(app)
      await dm.getByRole('dialog', { name: 'Import from Notion' }).getByRole('button', { name: 'Pick the zip…' }).click()
      await expect.poll(() => existsSync(map) && statSync(map).size).toBeGreaterThan(0)

      let closed = false
      const gone = new Promise<void>((resolve) => app.once('close', () => ((closed = true), resolve())))
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach((w) => w.close()))
      await expect.poll(() => app.windows().length).toBe(0)
      expect(closed).toBe(false)
      expect(existsSync(map)).toBe(true)

      await release()
      await gone
      expect(readdirSync(folder)).toEqual(['Mine.md'])
      expect(existsSync(join(userData, 'notion-import'))).toBe(false)
    }, userData)
  } finally {
    for (const path of [folder, computer, userData]) rmSync(path, { recursive: true, force: true })
  }
})

test('an imported database is a table whose links open the rows’ Notes, each with its properties (#370)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  const D = 'd'.repeat(32)
  writeFileSync(
    join(computer, 'export.zip'),
    zipSync({
      [`${ROOT}-Part-1.zip`]: zipSync({
        [`${ROOT}/Campaign ${A}.md`]: strToU8(`# Campaign\n\n[Loot](Campaign%20${A}/Loot%20${B}.csv)`),
        [`${ROOT}/Campaign ${A}/Loot ${B}.csv`]: strToU8('\uFEFFName\nSword'),
        [`${ROOT}/Campaign ${A}/Loot ${B}_all.csv`]: strToU8('\uFEFFName,Price,Notes\nSword,15 gp,"one|two\nlines"\nSword,2 gp,\nRope,1 gp,"cheap, long"'),
        [`${ROOT}/Campaign ${A}/Loot ${B}/Sword ${C}.md`]: strToU8('# Sword\n\nPrice: 15 gp\nNotes: one|two lines\n\nSharp.'),
        [`${ROOT}/Campaign ${A}/Loot ${B}/Sword ${D}.md`]: strToU8('# Sword\n\nPrice: 2 gp\n\nBlunt.'),
      }),
    }),
  )
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await pickFile(app, join(computer, 'export.zip'))
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await tree.click({ button: 'right', position: { x: 40, y: 200 } })
      await dm.getByRole('menuitem', { name: 'Import from Notion…' }).click()
      const box = dm.getByRole('dialog', { name: 'Import from Notion' })
      await box.getByRole('button', { name: 'Pick the zip…' }).click()
      await expect(box.getByRole('status')).toHaveText('Campaign: 4 new, 0 updated, 0 conflicts, 0 no longer in Notion.')
      await box.getByRole('button', { name: 'Close' }).click()
      await tree.locator('button:not([aria-expanded])').filter({ hasText: /^Campaign$/ }).click()

      // The page's link to the database opens the table.
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await editor.getByRole('link', { name: 'Loot', exact: true }).click()
      await expect(drawer.getByRole('region', { name: 'Note Campaign/Campaign/Loot.md' })).toBeVisible()
      const before = readFileSync(join(folder, 'Campaign', 'Campaign', 'Loot.md'), 'utf8')
      const gold = await themeColour(dm, '--gold')

      // The same in the drawer and in a Note window.
      const looks = async (host: Locator, shot: string) => {
        const editor = host.getByRole('textbox', { name: 'Note text' })
        const table = editor.locator('.cm-note-table table')
        await expect(table.getByRole('row')).toHaveCount(4)
        const cell = (row: number, column: number) => table.getByRole('textbox', { name: `Row ${row}, column ${column}`, exact: true })
        await expect(cell(1, 3)).toHaveValue('one|two lines')
        await expect(cell(3, 1)).toHaveValue('Rope')
        const links = table.getByRole('link')
        await expect(links).toHaveText(['Sword', 'Sword'])
        await settled(dm)

        // Looks: names as links like any other, not as [[…]], inside their own cells; the rows below each other in the host.
        await expect(links.first()).toHaveCSS('color', gold)
        await expect(cell(1, 1)).toHaveCSS('opacity', '0')
        await expect(cell(1, 2)).toHaveCSS('opacity', '1')
        const hostBox = (await host.boundingBox())!
        let bottom = 0
        for (const row of await table.getByRole('row').all()) {
          const rowBox = (await row.boundingBox())!
          expect(rowBox.y).toBeGreaterThanOrEqual(bottom - 1)
          expect(rowBox.height).toBeGreaterThan(18)
          expect(rowBox.x + rowBox.width).toBeLessThanOrEqual(hostBox.x + hostBox.width)
          bottom = rowBox.y + rowBox.height
        }
        for (const link of await links.all()) {
          const linkBox = (await link.boundingBox())!
          const cellBox = (await link.locator('xpath=ancestor::td').boundingBox())!
          expect(linkBox.width).toBeGreaterThan(20)
          expect(linkBox.x).toBeGreaterThan(cellBox.x)
          expect(linkBox.x + linkBox.width).toBeLessThan(cellBox.x + cellBox.width)
          expect(linkBox.y).toBeGreaterThanOrEqual(cellBox.y)
          expect(linkBox.y + linkBox.height).toBeLessThanOrEqual(cellBox.y + cellBox.height)
        }
        if (shots) await dm.screenshot({ path: `${shots}/${shot}.png` })

        // Beside the link the cell is edited, as its Markdown; leaving it brings the link back and changes nothing.
        const [first, firstCell] = [(await links.first().boundingBox())!, (await links.first().locator('xpath=ancestor::td').boundingBox())!]
        await dm.mouse.click((first.x + first.width + firstCell.x + firstCell.width) / 2, firstCell.y + firstCell.height / 2)
        await expect(cell(1, 1)).toBeFocused()
        await expect(cell(1, 1)).toHaveValue('[[Sword]]')
        await expect(cell(1, 1)).toHaveCSS('opacity', '1')
        await expect(links).toHaveCount(1)
        if (shots) await dm.screenshot({ path: `${shots}/${shot}-editing.png` })
        await dm.keyboard.press('Tab')
        await expect(links).toHaveCount(2)
        return links
      }
      const links = await looks(drawer, 'database')

      // The second Sword is the blunt one; its properties show above its text.
      await links.nth(1).click()
      await expect(drawer.getByRole('region', { name: 'Note Campaign/Campaign/Loot/Sword (2).md' })).toBeVisible()
      await expect(editor).toContainText('Blunt.')
      const price = editor.locator('.note-properties tr', { hasText: 'Price' })
      await expect(price).toHaveText('Price2 gp')
      await settled(dm)
      const [priceBox, textBox] = [(await price.boundingBox())!, (await editor.locator('.cm-line', { hasText: 'Blunt.' }).boundingBox())!]
      expect(priceBox.height).toBeGreaterThan(12)
      expect(textBox.y).toBeGreaterThanOrEqual(priceBox.y + priceBox.height)
      if (shots) await dm.screenshot({ path: `${shots}/database-row.png` })

      const inWindow = await looks(await openInWindow(dm, 'Campaign/Campaign/Loot.md', 'Loot'), 'database-window')
      await inWindow.nth(1).click()
      await expect(dm.getByRole('dialog', { name: 'Note window Sword (2)' }).getByRole('textbox', { name: 'Note text' })).toContainText('Blunt.')
      expect(readFileSync(join(folder, 'Campaign', 'Campaign', 'Loot.md'), 'utf8')).toBe(before)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(computer, { recursive: true, force: true })
  }
})
