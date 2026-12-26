// The sections of a PC's Character Sheet in the Details fold to bars (#393): saves and attacks open at first, the rest with a count.
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import { apart, bottom, box, inside, right } from './boxes'
import { clearSelection, selectedDetails, selectedDetailsBox, setDetailsWidth, sheetSection, sheetSectionBar, type SheetSectionName } from './dmPanels'
import { openNarrowCombatTracker, resizeDm, startCombat, withApp } from './electronApp'

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => {
  if (shots) await dm.screenshot({ path: `${shots}/${name}.png` })
}

let folder: string
test.beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-folds-'))
})
test.afterEach(() => rmSync(folder, { recursive: true, force: true }))

const word = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerk'
/** Brannor with the longest texts a player could type, and an empty initiative field so that something is not read. */
const LONG = {
  fields: {
    'Class and Levels': `Cleric (${word}) 6, Fighter (Eldritch Knight) 3`,
    Race: `Variant Tiefling of ${word}`,
    Speed: '30 ft, fly 60 ft, swim 30 ft, climb 30 ft',
    'Attack.1.Weapon Selection': `${word} of Disruption, +3`,
    'Attack.1.Range': 'Melee, 20/60 ft when thrown',
    'Attack.1.Description': `Versatile (1d8), silvered, ${word}, and on a hit the target makes a Wisdom save or is frightened of you.`,
    'Class Features': `Cleric, level 6:\r\r◆ ${word} (Cleric 2, PHB 58)\r   Turn Undead or Radiance of the Dawn, `.repeat(6),
    'Feat Name 1': `War Caster ${word}`,
    'Feat Description 1': `Advantage on Constitution saves to keep Concentration. ${word}`,
  },
  omit: ['Passive Perception'],
}

const row = (dm: Page, name: string) => dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name, exact: true })
const sheetOf = (dm: Page) => selectedDetails(dm).getByRole('article', { name: /^Character Sheet of/ })
/** A Theme colour as the page draws it. */
const role = (dm: Page, name: string) =>
  dm.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.color = `var(--${name})`
    const { color } = getComputedStyle(probe)
    probe.remove()
    return color
  }, name)

/** The PCs `names`, each with the sheet in `pdf`, and the last one selected, in a Combat Tracker of 280 px. */
async function withSheets(app: ElectronApplication, dm: Page, pdf: string, names: string[]) {
  await resizeDm(app, dm, 1280, 800)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  await app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as unknown as typeof dialog.showOpenDialog
  }, pdf)
  for (const name of names) {
    await dm.evaluate((name) => window.dndSplitter.dispatch({ type: 'addPc', name }), name)
    await row(dm, name).click()
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await expect(sheetOf(dm)).toHaveAccessibleName(`Character Sheet of ${name}`)
  }
}

const expectOpen = async (dm: Page, open: Partial<Record<SheetSectionName, boolean>>) => {
  for (const [name, is] of Object.entries(open) as [SheetSectionName, boolean][]) {
    await expect(sheetSectionBar(dm, name), name).toHaveAttribute('aria-expanded', String(is))
    // Folded, the bar is all there is of it.
    await expect(sheetSection(dm, name).locator(':scope > *'), name).toHaveCount(is ? 2 : 1)
  }
}
const AT_FIRST = { 'Abilities and saves': true, Attacks: true, Skills: false, 'Class features': false, Feats: false, Spells: false }

/** Whether nothing in `host` is wider than it, down to each word, or cut off by an element that hides what sticks out. */
const cutOff = (host: Locator) =>
  host.evaluate((host) => {
    const edge = host.getBoundingClientRect()
    const out: string[] = []
    const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.parentElement!.checkVisibility()) continue
      // Word by word: the spaces at the end of a line may hang over the edge, unseen.
      for (const { 0: word, index } of node.textContent!.matchAll(/\S+/g)) {
        const range = document.createRange()
        range.setStart(node, index)
        range.setEnd(node, index + word.length)
        for (const r of range.getClientRects()) if (r.left < edge.left - 0.5 || r.right > edge.right + 0.5) out.push(word)
      }
    }
    for (const e of host.querySelectorAll('*')) if (e.clientWidth > 0 && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1) out.push(`<${e.tagName} ${e.className}>`)
    return out
  })

