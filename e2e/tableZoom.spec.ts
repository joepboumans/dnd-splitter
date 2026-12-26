import { expect, test } from '@playwright/test'
import { pickTool, readUnsent, sendWarning, tableZoom, toolOptions } from './dmPanels'
import { barePoint, showTableViewWindow, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the DM zooms the Table View window away from Table Scale and back, with the Table Zoom amber while it is off (ADR 0009)', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(1400, 1400, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Table Zoom' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    }, png)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    const playersZoom = () => player.evaluate(() => window.__playerModel?.tableViewRect.zoom)
    await expect.poll(playersZoom).toBe(1)
    const zoom = tableZoom(dm)
    const amber = 'rgb(250, 179, 135)'
    await expect(zoom.now).toHaveText('1×')
    await expect(zoom.now).not.toHaveCSS('color', amber)

    // `-` steps out to the next notch; the Table Zoom is amber before Send, and players see it only after.
    const { x, y } = await barePoint(dm)
    await dm.mouse.click(x, y)
    await dm.keyboard.press('-')
    await expect(zoom.now).toHaveText('½×')
    await expect(zoom.now).toHaveCSS('color', amber)
    await expect.poll(playersZoom).toBe(1)
    await send.click()
    await expect.poll(playersZoom).toBe(0.5)

    // The Table View tool's options: the slider and Fit Map.
    await pickTool(dm, 'Table View')
    const options = toolOptions(dm, 'Table View')
    await expect(options.getByText('½×', { exact: true })).toBeVisible()
    await options.getByRole('button', { name: 'Fit Map' }).click()
    await send.click()
    await expect.poll(async () => player.evaluate(() => window.__playerModel?.tableViewRect.mapRect.height)).toBeCloseTo(1400, 0)

    // `0` is back to Table Scale; the Send box says players are not there until that is Sent too.
    await dm.keyboard.press('0')
    await expect(zoom.now).toHaveText('1×')
    await expect(zoom.now).not.toHaveCSS('color', amber)
    await expect(await readUnsent(dm)).toHaveText(/^Unsent: .*\.$/)
    await expect(sendWarning(dm)).toHaveText(/^Players are still at .*×, not Table Scale\.$/)
    await send.click()
    await expect.poll(playersZoom).toBe(1)
  }))
