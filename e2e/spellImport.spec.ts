import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { apart, box, cutOff, inside, themeColour } from './boxes'
import { openTransfer, openVault, vaultPlace, vaultRow, vaultSearch, vaultSection } from './dmPanels'
import { resizeDm, withApp } from './electronApp'

// Importing Spells with their details (#488, ADR-0041): one without an area comes in too, and one an older version imported is filled in.

const shots = process.env.E2E_SHOTS

const WAVE = { name: 'Tidal Spray', shape: 'line' as const, size: 60, width: 5, damageType: 'acid' as const, duration: 'Instantaneous', text: 'It sprays acid, for 6d6 acid damage.', source: 'HB' }
/** Invented spells as a 5etools homebrew file has them. */
const FILE = {
  spell: [
    { name: 'Ember Burst', source: 'HB', level: 3, time: [{ number: 1, unit: 'action' }], range: { type: 'point', distance: { type: 'feet', amount: 150 } }, duration: [{ type: 'instant' }], savingThrow: ['dexterity'], entries: ['Embers fly in a 30-foot-radius sphere, for {@damage 10d6} fire damage.'], damageInflict: ['fire'] },
    { name: 'Guiding Touch', source: 'HB', level: 0, time: [{ number: 1, unit: 'bonus' }], range: { type: 'point', distance: { type: 'touch' } }, duration: [{ type: 'timed', duration: { type: 'minute', amount: 1 }, concentration: true }], entries: ['One willing creature you touch finds its way.'] },
    { name: 'Tidal Spray', source: 'HB', level: 4, time: [{ number: 1, unit: 'action' }], range: { type: 'line', distance: { type: 'feet', amount: 60 } }, duration: [{ type: 'instant' }], savingThrow: ['dexterity'], entries: ['It sprays acid, for {@damage 6d6} acid damage.'], damageInflict: ['acid'] },
  ],
}

for (const [width, height] of [[1280, 800], [1920, 1080]] as const)
  test(`an import adds Spells without an area, fills in the ones it knows and says so, at ${width}x${height} (#488)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      const userData = await app.evaluate(({ app }) => app.getPath('userData'))
      const [from, to] = [join(userData, 'spells-hb.json'), join(userData, 'exported.json')]
      writeFileSync(from, JSON.stringify(FILE))
      await dm.evaluate((spell) => window.dndSplitter.library({ type: 'createSpell', spell }), WAVE)
      const pick = (path: string) =>
        app.evaluate(({ dialog }, filePaths) => {
          dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog
        }, [path])
      await app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
      }, to)
      const spells = () => dm.evaluate(() => window.dndSplitter.loadLibrary().then((r) => (r.ok ? r.library.spells : [])))

      const vault = await openVault(dm)
      const transfer = await openTransfer(dm)
      const press = (name: string, format = '5etools') => transfer.locator('.library-transfer .row', { hasText: format }).getByRole('button', { name }).click()
      const report = transfer.locator('.library-report')
      await pick(from)
      await press('Import…')

      // One line sums it up, and each Spell has a row that says what was done with it.
      await expect(report.locator(':scope > .row > span')).toHaveText('Imported 2 Spells, 1 Spell filled in')
      await expect(report.locator('summary')).toHaveText('spells-hb.json: 2 Spells added, 1 Spell filled in')
      const rows = report.getByRole('listitem')
      await expect(rows).toHaveText(['Ember Burst', 'Guiding Touch', 'Tidal SprayFilled in: level, casting time, range, save'])
      const filled = rows.nth(2).locator('span')
      await expect(filled.first()).toHaveCSS('color', await themeColour(dm, 'text'))
      await expect(filled.last()).toHaveCSS('color', await themeColour(dm, 'muted'))
      const [vaultBox, name, what, ...rowBoxes] = await Promise.all([vault, filled.first(), filled.last(), rows.nth(0), rows.nth(1), rows.nth(2)].map(box))
      expect(apart(name!, what!)).toBe(true)
      for (const row of rowBoxes) expect(inside(row, vaultBox!)).toBe(true)
      for (const part of [name!, what!]) expect(inside(part, rowBoxes[2]!)).toBe(true)
      expect(apart(rowBoxes[0]!, rowBoxes[1]!) && apart(rowBoxes[1]!, rowBoxes[2]!)).toBe(true)
      expect(await cutOff(report)).toEqual([])
      if (shots) await dm.screenshot({ path: `${shots}/spell-import-${width}.png`, animations: 'disabled' })

      // What was there keeps its area, and has the details; the one without an area is listed without Place.
      expect((await spells()).find((s) => s.name === 'Tidal Spray')).toEqual({ ...WAVE, id: 'tidal-spray', level: 4, castingTime: '1 action', range: 'Self (60-ft line)', save: 'Dex' })
      expect((await spells()).find((s) => s.name === 'Guiding Touch')).toEqual({ id: 'guiding-touch', name: 'Guiding Touch', level: 0, castingTime: '1 bonus action', range: 'Touch', duration: 'Up to 1 minute', concentration: true, text: FILE.spell[1]!.entries[0], source: 'HB' })
      await openVault(dm, 'Spells')
      await vaultSearch(dm).fill('guiding touch')
      await expect(vaultRow(dm, 'Guiding Touch')).toContainText('No area')
      await expect(vaultPlace(dm, 'Guiding Touch')).toHaveCount(0)
      await vaultSearch(dm).fill('tidal')
      await expect(vaultPlace(dm, 'Tidal Spray')).toBeVisible()

      // The same file again, and the Library exported and imported again in each format, have nothing to add.
      const before = await spells()
      await vaultSearch(dm).fill('')
      await vaultSection(dm, 'Import and export').click()
      await press('Import…')
      await expect(report).toContainText('Imported 0 Stat Blocks, 3 already in the Library')
      await pick(to)
      for (const format of ['5etools', 'Open5e', 'Improved Initiative']) {
        await press('Export…', format)
        await expect(report).toContainText('and 3 Spells to')
        await press('Import…', format)
        await expect(report.getByRole('listitem').filter({ hasText: /^(Ember Burst|Guiding Touch|Tidal Spray)Already in the Library$/ })).toHaveCount(3)
        expect(await spells()).toEqual(before)
      }

      // A file that only fills in says that, and not that it imported nothing.
      await dm.evaluate(() => window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Old Hum', text: 'It hums.', source: 'HB' } }))
      writeFileSync(from, JSON.stringify({ spell: [{ name: 'Old Hum', source: 'HB', level: 1, entries: ['It hums.'] }] }))
      await pick(from)
      await press('Import…')
      await expect(report.locator(':scope > .row > span')).toHaveText('Filled in 1 Spell')
      await expect(report.locator('summary')).toHaveText('spells-hb.json: 1 Spell filled in')
      await expect(rows).toHaveText(['Old HumFilled in: level'])
      if (shots) await dm.screenshot({ path: `${shots}/spell-import-filled-${width}.png`, animations: 'disabled' })
    }))
