// "Open sheet" in a PC's Details opens the whole Character Sheet, unfolded and read-only, in a window that is kept open (#402).
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { characterSheetPdf, spellRows, type SheetPdfOptions } from '../src/main/characterSheetFixtures'
import { apart, bottom, box, cutOff, inside, right, themeColour, windowBox } from './boxes'
import { combatColumnCard, dock, hotbar, openSheetSection, openVault, selectedDetails, selectedDetailsBox, sendBox, sheetSection, sheetSectionBar, undoButton, vaultWindow } from './dmPanels'
import { withApp } from './electronApp'
import { dispatch } from './pixels'
import { leaveSpellsUndecided, pickFile, trackerRow as row, withSheets } from './sheets'

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png` })))

const size: [number, number] = [1920, 1080]
let folder: string
let pdf: string
test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-sheet-window-'))
  pdf = join(folder, 'brannor.pdf')
})
test.afterEach(() => rmSync(folder, { recursive: true, force: true }))

const openSheet = (dm: Page) => selectedDetails(dm).getByRole('button', { name: 'Open sheet', exact: true })
const sheetWindow = (dm: Page, name = 'Bran') => dm.getByRole('dialog', { name: `Item window ${name}`, exact: true })
const sheetIn = (dm: Page, name = 'Bran') => sheetWindow(dm, name).getByRole('article', { name: `Character Sheet of ${name}` })
const windows = (dm: Page) => dm.getByRole('dialog', { name: /^Item window / })

/** Drags the window's corner until it is `width` px wide and `height` high. */
async function resizeTo(dm: Page, host: Locator, width: number, height: number) {
  const at = await box(host)
  await dm.mouse.move(right(at) - 4, bottom(at) - 4)
  await dm.mouse.down()
  await dm.mouse.move(at.x + width - 4, at.y + height - 4, { steps: 4 })
  await dm.mouse.up()
  await expect.poll(async () => Math.abs((await box(host)).width - width)).toBeLessThan(2)
}

test('Open sheet opens the whole Character Sheet, unfolded and read-only, in a window that is kept open', () =>
  withApp(async (app, dm) => {
    await withSheets(app, dm, { pdf, size })
    // The button: with the import buttons, inside the narrowest Details, in the Theme's colours.
    const [button, others] = [openSheet(dm), selectedDetails(dm).getByRole('button', { name: /^(Re-import|Other PDF…)$/ })]
    await button.scrollIntoViewIfNeeded()
    expect(inside(await box(button), await box(selectedDetailsBox(dm)))).toBe(true)
    for (const other of await others.all()) expect(apart(await box(button), await box(other))).toBe(true)
    expect((await box(button.locator('svg'))).width).toBeGreaterThanOrEqual(12)
    await expect(button).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
    await shot(dm, 'open-sheet-button')

    await button.click()
    const [host, sheet] = [sheetWindow(dm), sheetIn(dm)]
    await expect(sheet).toBeVisible()
    await expect(host.getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')
    // Whole in the DM View, over none of its panels, and as wide as an Item window is.
    const at = await box(host)
    expect(inside(at, await windowBox(dm))).toBe(true)
    for (const panel of [combatColumnCard(dm), dock(dm), hotbar(dm), sendBox(dm)]) expect(apart(at, await box(panel))).toBe(true)
    expect([at.width, at.height]).toEqual([400, 560])
    await expect(host).toHaveCSS('background-color', await themeColour(dm, 'panel'))
    // Its buttons stand at the right end of the title bar.
    expect(right(at) - right(await box(host.getByRole('button', { name: 'Close', exact: true })))).toBeLessThan(16)

    // All of it in one read, with what the Details show in the Combat options instead, and nothing to click but its spells.
    const parts = ['Abilities and saves', 'Attacks', 'Actions', 'Reactions', 'Limited use', 'Skills', 'Class features', 'Feats', 'Spells']
    expect(await sheet.getByRole('region').evaluateAll((all) => all.map((r) => r.getAttribute('aria-label')))).toEqual(parts)
    await expect(sheet.locator('button:not(.cs-spell-columns .name), input, textarea, details')).toHaveCount(0)
    const part = (name: string) => sheet.getByRole('region', { name, exact: true })
    await expect(sheet.locator('.cs-stats')).toContainText('AC18')
    await expect(part('Abilities and saves').getByRole('row')).toHaveCount(7)
    await expect(part('Attacks')).toContainText('Mace+5 to hit')
    await expect(part('Actions').getByRole('listitem')).toHaveText(['Channel Divinity: Turn Undead', 'Channel Divinity: Radiance of the Dawn'])
    await expect(part('Reactions').getByRole('listitem')).toHaveText(['Warding Flare (impose disadvantage)'])
    await expect(part('Limited use')).toContainText('Channel DivinityCharges: 2 of 2 left · back after short rest')
    await expect(part('Skills').getByRole('listitem')).toHaveCount(18)
    await expect(part('Class features')).toContainText('Turn Undead or Radiance of the Dawn')
    await expect(part('Feats')).toContainText('War Caster')
    await expect(part('Spells').getByRole('list', { name: 'Spell slots left' }).getByRole('listitem')).toHaveText(['1st4 of 4', '2nd3 of 3', '3rd3 of 3'])
    expect(await part('Spells').locator('h5').allTextContents()).toEqual(['Cantrips', 'Always prepared', 'Race', 'Can prepare (4) · 0 ticked'])
    await expect(part('Spells').getByRole('listitem').filter({ hasText: 'Spirit Guardians' })).toBeVisible()

    // Looks: each part under its bar, across the sheet, one below the other; nothing cut off; only down does it scroll.
    let above = 0
    for (const name of parts) {
      const [b, bar] = [await box(part(name)), part(name).getByRole('heading', { level: 4 })]
      expect(b.y, name).toBeGreaterThanOrEqual(above)
      above = bottom(b)
      expect((await box(bar)).width, name).toBeGreaterThan((await box(sheet)).width - 2)
      await expect(bar).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
      await expect(bar).toHaveCSS('color', await themeColour(dm, 'heading'))
    }
    expect(await cutOff(sheet)).toEqual([])
    expect(await host.locator('.item-window-body').evaluate((e) => [e.scrollHeight > e.clientHeight, e.scrollWidth - e.clientWidth])).toEqual([true, 0])
    await shot(dm, 'sheet-window')

    // Those of the Details stay as the DM left them.
    await expect(sheetSectionBar(dm, 'Skills')).toHaveAttribute('aria-expanded', 'false')
    // Opened again, it is the same window.
    await button.click()
    await expect(windows(dm)).toHaveCount(1)
  }))

test('the window follows its PC: a Re-import and the spells the DM ticks show in it, and it closes once the PC or its sheet is gone', () =>
  withApp(async (app, dm) => {
    const [, bran] = await withSheets(app, dm, { pdf, size, names: ['Aria', 'Bran'] })
    await openSheet(dm).click()
    await row(dm, 'Aria').click()
    await openSheet(dm).click()
    // One a PC, side by side.
    await expect(windows(dm)).toHaveCount(2)
    const at = await box(sheetWindow(dm))
    expect(apart(at, await box(sheetWindow(dm, 'Aria')))).toBe(true)
    await row(dm, 'Bran').click()

    // What the DM ticks and spends in the Details.
    await expect(sheetIn(dm).getByRole('img', { name: 'prepared' })).toHaveCount(0)
    await openSheetSection(dm, 'Spells')
    await sheetSection(dm, 'Spells').locator('summary').click()
    await sheetSection(dm, 'Spells').getByRole('button', { name: 'Spirit Guardians prepared' }).click()
    const guardians = sheetIn(dm).getByRole('listitem').filter({ hasText: 'Spirit Guardians' })
    const mark = guardians.getByRole('img', { name: 'prepared' })
    await expect(mark).toBeVisible()
    await expect(mark).toHaveCSS('color', await themeColour(dm, 'gold'))
    expect(right(await box(mark))).toBeLessThanOrEqual((await box(guardians.locator('.name'))).x)
    await expect(sheetIn(dm).getByRole('heading', { name: 'Can prepare (4) · 1 ticked' })).toBeVisible()
    await dispatch(dm, { type: 'setChargesSpent', pcId: bran, of: { level: 1 }, spent: 3 })
    await expect(sheetIn(dm).getByRole('list', { name: 'Spell slots left' }).getByRole('listitem').first()).toHaveText('1st1 of 4')
    await shot(dm, 'two-sheet-windows')

    // The player levels up: the same window, where the DM left it.
    writeFileSync(pdf, await characterSheetPdf({ fields: { 'Class and Levels': 'Cleric (Light Domain) 7', 'Character Level': '7', AC: '20' } }))
    await selectedDetails(dm).getByRole('button', { name: 'Re-import' }).click()
    await leaveSpellsUndecided(dm)
    await expect(sheetIn(dm)).toContainText('Level 7 Tiefling')
    await expect(sheetIn(dm).locator('.cs-stats')).toContainText('AC20')
    await expect(sheetIn(dm, 'Aria')).toContainText('Level 6 Tiefling')
    expect(await box(sheetWindow(dm))).toEqual(at)
    await expect(mark).toBeVisible()

    // Another name for the PC is the window's too.
    await dispatch(dm, { type: 'renamePc', pcId: bran, name: 'Brannor' })
    await expect(sheetWindow(dm, 'Brannor')).toBeVisible()

    // Deleting the PC closes its window and no other. Undo brings the PC back, not the window.
    await selectedDetails(dm).getByRole('button', { name: 'Remove PC' }).click()
    await expect(windows(dm)).toHaveCount(1)
    await expect(sheetWindow(dm, 'Aria')).toBeVisible()
    await undoButton(dm).click()
    await expect(row(dm, 'Brannor')).toBeVisible()
    await expect(windows(dm)).toHaveCount(1)
  }))

test('a sheet window goes with the other Item windows, and the Vault and Search all do not list it', () =>
  withApp(async (app, dm) => {
    await withSheets(app, dm, { pdf, size })
    await openSheet(dm).click()
    const host = sheetWindow(dm)
    await expect(sheetIn(dm)).toBeVisible()
    await dm.evaluate(() => window.dndSplitter.library({ type: 'addCustomCondition', entry: { name: 'Branded' } }))
    // Not in the Vault's lists, nor in Search all.
    const vault = await openVault(dm, 'All')
    await expect(vault.getByRole('listitem').first()).toBeVisible()
    await expect(vault.getByText(/\bBran\b|Character Sheet/)).toHaveCount(0)
    await dm.keyboard.press('Control+Space')
    const all = dm.getByRole('dialog', { name: 'Search all', exact: true })
    await all.getByRole('combobox').pressSequentially('Bran')
    // Something else that starts with the PC's name is found, so the search has run.
    await expect(all.getByRole('option').filter({ hasText: 'Branded' })).toBeVisible()
    await expect(all.getByRole('option').filter({ has: dm.getByText(/\bBran\b|Character Sheet/) })).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await expect(all).toHaveCount(0)

    // The next item opens beside it. Esc on the Map deselects the PC, closes that item and then the Vault, and never the sheet.
    await vault.getByRole('button', { name: 'Open Goblin', exact: true }).click()
    await expect(windows(dm)).toHaveCount(2)
    expect(apart(await box(host), await box(sheetWindow(dm, 'Goblin')))).toBe(true)
    await dm.locator('body').evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    for (const left of [2, 1, 1]) {
      await dm.keyboard.press('Escape')
      await expect(windows(dm)).toHaveCount(left)
    }
    await expect(vaultWindow(dm)).toHaveCount(0)
    await expect(host).toBeVisible()
    // Inside it, Esc closes it, as its X does.
    await host.locator('.item-window-title').click()
    await dm.keyboard.press('Escape')
    await expect(windows(dm)).toHaveCount(0)
    await row(dm, 'Bran').click()
    await openSheet(dm).click()
    await host.getByRole('button', { name: 'Close' }).click()
    await expect(windows(dm)).toHaveCount(0)
    // Without the sheet there is nothing to show: Undo takes the import back, and its window goes.
    await openSheet(dm).click()
    await expect(host).toBeVisible()
    await undoButton(dm).click()
    await expect(openSheet(dm)).toHaveCount(0)
    await expect(windows(dm)).toHaveCount(0)
  }))

test('on a sheet imported before the app read action lines, the window says that a Re-import fills in the rest', () =>
  withApp(async (app, dm) => {
    await withSheets(app, dm, { pdf, size })
    const saved = join(folder, 'fight.dndsplit')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
    }, saved)
    await dm.evaluate(() => window.dndSplitter.saveProjectAs())
    const files = unzipSync(readFileSync(saved))
    const json = JSON.parse(strFromU8(files['project.json']))
    delete json.state.prep.pcs[0].sheet.data.actionLines
    const old = join(folder, 'old.dndsplit')
    writeFileSync(old, zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
    await pickFile(app, old)
    await dm.evaluate(() => window.dndSplitter.openProject())
    await row(dm, 'Bran').click()
    await openSheet(dm).click()

    const [host, sheet] = [sheetWindow(dm), sheetIn(dm)]
    const notice = sheet.getByRole('status')
    await expect(notice).toHaveText('Imported before the app read all that is in the Combat options. Re-import fills in the rest.')
    // Looks: where the action lines would be, between the parts around it, whole, in the Theme's colours.
    await notice.scrollIntoViewIfNeeded()
    const [at, before, after] = [await box(notice), await box(sheet.getByRole('region', { name: 'Attacks' })), await box(sheet.getByRole('region', { name: 'Limited use' }))]
    expect(at.y).toBeGreaterThanOrEqual(bottom(before))
    expect(bottom(at)).toBeLessThanOrEqual(after.y)
    expect(inside(at, await box(host))).toBe(true)
    expect(at.height).toBeGreaterThanOrEqual(24)
    expect(await cutOff(sheet)).toEqual([])
    await expect(notice).toHaveCSS('background-color', await themeColour(dm, 'notice-bg'))
    await expect(notice).toHaveCSS('color', await themeColour(dm, 'text'))
    await shot(dm, 'sheet-window-old')

    await pickFile(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Re-import' }).click()
    await leaveSpellsUndecided(dm)
    await expect(notice).toHaveCount(0)
    await expect(sheet.getByRole('region', { name: 'Reactions' })).toBeVisible()
  }))

/** 20 spells to prepare on each of three levels, some with the longest names a sheet prints, or longer. */
const NAMES = ['Aid', 'Prot. from Evil/Good (R)', 'Create or Destroy Water', 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerk']
const spellName = (level: number, i: number) => `${NAMES[i % NAMES.length]} ${level}.${i + 1}`
const MANY_SPELLS: SheetPdfOptions = {
  omit: [/^P\d+\.SS/],
  fields: {
    ...Object.fromEntries(
      [1, 2, 3].flatMap((level) =>
        Object.entries(
          spellRows(`P${5 + level}.${level === 1 ? 'SSfront' : 'SSmore'}`, [
            ...(level === 1 ? [['', 'setheader##cleric##0']] : []) as [string, string][],
            ['', `setdivider##${level}##0`],
            ['SPELL', 'setcaptions##pr'],
            ...Array.from({ length: 20 }, (_, i): [string, string, object] => [spellName(level, i), `${spellName(level, i).toLowerCase()}##checkbox##cleric`, { time: '1 a', range: '60 ft' }]),
          ]),
        ),
      ),
    ),
  },
}

