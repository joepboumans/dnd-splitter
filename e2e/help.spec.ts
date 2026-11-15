import { expect, test } from '@playwright/test'
import { showPlayerScreen, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the help opens from the rail and with ?, and ? closes it again', () =>
  withApp(async (_app, dm) => {
    const help = dm.getByRole('dialog', { name: 'Help' })
    const button = dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Help', exact: true })

    // The help button is not a tool: the rail still has its tools, and Select stays the active one.
    await button.click()
    await expect(help).toBeVisible()
    for (const section of ['Tools', 'General', 'Player Viewport and Player Zoom', 'Areas', 'Effect Markers', 'Tokens', 'Combat', 'View', 'Player Screen']) {
      await expect(help.getByRole('heading', { name: section, exact: true })).toBeVisible()
    }
    await expect(help.getByRole('row', { name: /^C Calibrate/ })).toBeVisible()
    await expect(help.getByRole('row', { name: /^N Next turn/ })).toBeVisible()
    await expect(help.getByRole('row', { name: /^T Open or close the Combat Tracker/ }).first()).toBeVisible()
    await dm.mouse.click(5, 300)
    await expect(help).toBeHidden()

    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('?')
    await expect(help).toBeVisible()
    await dm.keyboard.press('?')
    await expect(help).toBeHidden()
  }))

test('with the help open, Esc only closes it and Enter does not Send', () =>
  withApp(async (_app, dm) => {
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Help' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 350, y: 350 }, to: { x: 630, y: 630 } }] })
    }, png)
    await showPlayerScreen(dm)
    const sidebar = dm.locator('.sidebar')
    const help = dm.getByRole('dialog', { name: 'Help' })
    const send = dm.getByRole('button', { name: /^Send/ })

    await sidebar.getByRole('region', { name: 'Areas', exact: true }).getByText('Crypt').click()
    const selected = sidebar.getByRole('region', { name: 'Selected Area' })
    await expect(selected).toBeVisible()

    await dm.keyboard.press('?')
    await expect(help).toBeVisible()
    await dm.keyboard.press('Enter')
    await expect(send).toBeEnabled()

    await dm.keyboard.press('Escape')
    await expect(help).toBeHidden()
    await expect(selected).toBeVisible()
    await expect(send).toBeEnabled()
  }))
