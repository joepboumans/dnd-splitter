import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import { openSheetSection, selectedDetails, setDetailsWidth, sheetSection, turnBox } from './dmPanels'
import { mapFollowed, openNarrowCombatTracker, resizeDm, settled, startCombat, withApp } from './electronApp'
import { drawArt, drawSheets, px, type Sheet, SIZES, SQUARE } from './pictures'
import { dispatch } from './pixels'

/**
 * Not a test of behaviour: pictures of a PC's Character Sheet in the Details (#393) and in its window (#402), for the DM to judge by eye: a PC with a
 * full sheet, one without and one whose PDF changed, in and out of Combat, at both sizes; then contact sheets:
 *
 *   E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/sheetPictures.spec.ts
 *
 * Look at `<folder>/sheets` first; the pictures themselves are in `<folder>/1280x800` and `<folder>/1920x1080`, named by the
 * size of the window, frame included. Without `E2E_SHOTS` it is skipped.
 */
const shots = process.env.E2E_SHOTS

const row = (dm: Page, name: string) => dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name, exact: true })
const sheetOf = (dm: Page) => selectedDetails(dm).getByRole('article')

for (const size of SIZES) {
  const at = size.join('x')
  test(`Character Sheet pictures at ${at}`, { tag: '@pictures' }, async () => {
    test.skip(!shots, 'needs E2E_SHOTS')
    const folder = join(shots!, at)
    mkdirSync(folder, { recursive: true })
    const pdfs = mkdtempSync(join(tmpdir(), 'dnd-splitter-sheet-pictures-'))
    try {
      await withApp(async (app, dm) => {
        const save = async (name: string) => {
          await settled(dm)
          await dm.waitForTimeout(400)
          await dm.screenshot({ path: join(folder, `${name}.png`) })
        }
        /** The Details scrolled so that the sheet, with the line and buttons above it, is at their top. */
        const toSheet = () => selectedDetails(dm).locator('.pc-character-sheet').evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await resizeDm(app, dm, size[0], size[1])
        const { map } = await drawArt(dm, 'light')
        await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Ruined hall' }), map)
        await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
        await openNarrowCombatTracker(dm)
        // The width the column opens at (#392).
        await setDetailsWidth(dm, 340)
        await dm.evaluate(async ([x, y]) => {
          const api = window.dndSplitter
          const library = await api.loadLibrary()
          if (!library.ok) throw new Error(library.error)
          for (const [i, id] of ['ogre', 'goblin', 'goblin'].entries()) await api.dispatch({ type: 'addToken', statBlock: library.library.statBlocks.find((s) => s.id === id)!, at: { x: x + i * 200, y } })
          for (const name of ['Brannor', 'Aria', 'Mira']) await api.dispatch({ type: 'addPc', name })
        }, [px(9.5, 4.5).x, px(9.5, 4.5).y])
        for (const name of ['Brannor', 'Mira']) {
          const pdf = join(pdfs, `${name.toLowerCase()}.pdf`)
          writeFileSync(pdf, await characterSheetPdf(name === 'Mira' ? { fields: { 'PC Name': 'Mira Thorn' } } : {}))
          await app.evaluate(({ dialog }, path) => {
            dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as unknown as typeof dialog.showOpenDialog
          }, pdf)
          await row(dm, name).click()
          await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
          await expect(sheetOf(dm)).toBeVisible()
        }
        // The player levels up after the import.
        const later = Date.now() / 1000 + 5
        utimesSync(join(pdfs, 'mira.pdf'), later, later)
        await mapFollowed(dm)

        for (const combat of [false, true]) {
          const after = combat ? '-combat' : ''
          await dm.keyboard.press('Escape')
          if (combat) {
            await startCombat(dm)
            await expect(turnBox(dm)).toBeVisible()
          }
          await row(dm, 'Brannor').click()
          await expect(sheetOf(dm)).toBeVisible()
          await save(`full-sheet-top${after}`)
          await toSheet()
          await save(`full-sheet${after}`)
          await sheetSection(dm, 'Spells').evaluate((e) => e.scrollIntoView({ block: 'end' }))
          await save(`full-sheet-end${after}`)
          await row(dm, 'Aria').click()
          await expect(selectedDetails(dm).getByRole('button', { name: 'Import sheet…' })).toBeVisible()
          await save(`no-sheet${after}`)
          await row(dm, 'Mira').click()
          await expect(selectedDetails(dm).getByText('changed since this import')).toBeVisible()
          await toSheet()
          await save(`changed-pdf${after}`)
        }
        await row(dm, 'Brannor').click()
        for (const name of ['Skills', 'Feats', 'Spells'] as const) await openSheetSection(dm, name)
        await sheetSection(dm, 'Skills').evaluate((e) => e.scrollIntoView({ block: 'start' }))
        await save('full-sheet-opened-combat')
        await selectedDetails(dm).getByRole('button', { name: 'Open sheet' }).click()
        const inWindow = dm.getByRole('dialog', { name: 'Item window Brannor', exact: true })
        await expect(inWindow.getByRole('article')).toBeVisible()
        await save('sheet-window')
        await inWindow.getByRole('region', { name: 'Spells', exact: true }).evaluate((e) => e.scrollIntoView({ block: 'end' }))
        await save('sheet-window-end')
      })
    } finally {
      rmSync(pdfs, { recursive: true, force: true })
    }
  })
}

const sheet = (title: string, all: [string, string][]): Sheet => ({
  title,
  width: 1200,
  rows: all.map(([name, caption]) => SIZES.map((s): [string, string] => [`${caption}, ${s.join('x')}`, `${s.join('x')}/${name}.png`])),
})
const pcs = (after: string): [string, string][] => [
  [`full-sheet-top${after}`, 'A PC with a full sheet, as it opens'],
  [`full-sheet${after}`, 'The same, scrolled to its sheet'],
  [`full-sheet-end${after}`, 'The same, scrolled to its end'],
  [`no-sheet${after}`, 'A PC without a sheet'],
  [`changed-pdf${after}`, 'A PC whose PDF changed, scrolled to its sheet'],
]
const SHEETS: Record<string, Sheet> = {
  '01-combat': sheet('A PC’s Character Sheet in the Details, in Combat', [...pcs('-combat'), ['full-sheet-opened-combat', 'With Skills, Feats and Spells opened, scrolled to Skills']]),
  '02-no-combat': sheet('The same outside Combat', pcs('')),
  '03-window': sheet('The whole Character Sheet in its window', [['sheet-window', 'As it opens'], ['sheet-window-end', 'Scrolled to its end']]),
}

test('Character Sheet pictures: contact sheets', { tag: '@pictures' }, async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  await withApp(async (_app, dm) => expect(await drawSheets(dm, shots!, SHEETS)).toEqual([]))
})
