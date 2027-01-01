// A PC's Character Sheet (#277): importing a More Purple More Better PDF, reading it in the Details, Re-import.
import { mkdtempSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { StatBlock } from '../src/core/library'
import type { PcView } from '../src/core/types'
import { BARD, characterSheetPdf, FIGHTER_SORCERER, spellRows, WARLOCK, type SheetPdfOptions } from '../src/main/characterSheetFixtures'
import { themeColour } from './boxes'
import { clearSelection, closeVault, openSheetSection, openTurnSection, selectedDetails, selectedDetailsBox, setDetailsWidth, toolButton, toolOptions, detailsTab, openVault, vaultRow, vaultSearch } from './dmPanels'
import { mapPoint, openNarrowCombatTracker, panClear, resizeDm, showTableViewWindow, startCombat, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'
import { leaveSpellsUndecided } from './sheets'

const shots = process.env.E2E_SHOTS

let folder: string
let pdf: string
test.beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-sheet-'))
  pdf = join(folder, 'brannor.pdf')
  writeFileSync(pdf, await characterSheetPdf())
})
test.afterEach(() => rmSync(folder, { recursive: true, force: true }))

/** Answers main's file dialog with `path` (null: cancelled) and counts how often it is asked, with the last title. */
const answerDialog = (app: ElectronApplication, path: string | null) =>
  app.evaluate(({ dialog }, path) => {
    const asked = { times: 0, title: '' }
    Object.assign(globalThis, { asked })
    dialog.showOpenDialog = (async (_window: unknown, options: { title: string }) => {
      asked.times++
      asked.title = options.title
      return { canceled: path === null, filePaths: path === null ? [] : [path] }
    }) as unknown as typeof dialog.showOpenDialog
  }, path)
const asked = (app: ElectronApplication) => app.evaluate(() => (globalThis as unknown as { asked: { times: number; title: string } }).asked)

const box = async (l: Locator) => (await l.boundingBox())!
const sheetOf = (dm: Page) => selectedDetails(dm).getByRole('article', { name: 'Character Sheet of Bran' })
const optionsOf = (dm: Page) => selectedDetails(dm).getByRole('region', { name: 'Combat options of Bran' })
const turnBoxOf = (dm: Page) => dm.getByRole('region', { name: 'Turn box' })
const turnOptionsOf = (dm: Page) => turnBoxOf(dm).getByRole('region', { name: 'Combat options on Bran’s turn' })
const row = (dm: Page, name: string) => dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name, exact: true })

/** The Combat Tracker, once the DM View is up and takes its key. */
async function openTracker(dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  return openNarrowCombatTracker(dm)
}

/** The PC Bran, selected, in the narrowest tracker and Details. */
async function selectedBran(dm: Page) {
  await openTracker(dm)
  await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addPc', name: 'Bran' }))
  await row(dm, 'Bran').click()
  await expect(selectedDetails(dm)).toBeVisible()
}


/** Every piece of the sheet is inside the window's width, and no two rows of `items` overlap. */
async function expectTidy(host: Locator, items: Locator) {
  const width = await host.evaluate((e) => [e.scrollWidth, e.clientWidth])
  expect(width[0]).toBeLessThanOrEqual(width[1])
  const boxes = await Promise.all((await items.all()).map(box))
  expect(boxes.length).toBeGreaterThan(0)
  for (const [i, a] of boxes.entries()) {
    expect(a.height).toBeGreaterThanOrEqual(12)
    for (const b of boxes.slice(i + 1)) expect(a.x + a.width <= b.x + 1 || b.x + b.width <= a.x + 1 || a.y + a.height <= b.y + 1 || b.y + b.height <= a.y + 1).toBe(true)
  }
}

/** Each of `items` starts below the one before it. */
async function expectDownwards(items: Locator[]) {
  const boxes = await Promise.all(items.map(box))
  expect(boxes.length).toBeGreaterThan(1)
  for (const [i, below] of boxes.slice(1).entries()) expect(below.y).toBeGreaterThanOrEqual(boxes[i].y + boxes[i].height)
}

/** `item` is inside `host`, on every side. */
async function expectInside(host: Locator, item: Locator) {
  const [h, i] = [await box(host), await box(item)]
  expect(i.x).toBeGreaterThanOrEqual(h.x)
  expect(i.y).toBeGreaterThanOrEqual(h.y)
  expect(i.x + i.width).toBeLessThanOrEqual(h.x + h.width)
  expect(i.y + i.height).toBeLessThanOrEqual(h.y + h.height)
}

test('a sheet imported from a PC’s Details shows the whole Character Sheet there', () =>
  withApp(async (app, dm) => {
    await selectedBran(dm)
    await answerDialog(app, pdf)
    const importButton = selectedDetails(dm).getByRole('button', { name: 'Import sheet…' })
    // Without a sheet: one button with its icon, under the PC's own controls, in the Theme's colours.
    await expectInside(selectedDetails(dm), importButton)
    await expect(importButton).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
    await expect(importButton).toHaveCSS('color', await themeColour(dm, 'text'))
    await expectInside(importButton, importButton.locator('svg'))
    expect((await box(importButton.locator('svg'))).width).toBeGreaterThanOrEqual(12)
    const removePc = await box(selectedDetails(dm).getByRole('button', { name: 'Remove PC' }))
    expect((await box(importButton)).y).toBeGreaterThanOrEqual(removePc.y + removePc.height)
    if (shots) await dm.screenshot({ path: `${shots}/no-sheet-window.png` })
    if (shots) await selectedDetails(dm).screenshot({ path: `${shots}/no-sheet.png` })
    await importButton.click()
    await leaveSpellsUndecided(dm)
    const sheet = sheetOf(dm)
    await expect(sheet).toBeVisible()
    // The DM's own name for the PC stays.
    await expect(row(dm, 'Bran')).toBeVisible()

    // The stats at the top.
    await expect(sheet.getByRole('heading', { name: 'Brannor Vale' })).toBeVisible()
    await expect(sheet).toContainText('Cleric (Light Domain) 6')
    await expect(sheet).toContainText('Level 6 Tiefling')
    const stats = sheet.locator('.cs-stats > div')
    expect(await stats.evaluateAll((all) => all.map((s) => [s.querySelector('dt')!.textContent, s.querySelector('dd')!.textContent]))).toEqual([
      ['AC', '18'], ['HP max', '45'], ['Speed', '30 ft'], ['Initiative', '−1'], ['Proficiency', '+3'], ['Passive Perception', '17'],
    ])

    // Abilities with saves, and skills; proficiencies are marked. All but the saves and attacks are folded at first (sheetFolds.spec.ts).
    for (const name of ['Skills', 'Class features', 'Feats', 'Spells'] as const) await openSheetSection(dm, name)
    const abilities = sheet.getByRole('table', { name: 'Abilities and saves' })
    await expect(abilities.getByRole('row', { name: /^Wis/ })).toHaveText('Wis18+4●+7')
    await expect(abilities.getByRole('row', { name: /^Wis/ }).getByRole('img', { name: 'proficient' })).toBeVisible()
    await expect(abilities.getByRole('row', { name: /^Str/ }).getByRole('img')).toHaveCount(0)
    const skills = sheet.getByRole('list', { name: 'Skills' }).getByRole('listitem')
    await expect(skills).toHaveCount(18)
    await expect(skills.filter({ hasText: 'Insight' }).getByRole('img', { name: 'proficient' })).toBeVisible()
    await expect(skills.filter({ hasText: 'History' }).getByRole('img', { name: 'expertise' })).toBeVisible()
    await expect(skills.filter({ hasText: 'Stealth' }).getByRole('img')).toHaveCount(0)
    await expect(skills.filter({ hasText: 'Insight' })).toContainText('+7')

    // Attacks, features and feats; the limited uses and spell slots are in the Combat options above, not here.
    const attacks = sheet.getByRole('region', { name: 'Attacks' })
    await expect(attacks).toContainText('Mace+5 to hit · 1d6+2 Bludgeoning · Melee')
    await expect(attacks).toContainText('Sacred FlameDC 15 · 2d8 Radiant · 60 ft')
    await expect(sheet.getByRole('region', { name: 'Class features' })).toContainText('Turn Undead or Radiance of the Dawn')
    await expect(sheet.getByRole('region', { name: 'Feats' })).toContainText('War Caster')
    await expect(sheet.getByRole('table')).toHaveCount(1)
    await expect(sheet.getByRole('region', { name: 'Limited use' })).toHaveCount(0)

    // Spells: what the PC always has first, the class list folded away under it.
    const spells = sheet.getByRole('region', { name: 'Spells' })
    await expect(spells.getByRole('list', { name: 'Spell slots' })).toHaveCount(0)
    expect(await spells.locator('h5').allTextContents()).toEqual(['Cantrips', 'Always prepared', 'Race'])
    await expect(spells.getByRole('group', { name: 'Cantrips' }).first().getByRole('listitem')).toHaveText(['Guidance', 'Sacred Flame'])
    const folded = spells.locator('details')
    await expect(folded.locator('summary')).toHaveText('Can prepare (4) · 0 ticked')
    await expect(folded.getByText('Spirit Guardians')).toBeHidden()
    expect((await box(folded)).y).toBeGreaterThan((await box(spells.locator('h5').last())).y)
    await folded.locator('summary').click()
    await expect(folded.getByText('Spirit Guardians')).toBeVisible()
    await expect(folded).toContainText('Detect Magic (R)')
    await expect(sheet.getByRole('region', { name: 'Not read' })).toHaveCount(0)

    // Looks, in the narrowest Details: nothing sticks out or overlaps, in the Theme's colours.
    expect((await box(selectedDetails(dm))).width).toBeLessThanOrEqual(280)
    await expectTidy(sheet, stats)
    await expectTidy(sheet, skills)
    await expectTidy(sheet, sheet.getByRole('region'))
    // Above it the two import buttons, then the line that says where the sheet came from.
    const importer = selectedDetails(dm).locator('.pc-character-sheet')
    const [again, other, source] = [importer.getByRole('button', { name: 'Re-import' }), importer.getByRole('button', { name: 'Other PDF…' }), importer.locator('.sheet-source')]
    await expect(source).toHaveText(/^brannor\.pdf, imported .+ \(sheet version 13\.2\.3\+241220\)$/)
    await expectTidy(importer, again.or(other).or(source).or(sheet))
    for (const item of [again, other, source]) await expectInside(importer, item)
    for (const button of [again, other]) {
      await expect(button).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
      expect((await box(source)).y).toBeGreaterThanOrEqual((await box(button)).y + (await box(button)).height)
    }
    expect((await box(again.locator('svg'))).width).toBeGreaterThanOrEqual(12)
    await expect(source).toHaveCSS('color', await themeColour(dm, 'muted'))
    expect((await box(sheet)).y).toBeGreaterThanOrEqual((await box(source)).y + (await box(source)).height)
    // The sheet makes the window scroll down, which must not make it scroll sideways too.
    expect(await selectedDetailsBox(dm).evaluate((e) => [e.scrollHeight > e.clientHeight, e.scrollWidth - e.clientWidth])).toEqual([true, 0])
    await expect(sheet).toHaveCSS('color', await themeColour(dm, 'text'))
    await expect(sheet.getByRole('heading', { name: 'Brannor Vale' })).toHaveCSS('color', await themeColour(dm, 'heading'))
    await expect(skills.getByRole('img', { name: 'proficient' }).first()).toHaveCSS('color', await themeColour(dm, 'gold'))
    expect((await box(sheet)).y).toBeGreaterThan((await box(selectedDetails(dm).getByRole('button', { name: 'Re-import' }))).y)
    if (shots) {
      await sheet.screenshot({ path: `${shots}/character-sheet-narrow.png` })
      await setDetailsWidth(dm, 360)
      // The box, as the Details in it are narrower by its scrollbar.
      await expect.poll(async () => (await box(selectedDetailsBox(dm))).width).toBeGreaterThan(350)
      await sheet.screenshot({ path: `${shots}/character-sheet-wide.png` })
      await dm.screenshot({ path: `${shots}/character-sheet-window.png` })
    }

    // Nothing in it changes the PC but the ticks of the spells to prepare, and Undo takes it off again.
    await expect(sheet.locator('input, textarea')).toHaveCount(0)
    await expect(sheet.locator('button:not(.fold-bar, .cs-spell-columns .name)')).toHaveCount(4)
    await expect(sheet.locator('.fold-bar')).toHaveCount(6)
    await expect(folded.getByRole('button', { name: / prepared$/ })).toHaveCount(4)
    await dm.keyboard.press('Control+z')
    await expect(sheet).toHaveCount(0)
    await expect(selectedDetails(dm).getByRole('button', { name: 'Import sheet…' })).toBeVisible()
  }))

