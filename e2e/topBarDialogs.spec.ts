import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the File button opens a Project dialog that Esc, a click outside or a finished action closes', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Dialog test' }), png)

    // Project files live behind the File button, not in the sidebar; the save status stays in the top bar.
    await expect(dm.locator('.sidebar').getByRole('button', { name: 'Save as…' })).toHaveCount(0)
    await expect(dm.locator('.toolbar').getByText('All changes saved')).toBeVisible()

    const file = dm.getByRole('dialog', { name: 'File' })
    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await expect(file).toBeVisible()
    await expect(file.getByText('Dialog test')).toBeVisible()
    await expect(file.getByText(/Not saved to a file yet/)).toBeVisible()
    await expect(file.getByText('All changes saved')).toBeVisible()
    for (const action of ['Import Map…', 'Open…', 'Save as…']) await expect(file.getByRole('button', { name: action })).toBeVisible()

    await dm.keyboard.press('Escape')
    await expect(file).toBeHidden()

    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await expect(file).toBeVisible()
    await dm.mouse.click(5, 300)
    await expect(file).toBeHidden()

    // The native file picker can't be driven here, so cancel it straight away; the action still finishes.
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = (async () => ({ canceled: true, filePaths: [] })) as typeof dialog.showOpenDialog
    })
    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await file.getByRole('button', { name: 'Open…' }).click()
    await expect(file).toBeHidden()
  }))

test('the Player Screen button opens a dialog with the Player Screen settings', () =>
  withApp(async (_app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Dialog test' }), png)

    await expect(dm.locator('.sidebar').getByRole('button', { name: 'Show Player Screen' })).toHaveCount(0)
    await expect(dm.locator('.sidebar').getByText('Grid on Player Screen')).toHaveCount(0)

    const settings = dm.getByRole('dialog', { name: 'Player Screen' })
    await dm.getByRole('button', { name: 'Player Screen', exact: true }).click()
    await expect(settings).toBeVisible()
    await expect(settings.getByRole('button', { name: 'Show Player Screen' })).toBeVisible()
    await expect(settings.getByLabel('Player Display')).toBeVisible()
    await expect(settings.getByRole('button', { name: 'Identify' })).toBeVisible()
    await expect(settings.getByLabel('Diagonal', { exact: true })).toBeVisible()
    await expect(settings.getByText(/^≈ \d+ PPI · \d+ × \d+ of the Map's \d+ × \d+ Squares$/)).toBeVisible()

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
    const playerGrid = settings.getByLabel('Grid on Player Screen')
    const wasOn = await playerGrid.isChecked()
    await playerGrid.click()
    await expect(playerGrid).toBeChecked({ checked: !wasOn })
    await expect(settings.getByLabel('Grid on DM Screen')).toBeVisible()

    await dm.keyboard.press('Escape')
    await expect(settings).toBeHidden()
  }))
