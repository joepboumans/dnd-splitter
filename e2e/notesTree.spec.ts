import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { READY_MADE_THEMES } from '../src/shared/theme'
import { apart, bottom, box, inside, onTopAt, right, themeColour, type Box } from './boxes'
import { noteEntry, notesSection, notesTree, noteWindow, openAppearance, openNotes, pinOnMap, settingsPopup, vaultRow, vaultSearch, vaultSection, vaultWindow } from './dmPanels'
import { mapFollowed, resizeDm, settled, tick, withApp } from './electronApp'
import { contrast, dispatch, pixelsAt, rgba } from './pixels'
import { solidPng } from './pngFixture'

// How the Notes tree looks (#407): guide lines under its folders, their counts, the open Note's row, and its buttons. What
// it does is in vaultNotes.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await vaultWindow(dm).screenshot({ path: `${shots}/notes-tree-${name}.png` })))

const DEEP = 'World/Sword Coast/Neverwinter/Protector’s Enclave/Hall of Justice/Cells/Lower level'
const LONG = 'The prisoner who knows the name of the Black Spider'
const CAMPAIGN: Record<string, string | Buffer> = {
  'Cellar.md': '# Cellar\n\nCold and wet.\n',
  'Handouts/Lord’s letter.md': 'Bring me the medallion.\n',
  'People/Old Marrow.md': '# Old Marrow\n\nA retired gravedigger.\n',
  'Places/Camp.md': 'Goblin scouts watch.\n',
  'Places/Old well.md': '30 ft deep.\n',
  'Places/Cave/Pool.md': 'Dark water.\n',
  'Places/Empty/': '',
  'Session 12.md': 'Recap.\n',
  'The Ruined Hall.md': '# The Ruined Hall\n\nThree Goblins keep watch.\n',
}
const WORLD: Record<string, string | Buffer> = {
  ...CAMPAIGN,
  [`${DEEP}/${LONG}.md`]: 'x',
  [`${DEEP}/Bob.md`]: 'x',
  'World/A folder with a name that has no room in the narrow Vault either/Map.png': solidPng(4, 4, [1, 2, 3]),
}

/** Runs `body` with the Notes folder holding `files` (a path ending in / is a folder), a Map, and the Vault open at the Notes. */
async function withTree(files: Record<string, string | Buffer>, size: readonly [number, number], body: (dm: Page, folder: string, app: ElectronApplication) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-tree-e2e-'))
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(folder, path.endsWith('/') ? path : join(path, '..')), { recursive: true })
    if (!path.endsWith('/')) writeFileSync(join(folder, path), text)
  }
  try {
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, ...size)
      await dispatch(dm, { type: 'setNotesFolder', path: folder })
      await dm.evaluate((png) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' }), [...solidPng(1200, 800, [60, 90, 60])])
      await mapFollowed(dm)
      await openNotes(dm)
      await expect(noteEntry(dm, 'Cellar')).toBeVisible()
      await body(dm, folder, app)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}
/** The row of a Note, file or folder. */
const row = (dm: Page, name: string): Locator => notesTree(dm).getByRole('listitem').filter({ has: dm.getByRole('button', { name, exact: true }) })
/** The count at the end of a folder's row. */
const count = (dm: Page, name: string): Locator => noteEntry(dm, name).locator('.count')
/** Lists the folder again, as when the DM comes back to the app. */
const comeBack = (dm: Page) => dm.evaluate(() => window.dispatchEvent(new Event('focus')))
/** Drags the Vault's corner until it is as narrow as it goes. */
async function narrowest(dm: Page) {
  const at = await box(vaultWindow(dm))
  await dm.mouse.move(right(at) - 4, bottom(at) - 4)
  await dm.mouse.down()
  await dm.mouse.move(at.x + 60, bottom(at) - 4, { steps: 6 })
  await dm.mouse.up()
  await expect.poll(async () => (await box(vaultWindow(dm))).width).toBe(280)
  await dm.mouse.move(0, 0)
}
/** Where, from the left of the tree, a row has guide lines before its icon that stand out from it: the same at its top, middle and bottom, or it says so. */
async function guides(dm: Page, name: string): Promise<number[]> {
  const at = await box(row(dm, name))
  // From past the open Note's bar.
  const from = Math.round(at.x) + 3
  const xs = Array.from({ length: Math.floor((await box(noteEntry(dm, name).locator('svg'))).x) - from }, (_, i) => from + i)
  const lines = async (y: number) => {
    const pixels = await pixelsAt(dm, dm, xs.map((x) => ({ x, y: Math.round(y) })), { partOnly: true })
    return xs.filter((_, i) => contrast(pixels[i], pixels[0]) >= 1.8).map((x) => x - Math.round(at.x))
  }
  const found = await lines(at.y + at.height / 2)
  expect(await lines(at.y + 1), `${name}, at its top`).toEqual(found)
  expect(await lines(bottom(at) - 2), `${name}, at its bottom`).toEqual(found)
  return found
}

