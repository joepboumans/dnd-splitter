import { expect, test, type Page } from '@playwright/test'
import { mapFit, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { playerRow } from './pixels'
import { solidPng } from './pngFixture'

// 30 x 20 Squares of 70 px, pale so the dark Fog is told apart from it by brightness. No Areas (ADR-0030).
const MAP = { width: 2100, height: 1400 }
const PALE: [number, number, number] = [230, 230, 230]
const FOG_AT_MOST = 80
const MAP_AT_LEAST = 215
/** A gap in the cover, 6 x 4 Squares, centred in the Table View rectangle. */
const GAP = { from: { x: 840, y: 560 }, to: { x: 1260, y: 840 } }

/** The green of the Table View window's middle, and of its left edge, which stays under Fog. */
async function seenByPlayers(player: Page, dm: Page): Promise<{ middle: number; edge: number }> {
  const row = await playerRow(player, dm, 0.5)
  return { middle: row[Math.round(row.length / 2)][1], edge: row[Math.round(row.length * 0.03)][1] }
}

// Each look at the Table View window is a full screenshot, a few seconds on Xvfb.
test.setTimeout(180_000)

test('on a Map with no Areas the Fog tool clears a gap players see after Send; Shift+drag fogs it back and Undo clears it again', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(MAP.width, MAP.height, PALE)]
    await dm.evaluate(
      async ({ bytes, centre }) => {
        const api = window.dndSplitter
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Ruins' })
        await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
        await api.dispatch({ type: 'centreTableViewRect', centre })
      },
      { bytes: png, centre: { x: MAP.width / 2, y: MAP.height / 2 } },
    )
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    await expect.poll(async () => (await seenByPlayers(player, dm)).middle, { timeout: 30_000 }).toBeLessThanOrEqual(FOG_AT_MOST)

    const { onPage } = await mapFit(dm, MAP.width, MAP.height)
    const drag = async (shift: boolean) => {
      const from = onPage(GAP.from.x + 10, GAP.from.y + 10)
      const to = onPage(GAP.to.x - 10, GAP.to.y - 10)
      await dm.mouse.move(from.x, from.y)
      if (shift) await dm.keyboard.down('Shift')
      await dm.mouse.down()
      await dm.mouse.move(to.x, to.y, { steps: 4 })
      await dm.mouse.up()
      if (shift) await dm.keyboard.up('Shift')
    }

    await dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Fog', exact: true }).click()
    const options = dm.locator('.sidebar').getByRole('region', { name: 'Fog options' })
    await expect(options.getByRole('button', { name: 'Rectangle', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await drag(false)
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await send.click()
    await expect.poll(async () => (await seenByPlayers(player, dm)).middle, { timeout: 30_000 }).toBeGreaterThanOrEqual(MAP_AT_LEAST)
    expect((await seenByPlayers(player, dm)).edge).toBeLessThanOrEqual(FOG_AT_MOST)

    await drag(true)
    await send.click()
    await expect.poll(async () => (await seenByPlayers(player, dm)).middle, { timeout: 30_000 }).toBeLessThanOrEqual(FOG_AT_MOST)

    await dm.keyboard.press('Control+z')
    await send.click()
    await expect.poll(async () => (await seenByPlayers(player, dm)).middle, { timeout: 30_000 }).toBeGreaterThanOrEqual(MAP_AT_LEAST)

    // F again switches to the Fog brush; [ and ] change its size, shown in the panel.
    await dm.keyboard.press('f')
    await expect(options.getByRole('button', { name: 'Brush', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await dm.keyboard.press(']')
    await expect(options.getByLabel('Brush radius')).toHaveText('radius 7.5 ft')
    await options.getByRole('button', { name: 'Fog everything' }).click()
    // With no Clearings left there is nothing to fog.
    await expect(options.getByRole('button', { name: 'Fog everything' })).toBeDisabled()
    await send.click()
    await expect.poll(async () => (await seenByPlayers(player, dm)).middle, { timeout: 30_000 }).toBeLessThanOrEqual(FOG_AT_MOST)
  }))
