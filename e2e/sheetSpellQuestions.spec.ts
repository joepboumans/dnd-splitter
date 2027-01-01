// What importing a PC's Character Sheet asks the DM about its spells (#488, ADR-0041): the new ones and those to fill in, then those that differ.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { SRD_SPELLS } from '../src/core/areaEffects'
import type { Spell } from '../src/core/library'
import { characterSheetPdf, type SheetPdfOptions } from '../src/main/characterSheetFixtures'
import { apart, bottom, box, cutOff, inside, right, themeColour, windowBox } from './boxes'
import { openVault, selectedDetails, vaultRow } from './dmPanels'
import { openNarrowCombatTracker, resizeDm, showTableViewWindow, startCombat, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'
import { pickFile, sheetOfSpells } from './sheets'

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/sheet-spells-${name}.png`, animations: 'disabled' })))
const SIZES = [[1280, 800], [1920, 1080]] as const

let folder: string
let pdf: string
test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-sheet-spells-'))
  pdf = join(folder, 'brannor.pdf')
})
test.afterEach(() => rmSync(folder, { recursive: true, force: true }))

const offers = (dm: Page) => dm.getByRole('dialog', { name: 'Add spells to the Library', exact: true })
const tick = (dialog: Locator, name: string) => dialog.getByRole('button', { name, exact: true })

const addSpells = (dm: Page, spells: readonly Omit<Spell, 'id'>[]) =>
  dm.evaluate(async (spells) => {
    for (const spell of spells) {
      const r = await window.dndSplitter.library({ type: 'createSpell', spell })
      if (!r.ok) throw new Error(r.error)
    }
  }, spells)
/** The Library's own Spells, by name. */
const inLibrary = (dm: Page): Promise<Record<string, Spell>> =>
  dm.evaluate(async () => {
    const r = await window.dndSplitter.loadLibrary()
    return r.ok ? Object.fromEntries(r.library.spells.map((spell) => [spell.name, spell])) : {}
  })

/** Makes the PC Brannor Vale from a sheet, as the DM does. */
async function pcFromSheet(app: ElectronApplication, dm: Page, options: SheetPdfOptions) {
  writeFileSync(pdf, await characterSheetPdf(options))
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  const tracker = await openNarrowCombatTracker(dm)
  await pickFile(app, pdf)
  await tracker.getByTitle('Add a PC to the Project; during Combat they join it').click()
  await tracker.getByRole('button', { name: 'PC from sheet…' }).click()
  await expect(selectedDetails(dm).getByRole('article', { name: 'Character Sheet of Brannor Vale' })).toBeVisible()
}

/** Imports the PC's sheet again and gives the names of the Spells asked about; none when nothing was asked in the half second after. */
const reimport = (dm: Page): Promise<string[]> =>
  dm.evaluate(async () => {
    const api = window.dndSplitter
    const pcId = await new Promise<string>((resolve) => {
      const stop = api.onDmModel((model) => (stop(), resolve(model.pcs[0].id)))
      api.ready()
    })
    // What main asks and its answer to the import come apart, in either order.
    let stop = () => {}
    const asked = new Promise<string[]>((resolve) => {
      stop = api.onSheetSpells((ask) => ask && resolve([...ask.offers.map(({ spell }) => spell.name), ...ask.clashes.map(({ library }) => library.name)]))
    })
    const r = await api.reimportCharacterSheet(pcId)
    if (!r.ok) throw new Error(r.error)
    const names = await Promise.race([asked, new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 500))])
    stop()
    return names
  })
/** What the DM answered about the PC's spells, as the Project remembers it: "ashfall: yes", or "glass step: keepBoth (range)" with what is the PC's own. */
const answers = (dm: Page): Promise<string[]> =>
  dm.evaluate(
    () =>
      new Promise((resolve) => {
        const stop = window.dndSplitter.onDmModel((model) => {
          stop()
          resolve((model.pcs[0]?.tracking?.spellAnswers ?? []).map(({ key, answer, own }) => `${key}: ${answer}${own ? ` (${own.join(', ')})` : ''}`).sort())
        })
        window.dndSplitter.ready()
      }),
  )

// Ashfall and Hollow Bell are new, Darkness is built in without these details, Ember Ward is the DM's own without them, and Moth Cloak says the same.
const ASHFALL = ['Ashfall', { time: '1 a', save: 'Dex', range: '150 ft', duration: 'Conc, 1 min', description: '20-ft rad 40-ft high; 3d6 Fire dmg; save halves' }] as [string, object]
const SPELLS = {
  1: [['Hollow Bell', { time: '1 bns', range: '60 ft', duration: '1 min', description: 'All within range hear a bell toll' }], ['Ember Ward', { time: '1 a', range: 'Self', duration: 'Conc, 1 min', description: 'Embers circle you' }], ['Moth Cloak', { time: '1 a', range: 'Touch' }]] as [string, object][],
  2: [['Darkness', { time: '1 a', range: '60 ft', duration: 'Conc, 10 min', description: '15-ft rad of darkness' }]] as [string, object][],
  3: [ASHFALL],
}
const MINE = [
  { name: 'Ember Ward', shape: 'sphere', size: 10, text: 'The DM’s own words.', source: 'Homebrew' },
  { name: 'Moth Cloak', level: 1, castingTime: '1 action', range: 'Touch' },
] as const

for (const [width, height] of SIZES)
  test(`a PC made from a sheet: one question lists its new Spells and those to fill in, and Add writes the ticked ones, at ${width}x${height} (#488)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      await addSpells(dm, MINE)
      await pcFromSheet(app, dm, sheetOfSpells(SPELLS))

      const dialog = offers(dm)
      await expect(dialog).toBeVisible()
      await expect(dialog).toContainText('Brannor Vale')
      const [fresh, filling] = [dialog.getByRole('region', { name: 'New Spells' }), dialog.getByRole('region', { name: 'Spells to fill in' })]
      const rowsOf = (part: Locator) => part.getByRole('listitem').evaluateAll((all) => all.map((row) => [row.querySelector('.name')!.textContent, row.querySelector('.about')!.textContent]))
      expect(await rowsOf(fresh)).toEqual([
        ['Ashfall', '3rd level · 1 action · 150 ft · Cylinder · 20 ft radius · fire'],
        ['Hollow Bell', '1st level · 1 bonus action · 60 ft'],
      ])
      expect(await rowsOf(filling)).toEqual([
        ['Darkness', 'Gets its level, casting time, range and text'],
        ['Ember Ward', 'Gets its level, casting time, range, duration and concentration'],
      ])
      const ticks = dialog.getByRole('listitem').getByRole('button')
      expect(await ticks.evaluateAll((all) => all.map((b) => b.getAttribute('aria-pressed')))).toEqual(['true', 'true', 'true', 'true'])
      await expect(dialog.getByText('4 of 4 ticked')).toBeVisible()
      // Nothing is written before the DM says so.
      expect(Object.keys(await inLibrary(dm)).sort()).toEqual(['Ember Ward', 'Moth Cloak'])

      // Looks: in the middle of the window, each part and row clear of the next, a tick before each name, and nothing cut off.
      const [at, win] = [await box(dialog), await windowBox(dm)]
      expect(inside(at, win)).toBe(true)
      expect(Math.abs(at.x + at.width / 2 - win.width / 2)).toBeLessThan(2)
      expect(await cutOff(dialog)).toEqual([])
      await expect(dialog).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      const rows = await Promise.all((await dialog.getByRole('listitem').all()).map(box))
      for (const [i, row] of rows.entries()) {
        expect(inside(row, at)).toBe(true)
        for (const other of rows.slice(i + 1)) expect(apart(row, other)).toBe(true)
      }
      expect(bottom(await box(fresh))).toBeLessThanOrEqual((await box(filling)).y)
      const [mark, name, about] = [await box(tick(dialog, 'Ashfall')), await box(dialog.locator('.name', { hasText: 'Ashfall' })), await box(dialog.locator('.about').first())]
      expect(mark.width).toBeGreaterThan(18)
      expect(name.x).toBeGreaterThanOrEqual(right(mark))
      expect(about.y).toBeGreaterThanOrEqual(bottom(name) - 1)
      await expect(tick(dialog, 'Ashfall')).toHaveCSS('background-color', await themeColour(dm, 'accent'))
      await expect(dialog.locator('.about').first()).toHaveCSS('color', await themeColour(dm, 'muted'))
      await shot(dm, `offers-${width}`)

      // A click on a name unticks it too. Only what is ticked goes in, with the Library's area, text and source left alone.
      await dialog.getByText('Hollow Bell', { exact: true }).click()
      await expect(tick(dialog, 'Hollow Bell')).toHaveAttribute('aria-pressed', 'false')
      await expect(dialog.getByText('3 of 4 ticked')).toBeVisible()
      await dialog.getByRole('button', { name: 'Add', exact: true }).click()
      await expect(dialog).toHaveCount(0)
      const library = await inLibrary(dm)
      expect(Object.keys(library).sort()).toEqual(['Ashfall', 'Darkness', 'Ember Ward', 'Moth Cloak'])
      expect(library.Ashfall).toMatchObject({ level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex', shape: 'cylinder', size: 20, damageType: 'fire', source: 'Character Sheet · Brannor Vale' })
      expect(library['Ember Ward']).toMatchObject({ shape: 'sphere', size: 10, text: 'The DM’s own words.', source: 'Homebrew', level: 1, range: 'Self', concentration: true })
      expect(library.Darkness).toMatchObject({ level: 2, castingTime: '1 action', shape: 'sphere', size: 15 })

      // The same sheet again asks nothing, also about the one left out.
      expect(await answers(dm)).toEqual(['ashfall: yes', 'darkness: yes', 'ember ward: yes', 'hollow bell: no'])
      expect(await reimport(dm)).toEqual([])
      await expect(dm.getByRole('dialog')).toHaveCount(0)
    }))

test('closing decides nothing, so the next import asks again; Add none remembers a no to each (#488)', () =>
  withApp(async (app, dm) => {
    await addSpells(dm, MINE)
    await pcFromSheet(app, dm, sheetOfSpells(SPELLS))
    const dialog = offers(dm)
    await expect(dialog).toContainText('Close this to decide later')
    await dm.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    expect(await answers(dm)).toEqual([])

    // All or none at once; a click outside asks first when that would lose what the DM unticked.
    await selectedDetails(dm).getByRole('button', { name: 'Re-import' }).click()
    await dialog.getByRole('button', { name: 'Untick all' }).click()
    await expect(dialog.getByText('0 of 4 ticked')).toBeVisible()
    await expect(dialog.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Tick all' }).click()
    await expect(dialog.getByText('4 of 4 ticked')).toBeVisible()
    await tick(dialog, 'Ashfall').click()
    await dm.mouse.click(10, 300)
    const question = dm.getByRole('alertdialog')
    await expect(question).toContainText('Close without adding these Spells?')
    await shot(dm, 'close-question')
    await question.getByRole('button', { name: 'Cancel' }).click()
    await expect(tick(dialog, 'Ashfall')).toHaveAttribute('aria-pressed', 'false')
    await dm.keyboard.press('Escape')
    await question.getByRole('button', { name: 'Close', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    expect(await answers(dm)).toEqual([])

    expect(await reimport(dm)).toEqual(['Ashfall', 'Darkness', 'Ember Ward', 'Hollow Bell'])
    await dialog.getByRole('button', { name: 'Add none' }).click()
    await expect(dialog).toHaveCount(0)
    expect(Object.keys(await inLibrary(dm)).sort()).toEqual(['Ember Ward', 'Moth Cloak'])
    expect(await answers(dm)).toEqual(['ashfall: no', 'darkness: no', 'ember ward: no', 'hollow bell: no'])
    expect(await reimport(dm)).toEqual([])
  }))

// Of these the sheet says something else than the Library.
const RIVALS = { 1: [['Glass Step', { time: '1 bns', range: '60 ft', description: 'Step through glass' }], ['Salt Mirror', { time: '1 a', range: 'Touch', duration: '8 hrs', description: 'A mirror of salt' }], ['Thorn Lantern', { time: '1 a', save: 'Wis', range: '90 ft', description: 'Thorns of light' }]] as [string, object][], 3: [ASHFALL] }
const THEIRS = [
  { name: 'Glass Step', level: 1, castingTime: '1 bonus action', range: '30 ft', text: 'You step into one pane of glass and out of another.' },
  { name: 'Salt Mirror', level: 1, castingTime: '1 action', range: 'Touch', duration: '1 hour' },
  { name: 'Thorn Lantern', level: 1, castingTime: '1 action', range: '120 ft', save: 'Dex', shape: 'sphere', size: 15, damageType: 'radiant', text: 'A lantern of thorns.', source: 'Homebrew' },
] as const
const resolver = (dm: Page) => dm.getByRole('dialog', { name: 'Resolve duplicates', exact: true })
const choice = (dialog: Locator, spell: string, name: string) => dialog.getByRole('group', { name: `What to do with ${spell}`, exact: true }).getByRole('button', { name, exact: true })

for (const [width, height] of SIZES)
  test(`then it asks about those that differ, both versions side by side, and writes all of it at once, at ${width}x${height} (#488)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      await addSpells(dm, THEIRS)
      await pcFromSheet(app, dm, sheetOfSpells(RIVALS))
      await expect(offers(dm)).toContainText('3 more differ from the Library’s: those come next.')
      await offers(dm).getByRole('button', { name: 'Add', exact: true }).click()
      const dialog = resolver(dm)
      await expect(dialog).toBeVisible()
      await expect(offers(dm)).toHaveCount(0)
      await expect(dialog).toBeFocused()
      // Nothing is written yet, also not what was ticked.
      expect(Object.keys(await inLibrary(dm)).sort()).toEqual(['Glass Step', 'Salt Mirror', 'Thorn Lantern'])
      await expect(dialog).toContainText('3 spells on the Character Sheet of Brannor Vale differ from the Library’s.')

      const rows = dialog.getByRole('listitem')
      expect(await rows.locator('.clash-note').allTextContents()).toEqual(['Differs in range', 'Differs in duration', 'Differs in range and save'])
      const [mine, theirs] = [rows.first().getByRole('region', { name: 'In the Library' }), rows.first().getByRole('region', { name: 'On Brannor Vale’s sheet' })]
      await expect(mine).toContainText('30 ft')
      await expect(mine).toContainText('You step into one pane of glass and out of another.')
      await expect(theirs).toContainText('60 ft')
      await expect(theirs).toContainText('Step through glass')
      await expect(choice(dialog, 'Glass Step', 'Keep both')).toHaveAttribute('aria-pressed', 'true')

      // Looks: in the window, the two versions beside each other, the note above and the choice below them, nothing cut off, and the buttons in sight.
      const [at, win] = [await box(dialog), await windowBox(dm)]
      expect(inside(at, win)).toBe(true)
      expect(await cutOff(dialog)).toEqual([])
      const [note, left, rightSide, pick] = [await box(rows.first().locator('.clash-note')), await box(mine), await box(theirs), await box(rows.first().getByRole('group'))]
      expect(right(left)).toBeLessThanOrEqual(rightSide.x)
      expect(Math.abs(left.y - rightSide.y)).toBeLessThan(1)
      expect(left.width).toBeGreaterThan(300)
      expect(bottom(note)).toBeLessThanOrEqual(left.y)
      expect(bottom(left)).toBeLessThanOrEqual(pick.y)
      const applyButton = dialog.getByRole('button', { name: 'Apply', exact: true })
      expect(inside(await box(applyButton), at)).toBe(true)
      await expect(rows.first().locator('.clash-note')).toHaveCSS('color', await themeColour(dm, 'muted'))
      await expect(choice(dialog, 'Glass Step', 'Keep both')).toHaveCSS('background-color', await themeColour(dm, 'accent'))
      await shot(dm, `resolver-${width}`)

      await choice(dialog, 'Salt Mirror', 'Skip').click()
      await choice(dialog, 'Thorn Lantern', 'Replace the Library’s').click()
      await applyButton.click()
      const question = dm.getByRole('alertdialog')
      await expect(question).toContainText('Replace 1 Library Spell? This can’t be undone.')
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(dialog).toBeVisible()
      expect(Object.keys(await inLibrary(dm))).toHaveLength(3)
      await applyButton.click()
      await question.getByRole('button', { name: 'Replace', exact: true }).click()
      await expect(dialog).toHaveCount(0)

      const library = await inLibrary(dm)
      expect(Object.keys(library).sort()).toEqual(['Ashfall', 'Glass Step', 'Salt Mirror', 'Thorn Lantern'])
      expect([library['Glass Step'].range, library['Salt Mirror'].duration]).toEqual(['30 ft', '1 hour'])
      expect(library['Thorn Lantern']).toMatchObject({ range: '90 ft', save: 'Wis', shape: 'sphere', size: 15, damageType: 'radiant', text: 'A lantern of thorns.', source: 'Homebrew' })
      expect(await answers(dm)).toEqual(['ashfall: yes', 'glass step: keepBoth (range)', 'salt mirror: skip', 'thorn lantern: replace'])
      expect(await reimport(dm)).toEqual([])
    }))

test('closing the resolver decides nothing about what differs, but what was ticked before is added (#488)', () =>
  withApp(async (app, dm) => {
    await addSpells(dm, THEIRS)
    // The Vault is open beside it: Esc is the question's, and the new Spell is in the list at once.
    await openVault(dm, 'Spells')
    await pcFromSheet(app, dm, sheetOfSpells(RIVALS))
    await offers(dm).getByRole('button', { name: 'Add', exact: true }).click()
    const dialog = resolver(dm)
    await expect(vaultRow(dm, 'Ashfall')).toHaveCount(0)
    await choice(dialog, 'Salt Mirror', 'Skip').click()
    await dm.keyboard.press('Escape')
    const question = dm.getByRole('alertdialog')
    await expect(question).toContainText('Close without deciding about these 3 spells?')
    await dm.keyboard.press('Escape')
    await expect(question).toHaveCount(0)
    await expect(choice(dialog, 'Salt Mirror', 'Skip')).toHaveAttribute('aria-pressed', 'true')
    await choice(dialog, 'Salt Mirror', 'Keep both').click()
    await dm.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await expect(vaultRow(dm, 'Ashfall')).toBeVisible()
    expect(Object.keys(await inLibrary(dm)).sort()).toEqual(['Ashfall', 'Glass Step', 'Salt Mirror', 'Thorn Lantern'])
    expect(await answers(dm)).toEqual(['ashfall: yes'])
    // Only those that differ are left to ask, at once in the resolver.
    await selectedDetails(dm).getByRole('button', { name: 'Re-import' }).click()
    await expect(dialog.getByRole('listitem')).toHaveCount(3)
  }))

test('a spell from two sources is a row for each, and a built-in one that is replaced keeps its area and texture (#488)', () =>
  withApp(async (app, dm) => {
    await addSpells(dm, THEIRS.slice(0, 1))
    await pcFromSheet(app, dm, sheetOfSpells({
      1: [['Glass Step', { time: '1 bns', range: '60 ft' }], ['Glass Step', { time: '1 bns', range: '90 ft' }, 'magic initiate']],
      2: [['Darkness', { time: '1 a', range: '60 ft', duration: 'Conc, 1 hr' }]],
    }))
    // Nothing to add, so this comes at once.
    const dialog = resolver(dm)
    await expect(dialog.locator('.clash-note')).toHaveText(['Differs in duration', 'Differs in range (cleric)', 'Differs in range (magic initiate)'])
    await expect(dialog.getByRole('listitem').first().getByRole('region', { name: 'Built in' })).toContainText('Up to 10 minutes')
    await expect(dialog.getByRole('listitem').first().getByRole('region', { name: 'On Brannor Vale’s sheet' })).toContainText('Sphere · 15 ft radius')
    expect(await cutOff(dialog)).toEqual([])
    await shot(dm, 'two-sources')
    await choice(dialog, 'Darkness', 'Replace the Library’s').click()
    await choice(dialog, 'Glass Step (magic initiate)', 'Replace the Library’s').click()
    await dialog.getByRole('button', { name: 'Apply', exact: true }).click()
    const question = dm.getByRole('alertdialog')
    await expect(question).toContainText('Replace 2 Library Spells? This can’t be undone.')
    await question.getByRole('button', { name: 'Replace', exact: true }).click()
    await expect(dialog).toHaveCount(0)
    const library = await inLibrary(dm)
    const builtIn = SRD_SPELLS.find(({ name }) => name === 'Darkness')!
    expect(builtIn.texture).toBeDefined()
    expect(library.Darkness).toMatchObject({ duration: 'Up to 1 hour', range: '60 ft', shape: 'sphere', size: 15, texture: builtIn.texture })
    expect(library['Glass Step'].range).toBe('90 ft')
    expect(await answers(dm)).toEqual(['darkness: replace', 'glass step: keepBoth (range)', 'glass step: replace'])
    expect(await reimport(dm)).toEqual([])
  }))

const many = <T>(count: number, one: (n: string) => T): T[] => Array.from({ length: count }, (_, i) => one(String(i + 1).padStart(2, '0')))
for (const [width, height] of SIZES)
  test(`60 new spells and 30 that differ stay two lists the DM can work through, at ${width}x${height} (#488)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      await addSpells(dm, many(30, (n) => ({ name: `Rival Verse ${n}`, level: 2, castingTime: '1 action', range: '30 ft', text: 'The Library’s own words about this verse, of some length. '.repeat(12).trim() })))
      await pcFromSheet(app, dm, sheetOfSpells({
        1: many(60, (n) => [`Invented Prayer ${n}`, { time: '1 a', save: 'Wis', range: '60 ft', duration: 'Conc, 10 min', description: '20-ft rad of quiet; 2d8 Radiant dmg' }]),
        2: many(30, (n) => [`Rival Verse ${n}`, { time: '1 a', range: '90 ft', description: 'A verse, as the sheet says it' }]),
      }))
      /** The list scrolls by itself between what is asked and the buttons, and its last row can be reached. */
      const expectScrolls = async (dialog: Locator, list: Locator, button: Locator) => {
        const [at, win] = [await box(dialog), await windowBox(dm)]
        expect(inside(at, win)).toBe(true)
        expect(await cutOff(dialog)).toEqual([])
        expect(await list.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeGreaterThan(200)
        expect((await box(list)).height).toBeGreaterThan(win.height * 0.55)
        expect(bottom(await box(list))).toBeLessThanOrEqual((await box(button)).y)
        expect(inside(await box(button), at)).toBe(true)
      }

      const first = offers(dm)
      await expect(first.getByRole('listitem')).toHaveCount(60)
      await expectScrolls(first, first.locator('.sheet-spell-list'), first.getByRole('button', { name: 'Add', exact: true }))
      await shot(dm, `offers-60-${width}`)
      await first.getByRole('button', { name: 'Untick all' }).click()
      await tick(first, 'Invented Prayer 60').click()
      expect(inside(await box(tick(first, 'Invented Prayer 60')), await box(first.locator('.sheet-spell-list')))).toBe(true)
      await first.getByRole('button', { name: 'Add', exact: true }).click()

      const second = resolver(dm)
      const rows = second.getByRole('listitem')
      await expect(rows).toHaveCount(30)
      await expectScrolls(second, second.getByRole('list'), second.getByRole('button', { name: 'Apply', exact: true }))
      // A long text scrolls by itself, so that one spell and most of the next are in sight.
      expect((await box(rows.first())).height).toBeLessThan((await box(second.getByRole('list'))).height * 0.6)
      await shot(dm, `resolver-30-${width}`)

      // For all of them at once, and then another for one: the rows are set, and Apply carries it out.
      const all = second.getByRole('group', { name: 'Set all to', exact: true })
      await expect(all.getByText('Set all to:', { exact: true })).toBeVisible()
      await expect(all.getByRole('button')).toHaveText(['Keep both', 'Skip'])
      const [keepAll, skipAll] = [all.getByRole('button', { name: 'Keep both' }), all.getByRole('button', { name: 'Skip' })]
      await expect(keepAll).toHaveAttribute('aria-pressed', 'true')
      const pressed = (name: string) => second.getByRole('listitem').getByRole('button', { name, exact: true, pressed: true })
      await skipAll.click()
      await expect(pressed('Skip')).toHaveCount(30)
      await expect(skipAll).toHaveAttribute('aria-pressed', 'true')
      await expect(keepAll).toHaveAttribute('aria-pressed', 'false')
      const [words, keep, skip, applyBox] = [await box(all.getByText('Set all to:')), await box(keepAll), await box(skipAll), await box(second.getByRole('button', { name: 'Apply', exact: true }))]
      expect(right(words)).toBeLessThanOrEqual(keep.x)
      expect(apart(keep, skip) && apart(skip, applyBox)).toBe(true)
      for (const each of [words, keep]) expect(Math.abs(each.y + each.height / 2 - applyBox.y - applyBox.height / 2)).toBeLessThan(2)
      await expect(all.getByText('Set all to:')).toHaveCSS('color', await themeColour(dm, 'muted'))
      await expect(skipAll).toHaveCSS('background-color', await themeColour(dm, 'accent'))
      await choice(second, 'Rival Verse 30', 'Keep both').click()
      await expect(skipAll).toHaveAttribute('aria-pressed', 'false')
      await shot(dm, `resolver-30-end-${width}`)
      await second.getByRole('button', { name: 'Apply', exact: true }).click()
      await expect(second).toHaveCount(0)
      expect(Object.keys(await inLibrary(dm))).toHaveLength(31)
      const said = await answers(dm)
      expect([said.filter((a) => a.endsWith(': no')).length, said.filter((a) => a.endsWith(': skip')).length]).toEqual([59, 29])
      expect(said).toContain('rival verse 30: keepBoth (range)')
      expect(said).toContain('invented prayer 60: yes')
    }))

for (const [width, height] of SIZES)
  test(`the window says how many new spells have no details on the sheet, and does not open for those alone, at ${width}x${height} (#488)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      await addSpells(dm, THEIRS.slice(0, 1))
      const bare: [string, object][] = [['Far Ember', {}], ['Old Verse', {}]]
      /** In words of its own above what is asked, muted and whole, with the names in its tooltip. */
      const expectSaid = async (dialog: Locator, words: string, below: Locator) => {
        const said = dialog.getByText(words, { exact: true })
        await expect(said).toBeVisible()
        await expect(said).toHaveAttribute('title', 'Far Ember, Old Verse')
        await expect(said).toHaveCSS('color', await themeColour(dm, 'muted'))
        expect(inside(await box(said), await box(dialog))).toBe(true)
        expect(bottom(await box(said))).toBeLessThanOrEqual((await box(below)).y)
        expect(await cutOff(dialog)).toEqual([])
      }
      await pcFromSheet(app, dm, sheetOfSpells({ 1: [...bare, SPELLS[1][0], RIVALS[1][0]] }))
      const words = '2 more spells have no details on the sheet, so there is nothing to add.'
      await expectSaid(offers(dm), words, offers(dm).getByRole('region', { name: 'New Spells' }))
      await shot(dm, `name-only-${width}`)
      await offers(dm).getByRole('button', { name: 'Add', exact: true }).click()
      // Said once, in the first of the two windows.
      await expect(resolver(dm)).toBeVisible()
      await expect(resolver(dm)).not.toContainText('no details')
      await dm.keyboard.press('Escape')
      await expect(resolver(dm)).toHaveCount(0)

      await selectedDetails(dm).getByRole('button', { name: 'Re-import' }).click()
      await expectSaid(resolver(dm), words, resolver(dm).getByRole('list'))
      await shot(dm, `name-only-resolver-${width}`)
      await resolver(dm).getByRole('button', { name: 'Apply', exact: true }).click()
      await expect(resolver(dm)).toHaveCount(0)
      expect(await reimport(dm)).toEqual([])
      await expect(dm.getByRole('dialog')).toHaveCount(0)
    }))

test('a PC from a sheet joins the fight with the cursor in its initiative box once the DM answered, and players see none of the question (#488, #271)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await addSpells(dm, THEIRS)
    // Players get a model only once there is a Map to Send.
    await dm.evaluate((png) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Arena' }), [...solidPng(700, 700, [60, 90, 60])])
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addPc', name: 'Orrin' }))
    await openNarrowCombatTracker(dm)
    await startCombat(dm)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await player.evaluate(() => {
      const heard: unknown[] = []
      Object.assign(window, { heard })
      window.dndSplitter.onSheetSpells((ask) => heard.push(ask))
    })
    await pcFromSheet(app, dm, sheetOfSpells(RIVALS))
    await expect(offers(dm)).toBeVisible()
    await shot(dm, 'in-combat')
    await offers(dm).getByRole('button', { name: 'Add', exact: true }).click()
    await resolver(dm).getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(resolver(dm)).toHaveCount(0)
    await expect(selectedDetails(dm).getByRole('spinbutton', { name: 'Initiative of Brannor Vale' })).toBeFocused()
    expect(await player.evaluate(() => (window as unknown as { heard: unknown[] }).heard)).toEqual([])
    await expect(player.getByRole('dialog')).toHaveCount(0)
  }))

test('two sheets imported one after the other are asked about one by one, and a question goes with its PC (#488)', () =>
  withApp(async (app, dm) => {
    await pcFromSheet(app, dm, sheetOfSpells({ 1: SPELLS[1].slice(0, 1), 3: [ASHFALL] }))
    await expect(offers(dm)).toContainText('of Brannor Vale?')
    // The next sheet comes while the first is still asked about: another PC, whose Hollow Bell the first may add.
    const second = join(folder, 'orrin.pdf')
    writeFileSync(second, await characterSheetPdf({ ...sheetOfSpells({ 1: [SPELLS[1][0], ['Salt Mirror', { time: '1 a', range: 'Touch' }]] }) }))
    await pickFile(app, second)
    const orrin = await dm.evaluate(async () => {
      const r = await window.dndSplitter.dispatch({ type: 'addPc', name: 'Orrin' })
      const pcId = r.ok ? r.result.createdId! : ''
      await window.dndSplitter.importCharacterSheet(pcId)
      return pcId
    })
    await expect(offers(dm)).toContainText('of Brannor Vale?')
    await tick(offers(dm), 'Ashfall').click()
    await offers(dm).getByRole('button', { name: 'Add', exact: true }).click()
    await expect(offers(dm)).toContainText('of Orrin?')
    await expect(offers(dm).getByRole('listitem').locator('.name')).toHaveText(['Salt Mirror'])
    await expect(tick(offers(dm), 'Salt Mirror')).toHaveAttribute('aria-pressed', 'true')

    await dm.evaluate((pcId) => window.dndSplitter.dispatch({ type: 'removePc', pcId }), orrin)
    await expect(offers(dm)).toHaveCount(0)
    expect(Object.keys(await inLibrary(dm))).toEqual(['Hollow Bell'])
  }))

test('a Library that can’t be written says so in the question, which stays open until it can or the DM closes it (#488)', () =>
  withApp(async (app, dm) => {
    await pcFromSheet(app, dm, sheetOfSpells({ 3: [ASHFALL] }))
    const at = await dm.evaluate(async () => {
      const r = await window.dndSplitter.loadLibrary()
      return r.ok ? r.library.folder : ''
    })
    const file = join(at, 'library.json')
    const before = readFileSync(file)
    writeFileSync(file, '{')
    await offers(dm).getByRole('button', { name: 'Add', exact: true }).click()
    const error = offers(dm).getByRole('alert')
    await expect(error).toBeVisible()
    await expect(error).toHaveCSS('color', await themeColour(dm, 'danger-text'))
    expect(bottom(await box(error))).toBeLessThanOrEqual((await box(offers(dm).getByRole('button', { name: 'Add', exact: true }))).y)
    expect(await cutOff(offers(dm))).toEqual([])
    await shot(dm, 'error')
    writeFileSync(file, before)
    await offers(dm).getByRole('button', { name: 'Add', exact: true }).click()
    await expect(offers(dm)).toHaveCount(0)
    expect(Object.keys(await inLibrary(dm))).toEqual(['Ashfall'])
  }))
