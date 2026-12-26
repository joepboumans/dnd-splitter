import { expect, test } from '@playwright/test'
import { openAreas, openTableViewSettings } from './dmPanels'
import { showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { playerPixel } from './pixels'
import { solidPng } from './pngFixture'

// 30 x 20 Squares of 70 px: a 3:2 Map, so fitted to the 16:9 Table Display it leaves a band past each side edge.
const MAP = { width: 2100, height: 1400 }
const GREEN: [number, number, number] = [60, 90, 60]

const near = (rgb: number[], want: number[]) => rgb.every((v, i) => Math.abs(v - want[i]) <= 8)

test('a revealed Inverse Area shows the Backdrop past the Map edge, in the colour sampled from it or picked by the DM', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(MAP.width, MAP.height, GREEN)]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Village' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'fitTableViewRectToMap' })
    }, png)

    // The default colour is sampled from the Map's outermost Squares, once the DM View has decoded the Map: on a
    // cold start that can take a while.
    const openMenu = async () => (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    await openMenu()
    const backdrop = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' }).getByRole('region', { name: 'Backdrop' })
    await expect(backdrop.locator('input[type=color]')).toHaveValue('#3c5a3c', { timeout: 15_000 })

    // No Inverse Area: Fog over the Map, and past its edge stays black, as before.
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await openMenu()
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(async () => near(await playerPixel(player, dm, 0.5, 0.5), [0, 0, 0]), { timeout: 10_000 }).toBe(false)
    expect(near(await playerPixel(player, dm, 0.03, 0.5), [0, 0, 0])).toBe(true)

    // A hidden Inverse Area puts Fog past the edge; the DM picks a colour, which is one Unsent Change.
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'addArea', name: 'Outside', inverse: true, shapes: [{ kind: 'rectangle', from: { x: 980, y: 630 }, to: { x: 1120, y: 770 } }] })
      await api.dispatch({ type: 'send' })
      await api.dispatch({ type: 'setBackdropColour', colour: '#c03030' })
    })
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await expect(backdrop.getByText('unsent', { exact: true })).toBeVisible()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.areas[0]?.inverse ?? null)).toBe(true)
    expect(near(await playerPixel(player, dm, 0.03, 0.5), [192, 48, 48])).toBe(false)

    // Revealed and Sent: players see the picked Backdrop past the Map edge.
    await (await openAreas(dm)).getByRole('button', { name: 'Reveal Outside' }).click()
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.backdropColour ?? null)).toBe('#c03030')
    await expect.poll(async () => near(await playerPixel(player, dm, 0.03, 0.5), [192, 48, 48]), { timeout: 10_000 }).toBe(true)
    expect(near(await playerPixel(player, dm, 0.97, 0.5), [192, 48, 48])).toBe(true)

    // Reset samples the Map edge again. The list took the menu's place under the Dock.
    await openMenu()
    await backdrop.getByRole('button', { name: 'Reset' }).click()
    await expect(backdrop.locator('input[type=color]')).toHaveValue('#3c5a3c')
  }))
