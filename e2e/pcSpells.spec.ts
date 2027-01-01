// A PC's version of a spell (#488, ADR-0041): the Library's Spell with what that PC's features changed, in its Combat options and
// its Character Sheet. The PCs, their sheets and the spells are invented.
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { DRUID_2024, WARLOCK_2014 } from '../src/main/characterSheetFixtures'
import { apart, bottom, box, cutOff, right, themeColour } from './boxes'
import { clearSelection, closeVault, editItem, itemWindow, openSheetSection, openVault, reloadLibrary, selectedDetails, selectedDetailsBox, setDetailsWidth, setItemWindowWidth, sheetSection, turnBox } from './dmPanels'
import { followSends, mapPoint, panClear, showTableViewWindow, startCombat, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'
import { trackerRow as row, withSheets } from './sheets'

const shots = process.env.E2E_SHOTS
const shot = async (page: Page, name: string) => void (shots && (await page.screenshot({ path: `${shots}/pc-spells-${name}.png`, animations: 'disabled' })))
const SIZES: [number, number][] = [[1280, 800], [1920, 1080]]

let folder: string
let pdf: string
test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-pc-spells-'))
  pdf = join(folder, 'sheet.pdf')
})
test.afterEach(() => rmSync(folder, { recursive: true, force: true }))