/** Each part of the Combat options with its rows' texts, in the order drawn. */
const partsOf = async (options: Locator) =>
  Promise.all((await options.getByRole('region').all()).map(async (part) => [await part.getAttribute('aria-label'), await part.getByRole('listitem').evaluateAll((all) => all.map((r) => [...r.children].map((c) => c.textContent).join(' | ')))]))

test('a PC’s Combat options come first in its Details: slots, Actions, Bonus actions, Reactions, Other features', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await selectedBran(dm)
    const options = optionsOf(dm)
    // Without a Character Sheet there is nothing of it.
    await expect(options).toHaveCount(0)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(options).toBeVisible()
    const slots = options.getByRole('list', { name: 'Spell slots' })
    await expect(slots.getByRole('listitem')).toHaveText(['1st', '2nd', '3rd'])
    expect(await options.getByRole('group').evaluateAll((all) => all.map((g) => g.getAttribute('aria-label')).filter((label) => label!.startsWith('Spent')))).toEqual([
      'Spent 1st level spell slots: 0 of 4', 'Spent 2nd level spell slots: 0 of 3', 'Spent 3rd level spell slots: 0 of 3',
      'Spent Charges of Channel Divinity: 0 of 2', 'Spent Charges of Channel Divinity: 0 of 2', 'Spent Charges of Hellish Rebuke: 0 of 1',
    ])
    // Every Channel Divinity action has the same Charges. No bonus actions, so no such part.
    expect(await partsOf(options)).toEqual([
      ['Actions', [
        'Mace | +5 to hit · 1d6+2 Bludgeoning · Melee',
        'Sacred Flame | DC 15 · 2d8 Radiant · 60 ft',
        'Channel Divinity: Turn Undead | back after short rest',
        'Channel Divinity: Radiance of the Dawn | back after short rest',
        // Then the spells, without those the PC only could prepare, such as Shield of Faith.
        'Guidance', 'Sacred Flame', 'Thaumaturgy', 'Burning Hands', 'Fireball',
      ]],
      ['Reactions', ['Warding Flare (impose disadvantage)', 'Hellish Rebuke | back after long rest']],
    ])
    await expect(options.getByRole('status')).toHaveCount(0)

    // Looks at the narrowest and the default width: at the window's top without scrolling, above the PC's own controls
    // and the sheet, nothing clipped or overlapping, in the Theme's colours.
    const rows = options.getByRole('listitem')
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      await expectTidy(options, rows)
      await expectTidy(options, slots.or(options.getByRole('region')))
      for (const item of await rows.all()) await expectInside(options, item)
      const [o, name, stats] = [await box(options), await box(selectedDetails(dm).getByRole('textbox', { name: 'PC name Bran' })), await box(sheetOf(dm).locator('.cs-stats'))]
      expect(o.y + o.height).toBeLessThanOrEqual(name.y)
      expect(o.y + o.height).toBeLessThanOrEqual(stats.y)
      await expectDownwards([slots, ...(await options.getByRole('region').all())])
      expect(await selectedDetailsBox(dm).evaluate((e) => [e.scrollTop, e.scrollWidth - e.clientWidth])).toEqual([0, 0])
      if (shots) await dm.screenshot({ path: `${shots}/combat-options-${width}.png` })
    }
    // At the default width all of it is in view, and an attack is one line.
    await expectInside(selectedDetailsBox(dm), options)
    expect((await box(options)).y + (await box(options)).height).toBeLessThanOrEqual(await dm.evaluate(() => window.innerHeight))
    expect((await box(rows.filter({ hasText: 'Mace' }))).height).toBeLessThan(30)
    await expect(options.getByRole('heading', { name: 'Actions', exact: true })).toHaveCSS('color', await themeColour(dm, 'heading'))
    await expect(rows.filter({ hasText: 'Mace' })).toHaveCSS('color', await themeColour(dm, 'text'))
    await expect(rows.filter({ hasText: 'Turn Undead' }).getByText('back after short rest')).toHaveCSS('color', await themeColour(dm, 'muted'))
    await expect(slots.getByRole('listitem').first()).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))

    // In Combat too, above the initiative and Conditions.
    await startCombat(dm)
    await expect(options).toBeVisible()
    const initiative = await box(selectedDetails(dm).getByRole('spinbutton', { name: 'Initiative of Bran' }))
    expect((await box(options)).y + (await box(options)).height).toBeLessThanOrEqual(initiative.y)
    if (shots) await dm.screenshot({ path: `${shots}/combat-options-in-combat.png` })
  }))

test('a limited-use feature sits with the action of its name or its source, else under Other features', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    writeFileSync(pdf, await characterSheetPdf({ ...FIGHTER_SORCERER, omit: [/^SpellSlots/] }))
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    const options = optionsOf(dm)
    await expect(options).toBeVisible()
    await expect(options.getByRole('list', { name: 'Spell slots' })).toHaveCount(0)
    expect(await partsOf(options)).toEqual([
      ['Actions', ['Mace | +5 to hit · 1d6+2 Bludgeoning · Melee', 'Sacred Flame | DC 15 · 2d8 Radiant · 60 ft', 'Grapple or shove (replaces one attack)', 'Guidance', 'Sacred Flame', 'Thaumaturgy', 'Burning Hands', 'Fireball']],
      ['Bonus actions', ['Second Wind (1d10+2) | back after short rest', 'Font of Magic | Sorcery Points:back after long rest']],
      ['Reactions', ['Hellish Rebuke']],
      ['Other features', ['Action Surge | back after short rest']],
    ])
    await expectDownwards(await options.getByRole('region').all())
    await expectTidy(options, options.getByRole('listitem'))
    if (shots) await dm.screenshot({ path: `${shots}/combat-options-fighter.png` })
  }))

/** A line of spells, not a count of Charges. */
const LEVEL = /^Cantrips$|level spells$/

/** The spell levels of a part of the Combat options, with their spells, in the order drawn. */
const spellsOf = async (part: Locator) =>
  Promise.all((await part.getByRole('group', { name: LEVEL }).all()).map(async (level) => [await level.getAttribute('aria-label'), ...(await level.locator('button[aria-expanded]').allTextContents())]))

test('a caster’s spells are small buttons by level under their casting time, and a click opens one', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    writeFileSync(pdf, await characterSheetPdf(BARD))
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    const options = optionsOf(dm)
    await expect(options).toBeVisible()
    const part = (name: string) => options.getByRole('region', { name, exact: true })
    expect(await spellsOf(part('Actions'))).toEqual([
      ['Cantrips', 'Dancing Lights', 'Mage Hand', 'Minor Illusion', 'Prestidigitation', 'Vicious Mockery'],
      ['1st level spells', 'Charm Person', 'Faerie Fire', 'Hideous Laughter', 'Thunderwave', 'Burning Hands'],
      ['2nd level spells', 'Enhance Ability', 'Hold Person', 'Invisibility', 'See Invisibility', 'Shatter', 'Spark Step', 'Suggestion'],
      ['3rd level spells', 'Dispel Magic', 'Fear', 'Hypnotic Pattern', 'Plant Growth'],
      ['4th level spells', 'Dimension Door', 'Freedom of Movement', 'Greater Invisibility', 'Polymorph'],
      ['5th level spells', 'Animate Objects', 'Mass Cure Wounds'],
    ])
    // One that is an action or a bonus action is under both.
    expect(await spellsOf(part('Bonus actions'))).toEqual([['1st level spells', 'Healing Word'], ['2nd level spells', 'Spark Step']])
    expect(await spellsOf(part('Reactions'))).toEqual([['1st level spells', 'Feather Fall'], ['3rd level spells', 'Counterspell']])
    // A feature sits with the spell of its name, unless that takes a minute and so is not here.
    await expect(options.getByRole('listitem').filter({ hasText: 'Burning Hands' })).toHaveText('Burning Handsback after long rest')
    await expect(part('Other features').getByRole('listitem')).toHaveText(['Mendingback after dawn'])
    // Silence is only in the sheet's memory, without a casting time.
    const missing = options.getByRole('status')
    await expect(missing).toHaveText('1 spell is missing here: neither the sheet nor the Library gives a casting time for it. See Spells in the Character Sheet.')
    // The whole list stays in the sheet below.
    const list = await openSheetSection(dm, 'Spells')
    for (const name of ['Mending', 'Identify (R)', 'Tiny Hut (R)', 'Planar Binding', 'Silence', 'Hold Person', 'Counterspell']) await expect(list).toContainText(name)

    // Looks at the narrowest and the default width: small, inside, apart, in the Theme's colours.
    const buttons = options.getByRole('group').locator('button[aria-expanded]')
    const holdPerson = part('Actions').getByRole('button', { name: 'Hold Person' })
    const details = options.getByRole('group', { name: 'Hold Person' })
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      expect(await selectedDetailsBox(dm).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      await expectTidy(options, options.getByRole('listitem'))
      await expectTidy(options, buttons)
      await expectTidy(options, options.getByRole('group', { name: LEVEL }).or(missing))
      for (const button of await buttons.all()) {
        await expectInside(options, button)
        expect((await box(button)).height).toBeLessThan(30)
        expect(await button.evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])).toEqual([0, 0])
      }
      for (const title of ['Actions', 'Bonus actions', 'Reactions']) await expectDownwards([part(title).getByRole('heading'), ...(await part(title).getByRole('group', { name: LEVEL }).all())])
      // Each level's name is beside its spells, not above them.
      const level = part('Actions').getByRole('group', { name: '2nd level spells' })
      const [name, first] = [await box(level.getByText('2nd', { exact: true })), await box(level.getByRole('button').first())]
      expect(name.x + name.width).toBeLessThanOrEqual(first.x)
      expect(Math.abs(name.y + name.height / 2 - (first.y + first.height / 2))).toBeLessThan(4)
      if (shots) await dm.screenshot({ path: `${shots}/spells-${width}.png` })

      // A click opens a spell right under its level, and pushes the next one down.
      await expect(holdPerson).toHaveAttribute('aria-expanded', 'false')
      await holdPerson.click()
      await expect(holdPerson).toHaveAttribute('aria-expanded', 'true')
      expect(await details.locator('dl > div').evaluateAll((all) => all.map((line) => [line.querySelector('dt')!.textContent, line.querySelector('dd')!.textContent]))).toEqual([
        ['Casting time', '1 action'], ['Range', '60 ft'], ['Save', 'Wis'], ['Duration', 'Up to 1 minute · Concentration'],
      ])
      await expect(details).toContainText('1 humanoid save or Paralyzed; +1 crea/SL')
      const [open, last, next] = [await box(details), await box(level.getByRole('button', { name: 'Suggestion' })), await box(part('Actions').getByRole('group', { name: '3rd level spells' }))]
      expect(open.y).toBeGreaterThanOrEqual(last.y + last.height)
      expect(open.y + open.height).toBeLessThanOrEqual(next.y)
      await expectInside(options, details)
      await expectTidy(details, details.locator('dl > div, p'))
      for (const line of await details.locator('dl > div, p').all()) await expectInside(details, line)
      await expect(details).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
      await expect(details).toHaveCSS('color', await themeColour(dm, 'text'))
      await expect(holdPerson).toHaveCSS('background-color', await themeColour(dm, 'accent'))
      await expect(holdPerson).toHaveCSS('color', await themeColour(dm, 'accent-ink'))
      if (shots) await dm.screenshot({ path: `${shots}/spell-open-${width}.png` })
      await holdPerson.click()
      await expect(details).toHaveCount(0)
    }
    await expect(holdPerson).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
    await expect(missing).toHaveCSS('color', await themeColour(dm, 'muted'))
    if (shots) {
      await missing.scrollIntoViewIfNeeded()
      await dm.screenshot({ path: `${shots}/spells-missing.png` })
    }

    // One is open at a time, also of a spell under two parts, and what has no save says nothing of one.
    await holdPerson.click()
    await part('Bonus actions').getByRole('button', { name: 'Spark Step' }).click()
    await expect(details).toHaveCount(0)
    await expect(part('Actions').getByRole('button', { name: 'Spark Step' })).toHaveAttribute('aria-expanded', 'false')
    const spark = options.getByRole('group', { name: 'Spark Step' })
    await expect(spark).toHaveCount(1)
    await expect(spark.locator('dl > div').filter({ hasText: 'Save' })).toHaveText('Save–')
    // Esc closes it and nothing else; the next one closes the Details.
    await dm.keyboard.press('Escape')
    await expect(spark).toHaveCount(0)
    await expect(options).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(selectedDetails(dm)).toHaveCount(0)
    // It does not come back open.
    await row(dm, 'Bran').click()
    await expect(options).toBeVisible()
    await expect(spark).toHaveCount(0)
  }))

