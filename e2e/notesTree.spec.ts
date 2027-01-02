import { existsSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { READY_MADE_THEMES } from '../src/shared/theme'
import { apart, bottom, box, inside, onTopAt, right, themeColour, type Box } from './boxes'
import { noteEntry, notesSection, notesTree, noteWindow, openAppearance, openNotes, pinOnMap, settingsPopup, vaultRow, vaultSearch, vaultSection, vaultWindow } from './dmPanels'
import { resizeDm, settled, tick, withApp } from './electronApp'
import { comeBack, dragEntry, importMap, setFolder, withNotes, type NotesFiles } from './notesFolder'
import { contrast, pixelsAt, rgba } from './pixels'
import { solidPng } from './pngFixture'

// How the Notes tree looks (#407): guide lines under its folders, their counts, the open Note's row, and its buttons. What
// it does is in vaultNotes.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await vaultWindow(dm).screenshot({ path: `${shots}/notes-tree-${name}.png` })))

const DEEP = 'World/Sword Coast/Neverwinter/Protector’s Enclave/Hall of Justice/Cells/Lower level'
const LONG = 'The prisoner who knows the name of the Black Spider'
const CAMPAIGN: NotesFiles = {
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
const WORLD: NotesFiles = {
  ...CAMPAIGN,
  [`${DEEP}/${LONG}.md`]: 'x',
  [`${DEEP}/Bob.md`]: 'x',
  'World/A folder with a name that has no room in the narrow Vault either/Map.png': solidPng(4, 4, [1, 2, 3]),
}

/** Runs `body` with the Notes folder holding `files`, a Map, and the Vault open at the Notes. */
const withTree = (files: NotesFiles, size: readonly [number, number], body: (dm: Page, folder: string) => Promise<void>) =>
  withNotes(files, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, ...size)
      await setFolder(dm, folder)
      await importMap(dm)
      await openNotes(dm)
      await expect(noteEntry(dm, 'Cellar')).toBeVisible()
      await body(dm, folder)
    }),
  )
/** The row of a Note, file or folder. */
const row = (dm: Page, name: string): Locator => notesTree(dm).getByRole('listitem').filter({ has: dm.getByRole('button', { name, exact: true }) })
/** The count at the end of a folder's row. */
const count = (dm: Page, name: string): Locator => noteEntry(dm, name).locator('.count')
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
/** Where, from the left of the tree, a row has guide lines before `end` that stand out from it: the same at its top, middle and bottom, or it says so. */
async function linesBefore(dm: Page, what: string, row: Locator, end: number): Promise<number[]> {
  const at = await box(row)
  // From past the open Note's bar.
  const from = Math.round(at.x) + 3
  const xs = Array.from({ length: Math.floor(end) - from }, (_, i) => from + i)
  const lines = async (y: number) => {
    const pixels = await pixelsAt(dm, dm, xs.map((x) => ({ x, y: Math.round(y) })), { partOnly: true })
    return xs.filter((_, i) => contrast(pixels[i], pixels[0]) >= 1.8).map((x) => x - Math.round(at.x))
  }
  const found = await lines(at.y + at.height / 2)
  expect(await lines(at.y + 1), `${what}, at its top`).toEqual(found)
  expect(await lines(bottom(at) - 2), `${what}, at its bottom`).toEqual(found)
  return found
}
/** Where an entry's icon starts, which is how far its row is set in. */
const iconAt = async (dm: Page, name: string) => (await box(noteEntry(dm, name).locator('svg'))).x
/** The guide lines before an entry's icon. */
const guides = async (dm: Page, name: string) => linesBefore(dm, name, row(dm, name), await iconAt(dm, name))
/** Where the name field of a new or renamed entry has to be: as far in as the row of an entry beside it, or its own before. */
const placeOf = async (dm: Page, name: string) => ({ icon: await iconAt(dm, name), lines: await guides(dm, name) })
/** The name field starts at its row's indent, ends in the list, and has the guide lines of the folders its row is in. */
async function fieldFits(dm: Page, label: string, { icon, lines }: { icon: number; lines: number[] }) {
  const field = notesSection(dm).getByRole('textbox', { name: label })
  await expect(field).toBeFocused()
  await dm.mouse.move(0, 0)
  const at = await box(field)
  // An entry has 6 px before its icon; the field has none, and its frame starts at the indent itself.
  expect(Math.abs(at.x - (icon - 6)), `${label}, its start`).toBeLessThanOrEqual(1)
  expect(at.width, label).toBeGreaterThanOrEqual(100)
  expect(inside(at, await box(vaultWindow(dm).locator('.vault-rows'))), label).toBe(true)
  // The field's own frame covers the line of the folder right above it, which is at the indent; 2 px of it is the focus ring.
  const naming = notesTree(dm).getByRole('listitem').filter({ has: dm.getByRole('textbox', { name: label }) })
  expect(await linesBefore(dm, label, naming, at.x - 3), `${label}, its guide lines`).toEqual(lines.slice(0, -1))
  return field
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
    for (const { name: theme } of READY_MADE_THEMES) {
      await tick((await openAppearance(dm)).getByRole('radio', { name: theme, exact: true }))
      await dm.keyboard.press('Escape')
      await expect(settingsPopup(dm)).toBeHidden()
      await dm.mouse.move(0, 0)
      // A Theme's colours fade in.
      await expect(noteEntry(dm, 'Camp'), theme).toHaveCSS('color', await themeColour(dm, 'gold'))
      await expect(row(dm, 'Camp'), theme).toHaveCSS('background-color', await themeColour(dm, 'accent-soft'))
      const name = rgba(await noteEntry(dm, 'Camp').evaluate((el) => getComputedStyle(el).color))
      const fill = rgba(await row(dm, 'Camp').evaluate((el) => getComputedStyle(el).backgroundColor))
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
    const stickingOut = await notesTree(dm).getByRole('listitem').evaluateAll((all) => all.filter((r) => r.scrollWidth > r.clientWidth || r.scrollHeight > r.clientHeight).map((r) => r.textContent))
    expect(stickingOut, 'rows that stick out').toEqual([])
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

    // Named in place: the field is as far in as the row it stands for, with the guide lines of the folders above.
    const inCells = await placeOf(dm, 'Lower level')
    for (const [item, label] of [['New Note here', 'New Note name'], ['New folder here', 'New folder name']] as const) {
      await noteEntry(dm, 'Cells').click({ button: 'right' })
      await dm.getByRole('menuitem', { name: item, exact: true }).click()
      await fieldFits(dm, label, inCells)
      await shot(dm, `${label.replaceAll(' ', '-').toLowerCase()}-1280`)
      await dm.keyboard.press('Escape')
    }
    const bob = await placeOf(dm, 'Bob')
    await noteEntry(dm, 'Bob').focus()
    await dm.keyboard.press('F2')
    const field = await fieldFits(dm, 'New name', bob)
    await expect(field).toHaveValue('Bob')
    await shot(dm, 'rename-1280')
    await field.fill('Rob')
    await field.press('Enter')
    await expect.poll(() => existsSync(join(folder, DEEP, 'Rob.md'))).toBe(true)
    await expect(noteEntry(dm, 'Rob')).toBeFocused()

    // The menu is as it was, and a Note moves by being dropped on a folder.
    await noteEntry(dm, 'Rob').click({ button: 'right' })
    await expect(dm.getByRole('menu', { name: 'Notes tree menu' }).getByRole('menuitem')).toHaveText(['New Note here', 'New Story Board here', 'New folder here', 'Add files here…', 'Import from Notion…', 'Rename', 'Move to…', 'Delete'])
    await dm.keyboard.press('Escape')
    await noteEntry(dm, 'Rob').dragTo(noteEntry(dm, 'Cells'))
    await expect.poll(() => existsSync(join(folder, 'World/Sword Coast/Neverwinter/Protector’s Enclave/Hall of Justice/Cells/Rob.md'))).toBe(true)
    await expect(count(dm, 'Lower level')).toHaveText('1')
    await expect(count(dm, 'Cells')).toHaveText('2')
  }))