const LANCE_TEXT = `${'You hurl a lance of glowing cinders at a creature you can see, and its embers light the ground it flies over. '.repeat(8).trim()}\n\nAt Higher Levels. You hurl one more lance.`
const CINDER_LANCE = { name: 'Cinder Lance', level: 0, castingTime: '1 action', range: '120 ft', duration: 'Instantaneous', text: LANCE_TEXT, source: 'Homebrew' } as const
const ASHFALL = { name: 'Ashfall', level: 3, shape: 'cylinder', size: 20, castingTime: '1 action', range: '150 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true, text: 'Hot ash rains down.', source: 'Homebrew' } as const

/** Saves Spells in the Library, and has the DM View read it again. */
async function addSpells(dm: Page, spells: readonly unknown[]) {
  await dm.evaluate(async (spells) => {
    for (const spell of spells) {
      const r = await window.dndSplitter.library({ type: 'createSpell', spell: spell as never })
      if (!r.ok) throw new Error(r.error)
    }
  }, spells)
  await openVault(dm, 'Spells')
  await reloadLibrary(dm)
  await expect(dm.getByRole('button', { name: `Open ${(spells[0] as { name: string }).name}`, exact: true })).toBeVisible()
  await closeVault(dm)
}

const optionsIn = (host: Locator) => host.getByRole('region', { name: /^Combat options/ })
const part = (options: Locator, title: string) => options.getByRole('region', { name: title, exact: true })
const LEVEL = /^Cantrips$|level spells$/
/** The spells of a part, by level. */
const spellsOf = async (options: Locator, title: string) =>
  Promise.all((await part(options, title).getByRole('group', { name: LEVEL }).all()).map(async (level) => [await level.getAttribute('aria-label'), ...(await level.locator('button[aria-expanded]').allTextContents())]))
const nameOf = (host: Locator, name: string) => host.getByRole('button', { name, exact: true })
const detailsOf = (host: Locator, name: string) => host.getByRole('group', { name, exact: true })
const linesOf = (details: Locator) => details.locator('.sb-line').evaluateAll((all) => all.map((line) => [line.querySelector('dt')!.textContent, line.querySelector('dd')!.textContent]))

/** An open spell's details: whole inside `host`, in the Theme's colours, with no two parts over each other. */
async function expectTidyDetails(dm: Page, host: Locator, details: Locator) {
  expect(await cutOff(details)).toEqual([])
  const [h, d] = [await box(host), await box(details)]
  expect(d.x).toBeGreaterThanOrEqual(h.x)
  expect(right(d)).toBeLessThanOrEqual(right(h) + 0.5)
  await expect(details).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
  await expect(details).toHaveCSS('color', await themeColour(dm, 'text'))
  const parts = await Promise.all((await details.locator('strong, .sb-line, .sb-notes').all()).map(box))
  for (const [i, a] of parts.entries()) {
    expect(a.height).toBeGreaterThanOrEqual(12)
    expect(a.x >= d.x && right(a) <= right(d) && a.y >= d.y && bottom(a) <= bottom(d) + 0.5).toBe(true)
    for (const b of parts.slice(i + 1)) expect(apart(a, b)).toBe(true)
  }
  for (const reason of await details.locator('.co-why').all()) await expect(reason).toHaveCSS('color', await themeColour(dm, 'muted'))
}

for (const size of SIZES)
  test(`a PC’s Combat options show its spells as it casts them, and follow the Library at once, at ${size.join('x')} (#488)`, () =>
    withApp(async (app, dm) => {
      await withSheets(app, dm, { pdf, names: ['Maelis'], options: WARLOCK_2014, size })
      await addSpells(dm, [CINDER_LANCE, ASHFALL])
      const options = optionsIn(selectedDetails(dm))
      // In full, by the level and the casting time the PC has them at; the same spell from two sources is there twice when it differs.
      expect(await spellsOf(options, 'Actions')).toEqual([['Cantrips', 'Cinder Lance'], ['1st level spells', 'Moth Cloak', 'Moth Cloak'], ['3rd level spells', 'Ashfall', 'grandmother\'s curse']])
      expect(await spellsOf(options, 'Bonus actions')).toEqual([['3rd level spells', 'Hollow Bell', 'Ashfall']])

      const [button, details] = [nameOf(options, 'Cinder Lance'), detailsOf(options, 'Cinder Lance')]
      for (const width of [280, 360]) {
        await setDetailsWidth(dm, width)
        await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
        await button.click()
        // What a feature changed says so; the sheet names none for the range, and one for the summary.
        expect(await linesOf(details)).toEqual([['Casting time', '1 action'], ['Range', '300 ft · this PC'], ['Save', '–'], ['Duration', 'Instantaneous']])
        const notes = details.locator('.sb-notes')
        await expect(notes).toHaveText(['Spell attack for 2 lance(s), each 1d10+3 Fire dmg · Warlock: Searing Lance', LANCE_TEXT])
        await expectTidyDetails(dm, options, details)
        expect((await box(notes.nth(1))).y).toBeGreaterThan(bottom(await box(notes.nth(0))))
        // As long as it is, the name the DM clicked stays in view above it.
        const [shown, name, top] = [await box(selectedDetailsBox(dm)), await box(button), await box(details)]
        expect(name.y >= shown.y && top.y > name.y && top.y + 40 < bottom(shown)).toBe(true)
        await shot(dm, `options-${width}-${size[0]}`)
        await dm.keyboard.press('Escape')
        await expect(details).toHaveCount(0)
      }
      // The magic item's row goes by the PC's own, and the sheet says what changed it.
      await nameOf(part(options, 'Bonus actions'), 'Ashfall').click()
      expect(await linesOf(detailsOf(options, 'Ashfall'))).toEqual([['Casting time', '1 bonus action · Ember Wand'], ['Range', '150 ft'], ['Save', 'Dex'], ['Duration', 'Up to 1 minute · Concentration']])
      await shot(dm, `options-item-${size[0]}`)
      await nameOf(part(options, 'Bonus actions'), 'Ashfall').click()

      // An edit in the Library shows at once, but for what is the PC's own.
      const editor = await editItem(dm, 'Spells', 'Cinder Lance')
      for (const [label, value] of [['Casting time', '1 reaction, which you take when a creature hits you'], ['Range', '90 ft'], ['Save', 'Dex'], ['Text', 'A lance of cinders.']]) await editor.getByLabel(label, { exact: true }).fill(value)
      await editor.getByRole('button', { name: 'Save', exact: true }).click()
      await expect.poll(() => spellsOf(options, 'Reactions')).toEqual([['Cantrips', 'Cinder Lance']])
      await expect(nameOf(part(options, 'Actions'), 'Cinder Lance')).toHaveCount(0)
      await itemWindow(dm, 'Cinder Lance').getByRole('button', { name: 'Close' }).click()
      await closeVault(dm)

      // The Turn box has the same, on the PC's turn.
      await startCombat(dm)
      await clearSelection(dm).click()
      const inTurnBox = optionsIn(turnBox(dm))
      await nameOf(part(inTurnBox, 'Reactions'), 'Cinder Lance').click()
      const there = detailsOf(inTurnBox, 'Cinder Lance')
      expect(await linesOf(there)).toEqual([['Casting time', '1 reaction, which you take when a creature hits you'], ['Range', '300 ft · this PC'], ['Save', 'Dex'], ['Duration', 'Instantaneous']])
      await expect(there.locator('.sb-notes').nth(1)).toHaveText('A lance of cinders.')
      await expectTidyDetails(dm, inTurnBox, there)
      await shot(dm, `turn-box-${size[0]}`)
    }))

/** The names of a list of spells, and where they are. */
const boxesOf = (names: Locator) => names.evaluateAll((all) => all.map((e) => e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }))