test('a Character Sheet opens with its saves and attacks, and the rest are bars with a count that open on a click', () =>
  withApp(async (app, dm) => {
    const pdf = join(folder, 'brannor.pdf')
    writeFileSync(pdf, await characterSheetPdf())
    await withSheets(app, dm, pdf, ['Aria', 'Bran'])
    await expectOpen(dm, AT_FIRST)
    await expect(sheetSection(dm, 'Abilities and saves').getByRole('table', { name: 'Abilities and saves' }).getByRole('row')).toHaveCount(7)
    await expect(sheetSection(dm, 'Attacks')).toContainText('Mace+5 to hit')
    // Who it is and the numbers at the top are never folded.
    await expect(sheetOf(dm).locator('.cs-stats')).toContainText('AC18')

    // Looks: every bar on one line across the sheet, its count and arrow at the right, below one another in this order.
    const sheet = await box(sheetOf(dm))
    let above = await box(sheetOf(dm).locator('.cs-stats'))
    for (const [name, count] of [['Abilities and saves', ''], ['Attacks', ' 2'], ['Skills', ' 18'], ['Class features', ''], ['Feats', ' 1'], ['Spells', ' 10']] as const) {
      const bar = sheetSectionBar(dm, name)
      await expect(bar).toHaveAccessibleName(`${name}${count}`)
      const [b, title, end, arrow, section] = [await box(bar), await box(bar.locator('.fold-title')), await box(bar.locator('.fold-count')), await box(bar.locator('svg')), await box(sheetSection(dm, name))]
      expect(b.height, name).toBeGreaterThanOrEqual(22)
      expect(b.height, name).toBeLessThan(30)
      expect(b.width, name).toBeGreaterThan(sheet.width - 4)
      expect(inside(title, b) && inside(end, b) && inside(arrow, end), name).toBe(true)
      expect(apart(title, end), name).toBe(true)
      expect(right(b) - right(end), name).toBeLessThan(12)
      expect(arrow.width, name).toBeGreaterThan(6)
      expect(b.y, name).toBeGreaterThanOrEqual(bottom(above))
      await expect(bar).toHaveCSS('color', await role(dm, 'heading'))
      await expect(bar.locator('xpath=..')).toHaveCSS('background-color', await role(dm, 'panel-2'))
      above = section
    }
    await shot(dm, 'sheet-folds-280')

    // A click on a bar opens it where the DM can see it; another folds it again.
    await sheetSectionBar(dm, 'Skills').click()
    await expect(sheetSection(dm, 'Skills').getByRole('listitem')).toHaveCount(18)
    await expect.poll(async () => inside(await box(sheetSection(dm, 'Skills')), await box(selectedDetailsBox(dm)))).toBe(true)
    await shot(dm, 'sheet-folds-skills-280')
    await sheetSectionBar(dm, 'Attacks').click()
    await sheetSectionBar(dm, 'Spells').click()
    const canPrepare = sheetSection(dm, 'Spells').locator('details')
    await canPrepare.locator('summary').click()
    await expect(canPrepare.getByText('Spirit Guardians')).toBeVisible()
    const now = { ...AT_FIRST, Attacks: false, Skills: true, Spells: true }
    await expectOpen(dm, now)

    // It stays as the DM left it: for another PC, after deselecting and in Combat.
    await row(dm, 'Aria').click()
    await expect(sheetOf(dm)).toHaveAccessibleName('Character Sheet of Aria')
    await expectOpen(dm, now)
    await expect(canPrepare.getByText('Spirit Guardians')).toBeVisible()
    await clearSelection(dm).click()
    await expect(selectedDetails(dm)).toHaveCount(0)
    await startCombat(dm)
    await row(dm, 'Bran').click()
    await expectOpen(dm, now)
    // By key too: Space, as Enter always Sends.
    await sheetSectionBar(dm, 'Spells').press('Space')
    await sheetSectionBar(dm, 'Skills').press('Space')
    await sheetSectionBar(dm, 'Attacks').press('Space')
    await expectOpen(dm, AT_FIRST)
  }))

test('at 280, 340 and 440 px a sheet’s long texts wrap, with nothing cut off, and so does the name of a PDF that changed', () =>
  withApp(async (app, dm) => {
    const pdf = join(folder, `${word}-${word}.pdf`)
    writeFileSync(pdf, await characterSheetPdf(LONG))
    await withSheets(app, dm, pdf, ['Bran'])
    const later = Date.now() / 1000 + 5
    utimesSync(pdf, later, later)
    await clearSelection(dm).click()
    await row(dm, 'Bran').click()
    const notice = selectedDetails(dm).locator('.pc-character-sheet').getByRole('status')
    await expect(notice).toContainText('changed since this import')
    for (const name of ['Skills', 'Class features', 'Feats', 'Spells', 'Not read'] as const) await sheetSectionBar(dm, name).click()
    await expect(sheetSectionBar(dm, 'Not read')).toHaveAccessibleName('Not read 1')
    await sheetSection(dm, 'Spells').locator('summary').click()
    for (const width of [280, 340, 440]) {
      await setDetailsWidth(dm, width)
      await expect(selectedDetailsBox(dm)).toHaveCSS('width', `${width}px`)
      expect(await cutOff(selectedDetails(dm).locator('.pc-character-sheet')), `${width}`).toEqual([])
      expect(await selectedDetailsBox(dm).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      // Each part ends above the next.
      const parts = await sheetOf(dm).getByRole('region').all()
      expect(parts).toHaveLength(7)
      for (const [i, part] of parts.slice(1).entries()) expect((await box(part)).y).toBeGreaterThanOrEqual(bottom(await box(parts[i])))
      for (const [name, at] of [['top', notice], ['features', sheetSection(dm, 'Class features')], ['end', sheetSection(dm, 'Not read')]] as const) {
        if (!shots) break
        await at.evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await shot(dm, `sheet-long-${width}-${name}`)
      }
    }
  }))