test('a sheet imported before Combat options shows what it has and says a Re-import fills in the rest', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(sheetOf(dm)).toBeVisible()
    // A Project saved before the app read action lines: it has neither those nor where a feature came from.
    const saved = join(folder, 'fight.dndsplit')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
    }, saved)
    await dm.evaluate(() => window.dndSplitter.saveProjectAs())
    const files = unzipSync(readFileSync(saved))
    const json = JSON.parse(strFromU8(files['project.json']))
    const { data } = json.state.prep.pcs[0].sheet
    delete data.actionLines
    for (const feature of data.limitedFeatures) delete feature.sources
    const { known, canPrepare } = data.spells
    for (const spell of [...known, ...canPrepare]) for (const detail of ['key', 'time', 'range', 'save', 'duration', 'description']) delete spell[detail]
    const old = join(folder, 'old.dndsplit')
    writeFileSync(old, zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
    await answerDialog(app, old)
    await dm.evaluate(() => window.dndSplitter.openProject())
    await row(dm, 'Bran').click()

    const options = optionsOf(dm)
    const notice = options.getByRole('status')
    await expect(notice).toHaveText('Imported before the app read all that is in the Combat options. Re-import fills in the rest.')
    expect((await partsOf(options)).map(([title]) => title)).toEqual(['Actions', 'Other features'])
    await expect(options).toContainText('Channel Divinityback after short rest')
    await expect(notice).toHaveCSS('background-color', await themeColour(dm, 'notice-bg'))
    await expect(notice).toHaveCSS('color', await themeColour(dm, 'text'))
    await expectInside(options, notice)
    await expectDownwards([notice, ...(await options.getByRole('region').all())])
    await expectTidy(options, notice.or(options.getByRole('region')))
    if (shots) await dm.screenshot({ path: `${shots}/combat-options-old.png` })

    await selectedDetails(dm).getByRole('button', { name: 'Re-import' }).click()
    await leaveSpellsUndecided(dm)
    await expect(notice).toHaveCount(0)
    expect((await partsOf(options)).map(([title]) => title)).toEqual(['Actions', 'Reactions'])
    await expect(options.getByRole('button', { name: 'Fireball', exact: true })).toBeVisible()

    // One saved after the app read action lines (#435), but before it read a spell's details (#436).
    json.state.prep.pcs[0].sheet.data.actionLines = { actions: [], bonusActions: [], reactions: [] }
    const newer = join(folder, 'newer.dndsplit')
    writeFileSync(newer, zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
    await answerDialog(app, newer)
    await dm.evaluate(() => window.dndSplitter.openProject())
    await row(dm, 'Bran').click()
    await expect(notice).toBeVisible()
    await expect(options.locator('button[aria-expanded]')).toHaveCount(0)
  }))

test('the button next to Add PC makes a PC from a sheet, named after the character, and shows it', { tag: '@core' }, () =>
  withApp(async (app, dm) => {
    const tracker = await openTracker(dm)
    await tracker.getByTitle('Add a PC to the Project; during Combat they join it').click()
    const add = tracker.getByRole('button', { name: 'Add PC', exact: true })
    const fromSheet = tracker.getByRole('button', { name: 'PC from sheet…' })
    // Beside or right under Add PC, inside the menu, readable.
    const [menu, a, b] = [await box(tracker.locator('.tracker-menu-body').first()), await box(add), await box(fromSheet)]
    expect(b.x).toBeGreaterThanOrEqual(menu.x)
    expect(b.x + b.width).toBeLessThanOrEqual(menu.x + menu.width)
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height)
    expect(b.y - (a.y + a.height)).toBeLessThan(16)
    await expect(fromSheet).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
    if (shots) await dm.screenshot({ path: `${shots}/pc-from-sheet-menu.png` })

    // Cancelling the dialog adds nobody.
    await answerDialog(app, null)
    await fromSheet.click()
    await expect.poll(async () => (await asked(app)).times).toBe(1)
    await expect(tracker.getByRole('list', { name: 'Tokens and PCs' }).getByRole('listitem')).toHaveCount(0)

    await answerDialog(app, pdf)
    await fromSheet.click()
    await leaveSpellsUndecided(dm)
    await expect(row(dm, 'Brannor Vale')).toBeVisible()
    await expect(selectedDetails(dm).getByRole('article', { name: 'Character Sheet of Brannor Vale' })).toBeVisible()
  }))

test('a PC made from a sheet during Combat joins it, with the cursor in its initiative box', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addPc', name: 'Bran' }))
    await openNarrowCombatTracker(dm)
    await startCombat(dm)
    await answerDialog(app, pdf)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await tracker.getByTitle('Add a PC to the Project; during Combat they join it').click()
    await tracker.getByRole('button', { name: 'PC from sheet…' }).click()
    const joined = tracker.getByRole('list', { name: 'Turn order' }).getByRole('listitem', { name: 'Brannor Vale', exact: true })
    await expect(joined).toBeVisible()
    const initiative = selectedDetails(dm).getByRole('spinbutton', { name: 'Initiative of Brannor Vale' })
    // The question about its spells comes first; then the cursor is back (#488).
    await expect(dm.getByRole('dialog', { name: 'Add spells to the Library' })).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(initiative).toBeFocused()
    await expect(initiative).toHaveClass(/missing/)
    if (shots) await dm.screenshot({ path: `${shots}/pc-from-sheet-in-combat.png` })
    await dm.keyboard.type('12')
    await dm.keyboard.press('Enter')
    await expect(joined.getByTitle('Initiative', { exact: true })).toHaveText('12')
  }))

test('a sheet from a path the app does not follow says its changes cannot be checked, and Re-import asks for the file', () =>
  withApp(async (app, dm) => {
    await selectedBran(dm)
    // The same local file, written the way a path to another computer starts.
    const distant = process.platform === 'win32' ? `\\\\?\\${pdf}` : `/${pdf}`
    await answerDialog(app, distant)
    const detail = selectedDetails(dm)
    await detail.getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(sheetOf(dm)).toContainText('Level 6')
    const notice = detail.getByRole('status')
    await expect(notice).toHaveText('Changes to brannor.pdf can’t be checked: the app only looks at PDFs on this computer by itself. Re-import asks for the file.')
    await expect(notice).toHaveCSS('color', await themeColour(dm, 'muted'))
    const importer = detail.locator('.pc-character-sheet')
    await expectInside(importer, notice)
    await expectTidy(importer, importer.locator(':scope > .row button').or(importer.locator('.sheet-source')).or(sheetOf(dm)))
    if (shots) await detail.screenshot({ path: `${shots}/sheet-not-followed.png` })

    await answerDialog(app, pdf)
    await detail.getByRole('button', { name: 'Re-import' }).click()
    await leaveSpellsUndecided(dm)
    await expect(notice).toHaveCount(0)
    expect(await asked(app)).toEqual({ times: 1, title: 'Find the sheet of Bran (was brannor.pdf)' })
  }))

test('the Details say when the PDF changed since the import, and Re-import replaces the sheet', () =>
  withApp(async (app, dm) => {
    await selectedBran(dm)
    await answerDialog(app, pdf)
    const detail = selectedDetails(dm)
    await detail.getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(sheetOf(dm)).toContainText('Level 6')
    const notice = detail.getByRole('status')
    await expect(notice).toHaveCount(0)

    // The player levels up; the DM opens the Details again.
    writeFileSync(pdf, await characterSheetPdf({ fields: { 'Character Level': '7', 'Class and Levels': 'Cleric (Light Domain) 7' }, omit: [/^Feat /] }))
    const later = Date.now() / 1000 + 5
    utimesSync(pdf, later, later)
    await clearSelection(dm).click()
    await row(dm, 'Bran').click()
    await expect(notice).toHaveText('brannor.pdf changed since this import. Re-import to read it again.')
    await expect(notice).toHaveCSS('background-color', await themeColour(dm, 'notice-bg'))
    const again = detail.getByRole('button', { name: 'Re-import' })
    const [n, a, s] = [await box(notice), await box(again), await box(sheetOf(dm))]
    expect(n.y + n.height).toBeLessThanOrEqual(a.y)
    expect(a.y + a.height).toBeLessThanOrEqual(s.y)
    if (shots) await detail.screenshot({ path: `${shots}/sheet-changed.png` })

    // The same PDF, without asking for it again; what the new sheet leaves out is gone, and said to be unread.
    await answerDialog(app, null)
    await again.click()
    await leaveSpellsUndecided(dm)
    await expect(sheetOf(dm)).toContainText('Level 7')
    expect((await asked(app)).times).toBe(0)
    await expect(sheetOf(dm).getByRole('region', { name: 'Feats' })).toHaveCount(0)
    await expect(notice).toHaveCount(0)
    const unread = await openSheetSection(dm, 'Not read')
    await expect(unread).toContainText('Feat Name N')
    await expectTidy(sheetOf(dm), unread.getByRole('listitem'))
    if (shots) await unread.screenshot({ path: `${shots}/sheet-unread.png` })
  }))