test('a click on a spell in the Character Sheet opens it as the PC casts it; a tick under Can prepare is another click (#488)', () =>
  withApp(async (app, dm) => {
    await withSheets(app, dm, { pdf, names: ['Orrin'], options: DRUID_2024, size: [1280, 800] })
    await addSpells(dm, [CINDER_LANCE])
    const options = optionsIn(selectedDetails(dm))
    const spells = await openSheetSection(dm, 'Spells')
    const open = spells.locator('.co-spell-details')
    await expect(nameOf(spells, 'Cinder Lance')).toHaveAttribute('aria-expanded', 'false')
    await expect(open).toHaveCount(0)
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      await nameOf(spells, 'Cinder Lance').click()
      const details = detailsOf(spells, 'Cinder Lance')
      expect(await linesOf(details)).toEqual([['Casting time', '1 action'], ['Range', '300 ft · Druid: Far-Flung Cantrips'], ['Save', '–'], ['Duration', 'Instantaneous']])
      await expect(details.locator('.sb-notes')).toHaveText(['2 lance(s), each spell atk for 1d10 Fire dmg', LANCE_TEXT])
      await expectTidyDetails(dm, spells, details)
      expect((await box(details)).y).toBeGreaterThanOrEqual(bottom(await box(nameOf(spells, 'Cinder Lance'))))
      // Only to read: placing and concentrating are for the Combat options.
      await expect(details.getByRole('button')).toHaveCount(0)
      await shot(dm, `sheet-details-${width}`)
      // A second click closes it.
      await nameOf(spells, 'Cinder Lance').click()
      await expect(open).toHaveCount(0)
    }

    // Under Can prepare the name opens the spell and only the box ticks it.
    const list = spells.locator('details')
    await list.locator('summary').click()
    const [tick, name] = [nameOf(list, 'Thorn Parry prepared'), nameOf(list, 'Thorn Parry')]
    const [t, n] = [await box(tick), await box(name)]
    expect(right(t)).toBeLessThanOrEqual(n.x)
    expect(Math.abs(t.y + t.height / 2 - (n.y + n.height / 2))).toBeLessThan(3)
    await name.click()
    await expect(tick).toHaveAttribute('aria-pressed', 'false')
    expect(await linesOf(open)).toEqual([['Casting time', '1 reaction'], ['Range', '60 ft'], ['Save', 'Con'], ['Duration', '1 round']])
    await expect(name).toHaveCSS('background-color', await themeColour(dm, 'accent'))
    await expect(name).toHaveCSS('color', await themeColour(dm, 'accent-ink'))
    await expectTidyDetails(dm, list, open)
    await shot(dm, 'sheet-can-prepare')
    await expect(nameOf(options, 'Thorn Parry')).toHaveCount(0)
    await tick.click()
    await expect(tick).toHaveAttribute('aria-pressed', 'true')
    await expect(open).toHaveCount(1)
    expect(await spellsOf(options, 'Reactions')).toEqual([['1st level spells', 'Thorn Parry']])
    // One is open at a time. Esc closes it and nothing else; the next one closes the Details.
    await nameOf(list, 'Call Hedge Sprite (R)').click()
    await expect(open).toHaveCount(1)
    await expect(open).toHaveAccessibleName('Call Hedge Sprite')
    await dm.keyboard.press('Escape')
    await expect(open).toHaveCount(0)
    await expect(list).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(selectedDetails(dm)).toHaveCount(0)
    // Folded away, an open spell takes no Esc.
    await row(dm, 'Orrin').click()
    await nameOf(spells, 'Cinder Lance').click()
    await expect(open).toHaveCount(1)
    await sheetSection(dm, 'Spells').locator('h4 button').click()
    await expect(open).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await expect(selectedDetails(dm)).toHaveCount(0)
  }))

