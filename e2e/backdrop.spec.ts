import { expect, test, type Page } from '@playwright/test'
import { showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

// 30 x 20 Squares of 70 px: a 3:2 Map, so fitted to the 16:9 Player Display it leaves a band past each side edge.
const MAP = { width: 2100, height: 1400 }
const GREEN: [number, number, number] = [60, 90, 60]

/** The colour players see at a fraction of the Player Screen's width and height. */
async function playerPixel(player: Page, dm: Page, fx: number, fy: number): Promise<number[]> {
  const shot = (await player.screenshot()).toString('base64')
  return dm.evaluate(
    async ({ shot, fx, fy }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${shot}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      return [...context.getImageData(Math.round(image.width * fx), Math.round(image.height * fy), 1, 1).data.slice(0, 3)]
    },
    { shot, fx, fy },
  )
}

const near = (rgb: number[], want: number[]) => rgb.every((v, i) => Math.abs(v - want[i]) <= 8)

test('a revealed Inverse Area shows the Backdrop past the Map edge, in the colour sampled from it or picked by the DM', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(MAP.width, MAP.height, GREEN)]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Village' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'fitPlayerViewportToMap' })
    }, png)

    // The default colour is sampled from the Map's outermost Squares, once the DM Screen has decoded the Map: on a
    // cold start that can take a while.
    const backdrop = dm.locator('.sidebar').getByRole('region', { name: 'Backdrop' })
    await expect(backdrop.locator('input[type=color]')).toHaveValue('#3c5a3c', { timeout: 15_000 })

    // No Inverse Area: Fog over the Map, and past its edge stays black, as before.
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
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
    await expect(dm.getByRole('button', { name: 'Send 1 change' })).toBeVisible()
    await expect(backdrop.getByText('unsent', { exact: true })).toBeVisible()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.areas[0]?.inverse ?? null)).toBe(true)
    expect(near(await playerPixel(player, dm, 0.03, 0.5), [192, 48, 48])).toBe(false)

    // Revealed and Sent: players see the picked Backdrop past the Map edge.
    await dm.locator('.sidebar').getByRole('region', { name: 'Areas', exact: true }).getByRole('button', { name: 'Reveal Outside' }).click()
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.backdropColour ?? null)).toBe('#c03030')
    await expect.poll(async () => near(await playerPixel(player, dm, 0.03, 0.5), [192, 48, 48]), { timeout: 10_000 }).toBe(true)
    expect(near(await playerPixel(player, dm, 0.97, 0.5), [192, 48, 48])).toBe(true)

    // Reset samples the Map edge again.
    await backdrop.getByRole('button', { name: 'Reset' }).click()
    await expect(backdrop.locator('input[type=color]')).toHaveValue('#3c5a3c')
  }))