test('a moved PDF is no error; Re-import then asks for it, and a failed import leaves the sheet alone', () =>
  withApp(async (app, dm) => {
    await selectedBran(dm)
    await answerDialog(app, pdf)
    const detail = selectedDetails(dm)
    await detail.getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(sheetOf(dm)).toContainText('Level 6')

    const moved = join(folder, 'brannor level 6.pdf')
    renameSync(pdf, moved)
    await clearSelection(dm).click()
    await row(dm, 'Bran').click()
    await expect(sheetOf(dm)).toContainText('Level 6')
    await expect(detail.getByRole('status')).toHaveCount(0)
    await expect(dm.getByRole('alert')).toHaveCount(0)

    // The DM picks the wrong file.
    const wrong = join(folder, 'shopping.pdf')
    writeFileSync(wrong, 'eggs')
    await answerDialog(app, wrong)
    await detail.getByRole('button', { name: 'Re-import' }).click()
    const alert = dm.getByRole('alert')
    await expect(alert).toHaveText('Could not import shopping.pdf. This file could not be read. It is not a PDF, or it is damaged or locked with a password.')
    await expect(alert).toHaveCSS('background-color', await themeColour(dm, 'toast-bg'))
    expect((await asked(app)).title).toBe('Find the sheet of Bran (was brannor.pdf)')
    if (shots) await dm.screenshot({ path: `${shots}/sheet-import-failed.png` })
    await expect(sheetOf(dm)).toContainText('Level 6')

    // Then the right one, which is remembered.
    await answerDialog(app, moved)
    await detail.getByRole('button', { name: 'Re-import' }).click()
    await leaveSpellsUndecided(dm)
    await expect(detail).toContainText('brannor level 6.pdf')
    // Another file for the same PC, while the old one is still there: a player's new copy.
    const newer = join(folder, 'brannor 7.pdf')
    writeFileSync(newer, await characterSheetPdf({ fields: { 'Character Level': '7' } }))
    await answerDialog(app, newer)
    await detail.getByRole('button', { name: 'Other PDF…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(sheetOf(dm)).toContainText('Level 7')
    await expect(detail).toContainText('brannor 7.pdf')
  }))

test('players see nothing of a sheet, and no window can name the PDF main reads', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    // Players get a model only once there is a Map to Send.
    await dm.evaluate((png) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Arena' }), [...solidPng(700, 700, [60, 90, 60])])
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(sheetOf(dm)).toBeVisible()

    // The Table View window's own model, as main sends it, with Bran on the Turn Order Strip.
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await player.evaluate(() => {
      const seen: string[] = []
      Object.assign(window, { seen })
      window.dndSplitter.onPlayerModel((model) => seen.push(JSON.stringify(model)))
      window.dndSplitter.ready()
    })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    await expect(player.getByRole('list', { name: 'Turn Order Strip' }).getByRole('listitem')).toHaveCount(1)
    await expect.poll(() => player.evaluate(() => (window as unknown as { seen: string[] }).seen.at(-1))).toContain('"Bran"')
    // It is Bran's turn, so the Turn box has the Combat options, for the DM only.
    await clearSelection(dm).click()
    await expect(turnOptionsOf(dm)).toContainText('Guidance')
    const seen = await player.evaluate(() => (window as unknown as { seen: string[] }).seen.join('\n'))
    expect(seen).not.toMatch(/sheet|\.pdf|Brannor|Tiefling|Cleric|Guidance/i)
    await expect(player.locator('body')).not.toContainText('Brannor')

    // A window that could set the stored path could have main read any file.
    const answer = await dm.evaluate(() => {
      const pc = { type: 'importCharacterSheet', pcId: null, sheet: { pdfPath: 'C:\\Windows\\x.pdf', data: { header: { name: 'Mallory' } } } }
      return window.dndSplitter.dispatch(pc as never)
    })
    expect(answer).toMatchObject({ ok: false })
    await expect(row(dm, 'Mallory')).toHaveCount(0)
  }))

/** Brannor with 60 spells to prepare, 20 of each level; the first of each is named below. */
const BIG_LIST: SheetPdfOptions = {
  omit: [/^P[67]\.SS/],
  fields: Object.fromEntries(
    [1, 2, 3].flatMap((level) => {
      const first: [string, string, string][] = [
        [['Prot. from Evil/Good', 'Aid', 'Spirit Guardians'][level - 1], '1 a', 'checkbox'],
        [['Healing Word', 'Prayer of Healing', 'Mass Healing Word'][level - 1], level === 2 ? '10 min' : '1 bns', 'checkbox'],
        ...(level === 3 ? [['Fireball', '1 a', 'markedbox'] as [string, string, string]] : []),
      ]
      const others = Array.from({ length: 18 }, (_, i): [string, string, string] => [`Invented Prayer ${level}-${i + 1}`, '1 a', 'checkbox'])
      const page = level === 1 ? 'P6.SSfront' : `P${level + 5}.SSmore`
      return Object.entries(
        spellRows(page, [
          ...(level === 1 ? [['', 'setheader##cleric##0'] as [string, string]] : []),
          ['', `setdivider##${level}##0`],
          ['SPELL', 'setcaptions##pr'],
          ...[...first, ...others].map(([name, time, box]): [string, string, { time: string; range: string }] => [name, `${name.toLowerCase()}##${box}##cleric`, { time, range: '60 ft' }]),
        ]),
      )
    }),
  ),
}

test('the DM ticks the spells a PC prepared under Can prepare, and those join its Combat options', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    writeFileSync(pdf, await characterSheetPdf(BIG_LIST))
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    const options = optionsOf(dm)
    const part = (name: string) => options.getByRole('region', { name, exact: true })
    const list = (await openSheetSection(dm, 'Spells')).locator('details')
    const summary = list.locator('summary')
    const tick = (name: string) => list.getByRole('button', { name: `${name} prepared`, exact: true })
    await expect(summary).toHaveText('Can prepare (60) · 0 ticked')
    await summary.click()
    expect(await list.getByRole('group').evaluateAll((all) => all.map((level) => [level.getAttribute('aria-label'), level.querySelectorAll('li').length]))).toEqual([
      ['1st level spells', 20], ['2nd level spells', 20], ['3rd level spells', 20],
    ])

    // Looks at the narrowest and the default width: a tick before each name, nothing clipped, overlapping or sticking out.
    const rows = list.getByRole('listitem')
    const aid = tick('Aid')
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      expect(await selectedDetailsBox(dm).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      await expectTidy(list, rows)
      const l = await box(list)
      // All rows in one go: a call for each of 60 takes long.
      const places = await rows.evaluateAll((all) => all.map((item) => [item, item.querySelector('button')!, item.querySelector('.name')!].map((e) => e.getBoundingClientRect().toJSON() as DOMRect)))
      expect(places).toHaveLength(60)
      for (const [item, button, name] of places) {
        expect(item.left).toBeGreaterThanOrEqual(l.x)
        expect(item.right).toBeLessThanOrEqual(l.x + l.width + 0.5)
        expect(button.left).toBeGreaterThanOrEqual(item.left)
        expect(button.right).toBeLessThanOrEqual(name.left)
        expect(name.right).toBeLessThanOrEqual(item.right + 0.5)
        expect(button.width).toBeGreaterThanOrEqual(16)
        expect(Math.abs(button.y + button.height / 2 - (name.y + name.height / 2))).toBeLessThan(4)
        // The name is on one line.
        expect(name.height).toBeLessThan(24)
      }
      expect((await box(aid.locator('svg'))).width).toBeGreaterThanOrEqual(12)
    }
    await expect(aid).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))

    // Ticks: at once under the casting time and level, with the list still open and the tick still under the mouse.
    await expect(aid).toHaveAttribute('aria-pressed', 'false')
    await aid.scrollIntoViewIfNeeded()
    const before = await box(aid)
    await aid.click()
    await expect(aid).toHaveAttribute('aria-pressed', 'true')
    expect(await spellsOf(part('Actions'))).toEqual([['Cantrips', 'Thaumaturgy'], ['2nd level spells', 'Aid'], ['3rd level spells', 'Fireball']])
    await expect(aid).toBeVisible()
    expect(Math.abs((await box(aid)).y - before.y)).toBeLessThan(2)
    await expect(aid).toHaveCSS('background-color', await themeColour(dm, 'accent'))
    await expect(aid).toHaveCSS('color', await themeColour(dm, 'accent-ink'))
    await expect(summary).toHaveText('Can prepare (60) · 1 ticked')
    await tick('Healing Word').click()
    await expect(part('Bonus actions').getByRole('button', { name: 'Healing Word' })).toHaveCount(1)
    if (shots) await dm.screenshot({ path: `${shots}/prepared-ticks-360.png` })

    // One that takes too long for a fight says so beside its name, ticked or not, and is nowhere above.
    const long = rows.filter({ hasText: 'Prayer of Healing' })
    await expect(long).toHaveText('Prayer of Healing10 minutes: not in the Combat options')
    await expect(list.getByText('not in the Combat options')).toHaveCount(1)
    await expect(long.locator('.muted')).toHaveCSS('color', await themeColour(dm, 'muted'))
    await tick('Prayer of Healing').click()
    await expect(summary).toHaveText('Can prepare (60) · 3 ticked')
    await expect(options.getByRole('button', { name: 'Prayer of Healing' })).toHaveCount(0)

    // An open spell stays the open one when a tick puts another before it.
    const fireball = part('Actions').getByRole('button', { name: 'Fireball', exact: true })
    await fireball.click()
    await tick('Prot. from Evil/Good').click()
    await tick('Spirit Guardians').click()
    expect(await spellsOf(part('Actions'))).toEqual([['Cantrips', 'Thaumaturgy'], ['1st level spells', 'Prot. from Evil/Good'], ['2nd level spells', 'Aid'], ['3rd level spells', 'Fireball', 'Spirit Guardians']])
    await expect(fireball).toHaveAttribute('aria-expanded', 'true')
    await expect(options.getByRole('group', { name: 'Fireball' })).toBeVisible()
    await fireball.click()

    // The Combat options stay tidy with them, at the narrowest width too.
    await setDetailsWidth(dm, 280)
    await expect(selectedDetailsBox(dm)).toHaveCSS('width', '280px')
    await expectTidy(options, options.getByRole('listitem'))
    if (shots) {
      await tick('Prayer of Healing').scrollIntoViewIfNeeded()
      await dm.screenshot({ path: `${shots}/prepared-ticks-280.png` })
      await selectedDetailsBox(dm).evaluate((e) => e.scrollTo(0, 0))
      await dm.screenshot({ path: `${shots}/prepared-options-280.png` })
    }

    // Unticked it is gone, its open details too, which stay closed when it is back; each is one Undo step.
    const shown = part('Actions').getByRole('button', { name: 'Aid' })
    await shown.click()
    await expect(shown).toHaveAttribute('aria-expanded', 'true')
    await aid.click()
    await expect(shown).toHaveCount(0)
    await dm.keyboard.press('Control+z')
    await expect(aid).toHaveAttribute('aria-pressed', 'true')
    await expect(shown).toHaveAttribute('aria-expanded', 'false')
    await dm.keyboard.press('Control+z')
    await expect(tick('Spirit Guardians')).toHaveAttribute('aria-pressed', 'false')
    await expect(tick('Prot. from Evil/Good')).toHaveAttribute('aria-pressed', 'true')

    // A Re-import keeps the ticks of what is still on the list.
    writeFileSync(pdf, await characterSheetPdf({ ...BIG_LIST, fields: { ...BIG_LIST.fields, 'P7.SSmore.spells.name.2': 'Augury', 'P7.SSmore.spells.remember.2': 'augury##checkbox##cleric' } }))
    await selectedDetails(dm).getByRole('button', { name: 'Re-import' }).click()
    await leaveSpellsUndecided(dm)
    await expect(tick('Augury')).toHaveAttribute('aria-pressed', 'false')
    await expect(aid).toHaveCount(0)
    await expect(summary).toHaveText('Can prepare (60) · 3 ticked')
    await expect(tick('Prot. from Evil/Good')).toHaveAttribute('aria-pressed', 'true')
  }))