test('the Character Sheet’s window opens a spell under its name, with the other names still in their columns, and Esc closes it before the window (#488)', () =>
  withApp(async (app, dm) => {
    await withSheets(app, dm, { pdf, names: ['Maelis'], options: WARLOCK_2014, size: [1920, 1080] })
    await addSpells(dm, [CINDER_LANCE, ASHFALL])
    await selectedDetails(dm).getByRole('button', { name: 'Open sheet' }).click()
    const host = itemWindow(dm, 'Maelis')
    const sheet = host.getByRole('article')
    const spells = sheet.getByRole('region', { name: 'Spells', exact: true })
    const open = spells.locator('.co-spell-details')
    // Another Ashfall, of a wand, is in a group of its own.
    const third = spells.getByRole('group', { name: '3rd level spells' }).filter({ hasText: 'Hollow Bell' })
    const names = third.locator('button[aria-expanded]')
    await expect(names).toHaveText(['Ashfall', 'Veskarín’s Grasping Hollow (R)', 'Hollow Bell', 'grandmother\'s curse'])
    for (const [width, columns] of [[280, 1], [440, 2], [700, 3]] as const) {
      await setItemWindowWidth(dm, host, width)
      const closed = await boxesOf(names)
      expect(new Set(closed.map((b) => Math.round(b.x))).size, `${width}`).toBe(columns)
      expect(await cutOff(sheet), `${width}`).toEqual([])
      await nameOf(third, 'Ashfall').click()
      const details = detailsOf(spells, 'Ashfall')
      expect(await linesOf(details)).toEqual([['Casting time', '1 action'], ['Range', '150 ft'], ['Save', 'Dex'], ['Duration', 'Up to 1 minute · Concentration']])
      await expectTidyDetails(dm, spells, details)
      // As wide as the list, under the row of its name; the names beside it stay there, and the others keep their columns under it.
      const [d, list, opened] = [await box(details), await box(third.getByRole('list')), await boxesOf(names)]
      expect(Math.abs(d.width - list.width), `${width}`).toBeLessThan(1)
      for (const [i, b] of opened.entries()) {
        expect(Math.abs(b.x - closed[i].x), `${width}`).toBeLessThan(1)
        expect(apart(b, d), `${width}`).toBe(true)
        expect(b.y < d.y, `${width} ${i}`).toBe(i < columns)
      }
      expect(await cutOff(sheet), `${width}`).toEqual([])
      expect(await host.locator('.item-window-body').evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      await shot(dm, `sheet-window-${width}`)
      await nameOf(third, 'Ashfall').click()
      await expect(open).toHaveCount(0)
    }

    // Esc on the Map leaves it, as it does the window; inside the window it closes the spell, then the window.
    await nameOf(spells, 'Cinder Lance').click()
    await expect(open).toHaveAccessibleName('Cinder Lance')
    await row(dm, 'Maelis').click()
    await dm.locator('body').evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await dm.keyboard.press('Escape')
    await expect(selectedDetails(dm)).toHaveCount(0)
    await expect(open).toHaveCount(1)
    await host.locator('.item-window-title').click()
    await dm.keyboard.press('Escape')
    await expect(open).toHaveCount(0)
    await expect(host).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(host).toHaveCount(0)
  }))

test('placing a PC’s spell shows players its area and nothing of what the spell says (#488)', () =>
  withApp(async (app, dm) => {
    await dm.evaluate((png) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Arena' }), [...solidPng(700, 700, [60, 90, 60])])
    await withSheets(app, dm, { pdf, names: ['Maelis'], options: WARLOCK_2014, size: [1280, 800] })
    await addSpells(dm, [CINDER_LANCE, ASHFALL])
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const sent = await followSends(app, player)
    await startCombat(dm)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await sent()
    await panClear(dm, 455, 455)
    await row(dm, 'Maelis').click()
    const options = optionsIn(selectedDetails(dm))
    await nameOf(options, 'Cinder Lance').click()
    await options.getByRole('button', { name: 'Place Ashfall' }).first().click()
    const at = await mapPoint(dm, 455, 455)
    await dm.mouse.move(at.x, at.y, { steps: 2 })
    await dm.mouse.click(at.x, at.y)
    await expect.poll(() => player.evaluate(() => window.__playerModel?.effectMarkers.map((m) => [m.label, m.kind, m.sizeFt]))).toEqual([['Ashfall', 'sphere', 20]])
    // Maelis concentrates on it, for the minute her sheet and the Library give it.
    await expect(row(dm, 'Maelis').locator('.condition-chip.concentrating')).toHaveText(/^Concentrating: Ashfall \(10\)/)
    const seen = await player.evaluate(() => JSON.stringify(window.__playerModel))
    expect(seen).not.toMatch(/castingTime|range|150 ft|Hot ash|Cinder Lance|Searing|this PC|Homebrew|1d6/i)
  }))
