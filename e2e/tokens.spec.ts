import { expect, test } from '@playwright/test'
import { mapFit, showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('a Token placed from the Library in a hidden Area reaches the Player Screen only after reveal and Send', () =>
  withApp(async (app, dm) => {
    // The Map is fitted to the view when it arrives, so let the view come up, with the Library open, first.
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await expect(library.getByRole('searchbox', { name: 'Search the Library' })).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Den', shapes: [{ kind: 'rectangle', from: { x: 140, y: 140 }, to: { x: 420, y: 420 } }] })
    }, png)

    // Pick the Goblin and click once inside the Den; Esc stops placing.
    await library.getByRole('searchbox', { name: 'Search the Library' }).fill('goblin')
    await library.getByRole('button', { name: 'Place Goblin', exact: true }).click()
    await expect(dm.locator('.sidebar').getByText('Placing Goblin')).toBeVisible()
    const { onCanvas } = await mapFit(dm)
    await dm.locator('.map-host canvas').click({ position: onCanvas(250, 260) })
    await dm.keyboard.press('Escape')

    const sidebar = dm.locator('.sidebar')
    const tokens = sidebar.getByRole('region', { name: 'Tokens' })
    await expect(tokens.getByText('Goblin 1', { exact: true })).toBeVisible()

    // Sent while the Den is hidden: players see no Token.
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length ?? null)).toBe(0)

    // Revealing the Den is an Unsent Change; only the Send shows players the Goblin, as its Token Label only.
    await sidebar.getByRole('region', { name: 'Areas', exact: true }).getByRole('button', { name: 'Reveal Den' }).click()
    await expect(dm.getByRole('button', { name: 'Send 1 change' })).toBeVisible()
    expect(await player.evaluate(() => window.__playerModel?.tokens.length)).toBe(0)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect
      .poll(() => player.evaluate(() => window.__playerModel?.tokens ?? null))
      .toEqual([{ id: expect.any(String), label: 'G1', colour: '#5b8c3a', imageId: null, centre: { x: 245, y: 245 }, diameterPx: 70 }])

    if (process.env.TOKENS_SCREENSHOT) {
      await tokens.getByText('Goblin 1', { exact: true }).click()
      await dm.screenshot({ path: `${process.env.TOKENS_SCREENSHOT}-dm.png` })
      await player.screenshot({ path: `${process.env.TOKENS_SCREENSHOT}-player.png` })
    }
  }))