for (const size of [[1280, 800], [1920, 1080]] as const)
  test(`folders have guide lines under them, a bold name and a count, and the open Note's row is filled, at ${size.join('x')} (#407)`, () =>
    withTree(CAMPAIGN, size, async (dm) => {
      // The names and the counts, and nothing of what the Notes say.
      await expect(notesTree(dm).getByRole('listitem')).toHaveText(['Cellar', 'Handouts1', 'Lord’s letter', 'People1', 'Old Marrow', 'Places3', 'Camp', 'Cave1', 'Pool', 'Empty0', 'Old well', 'Session 12', 'The Ruined Hall'])

      // A line for each folder a row is in, under that folder's caret, and unbroken from row to row.
      for (const name of ['Handouts', 'Cellar']) expect(await guides(dm, name), name).toEqual([])
      const [first] = await guides(dm, 'Camp')
      for (const name of ['Cave', 'Camp', 'Old well', 'Empty']) expect(await guides(dm, name), name).toEqual([first])
      const [one, two, ...none] = await guides(dm, 'Pool')
      expect([one, none]).toEqual([first, []])
      const tree = await box(notesTree(dm))
      for (const [x, folder] of [[one, 'Places'], [two, 'Cave']] as const) {
        const caret = await box(noteEntry(dm, folder).locator('svg'))
        expect(Math.abs(tree.x + x + 0.5 - (caret.x + caret.width / 2)), folder).toBeLessThanOrEqual(1)
      }
      const rows = await Promise.all((await notesTree(dm).getByRole('listitem').all()).map(box))
      rows.forEach((r, i) => i && expect(r.y, `row ${i}`).toBeCloseTo(bottom(rows[i - 1]), 0))

      // Bold folders, their count at the end of the row in the numbers' font.
      const weight = (name: string) => noteEntry(dm, name).locator('.cut-short').evaluate((el) => Number(getComputedStyle(el).fontWeight))
      expect(await weight('Places')).toBeGreaterThanOrEqual(600)
      expect(await weight('Camp')).toBe(400)
      for (const name of ['Places', 'Cave']) {
        const [entry, number, at] = [await box(noteEntry(dm, name).locator('.cut-short')), await box(count(dm, name)), await box(row(dm, name))]
        expect(number.x).toBeGreaterThan(right(entry))
        expect(inside(number, at)).toBe(true)
        expect(right(at) - right(number)).toBeLessThan(14)
        await expect(count(dm, name)).toHaveCSS('color', await themeColour(dm, 'muted'))
        await expect(count(dm, name)).toHaveCSS('font-family', /Space Mono/)
      }
      await expect(noteEntry(dm, 'Places')).toHaveAccessibleDescription('3 Notes and files')
      await expect(noteEntry(dm, 'Cave')).toHaveAccessibleDescription('1 Note or file')

      // The open Note: its row filled from side to side, with a bar at its start; a picked folder is outlined only.
      await noteEntry(dm, 'Old well').click()
      await expect(noteWindow(dm, 'Old well')).toBeVisible()
      await openNotes(dm)
      const [fill, accent] = [await themeColour(dm, 'accent-soft'), await themeColour(dm, 'accent')]
      await expect(row(dm, 'Old well')).toHaveCSS('background-color', fill)
      await dm.mouse.move(0, 0)
      const open = await box(row(dm, 'Old well'))
      const [bar, end] = await pixelsAt(dm, dm, [{ x: Math.round(open.x), y: Math.round(open.y + 15) }, { x: Math.round(right(open) - 32), y: Math.round(open.y + 15) }], { partOnly: true })
      expect(bar).toEqual(rgba(accent).slice(0, 3))
      expect(end).toEqual(rgba(fill).slice(0, 3))
      expect(await guides(dm, 'Old well'), 'its guide line goes on over the fill').toEqual([first])
      await noteEntry(dm, 'Cave').click()
      await dm.mouse.move(0, 0)
      await expect(noteEntry(dm, 'Pool')).toHaveCount(0)
      await expect(count(dm, 'Cave'), 'a folded folder keeps its count').toHaveText('1')
      await expect(row(dm, 'Old well')).toHaveCSS('background-color', fill)
      await expect(row(dm, 'Cave')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      expect(await row(dm, 'Cave').evaluate((el) => getComputedStyle(el).boxShadow)).toContain(await themeColour(dm, 'gold'))
      await shot(dm, `open-${size[0]}`)
    }))

test('the open Note, the counts and the guide lines can be seen in every ready-made Theme (#407)', () =>
  withTree(CAMPAIGN, [1920, 1080], async (dm) => {
    await noteEntry(dm, 'Camp').click()
    await expect(noteWindow(dm, 'Camp')).toBeVisible()
    const solid = async (role: string) => rgba(await themeColour(dm, role)).slice(0, 3)
    for (const { name: theme } of READY_MADE_THEMES) {
      await tick((await openAppearance(dm)).getByRole('radio', { name: theme, exact: true }))
      await dm.keyboard.press('Escape')
      await expect(settingsPopup(dm)).toBeHidden()
      await dm.mouse.move(0, 0)
      const name = rgba(await noteEntry(dm, 'Camp').evaluate((el) => getComputedStyle(el).color))
      const fill = rgba(await row(dm, 'Camp').evaluate((el) => getComputedStyle(el).backgroundColor))
      expect(name.slice(0, 3), theme).toEqual(await solid('gold'))
      expect(fill, theme).toEqual([...(await solid('accent-soft')), 1])
      expect(contrast(name, fill), theme).toBeGreaterThanOrEqual(4.5)
      expect(await guides(dm, 'Old Marrow'), theme).toHaveLength(1)
    }
  }))

test("a folder's count has the Notes in its subfolders and follows what changes on disk and in the tree (#407)", () =>
  withTree(CAMPAIGN, [1920, 1080], async (dm, folder) => {
    const heading = notesSection(dm).getByRole('heading', { level: 3 })
    await expect(count(dm, 'Places')).toHaveText('3')
    await expect(heading).toHaveText('Notes 8')

    // In another program: a Note more in a subfolder, a folder moved, one deleted.
    writeFileSync(join(folder, 'Places', 'Cave', 'Ledge.md'), 'x')
    await comeBack(dm)
    await expect(count(dm, 'Cave')).toHaveText('2')
    await expect(count(dm, 'Places')).toHaveText('4')
    renameSync(join(folder, 'Places', 'Cave'), join(folder, 'People', 'Cave'))
    await comeBack(dm)
    await expect(count(dm, 'People')).toHaveText('3')
    await expect(count(dm, 'Places')).toHaveText('2')
    rmSync(join(folder, 'People', 'Cave', 'Pool.md'))
    await comeBack(dm)
    await expect(count(dm, 'Cave')).toHaveText('1')
    await expect(count(dm, 'People')).toHaveText('2')
    await expect(heading).toHaveText('Notes 8')

    // In the tree: dropped on a folder's count, deleted, and brought back.
    await noteEntry(dm, 'Cellar').dragTo(count(dm, 'Empty'))
    await expect.poll(() => existsSync(join(folder, 'Places', 'Empty', 'Cellar.md'))).toBe(true)
    await expect(count(dm, 'Empty')).toHaveText('1')
    await expect(count(dm, 'Places')).toHaveText('3')
    await noteEntry(dm, 'Cellar').focus()
    await dm.keyboard.press('Delete')
    await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect(count(dm, 'Places')).toHaveText('2')
    await dm.keyboard.press('Control+z')
    await expect(count(dm, 'Places')).toHaveText('3')
    // A click on a count folds its folder, as on the rest of the row.
    await count(dm, 'Places').click()
    await expect(noteEntry(dm, 'Places')).toHaveAttribute('aria-expanded', 'false')
  }))

test('deep folders and long names stay readable in the narrowest Vault, also while one is renamed (#407)', () =>
  withTree(WORLD, [1280, 800], async (dm, folder) => {
    await narrowest(dm)
    const names = ['World', 'Lower level', 'Bob', LONG]
    for (const name of names) await expect(noteEntry(dm, name)).toBeAttached()
    await noteEntry(dm, LONG).scrollIntoViewIfNeeded()
    const list = await box(vaultWindow(dm).locator('.vault-rows'))
    const fits = await notesTree(dm).getByRole('listitem').evaluateAll((all) => all.filter((r) => r.scrollWidth > r.clientWidth || r.scrollHeight > r.clientHeight).map((r) => r.textContent))
    expect(fits, 'rows that stick out').toEqual([])
    expect(await notesTree(dm).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    // Seven folders deep there is room for some 15 letters, and the whole name is in the row's hint.
    const [name, pin] = [await box(noteEntry(dm, LONG).locator('.cut-short')), await box(pinOnMap(dm, LONG))]
    expect(name.width).toBeGreaterThanOrEqual(100)
    expect(right(name)).toBeLessThanOrEqual(pin.x)
    expect(inside(pin, list)).toBe(true)
    await expect(noteEntry(dm, LONG)).toHaveAttribute('title', new RegExp(LONG))
    const whole = await noteEntry(dm, 'Lower level').locator('.cut-short').evaluate((el) => el.scrollWidth <= el.clientWidth)
    expect(whole, 'a short name is whole').toBe(true)
    // Each level is set in further than the one above it, with a line of its own.
    const steps = ['World', 'Sword Coast', 'Neverwinter', 'Protector’s Enclave', 'Hall of Justice', 'Cells', 'Lower level', 'Bob']
    const starts = await Promise.all(steps.map(async (n) => (await box(noteEntry(dm, n).locator('svg'))).x))
    starts.forEach((x, i) => i && expect(x - starts[i - 1], steps[i]).toBeGreaterThanOrEqual(8))
    expect(await guides(dm, 'Bob')).toHaveLength(7)
    // A folder's long name is cut off before its count.
    const wide = 'A folder with a name that has no room in the narrow Vault either'
    expect(right(await box(noteEntry(dm, wide).locator('.cut-short')))).toBeLessThanOrEqual((await box(count(dm, wide))).x)
    await shot(dm, 'narrow-1280')

    // Renamed in place: the field starts where the name did, ends in the row, and its guide lines stay.
    await noteEntry(dm, 'Bob').focus()
    await dm.keyboard.press('F2')
    const field = notesSection(dm).getByRole('textbox', { name: 'New name' })
    await expect(field).toHaveValue('Bob')
    const at = await box(field)
    expect(at.width).toBeGreaterThanOrEqual(100)
    expect(inside(at, list)).toBe(true)
    await shot(dm, 'rename-1280')
    await field.fill('Rob')
    await field.press('Enter')
    await expect.poll(() => existsSync(join(folder, DEEP, 'Rob.md'))).toBe(true)
    await expect(noteEntry(dm, 'Rob')).toBeFocused()

    // The menu is as it was, and a Note moves by being dropped on a folder.
    await noteEntry(dm, 'Rob').click({ button: 'right' })
    await expect(dm.getByRole('menu', { name: 'Notes tree menu' }).getByRole('menuitem')).toHaveText(['New Note here', 'New folder here', 'Add files here…', 'Import from Notion…', 'Rename', 'Move to…', 'Delete'])
    await dm.keyboard.press('Escape')
    await noteEntry(dm, 'Rob').dragTo(noteEntry(dm, 'Cells'))
    await expect.poll(() => existsSync(join(folder, 'World/Sword Coast/Neverwinter/Protector’s Enclave/Hall of Justice/Cells/Rob.md'))).toBe(true)
    await expect(count(dm, 'Lower level')).toHaveText('1')
    await expect(count(dm, 'Cells')).toHaveText('2')
  }))

test('New Note, New folder and Choose Notes folder stay in view while the tree scrolls, the only buttons there (#407)', () =>
  withTree({ ...CAMPAIGN, ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`Session ${i + 20}.md`, 'x'])) }, [1280, 800], async (dm) => {
    const notes = notesSection(dm)
    const list = vaultWindow(dm).locator('.vault-rows')
    const head = notes.locator('.notes-tree-head')
    const names = ['New Note', 'New folder', 'Choose Notes folder']
    const inView = async () => {
      const [host, bar] = [await box(list), await box(head)]
      expect(Math.abs(bar.y - host.y)).toBeLessThanOrEqual(1)
      const at: Box[] = []
      for (const name of names) {
        const b = await box(notes.getByRole('button', { name, exact: true }))
        expect(inside(b, bar), name).toBe(true)
        expect(await onTopAt(notes.getByRole('button', { name, exact: true }), { x: b.x + b.width / 2, y: b.y + b.height / 2 }), name).toBe(true)
        if (at.length) expect(apart(b, at.at(-1)!) && b.x > at.at(-1)!.x, name).toBe(true)
        at.push(b)
      }
      return at
    }
    for (const section of ['Notes', 'All'] as const) {
      await vaultSection(dm, section).click()
      await expect(vaultRow(dm, 'Goblin')).toHaveCount(section === 'All' ? 1 : 0)
      // The Vault folds and searches, so the tree has neither.
      await expect(head.getByRole('button'), section).toHaveCount(3)
      const before = await inView()
      await list.evaluate((el) => (el.scrollTop = 500))
      await settled(dm)
      await expect(noteEntry(dm, 'Handouts')).not.toBeInViewport()
      expect(await inView(), section).toEqual(before)
      await expect(head).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      await shot(dm, `scrolled-${section}-1280`)
      await list.evaluate((el) => (el.scrollTop = 0))
    }
    // Faint until the pointer is on one: no box around them.
    const button = notes.getByRole('button', { name: 'New Note', exact: true })
    await expect(button).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await button.hover()
    await expect(button).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
    // Used from there, the field it opens is brought into view.
    await list.evaluate((el) => (el.scrollTop = 500))
    await button.click()
    await expect(notes.getByRole('textbox', { name: 'New Note name' })).toBeInViewport()
    await dm.keyboard.press('Escape')
    // What a search finds has no guide lines: it is no tree.
    await vaultSearch(dm).fill('pool')
    await expect(notesTree(dm).getByRole('listitem')).toHaveCount(1)
    expect(await guides(dm, 'Pool Places/Cave')).toEqual([])
  }))

