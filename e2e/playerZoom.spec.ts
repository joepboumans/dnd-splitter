import { expect, test } from '@playwright/test'
import { showTableViewWindow, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the DM zooms the Table View window away from Table Scale and back, with a warning while it is off (ADR 0009)', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(1400, 1400, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Player Zoom' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    }, png)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    const playersZoom = () => player.evaluate(() => window.__playerModel?.tableViewRect.zoom)
    await expect.poll(playersZoom).toBe(1)
    const badge = dm.locator('.zoom-badge')
    await expect(badge).toHaveCount(0)

    // `-` steps out to the next notch; the warning shows before Send, and players see it only after.
    await dm.locator('.map-host canvas').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('-')
    await expect(badge).toHaveText('Table Zoom ½× · 0 for Table Scale')
    await expect.poll(playersZoom).toBe(1)
    await send.click()
    await expect.poll(playersZoom).toBe(0.5)

    // The Table View tool's options: the slider and Fit Map.
    await dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Table View', exact: true }).click()
    const options = dm.locator('.sidebar').getByRole('region', { name: 'Table View options' })
    await expect(options.getByText('½×', { exact: true })).toBeVisible()
    await options.getByRole('button', { name: 'Fit Map' }).click()
    await send.click()
    await expect.poll(async () => player.evaluate(() => window.__playerModel?.tableViewRect.mapRect.height)).toBeCloseTo(1400, 0)

    // `0` is back to Table Scale; the warning stays until that is Sent too.
    await dm.keyboard.press('0')
    await expect(badge).toHaveText(/^Players still at .* · Send for Table Scale$/)
    await send.click()
    await expect.poll(playersZoom).toBe(1)
    await expect(badge).toHaveCount(0)
  }))