test('a sheet imported before a spell had a key lists what the PC can prepare without ticks', () =>
  withApp(async (app, dm) => {
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(sheetOf(dm)).toBeVisible()
    const saved = join(folder, 'fight.dndsplit')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
    }, saved)
    await dm.evaluate(() => window.dndSplitter.saveProjectAs())
    const files = unzipSync(readFileSync(saved))
    const json = JSON.parse(strFromU8(files['project.json']))
    for (const spell of json.state.prep.pcs[0].sheet.data.spells.canPrepare) delete spell.key
    const old = join(folder, 'old.dndsplit')
    writeFileSync(old, zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
    await answerDialog(app, old)
    await dm.evaluate(() => window.dndSplitter.openProject())
    await row(dm, 'Bran').click()
    const list = (await openSheetSection(dm, 'Spells')).locator('details')
    await expect(list.locator('summary')).toHaveText('Can prepare (4)')
    await list.locator('summary').click()
    await expect(list.getByText('Shield of Faith')).toBeVisible()
    await expect(list.locator('[aria-pressed]')).toHaveCount(0)
    await expect(optionsOf(dm).getByRole('status')).toContainText('Re-import fills in the rest')
    await expectTidy(list, list.getByRole('listitem'))
  }))

/** A monster with actions of its own, legendary actions and a lair action. */
const wyrm = {
  id: 'wyrm', name: 'Wyrm', size: 'large', ac: 19, hp: 256, speed: '40 ft.', legendaryActionsPerRound: 3,
  actions: [{ name: 'Bite', text: 'Melee Weapon Attack: +14 to hit, reach 10 ft., one target. Hit: 19 (2d10 + 8) piercing damage.' }],
  legendaryActions: [{ name: 'Detect', text: 'The wyrm makes a Wisdom (Perception) check.' }, { name: 'Tail Attack', text: 'The wyrm makes a tail attack.' }],
  lairActions: [{ name: 'Magma Eruption', text: 'Magma erupts from a point on the ground.' }],
}

/** Bran with a sheet from `pdf`, Aria without one and a Wyrm in Combat at 1280×800, with no Details open. */
async function fightWithBran(app: ElectronApplication, dm: Page) {
  await resizeDm(app, dm, 1280, 800)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await dm.evaluate(
    async ({ png, wyrm }) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addToken', statBlock: wyrm as StatBlock, at: { x: 385, y: 455 } })
      await api.dispatch({ type: 'addPc', name: 'Aria' })
    },
    { png: [...solidPng(700, 700, [60, 90, 60])], wyrm },
  )
  await selectedBran(dm)
  await answerDialog(app, pdf)
  await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
  await leaveSpellsUndecided(dm)
  await expect(sheetOf(dm)).toBeVisible()
  await clearSelection(dm).click()
  await expect(selectedDetails(dm)).toHaveCount(0)
  await startCombat(dm)
}

/** Presses Next or Previous turn until `name` has the turn. */
async function turnTo(dm: Page, name: string, button: 'Next turn' | 'Previous turn' = 'Next turn') {
  const who = turnBoxOf(dm).getByRole('region', { name: 'Whose turn' })
  await expect(who).toBeVisible()
  for (let i = 0; i < 8; i++) {
    const before = (await who.textContent())!
    if (before.includes(name)) return
    await dm.getByRole('button', { name: button }).click()
    await expect(who).not.toHaveText(before)
  }
  await expect(who).toContainText(name)
}

test('on a PC’s turn the Turn box shows its Combat options, with Legendary and Lair below, and nothing of them on another’s', () =>
  withApp(async (app, dm) => {
    await fightWithBran(app, dm)
    const turnBox = turnBoxOf(dm)
    const options = turnOptionsOf(dm)
    const [legendary, lair] = ['Legendary', 'Lair'].map((name) => turnBox.getByRole('region', { name, exact: true }))
    await turnTo(dm, 'Bran')
    // Without a click, and without the Details.
    await expect(options).toBeVisible()
    await expect(selectedDetails(dm)).toHaveCount(0)
    const inTurnBox = await partsOf(options)
    expect(inTurnBox.map(([title]) => title)).toEqual(['Actions', 'Reactions'])
    await expect(options.getByRole('group', { name: /level spell slots/ })).toHaveCount(3)
    await expect(options).toContainText('Mace+5 to hit · 1d6+2 Bludgeoning · Melee')

    // Looks: one accent card with the Who, then Legendary and Lair after a divider; nothing clipped or overlapping.
    const who = turnBox.getByRole('region', { name: 'Whose turn' })
    const background = (l: Locator) => l.evaluate((e) => getComputedStyle(e).backgroundColor)
    await expect(who).toHaveCSS('border-bottom-style', 'none')
    await expect(options).toHaveCSS('border-top-style', 'none')
    const card = turnBox.locator('.turn-options')
    await expect(card).toHaveCSS('border-left-color', await themeColour(dm, 'accent'))
    expect(await background(card)).toBe(await background(who))
    await expect(options.getByRole('heading', { name: 'Actions', exact: true })).toHaveCSS('color', await themeColour(dm, 'accent'))
    await expect(options.getByText('Mace')).toHaveCSS('color', await themeColour(dm, 'text'))
    await expect(legendary).toHaveCSS('border-top-style', 'solid')
    await expectDownwards([who, card, legendary, lair])
    await expectTidy(options, options.getByRole('listitem'))
    for (const item of await options.getByRole('listitem').all()) await expectInside(options, item)
    if (shots) await dm.screenshot({ path: `${shots}/turn-box-cleric.png` })

    // A Charge spent here is spent in the Details too, which take its place, and the other way round.
    const slots = (host: Locator) => host.getByRole('group', { name: /^Spent 1st level spell slots/ })
    await slots(options).getByRole('button', { name: 'Charge 2', exact: true }).click()
    await expect(slots(options)).toHaveAccessibleName('Spent 1st level spell slots: 2 of 4')
    await row(dm, 'Bran').click()
    await expect(slots(optionsOf(dm))).toHaveAccessibleName('Spent 1st level spell slots: 2 of 4')
    await expect(options).toHaveCount(0)
    await slots(optionsOf(dm)).getByRole('button', { name: 'Charge 2', exact: true }).click()
    await expect(slots(optionsOf(dm))).toHaveAccessibleName('Spent 1st level spell slots: 1 of 4')

    // The Details have the same.
    expect(await partsOf(optionsOf(dm))).toEqual(inTurnBox)
    await clearSelection(dm).click()
    await expect(slots(options)).toHaveAccessibleName('Spent 1st level spell slots: 1 of 4')

    // A PC without a Character Sheet, a monster and the Lair look as they did.
    for (const [name, sections] of [['Aria', ['Legendary', 'Lair']], ['Wyrm 1', ['Actions', 'Legendary', 'Lair']], ['Lair', ['Legendary', 'Lair']]] as const) {
      await turnTo(dm, name)
      await expect(card).toHaveCount(0)
      expect(await turnBox.locator('.turn-lines').getByRole('region').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label')))).toEqual(sections)
      await expect(who).toHaveCSS('border-bottom-style', name === 'Wyrm 1' ? 'none' : 'solid')
      if (shots) await dm.screenshot({ path: `${shots}/turn-box-${name}.png` })
    }

    // Previous turn shows them too.
    await turnTo(dm, 'Bran', 'Previous turn')
    await expect(options).toBeVisible()
    await expect(selectedDetails(dm)).toHaveCount(0)
  }))

test('a caster’s spells fit the Turn box, which scrolls inside, and one opened there does not stay open in the Details', () =>
  withApp(async (app, dm) => {
    writeFileSync(pdf, await characterSheetPdf({ ...BARD, fields: { ...BARD.fields, 'Limited Feature Max Usages 2': '30' } }))
    await fightWithBran(app, dm)
    const turnBox = turnBoxOf(dm)
    const options = turnOptionsOf(dm)
    const lines = turnBox.locator('.turn-lines')
    await turnTo(dm, 'Bran')
    await expect(options).toBeVisible()
    const buttons = options.locator('button[aria-expanded]')
    expect(await buttons.count()).toBeGreaterThan(20)

    // Longer than the Combat column leaves room for: it stops above the window's foot and scrolls inside, down and never sideways.
    const [turn, map] = [await box(turnBox), await box(dm.locator('.map-host'))]
    expect(turn.width).toBeCloseTo(280, 0)
    expect(turn.y).toBeGreaterThanOrEqual(map.y)
    expect(turn.y + turn.height).toBeLessThan(map.y + map.height)
    expect(await lines.evaluate((e) => [e.scrollHeight > e.clientHeight, e.scrollWidth - e.clientWidth])).toEqual([true, 0])
    await expectTidy(options, options.getByRole('listitem'))
    await expectTidy(options, buttons)
    for (const button of await buttons.all()) {
      await expectInside(options, button)
      expect((await box(button)).height).toBeLessThan(30)
      expect(await button.evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])).toEqual([0, 0])
    }
    for (const pip of await options.locator('.pip').all()) await expectInside(options, pip)
    // More than 6 Charges, the widest thing here: −, the box and + on one line, inside, and wide enough for the number.
    const count = options.getByRole('group', { name: /^Charges of Burning Hands .* left/ })
    const [minus, number, plus] = [count.getByRole('button', { name: 'Spend a Charge' }), count.getByRole('textbox'), count.getByRole('button', { name: 'Restore a Charge' })]
    await expectTidy(count, minus.or(number).or(plus))
    for (const part of [minus, number, plus]) await expectInside(options, part)
    expect(Math.abs((await box(minus)).y - (await box(plus)).y)).toBeLessThan(2)
    expect(await number.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
    await minus.click()
    await expect(number).toHaveValue('29')
    if (shots) await dm.screenshot({ path: `${shots}/turn-box-caster.png` })
    const [legendary, lair] = ['Legendary', 'Lair'].map((name) => turnBox.getByRole('region', { name, exact: true }))
    await expectDownwards([options, legendary, lair])
    await lines.evaluate((e) => e.scrollTo(0, e.scrollHeight))
    await expectInside(lines, lair)
    if (shots) await dm.screenshot({ path: `${shots}/turn-box-caster-end.png` })

    // A spell at the lower edge opens in view, under its level.
    const spell = (host: Locator, name: string) => host.getByRole('region', { name: 'Actions', exact: true }).getByRole('button', { name, exact: true })
    const detailsOf = (host: Locator, name: string) => host.getByRole('group', { name })
    const fear = spell(options, 'Fear')
    await fear.evaluate((e) => e.scrollIntoView({ block: 'end' }))
    await fear.click()
    await expect(fear).toHaveAttribute('aria-expanded', 'true')
    // Scrolled to a whole pixel, so it may stick out by a part of one.
    const [shown, opened] = [await box(lines), await box(detailsOf(options, 'Fear'))]
    expect(opened.y).toBeGreaterThanOrEqual(shown.y)
    expect(opened.y + opened.height).toBeLessThanOrEqual(shown.y + shown.height + 0.5)
    await expectInside(lines, fear)
    await expectTidy(options, detailsOf(options, 'Fear').locator('dl > div, p'))
    await expect(detailsOf(options, 'Fear')).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
    if (shots) await dm.screenshot({ path: `${shots}/turn-box-spell-open.png` })

    // The Details take the Turn box's place, with nothing open yet.
    await row(dm, 'Bran').click()
    const inDetail = optionsOf(dm)
    await expect(inDetail).toBeVisible()
    await expect(dm.getByRole('region', { name: 'Combat options of Bran' })).toHaveCount(1)
    await expect(detailsOf(inDetail, 'Fear')).toHaveCount(0)
    await spell(inDetail, 'Hold Person').click()
    await expect(detailsOf(inDetail, 'Hold Person')).toBeVisible()
    await expect(options).toHaveCount(0)
    if (shots) await dm.screenshot({ path: `${shots}/spell-in-details.png` })

    // One Esc closes the spell, the next the Details, and the Turn box is back with nothing open.
    const open = dm.locator('.co-spell-details')
    await expect(open).toHaveCount(1)
    await dm.keyboard.press('Escape')
    await expect(open).toHaveCount(0)
    await expect(inDetail).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(selectedDetails(dm)).toHaveCount(0)
    await expect(options).toBeVisible()
    await expect(open).toHaveCount(0)

    // A Legendary line's full text does not stay behind when a spell opens and moves that line.
    // Scrolled there first: a scroll that ends after the click closes the full text.
    await openTurnSection(dm, 'Legendary')
    await lines.evaluate((e) => new Promise((done) => {
      e.scrollTo(0, e.scrollHeight)
      requestAnimationFrame(() => requestAnimationFrame(done))
    }))
    await legendary.getByRole('button', { name: /^Detect/ }).click()
    const fullText = dm.getByRole('dialog', { name: 'Detect' })
    await expect(fullText).toBeVisible()
    // Clicked without Playwright's own scroll, which would close the full text too.
    await options.getByRole('button', { name: 'Counterspell' }).evaluate((e: HTMLElement) => e.click())
    await expect(detailsOf(options, 'Counterspell')).toBeVisible()
    await expect(fullText).toHaveCount(0)

    // A turn change closes the spell, also once the turn is back.
    await dm.getByRole('button', { name: 'Next turn' }).click()
    await expect(options).toHaveCount(0)
    await dm.getByRole('button', { name: 'Previous turn' }).click()
    await expect(options).toBeVisible()
    await expect(open).toHaveCount(0)
  }))