test('New Note, New Story Board, New folder and Choose Notes folder stay in view while the tree scrolls, the only buttons there (#407)', () =>
  withTree({ ...CAMPAIGN, ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`Session ${i + 20}.md`, 'x'])) }, [1280, 800], async (dm) => {
    const notes = notesSection(dm)
    const list = vaultWindow(dm).locator('.vault-rows')
    const head = notes.locator('.notes-tree-head')
    const names = ['New Note', 'New Story Board', 'New folder', 'Choose Notes folder']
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
      await expect(head.getByRole('button'), section).toHaveCount(4)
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
test('pictures of the Notes tree, normal, narrow, scrolled, searched and dragged in, in a dark and a light Theme (#407)', { tag: '@pictures' }, async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  test.slow()
  for (const size of [[1280, 800], [1920, 1080]] as const)
    await withTree(WORLD, size, async (dm) => {
      await noteEntry(dm, 'The Ruined Hall').click()
      await expect(noteWindow(dm, 'The Ruined Hall')).toBeVisible()
      await openNotes(dm)
      const list = vaultWindow(dm).locator('.vault-rows')
      const save = async (name: string) => {
        await settled(dm)
        await dm.screenshot({ path: `${shots}/${size[0]}-${name}.png` })
        await vaultWindow(dm).screenshot({ path: `${shots}/${size[0]}-${name}-vault.png` })
      }
      const pictures = async (width: string) => {
        for (const theme of ['Default', 'Light']) {
          await tick((await openAppearance(dm)).getByRole('radio', { name: theme, exact: true }))
          await dm.keyboard.press('Escape')
          await expect(settingsPopup(dm)).toBeHidden()
          await dm.mouse.move(0, 0)
          await list.evaluate((el) => (el.scrollTop = 9999))
          await save(`${width}-scrolled-${theme}`)
          await list.evaluate((el) => (el.scrollTop = 0))
          await save(`${width}-${theme}`)

          await vaultSearch(dm).fill('the')
          await expect(noteEntry(dm, `${LONG} ${DEEP}`)).toBeVisible()
          await save(`${width}-search-${theme}`)
          await vaultSearch(dm).fill('')

          // Over a folder, held; then let go on its own row, which leaves it where it is.
          const [folder, own] = [await box(noteEntry(dm, 'Places')), await box(noteEntry(dm, 'Cellar'))]
          await dragEntry(dm, 'Cellar', { x: folder.x + folder.width / 2, y: folder.y + folder.height / 2 }, { hold: true })
          await expect(row(dm, 'Places')).toHaveClass(/drop-target/)
          await save(`${width}-drag-${theme}`)
          await dm.mouse.move(own.x + own.width / 2, own.y + own.height / 2, { steps: 4 })
          await dm.mouse.up()
          await expect(row(dm, 'Places')).not.toHaveClass(/drop-target/)
        }
      }
      await pictures('normal')
      await narrowest(dm)
      await pictures('narrow')
    })
})
