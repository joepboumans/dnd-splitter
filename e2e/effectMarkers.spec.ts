import { expect, test } from '@playwright/test'
import { browserWindowShowing, mapFit, withApp, effectMarkersButton, pickEffectMarkerTool } from './electronApp'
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
    const screen = (await mapFit(dm)).onPage

    const rail = dm.getByRole('navigation', { name: 'Tools' })
    const tool = (name: string) => rail.getByRole('button', { name, exact: true })
    const sidebar = dm.locator('.sidebar')
    const selected = dm.getByRole('region', { name: 'Selected Effect Marker' })
    const size = selected.getByRole('spinbutton').nth(0)
    await pickEffectMarkerTool(dm, 'Cone')

    // Press near a Grid corner, drag 4 Squares down-right: a 20 ft cone at 45°.
    const from = screen(143, 138)
    const to = screen(140 + 198, 140 + 198)
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down()
    await dm.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
    await dm.mouse.move(to.x, to.y, { steps: 4 })
    await dm.mouse.up()
    await expect(selected.getByText('Cone', { exact: true })).toBeVisible()
    // The Map box edits it, so the right panel keeps what it showed.
    await expect(sidebar.getByRole('region', { name: 'Effect Markers' })).toBeVisible()
    await expect(size).toHaveValue('20')
    await expect(selected.getByRole('spinbutton').nth(1)).toHaveValue('45')

    // Back in Select with the new marker selected. A click without a drag places the default size; with Alt held at
    // release the tool stays active.
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    await pickEffectMarkerTool(dm, 'Cone')
    const click = screen(420, 420)
    await dm.mouse.move(click.x, click.y)
    await dm.mouse.down()
    await dm.keyboard.down('Alt')
    await dm.mouse.up()
    await dm.keyboard.up('Alt')
    await expect(size).toHaveValue('15')
    await expect(effectMarkersButton(dm)).toHaveAttribute('title', /^Cone · /)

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