test('a long spell list reads well at 440 px and wider: in columns by level, no name cut off or over another', () =>
  withApp(async (app, dm) => {
    await withSheets(app, dm, { pdf, size, options: MANY_SPELLS })
    await openSheet(dm).click()
    const [host, spells] = [sheetWindow(dm), sheetIn(dm).getByRole('region', { name: 'Spells' })]
    // To the left, for room to make it wider.
    const from = await box(host.locator('.item-window-title'))
    await dm.mouse.move(from.x + 5, from.y + 5)
    await dm.mouse.down()
    await dm.mouse.move(from.x + 5 - ((await box(host)).x - 320), from.y + 5, { steps: 4 })
    await dm.mouse.up()
    await expect.poll(async () => Math.round((await box(host)).x)).toBeLessThan(325)

    for (const [width, columns] of [[280, 1], [440, 2], [700, 3], [1000, 5]] as const) {
      await resizeTo(dm, host, width, 760)
      // What is measured next stands still: the drag scrolled nothing.
      expect(await host.locator('.item-window-body').evaluate((e) => e.scrollTop), `${width}`).toBe(0)
      expect(await cutOff(sheetIn(dm)), `${width}`).toEqual([])
      expect(await host.locator('.item-window-body').evaluate((e) => e.scrollWidth - e.clientWidth), `${width}`).toBe(0)
      let above = 0
      for (const level of ['1st', '2nd', '3rd']) {
        const group = spells.getByRole('group', { name: `${level} level spells` })
        const label = await box(group.getByText(level, { exact: true }))
        const boxes = await group.getByRole('listitem').evaluateAll((all) => all.map((li) => li.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }))
        expect(boxes).toHaveLength(20)
        // Its level stands above it, and below the last one.
        expect(label.y, `${width} ${level}`).toBeGreaterThanOrEqual(above)
        for (const [i, b] of boxes.entries()) {
          expect(b.y, `${width} ${level}`).toBeGreaterThanOrEqual(bottom(label) - 1)
          expect(b.height).toBeGreaterThanOrEqual(15)
          for (const other of boxes.slice(i + 1)) expect(apart(b, other), `${width} ${level}`).toBe(true)
        }
        expect(new Set(boxes.map((b) => Math.round(b.x))).size, `${width}`).toBeGreaterThanOrEqual(columns)
        // The names of a column start at one place, a long one that wraps too.
        const starts = await group.locator('.name').evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().x - e.closest('li')!.getBoundingClientRect().x)))
        expect(new Set(starts).size, `${width} ${level}`).toBe(1)
        above = Math.max(...boxes.map(bottom))
      }
      await shot(dm, `sheet-window-${width}-top`)
      await spells.evaluate((e) => e.scrollIntoView({ block: 'start' }))
      if (shots) await host.screenshot({ path: `${shots}/sheet-window-${width}-spells.png` })
      await host.locator('.item-window-body').evaluate((e) => e.scrollTo(0, 0))
    }
  }))
