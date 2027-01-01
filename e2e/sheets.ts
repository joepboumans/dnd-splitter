import { writeFileSync } from 'node:fs'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { characterSheetPdf, spellRows, spellRowTooltips, type SheetPdfOptions, type SpellRowDetails, type SpellRowFixture } from '../src/main/characterSheetFixtures'
import { selectedDetails } from './dmPanels'
import { openNarrowCombatTracker, resizeDm } from './electronApp'

// PCs with a Character Sheet, made as the DM does: what the specs about the sheet in the Details and in its window share.

export const trackerRow = (dm: Page, name: string): Locator => dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name, exact: true })

/** The sheet of Brannor Vale, a cleric of level 6, with no spells but these, by their level (0 to 3); `source` is what gives one, if not that class. */
export function sheetOfSpells(spells: Partial<Record<number, [name: string, details: SpellRowDetails, source?: string][]>>): SheetPdfOptions {
  const rows: SpellRowFixture[] = [
    ['', 'setheader##cleric##0'],
    ...Object.entries(spells).flatMap(([level, spells]): SpellRowFixture[] => [
      ['', `setdivider##${level}##0`],
      ['SPELL', 'setcaptions##pr'],
      ...spells!.map(([name, details, source = 'cleric']): SpellRowFixture => [name, `${name.toLowerCase()}##checkbox##${source}`, details]),
    ]),
  ]
  return { omit: [/^P\d+\.SS/, 'CurrentSpells.Stringified'], fields: spellRows('P6.SSfront', rows), tooltips: spellRowTooltips('P6.SSfront', rows) }
}

/** Every PDF the DM is asked for from now on is `path`. */
export const pickFile = (app: ElectronApplication, path: string): Promise<void> =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as unknown as typeof dialog.showOpenDialog
  }, path)

/** Closes what the app asks about the spells of the sheet just imported, which decides nothing (#488): for the specs about something else. */
export async function leaveSpellsUndecided(dm: Page): Promise<void> {
  const question = dm.getByRole('dialog', { name: 'Add spells to the Library', exact: true })
  await expect(question).toBeVisible()
  await dm.keyboard.press('Escape')
  await expect(question).toHaveCount(0)
}

/**
 * The PCs `names`, each with the sheet `options` makes, written to `pdf`, and the last one selected, in a Combat Tracker of
 * 280 px in a DM View of `size`; their ids.
 */
export async function withSheets(app: ElectronApplication, dm: Page, { pdf, names = ['Bran'], options, size }: { pdf: string; names?: string[]; options?: SheetPdfOptions; size: [number, number] }): Promise<string[]> {
  writeFileSync(pdf, await characterSheetPdf(options))
  await resizeDm(app, dm, ...size)
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  await pickFile(app, pdf)
  const ids: string[] = []
  for (const name of names) {
    const added = await dm.evaluate((name) => window.dndSplitter.dispatch({ type: 'addPc', name }), name)
    ids.push((added.ok && added.result.createdId) || '')
    await trackerRow(dm, name).click()
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await leaveSpellsUndecided(dm)
    await expect(selectedDetails(dm).getByRole('article', { name: `Character Sheet of ${name}`, exact: true })).toBeVisible()
  }
  return ids
}
