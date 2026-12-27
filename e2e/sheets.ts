import { writeFileSync } from 'node:fs'
import { expect, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { characterSheetPdf, type SheetPdfOptions } from '../src/main/characterSheetFixtures'
import { selectedDetails } from './dmPanels'
import { openNarrowCombatTracker, resizeDm } from './electronApp'

// PCs with a Character Sheet, made as the DM does: what the specs about the sheet in the Details and in its window share.

export const trackerRow = (dm: Page, name: string): Locator => dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name, exact: true })

/** Every PDF the DM is asked for from now on is `path`. */
export const pickFile = (app: ElectronApplication, path: string): Promise<void> =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as unknown as typeof dialog.showOpenDialog
  }, path)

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
    await expect(selectedDetails(dm).getByRole('article', { name: `Character Sheet of ${name}`, exact: true })).toBeVisible()
  }
  return ids
}
