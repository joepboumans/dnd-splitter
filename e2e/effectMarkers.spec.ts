import { expect, test } from '@playwright/test'
import { browserWindowShowing, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('an Effect Marker is dragged out from its Origin; a click places the default size', () =>
  withApp(async (app, dm) => {
    // The Map is fitted to the view on import, so let the window finish maximizing first.
    const dmWindow = await browserWindowShowing(app, 'dm.html')
    await expect.poll(() => dmWindow.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.waitForTimeout(300)
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Markers' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    }, png)

    // Screen position of a Map point; the Map is fitted to the view at 95% once it arrives.
    await dm.waitForTimeout(300)
    const fit = await dm.evaluate(() => {
      const canvas = document.querySelector('.map-host canvas')!.getBoundingClientRect()
      const zoom = Math.min(canvas.width / 700, canvas.height / 700) * 0.95
      return { left: canvas.left, top: canvas.top, zoom, x0: (canvas.width - 700 * zoom) / 2, y0: (canvas.height - 700 * zoom) / 2 }
    })
    const screen = (x: number, y: number) => ({ x: fit.left + fit.x0 + x * fit.zoom, y: fit.top + fit.y0 + y * fit.zoom })

    const rail = dm.getByRole('navigation', { name: 'Tools' })
    const tool = (name: string) => rail.getByRole('button', { name, exact: true })
    const sidebar = dm.locator('.sidebar')
    const selected = sidebar.getByRole('region', { name: 'Selected Effect Marker' })
    const size = selected.getByRole('spinbutton').nth(0)
    await tool('Cone').click()

    // Press near a Grid corner, drag 4 Squares down-right: a 20 ft cone at 45°.
    const from = screen(143, 138)
    const to = screen(140 + 198, 140 + 198)
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down()
    await dm.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
    await dm.mouse.move(to.x, to.y, { steps: 4 })
    await dm.mouse.up()
    await expect(selected.getByRole('heading', { name: 'Cone' })).toBeVisible()
    await expect(size).toHaveValue('20')
    await expect(selected.getByRole('spinbutton').nth(1)).toHaveValue('45')

    // The tool stays active; a click without a drag places the default size.
    await expect(tool('Cone')).toHaveAttribute('aria-pressed', 'true')
    const click = screen(420, 420)
    await dm.mouse.click(click.x, click.y)
    await expect(size).toHaveValue('15')

    // Each creation is one undo step: the new marker goes, so the panel falls back to the Cone tool's options.
    await dm.getByRole('button', { name: 'Undo' }).click()
    await expect(sidebar.getByRole('region', { name: 'Cone options' })).toBeVisible()

    // Esc returns to Select, where the Effect Markers list shows the first marker only.
    await dm.keyboard.press('Escape')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    const listed = sidebar.getByRole('region', { name: 'Effect Markers' }).getByRole('listitem')
    await expect(listed).toHaveCount(1)
    await expect(listed).toContainText('Cone · 20 ft')
  }))
