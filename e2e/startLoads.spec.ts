// What the main process leaves for later, so that the app starts sooner (#513).
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import { withApp } from './electronApp'

/** Which of the two packages a start does without the main process has loaded. */
const loaded = (app: ElectronApplication) =>
  app.evaluate(() => {
    const files = Object.keys((process.getBuiltinModule('module') as unknown as { _cache: Record<string, unknown> })._cache)
    return ['electron-updater', 'pdf-lib'].filter((name) => files.some((file) => file.replaceAll('\\', '/').includes(`/node_modules/${name}/`)))
  })

test('a start that is not packaged loads neither the PDF reader nor the updater; the first Character Sheet loads the reader (#513)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-start-'))
  const pdf = join(folder, 'brannor.pdf')
  writeFileSync(pdf, await characterSheetPdf())
  try {
    await withApp(async (app, dm) => {
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      expect(await loaded(app)).toEqual([])

      // A check, as the one some seconds after the start: there is nothing to update.
      expect(await dm.evaluate(() => window.dndSplitter.checkForUpdates())).toEqual({ found: 'unavailable' })
      expect(await loaded(app)).toEqual([])

      await app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as unknown as typeof dialog.showOpenDialog
      }, pdf)
      expect(await dm.evaluate(() => window.dndSplitter.importCharacterSheet(null))).toMatchObject({ ok: true })
      expect(await loaded(app)).toEqual(['pdf-lib'])
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
