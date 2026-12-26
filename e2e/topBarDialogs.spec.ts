import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { closeOnThisMap, fileDialog, openOnThisMap, panelButton, tableViewSettingsDialog } from './dmPanels'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the File button opens a Project dialog that Esc, a click outside or a finished action closes', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Dialog test' }), png)

    // Project files live behind the Dock's File button, not in On this Map; the window title carries the
    // Project's name and save status (ADR-0033).
    await expect((await openOnThisMap(dm)).getByRole('button', { name: 'Save as…' })).toHaveCount(0)
    await closeOnThisMap(dm)
    await expect(dm).toHaveTitle('Dialog test — All changes saved')

    const file = fileDialog(dm)
    await panelButton(dm, 'File').click()
    await expect(file).toBeVisible()
    await expect(file.getByText('Dialog test')).toBeVisible()
    await expect(file.getByText(/Not saved to a file yet/)).toBeVisible()
    await expect(file.getByText('All changes saved')).toBeVisible()
    for (const action of ['Import Map…', 'Open…', 'Save as…', 'Appearance…']) await expect(file.getByRole('button', { name: action })).toBeVisible()

    await dm.keyboard.press('Escape')
    await expect(file).toBeHidden()

    await panelButton(dm, 'File').click()
    await expect(file).toBeVisible()
    await dm.mouse.click(5, 300)
    await expect(file).toBeHidden()

    // The native file picker can't be driven here, so cancel it straight away; the action still finishes.
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = (async () => ({ canceled: true, filePaths: [] })) as typeof dialog.showOpenDialog
    })
    await panelButton(dm, 'File').click()
    await file.getByRole('button', { name: 'Open…' }).click()
    await expect(file).toBeHidden()

    // A save error shows as a toast and a warning dot on the File button.
    const dot = panelButton(dm, 'File').locator('.warning-dot')
    await expect(dot).toHaveCount(0)
    // With a file in place of the unsaved-Projects folder, the next autosave fails (Windows has no read-only folders).
    const unsaved = join(await app.evaluate(({ app }) => app.getPath('userData')), 'unsaved')
    renameSync(unsaved, `${unsaved}-aside`)
    writeFileSync(unsaved, '')
    try {
      await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } }))
      await expect(dm).toHaveTitle(/^Dialog test — Autosave failed/)
      await expect(dm.getByRole('alert')).toContainText('Autosave failed')
      // A red dot in the button's top right corner.
      await expect(dot).toHaveCSS('background-color', 'rgb(243, 139, 168)')
      const [d, b] = [(await dot.boundingBox())!, (await panelButton(dm, 'File').boundingBox())!]
      expect([d.width, d.height]).toEqual([8, 8])
      expect(b.x + b.width - d.x - d.width).toBeLessThan(6)
      expect(d.y - b.y).toBeLessThan(6)
    } finally {
      rmSync(unsaved)
      renameSync(`${unsaved}-aside`, unsaved)
    }
  }))

test('the Table View settings button opens its dialog', () =>
  withApp(async (_app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Dialog test' }), png)

    const lists = await openOnThisMap(dm)
    await expect(lists.getByRole('button', { name: 'Show Table View' })).toHaveCount(0)
    await expect(lists.getByRole('group', { name: 'Grid' })).toHaveCount(0)
    await closeOnThisMap(dm)

    const settings = tableViewSettingsDialog(dm)
    await panelButton(dm, 'Table View settings').click()
    await expect(settings).toBeVisible()
    await expect(settings.getByRole('button', { name: 'Show Table View' })).toBeVisible()
    await expect(settings.getByLabel('Table Display')).toBeVisible()
    await expect(settings.getByRole('button', { name: 'Identify' })).toBeVisible()
    await expect(settings.getByLabel('Diagonal', { exact: true })).toBeVisible()
    await expect(settings.getByText(/^≈ \d+ PPI · \d+ × \d+ of the Map's \d+ × \d+ Squares$/)).toBeVisible()

    // With a second monitor the app picks that as the Table Display.
    await settings.getByLabel('Table Display').selectOption('')
    // Windowed, the typed resolution is Table Scale's only source, and there is nothing detected to go back to.
    // With nothing typed it keeps the resolution last detected, and says so rather than passing it off as typed.
    await expect(settings.getByRole('button', { name: 'Use detected' })).toBeDisabled()
    await expect(settings.getByLabel('Resolution source')).toHaveText('last detected')
    await expect(settings.getByText(/keeps the one last detected/)).toBeVisible()
    const diagonal = settings.getByLabel('Diagonal', { exact: true })
    await diagonal.fill('40')
    await diagonal.press('Enter')
    await settings.getByLabel('Resolution width').fill('3200')
    await settings.getByLabel('Resolution height').fill('2400')
    await settings.getByLabel('Resolution height').press('Enter')
    // 3200x2400 on a 40" diagonal is exactly 100 PPI, 32 x 24 Squares; the readout also gives the Map's size.
    const readout = settings.getByText(/^≈ 100 PPI · 32 × 24 of the Map's \d+ × \d+ Squares$/)
    await expect(readout).toBeVisible()
    await expect(settings.getByLabel('Resolution source')).toHaveText('typed')

    // The diagonal defaults to inches; the toggle shows the same diagonal in cm without changing Table Scale.
    await expect(settings.getByRole('button', { name: 'in', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await settings.getByRole('button', { name: 'cm', exact: true }).click()
    await expect(diagonal).toHaveValue('101.6')
    await expect(readout).toBeVisible()

    // Settings apply straight from the dialog.
    const playerGrid = settings.getByRole('button', { name: 'Grid in the Table View window' })
    const wasOn = await playerGrid.getAttribute('aria-pressed')
    await playerGrid.click()
    await expect(playerGrid).toHaveAttribute('aria-pressed', wasOn === 'true' ? 'false' : 'true')
    // Each says on hover which window it is for, and its name keeps the label the DM sees.
    await expect(playerGrid).toHaveAttribute('title', 'Grid in the Table View window')
    await expect(playerGrid).toHaveText('Table View')
    const dmGrid = settings.getByRole('button', { name: 'Grid in the DM View' })
    await expect(dmGrid).toHaveAttribute('title', 'Grid in the DM View')
    await expect(dmGrid).toHaveText('DM View')

    // Flip text is a toggle button beside the strip's edge.
    const flip = settings.getByRole('button', { name: 'Flip text' })
    await expect(flip).toHaveAttribute('aria-pressed', 'false')
    await flip.click()
    await expect(flip).toHaveAttribute('aria-pressed', 'true')
    await expect(settings.getByRole('checkbox')).toHaveCount(0)

    await dm.keyboard.press('Escape')
    await expect(settings).toBeHidden()
  }))

test('in the File dialog Updates is Automatic or Manual, and Check now says what it found (#281)', () =>
  withApp(async (_app, dm) => {
    const file = fileDialog(dm)
    await panelButton(dm, 'File').click()
    const updates = file.getByRole('group', { name: 'Updates' })
    await expect(updates.getByRole('button', { name: 'Automatic' })).toHaveAttribute('aria-pressed', 'true')

    await updates.getByRole('button', { name: 'Manual' }).click()
    await expect(updates.getByRole('button', { name: 'Manual' })).toHaveAttribute('aria-pressed', 'true')
    await expect(updates.getByRole('button', { name: 'Automatic' })).toHaveAttribute('aria-pressed', 'false')

    // A build that is not packaged has nothing to update, and says so.
    await file.getByRole('button', { name: 'Check now' }).click()
    await expect(file.getByRole('status')).toHaveText('Updates aren’t available in a development run')
  }))