/** Pictures for the DM to judge; it asserts nothing itself. */
test('pictures of the Notes tree, normal, narrow and scrolled, in a dark and a light Theme (#407)', { tag: '@pictures' }, async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  test.slow()
  for (const size of [[1280, 800], [1920, 1080]] as const)
    await withTree(WORLD, size, async (dm) => {
      await noteEntry(dm, 'The Ruined Hall').click()
      await expect(noteWindow(dm, 'The Ruined Hall')).toBeVisible()
      await openNotes(dm)
      const list = vaultWindow(dm).locator('.vault-rows')
      const picture = async (name: string) => {
        for (const theme of ['Default', 'Light']) {
          await tick((await openAppearance(dm)).getByRole('radio', { name: theme, exact: true }))
          await dm.keyboard.press('Escape')
          await expect(settingsPopup(dm)).toBeHidden()
          await dm.mouse.move(0, 0)
          for (const [part, top] of [['', 0], ['-scrolled', 9999]] as const) {
            await list.evaluate((el, top) => (el.scrollTop = top), top)
            await settled(dm)
            await dm.screenshot({ path: `${shots}/${size[0]}-${name}${part}-${theme}.png` })
            await vaultWindow(dm).screenshot({ path: `${shots}/${size[0]}-${name}${part}-${theme}-vault.png` })
          }
        }
      }
      await picture('normal')
      await narrowest(dm)
      await picture('narrow')
    })
})