/** The pips of one count of Charges, each true when spent. */
const pipsOf = (count: Locator) => count.getByRole('button').evaluateAll((all) => all.map((p) => p.getAttribute('aria-pressed') === 'true'))

test('the DM spends and restores spell slots and features in the Combat options, as pips or as a number (#438)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    const options = optionsOf(dm)

    // Slots: a click spends up to that pip, a click on the last spent one gives it back, and each is one Undo step.
    const first = options.getByRole('group', { name: /^Spent 1st level spell slots/ })
    await expect(first).toHaveAccessibleName('Spent 1st level spell slots: 0 of 4')
    const pip = (count: Locator, n: number) => count.getByRole('button', { name: `Charge ${n}`, exact: true })
    await pip(first, 3).click()
    await expect(first).toHaveAccessibleName('Spent 1st level spell slots: 3 of 4')
    expect(await pipsOf(first)).toEqual([true, true, true, false])
    await pip(first, 3).click()
    await expect(first).toHaveAccessibleName('Spent 1st level spell slots: 2 of 4')
    await dm.keyboard.press('Control+z')
    await expect(first).toHaveAccessibleName('Spent 1st level spell slots: 3 of 4')

    // Every Channel Divinity option shows the same Charges.
    const channel = options.getByRole('group', { name: /^Spent Charges of Channel Divinity/ })
    await expect(channel).toHaveCount(2)
    await pip(channel.nth(1), 1).click()
    for (const one of await channel.all()) await expect(one).toHaveAccessibleName('Spent Charges of Channel Divinity: 1 of 2')

    // Looks: round gold pips of a visible size, filled when spent, beside their name, at the narrowest and default width.
    const gold = await themeColour(dm, 'gold')
    await dm.mouse.move(0, 0)
    await expect(pip(first, 1)).toHaveCSS('background-color', gold)
    await expect(pip(first, 4)).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(pip(first, 4)).toHaveCSS('border-top-color', gold)
    const slots = options.getByRole('list', { name: 'Spell slots' }).getByRole('listitem')
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      await expectTidy(options, options.getByRole('listitem'))
      for (const item of await options.locator('.pip').all()) {
        const { width: w, height: h } = await box(item)
        expect([w, h]).toEqual([11, 11])
        await expectInside(options, item)
      }
      for (const slot of await slots.all()) for (const item of await slot.locator('.pip').all()) await expectInside(slot, item)
      if (shots) await dm.screenshot({ path: `${shots}/charges-pips-${width}.png` })
    }

    // They outlast a Combat and a Re-import.
    await startCombat(dm)
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'endCombat' }))
    await expect(first).toHaveAccessibleName('Spent 1st level spell slots: 3 of 4')
    writeFileSync(pdf, await characterSheetPdf({ fields: { 'SpellSlots.CheckboxesSet.lvl1': '2', 'Limited Feature Max Usages 1': '3', 'Limited Feature Max Usages 2': '9'.repeat(60) } }))
    await selectedDetails(dm).getByRole('button', { name: 'Re-import' }).click()
    await leaveSpellsUndecided(dm)
    await expect(first).toHaveAccessibleName('Spent 1st level spell slots: 2 of 2')
    await expect(channel.first()).toHaveAccessibleName('Spent Charges of Channel Divinity: 1 of 3')
    // An absurd number from a damaged sheet is text, inside the window.
    const rebuke = options.getByRole('listitem').filter({ hasText: '99999' })
    await expect(rebuke.locator('.pip, input')).toHaveCount(0)
    await setDetailsWidth(dm, 280)
    await expect(selectedDetailsBox(dm)).toHaveCSS('width', '280px')
    await expectInside(options, rebuke)
    expect(await selectedDetailsBox(dm).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
  }))

test('more than 6 Charges are a number with −, + and a box, also beside a spell; uses that are no number stay text (#438)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    writeFileSync(
      pdf,
      await characterSheetPdf({
        ...BARD,
        fields: { ...BARD.fields, 'Limited Feature Max Usages 1': '∞', 'Limited Feature Max Usages 2': '30', 'Limited Feature Max Usages 3': '6' },
      }),
    )
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    const options = optionsOf(dm)
    const count = options.getByRole('group', { name: /^Charges of Burning Hands .* left/ })
    await expect(count).toHaveAccessibleName('Charges of Burning Hands (4d6) left: 30 of 30')
    await expect(options.getByRole('group', { name: /^Spent Charges of Mending/ }).getByRole('button')).toHaveCount(6)
    const field = count.getByRole('textbox', { name: 'Charges left' })
    const [spend, restore] = [count.getByRole('button', { name: 'Spend a Charge' }), count.getByRole('button', { name: 'Restore a Charge' })]
    await expect(field).toHaveValue('30')
    await expect(count).toContainText('/ 30 left')
    await expect(restore).toBeDisabled()
    await spend.click()
    await expect(field).toHaveValue('29')
    await restore.click()
    await expect(field).toHaveValue('30')
    await field.fill('23')
    await field.press('Enter')
    await expect(count).toHaveAccessibleName('Charges of Burning Hands (4d6) left: 23 of 30')
    // Anything but 0 to 30 puts the number back.
    for (const wrong of ['31', '-1', 'all', '']) {
      await field.fill(wrong)
      await field.press('Enter')
      await expect(field).toHaveValue('23')
    }
    await field.fill('0')
    await field.blur()
    await expect(spend).toBeDisabled()
    await dm.keyboard.press('Control+z')
    await expect(field).toHaveValue('23')

    // Looks, in the tightest place: beside a spell's button.
    const item = options.getByRole('listitem').filter({ hasText: 'Burning Hands' })
    const parts = item.getByRole('button', { name: 'Burning Hands', exact: true }).or(spend).or(restore).or(field)
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      expect(await selectedDetailsBox(dm).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      await expectTidy(options, options.getByRole('listitem'))
      await expectTidy(item, parts)
      for (const part of await parts.all()) await expectInside(item, part)
      // −, the box and + stay on one line, and the box is wide enough for its number.
      const [minus, number, plus] = [await box(spend), await box(field), await box(restore)]
      expect(minus.x + minus.width).toBeLessThanOrEqual(number.x)
      expect(number.x + number.width).toBeLessThanOrEqual(plus.x)
      expect(Math.abs(minus.y - plus.y)).toBeLessThan(2)
      expect(Math.abs(minus.y + minus.height / 2 - (number.y + number.height / 2))).toBeLessThan(3)
      expect(await field.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0)
      await item.scrollIntoViewIfNeeded()
      if (shots) await dm.screenshot({ path: `${shots}/charges-number-${width}.png` })
    }
    await expect(field).toHaveCSS('color', await themeColour(dm, 'text'))
    await expect(field).not.toHaveCSS('background-color', 'rgb(255, 255, 255)')

    // Bardic Inspiration's "∞" has nothing to click.
    const bardic = options.getByRole('listitem').filter({ hasText: 'Bardic Inspiration' })
    await expect(bardic).toContainText('Charges: ∞ · back after short rest')
    await expect(bardic.getByRole('button')).toHaveCount(0)
  }))

const restButtons = (host: Locator) => ['Short rest', 'Long rest'].map((name) => host.getByRole('button', { name, exact: true }))
const spentOf = (options: Locator, what: string) => options.getByRole('group', { name: new RegExp(`^Spent ${what}`) }).first()

test('a Short rest and a Long rest in the Details restore what the sheet says comes back then (#439)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    writeFileSync(pdf, await characterSheetPdf({ fields: { 'Limited Feature 3': 'Cinder Ward', 'Limited Feature Max Usages 3': '1', 'Limited Feature Recovery 3': 'dawn' } }))
    await selectedBran(dm)
    await answerDialog(app, pdf)
    const [short, long] = restButtons(selectedDetails(dm))
    await expect(short).toHaveCount(0)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    const options = optionsOf(dm)
    const [slots, channel, rebuke, ward] = ['1st level spell slots', 'Charges of Channel Divinity', 'Charges of Hellish Rebuke', 'Charges of Cinder Ward'].map((what) => spentOf(options, what))
    const spent = async (...counts: string[]) => {
      for (const [i, count] of [slots, channel, rebuke, ward].entries()) await expect(count).toHaveAccessibleName(new RegExp(`: ${counts[i]}$`))
    }

    // Nothing is spent, so there is nothing to restore yet.
    await expect(short).toBeDisabled()
    await expect(long).toBeDisabled()
    const spendAll = async () => {
      await slots.getByRole('button', { name: 'Charge 3', exact: true }).click()
      for (const count of [channel, rebuke, ward]) await count.getByRole('button', { name: 'Charge 1', exact: true }).click()
    }
    await spendAll()
    await spent('3 of 4', '1 of 2', '1 of 1', '1 of 1')

    // Looks: side by side below the Combat options, in the window at its narrowest and default width.
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      const [s, l, above] = [await box(short), await box(long), await box(options)]
      expect(s.y).toBeGreaterThanOrEqual(above.y + above.height)
      expect(Math.abs(s.y - l.y)).toBeLessThan(1)
      expect(s.x + s.width).toBeLessThanOrEqual(l.x)
      for (const button of [short, long]) {
        await expectInside(selectedDetails(dm), button)
        await expect(button).toHaveCSS('color', await themeColour(dm, 'text'))
        await expect(button).not.toHaveCSS('background-color', 'rgb(255, 255, 255)')
        expect((await box(button.locator('svg'))).width).toBeGreaterThan(10)
        expect(await button.evaluate((e) => [e.scrollWidth - e.clientWidth, e.scrollHeight - e.clientHeight])).toEqual([0, 0])
        expect((await box(button)).height).toBeLessThan(36)
      }
      await short.scrollIntoViewIfNeeded()
      if (shots) await dm.screenshot({ path: `${shots}/rest-detail-${width}.png` })
    }

    // A short rest: Channel Divinity only. Then nothing more comes back on one.
    await short.click()
    await spent('3 of 4', '0 of 2', '1 of 1', '1 of 1')
    await expect(short).toBeDisabled()
    // A long rest: the slots and Hellish Rebuke too, but not what comes back at dawn.
    await long.click()
    await spent('0 of 4', '0 of 2', '0 of 1', '1 of 1')
    await expect(long).toBeDisabled()
    await dm.keyboard.press('Control+z')
    await spent('3 of 4', '0 of 2', '1 of 1', '1 of 1')

    // During Combat too.
    await startCombat(dm)
    await long.click()
    await spent('0 of 4', '0 of 2', '0 of 1', '1 of 1')
  }))

test('a warlock gets its spell slots back on a short rest (#439)', () =>
  withApp(async (app, dm) => {
    writeFileSync(pdf, await characterSheetPdf(WARLOCK))
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    const slots = spentOf(optionsOf(dm), '2nd level spell slots')
    await slots.getByRole('button', { name: 'Charge 2', exact: true }).click()
    await expect(slots).toHaveAccessibleName(/: 2 of 2$/)
    await restButtons(selectedDetails(dm))[0].click()
    await expect(slots).toHaveAccessibleName(/: 0 of 2$/)
  }))

test('the Combat Tracker rests all PCs at once outside Combat, as one Undo step (#439)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    const tracker = await openTracker(dm)
    const header = tracker.getByRole('toolbar', { name: 'Combat Tracker controls' })
    const menu = header.getByLabel('Rest all PCs', { exact: true })
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addPc', name: 'Aria' }))
    await expect(row(dm, 'Aria')).toBeVisible()
    // No PC has a Character Sheet, so there is nothing to rest.
    await expect(menu).toHaveCount(0)

    await answerDialog(app, pdf)
    for (const [i, name] of ['Brannor Vale', 'Ysolde Fenn'].entries()) {
      if (i) writeFileSync(pdf, await characterSheetPdf(WARLOCK))
      await header.getByLabel('Add PC', { exact: true }).click()
      await header.getByRole('button', { name: 'PC from sheet…' }).click()
      // The warlock's sheet has no spells, so it asks nothing.
      if (!i) await leaveSpellsUndecided(dm)
      await expect(row(dm, name)).toBeVisible()
      await dm.keyboard.press('Escape')
    }
    const pcs = () =>
      dm.evaluate(
        () =>
          new Promise<Pick<PcView, 'id' | 'name' | 'tracking'>[]>((done) => {
            const stop = window.dndSplitter.onDmModel((model) => {
              stop()
              done(model.pcs.map(({ id, name, tracking }) => ({ id, name, tracking })))
            })
            window.dndSplitter.ready()
          }),
      )
    const tracking = async () => Object.fromEntries((await pcs()).map((pc) => [pc.name, pc.tracking]))
    await dm.evaluate(async (pcs) => {
      const spend = (name: string, of: { level: number } | { feature: string }) => window.dndSplitter.dispatch({ type: 'setChargesSpent', pcId: pcs.find((pc) => pc.name === name)!.id, of, spent: 1 })
      await spend('Brannor Vale', { level: 1 })
      await spend('Brannor Vale', { feature: 'Channel Divinity' })
      await spend('Ysolde Fenn', { level: 2 })
    }, await pcs())
    const before = await tracking()

    // Looks: the header stays one row at its narrowest, and the menu drops inside the tracker.
    await expect(tracker).toHaveCSS('width', '280px')
    await expect(menu).toBeVisible()
    const close = header.getByRole('button', { name: 'Close the Combat Tracker' })
    expect((await box(header)).height).toBeLessThan((await box(close)).height * 2)
    expect(await header.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
    const controls = header.locator(':scope > button, .tracker-menu > summary')
    await expect(controls).toHaveCount(5)
    await expectTidy(header, controls)
    for (const control of await controls.all()) await expectInside(tracker, control)
    expect((await box(menu.locator('svg'))).width).toBe(16)
    await menu.click()
    const [short, long] = restButtons(header)
    const [s, l] = [await box(short), await box(long)]
    expect(Math.abs(s.y - l.y)).toBeLessThan(1)
    expect(s.x + s.width).toBeLessThanOrEqual(l.x)
    const body = header.locator('.tracker-menu[open] .tracker-menu-body')
    await expectInside(tracker, body)
    for (const button of [short, long]) {
      await expectInside(body, button)
      await expect(button).toHaveCSS('color', await themeColour(dm, 'text'))
    }
    if (shots) await dm.screenshot({ path: `${shots}/rest-tracker.png` })

    // One click rests both PCs and closes the menu; one Undo takes it back.
    await short.click()
    await expect(body).toHaveCount(0)
    await expect.poll(tracking).toEqual({ Aria: undefined, 'Brannor Vale': { spentSlots: { 1: 1 } }, 'Ysolde Fenn': undefined })
    await dm.keyboard.press('Control+z')
    await expect.poll(tracking).toEqual(before)
    await menu.click()
    await long.click()
    await expect.poll(tracking).toEqual({ Aria: undefined, 'Brannor Vale': undefined, 'Ysolde Fenn': undefined })
    await menu.click()
    await expect(short).toBeDisabled()
    await expect(long).toBeDisabled()
    await dm.keyboard.press('Escape')

    // During Combat it is not there, and the Session refuses it.
    await startCombat(dm)
    await expect(header).toContainText('Round 1')
    await expect(menu).toHaveCount(0)
    expect(await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'restAllPcs', rest: 'long' }))).toMatchObject({ ok: false })
  }))

/** Bran with the sheet at `pdf`, on a 700 px Map with a goblin's Token whose turn it is in a running Combat. */
async function branWithSheetOnMap(app: ElectronApplication, dm: Page, combat: boolean) {
  await resizeDm(app, dm, 1280, 800)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  // At 1280 px the panels leave bare Map between them only when they are narrow.
  await openNarrowCombatTracker(dm)
  await dm.evaluate(async (png) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'addToken', statBlock: { id: 'gob', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }, actions: [] }, at: { x: 105, y: 105 } })
  }, [...solidPng(700, 700, [60, 90, 60])])
  await selectedBran(dm)
  await answerDialog(app, pdf)
  await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
  await leaveSpellsUndecided(dm)
  await expect(optionsOf(dm)).toBeVisible()
  if (combat) {
    await startCombat(dm)
    // The goblin alone has an initiative, so the turn is its.
    await expect(dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name: 'Goblin 1', exact: true })).toHaveClass(/active/)
    await row(dm, 'Bran').click()
    await expect(optionsOf(dm)).toBeVisible()
  }
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(700)
  // The part of the Map used next, from 350, 350 to 560, 560, clear of the panels.
  await panClear(dm, 455, 455)
  const markers = () => player.evaluate(() => (window.__playerModel?.effectMarkers ?? []).map((m) => ({ label: m.label, kind: m.kind, sizeFt: m.sizeFt, rotation: m.rotation, x: m.origin.x, y: m.origin.y })))
  return { markers }
}

for (const combat of [false, true]) {
  test(`Place on a sheet spell puts its area at the mouse, ${combat ? 'on a monster’s turn' : 'outside Combat'}, and Esc goes back to the tool used before`, () =>
    withApp(async (app, dm) => {
      const { markers } = await branWithSheetOnMap(app, dm, combat)
      const options = optionsOf(dm)
      const noSlotSpent = options.getByRole('group', { name: 'Spent 1st level spell slots: 0 of 4' })
      await expect(noSlotSpent).toBeVisible()
      const place = options.getByRole('button', { name: 'Place Burning Hands' })
      await dm.keyboard.press('v')
      await expect(toolButton(dm, 'Table View')).toHaveAttribute('aria-pressed', 'true')

      // One Esc cancels it, with the spell's details open too, and keeps Bran and them open.
      await options.getByRole('button', { name: 'Burning Hands', exact: true }).click()
      const details = options.getByRole('group', { name: 'Burning Hands' })
      await details.getByRole('button', { name: 'Place Burning Hands' }).click()
      let at = await mapPoint(dm, 350, 350)
      await dm.mouse.move(at.x, at.y, { steps: 2 })
      const cone = { label: 'Burning Hands', kind: 'cone', sizeFt: 15, rotation: 0, x: 350, y: 350 }
      await expect.poll(markers).toEqual([cone])
      await expect(toolOptions(dm, 'Place Area').getByText('all from a PC’s Combat options, follows the mouse')).toBeVisible()
      if (shots) await dm.screenshot({ path: `${shots}/place-spell-${combat ? 'combat' : 'prep'}.png` })
      await dm.keyboard.press('Escape')
      await expect.poll(markers).toEqual([])
      await expect(toolButton(dm, 'Table View')).toHaveAttribute('aria-pressed', 'true')
      await expect(details).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(details).toHaveCount(0)
      await expect(options).toBeVisible()

      // From the icon on its button: at the mouse until a click, not at the goblin; then it is turned like any other.
      await place.click()
      await expect(details).toHaveCount(0)
      at = await mapPoint(dm, 490, 350)
      await dm.mouse.move(at.x, at.y, { steps: 2 })
      await expect.poll(markers).toEqual([{ ...cone, x: 490 }])
      at = await mapPoint(dm, 350, 350)
      await dm.mouse.move(at.x, at.y, { steps: 2 })
      await expect.poll(markers).toEqual([cone])
      await dm.mouse.click(at.x, at.y)
      await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
      const [end, below] = [await mapPoint(dm, 350 + 210, 350), await mapPoint(dm, 350, 350 + 210)]
      await dm.mouse.move(end.x, end.y)
      await dm.mouse.down()
      await dm.mouse.move(below.x, below.y, { steps: 4 })
      await dm.mouse.up()
      await expect.poll(markers).toEqual([{ ...cone, rotation: 90 }])

      // Bran's slots are as they were, and the Spell search does not list it as recent.
      await row(dm, 'Bran').click()
      await expect(noSlotSpent).toBeVisible()
      const vault = await openVault(dm, 'Spells')
      await vaultSearch(dm).fill('Burning')
      await expect(vaultRow(dm, 'Burning Hands')).toBeVisible()
      await expect(vault.getByText('recent', { exact: true })).toHaveCount(0)
    }))
}

test('Place is a small icon beside each sheet spell that is a Spell, the Library’s own too, and in its details', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    writeFileSync(pdf, await characterSheetPdf(BARD))
    await selectedBran(dm)
    await answerDialog(app, pdf)
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    const options = optionsOf(dm)
    const places = options.getByRole('button', { name: /^Place / })
    // Hypnotic Pattern has an area, but is no Spell: neither built in nor in the Library.
    const placed = () => places.evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))
    await expect.poll(placed).toEqual(['Faerie Fire', 'Thunderwave', 'Burning Hands', 'Shatter', 'Fear', 'Mass Cure Wounds'].map((name) => `Place ${name}`))
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      await expectTidy(options, options.locator('.co-spell').getByRole('button'))
      for (const place of await places.all()) {
        const name = (await place.getAttribute('aria-label'))!.slice('Place '.length)
        const spell = options.getByRole('button', { name, exact: true })
        const [icon, button, svg] = [await box(place), await box(spell), await box(place.locator('svg'))]
        // Right against the spell's button, as tall, small but big enough to hit.
        expect(Math.abs(icon.x - (button.x + button.width))).toBeLessThanOrEqual(1)
        expect(Math.abs(icon.y - button.y)).toBeLessThanOrEqual(1)
        expect(Math.abs(icon.height - button.height)).toBeLessThanOrEqual(1)
        expect(icon.width).toBeGreaterThanOrEqual(20)
        expect(icon.width).toBeLessThanOrEqual(26)
        expect(svg.width).toBeGreaterThanOrEqual(12)
        await expectInside(place, place.locator('svg'))
        await expectInside(options, place)
        await expect(place).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
      }
      if (shots) await dm.screenshot({ path: `${shots}/place-icons-${width}.png` })
      await options.getByRole('button', { name: 'Shatter', exact: true }).click()
      const details = options.getByRole('group', { name: 'Shatter' })
      const inDetails = details.getByRole('button', { name: 'Place Shatter' })
      await expect(inDetails).toHaveText('Place')
      await expectInside(details, inDetails)
      await expectTidy(details, details.locator('dl > div, p').or(inDetails))
      await expect(inDetails).toHaveCSS('color', await themeColour(dm, 'text'))
      if (shots) await dm.screenshot({ path: `${shots}/place-details-${width}.png` })
      await options.getByRole('button', { name: 'Hold Person', exact: true }).click()
      await expect(options.getByRole('group', { name: 'Hold Person' }).getByRole('button')).toHaveCount(0)
      await options.getByRole('button', { name: 'Hold Person', exact: true }).click()
    }

    // The DM gives Hold Person an area of its own in the Library: it can then be placed too.
    const saved = await dm.evaluate(() => window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Hold Person', shape: 'cube', size: 5 } }))
    expect(saved).toMatchObject({ ok: true })
    // The Library is read again when the Vault opens.
    await openVault(dm, 'Spells')
    await vaultSearch(dm).fill('Hold Person')
    await expect(vaultRow(dm, 'Hold Person')).toBeVisible()
    await closeVault(dm)
    await expect.poll(placed).toContain('Place Hold Person')
    await options.getByRole('button', { name: 'Place Hold Person' }).click()
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
  }))

test('Place in the Turn box puts a PC’s spell at the mouse once a monster’s Token is deselected, and one Esc cancels it', () =>
  withApp(async (app, dm) => {
    await fightWithBran(app, dm)
    const options = turnOptionsOf(dm)
    await turnTo(dm, 'Bran')
    await row(dm, 'Wyrm 1').click()
    await expect(detailsTab(dm)).toHaveText('Wyrm 1')
    await dm.keyboard.press('Escape')
    const place = options.getByRole('button', { name: 'Place Burning Hands' })
    await expectInside(options, place)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(700)
    const markers = () => player.evaluate(() => (window.__playerModel?.effectMarkers ?? []).map((m) => [m.label, m.rotation, m.origin.x, m.origin.y]))

    // A line's full text, open in the Turn box, closes too, so it does not take the Esc.
    const fullText = dm.getByRole('dialog', { name: 'Detect' })
    await openTurnSection(dm, 'Legendary')
    // Again when Playwright's scroll to it ends after the click, which closes it.
    await expect(async () => {
      if (!(await fullText.isVisible())) await turnBoxOf(dm).getByRole('button', { name: /^Detect/ }).click()
      await dm.waitForTimeout(100)
      await expect(fullText).toBeVisible({ timeout: 100 })
    }).toPass()
    await place.evaluate((e: HTMLElement) => e.click())
    await expect(fullText).toHaveCount(0)
    await openNarrowCombatTracker(dm)
    await panClear(dm, 350, 560)
    const at = await mapPoint(dm, 350, 560)
    await dm.mouse.move(at.x, at.y, { steps: 2 })
    // At the mouse, not at the edge of the Wyrm's Token.
    await expect.poll(markers).toEqual([['Burning Hands', 0, 350, 560]])
    if (shots) await dm.screenshot({ path: `${shots}/place-turn-box.png` })
    await dm.keyboard.press('Escape')
    await expect.poll(markers).toEqual([])
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')

    await place.click()
    await dm.mouse.click(at.x, at.y)
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
    await expect.poll(markers).toEqual([['Burning Hands', 0, 350, 560]])
    await expect(options).toBeVisible()
  }))

test('a PC is marked Concentrating by placing a concentration Spell from its sheet, or with Concentrate on one without an area (#442)', () =>
  withApp(async (app, dm) => {
    writeFileSync(pdf, await characterSheetPdf(BARD))
    const { markers } = await branWithSheetOnMap(app, dm, true)
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const chip = row(dm, 'Bran').locator('.condition-chip.concentrating')
    const options = optionsOf(dm)
    const spell = (name: string) => options.getByRole('button', { name, exact: true })
    const detailsOf = (name: string) => options.getByRole('group', { name, exact: true })
    const concentrate = options.getByRole('button', { name: /^Concentrate on / })

    // Placed on the goblin's turn: Bran is marked, not the goblin.
    await options.getByRole('button', { name: 'Place Fear' }).click()
    const at = await mapPoint(dm, 350, 350)
    await dm.mouse.move(at.x, at.y, { steps: 2 })
    await expect(chip).toHaveCount(0)
    await dm.mouse.click(at.x, at.y)
    await expect(chip).toHaveText(/^Concentrating: Fear/)
    await expect(tracker.locator('.condition-chip.concentrating')).toHaveCount(1)
    await expect.poll(async () => (await markers()).map((m) => m.label)).toEqual(['Fear'])

    // Concentrate is only in the details of a concentration spell that has no Place button.
    await row(dm, 'Bran').click()
    for (const name of ['Fear', 'Mage Hand']) {
      await spell(name).click()
      await expect(detailsOf(name)).toBeVisible()
      await expect(concentrate).toHaveCount(0)
    }
    for (const width of [280, 360]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      await spell('Hold Person').click()
      const details = detailsOf('Hold Person')
      // Looks: a small button of the Theme beside the spell's name, over its lines.
      await expect(concentrate).toHaveText('Concentrate')
      await expect(concentrate).toHaveAccessibleName('Concentrate on Hold Person')
      await expect(concentrate).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
      await expect(concentrate).toHaveCSS('color', await themeColour(dm, 'text'))
      await expectInside(details, concentrate)
      await expectInside(concentrate, concentrate.locator('svg'))
      expect((await box(concentrate.locator('svg'))).width).toBeGreaterThanOrEqual(12)
      const name = await box(details.locator('strong'))
      expect((await box(concentrate)).x).toBeGreaterThanOrEqual(name.x + name.width)
      await expectTidy(details, details.locator('dl > div, p, strong').or(concentrate))
      if (shots) await dm.screenshot({ path: `${shots}/concentrate-${width}.png` })
      if (width === 280) await spell('Hold Person').click()
    }

    // It replaces Fear, whose Effect Marker is offered for removal and stays until the DM removes it.
    await concentrate.click()
    await expect(chip).toHaveText(/^Concentrating: Hold Person/)
    await expect(chip).toHaveCount(1)
    const on = detailsOf('Hold Person').getByRole('status')
    await expect(on).toHaveText('Concentrating')
    // Still there, to start the duration again when it is cast again.
    await expect(concentrate).toHaveCount(1)
    await expectTidy(detailsOf('Hold Person'), on.or(concentrate))
    await expectInside(detailsOf('Hold Person'), concentrate)
    await expectInside(detailsOf('Hold Person'), on)
    await expect(on).toHaveCSS('background-color', await chip.evaluate((e) => getComputedStyle(e).backgroundColor))
    const offer = tracker.locator('.concentration-notice')
    await expect(offer).toContainText('Fear')
    await expectInside(tracker, offer)
    if (shots) await dm.screenshot({ path: `${shots}/concentrating.png` })
    expect((await markers()).map((m) => m.label)).toEqual(['Fear'])
    await offer.getByRole('button', { name: /Remove/ }).first().click()
    await expect.poll(markers).toEqual([])

    // It ends by itself: one minute is 10 Rounds, and Bran's turn comes after the goblin's.
    const nextTurn = (times: number) => dm.evaluate(async (times) => {
      for (let i = 0; i < times; i++) await window.dndSplitter.dispatch({ type: 'nextTurn' })
    }, times)
    await nextTurn(1)
    // In the Turn box too, on Bran's turn, once he is deselected.
    await clearSelection(dm).click()
    const inTurnBox = turnOptionsOf(dm)
    await inTurnBox.getByRole('button', { name: 'Invisibility', exact: true }).click()
    const there = inTurnBox.getByRole('button', { name: 'Concentrate on Invisibility' })
    await expectInside(inTurnBox.getByRole('group', { name: 'Invisibility', exact: true }), there)
    if (shots) await dm.screenshot({ path: `${shots}/concentrate-turn-box.png` })
    await row(dm, 'Bran').click()
    await spell('Hold Person').click()
    await nextTurn(17)
    await expect(chip).toHaveCount(1)
    await nextTurn(1)
    await expect(chip).toHaveCount(0)
    await expect(tracker).toContainText('Concentrating: Hold Person on Bran')

    // Cast again while it lasts, it starts its 10 Rounds again.
    await concentrate.click()
    await expect(chip).toHaveText(/Hold Person \(10\)/)
    await nextTurn(2)
    await expect(chip).toHaveText(/Hold Person \(9\)/)
    await concentrate.click()
    await expect(chip).toHaveText(/Hold Person \(10\)/)
    await chip.getByRole('button').click()
    await expect(chip).toHaveCount(0)

    // Not for a PC out of the Combat, nor outside Combat.
    await expect(concentrate).toHaveCount(1)
    await selectedDetails(dm).getByRole('button', { name: /out of combat/i }).click()
    await expect(detailsOf('Hold Person')).toBeVisible()
    await expect(concentrate).toHaveCount(0)
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'endCombat' }))
    await expect(concentrate).toHaveCount(0)

    // With an area of its own in the Library, but not ticked there as concentration, placing it marks Bran all the same.
    await dm.evaluate(() => window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Hold Person', shape: 'cube', size: 5 } }))
    // The Library is read again when the Vault opens.
    await openVault(dm, 'Spells')
    await vaultSearch(dm).fill('Hold Person')
    await expect(vaultRow(dm, 'Hold Person')).toBeVisible()
    await closeVault(dm)
    await startCombat(dm)
    await setDetailsWidth(dm, 280)
    await expect(selectedDetailsBox(dm)).toHaveCSS('width', '280px')
    await options.getByRole('button', { name: 'Place Hold Person' }).first().click()
    const free = await mapPoint(dm, 550, 450)
    await dm.mouse.move(free.x, free.y, { steps: 2 })
    await dm.mouse.click(free.x, free.y)
    await expect(chip).toHaveText(/^Concentrating: Hold Person \(10\)/)
  }))
