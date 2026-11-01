import { expect, test, type Page } from '@playwright/test'
import { showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

// 30 x 20 Squares of 70 px, so the Player Viewport (about 20 x 11 Squares) fits inside the Map.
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

const isMapGreen = (rgb: number[]) => rgb.every((v, i) => Math.abs(v - GREEN[i]) <= 6)

test('an Inverse Area made from the right panel reveals everything outside its Shapes, and is hit outside them', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(MAP.width, MAP.height, GREEN)]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Village' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      // The building: 2 x 2 Squares in the middle of the Map, where the Player Viewport is centred.
      await api.dispatch({ type: 'addArea', name: 'Outside', shapes: [{ kind: 'rectangle', from: { x: 980, y: 630 }, to: { x: 1120, y: 770 } }] })
      await api.dispatch({ type: 'centrePlayerViewport', centre: { x: 1050, y: 700 } })
    }, png)
    const sidebar = dm.locator('.sidebar')
    const areas = sidebar.getByRole('region', { name: 'Areas', exact: true })

    // Tick Inverse on the selected Area: the Areas list then marks it.
    await areas.getByText('Outside', { exact: true }).click()
    const selected = sidebar.getByRole('region', { name: 'Selected Area' })
    await selected.getByLabel('Inverse: everything outside its Shapes').check()
    await selected.getByRole('button', { name: 'Clear selection' }).click()
    await expect(areas.getByText('inverse', { exact: true })).toHaveCount(1)

    // Reveal it and Send: players see the Map outside the building, and Fog over the building itself.
    await areas.getByRole('button', { name: 'Reveal Outside' }).click()
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.areas[0] ?? null)).toMatchObject({ inverse: true, fogged: false })
    await expect.poll(async () => isMapGreen(await playerPixel(player, dm, 0.2, 0.5)), { timeout: 10_000 }).toBe(true)
    expect(isMapGreen(await playerPixel(player, dm, 0.8, 0.5))).toBe(true)
    expect(isMapGreen(await playerPixel(player, dm, 0.5, 0.5))).toBe(false)

    // Double-clicking the Map outside the building hides it again; the building is not part of it.
    const fit = await dm.evaluate((map) => {
      const canvas = document.querySelector('.map-host canvas')!.getBoundingClientRect()
      const zoom = Math.min(canvas.width / map.width, canvas.height / map.height) * 0.95
      return { left: canvas.left, top: canvas.top, zoom, x0: (canvas.width - map.width * zoom) / 2, y0: (canvas.height - map.height * zoom) / 2 }
    }, MAP)
    const at = (x: number, y: number) => ({ x: fit.left + fit.x0 + x * fit.zoom, y: fit.top + fit.y0 + y * fit.zoom })
    await dm.mouse.dblclick(at(1050, 700).x, at(1050, 700).y)
    await expect(areas.getByRole('button', { name: 'Hide Outside' })).toBeVisible()
    await dm.mouse.dblclick(at(300, 300).x, at(300, 300).y)
    await expect(sidebar.getByRole('region', { name: 'Selected Area' }).getByText('Hidden', { exact: true })).toBeVisible()
  }))

test('the Inverse checkbox while drawing makes the new Area an Inverse Area, then resets', () =>
  withApp(async (_app, dm) => {
    // The Map is fitted to the view when it arrives, so let the view come up first.
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, GREEN)]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Clearing' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    }, png)
    const sidebar = dm.locator('.sidebar')
    await expect(dm.getByRole('button', { name: 'Send 1 change' })).toBeVisible()
    const fit = await dm.evaluate(() => {
      const canvas = document.querySelector('.map-host canvas')!.getBoundingClientRect()
      const zoom = Math.min(canvas.width / 700, canvas.height / 700) * 0.95
      return { left: canvas.left, top: canvas.top, zoom, x0: (canvas.width - 700 * zoom) / 2, y0: (canvas.height - 700 * zoom) / 2 }
    })
    const at = (x: number, y: number) => ({ x: fit.left + fit.x0 + x * fit.zoom, y: fit.top + fit.y0 + y * fit.zoom })
    const drag = async (from: { x: number; y: number }, to: { x: number; y: number }) => {
      await dm.mouse.move(at(from.x, from.y).x, at(from.x, from.y).y)
      await dm.mouse.down()
      await dm.mouse.move(at(to.x, to.y).x, at(to.x, to.y).y, { steps: 4 })
      await dm.mouse.up()
    }

    await dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Rectangle', exact: true }).click()
    const options = sidebar.getByRole('region', { name: 'Rectangle options' })
    const newAreaInverse = options.getByLabel('Inverse: everything outside the Shape')
    await newAreaInverse.check()
    await drag({ x: 140, y: 140 }, { x: 420, y: 420 })
    await expect(sidebar.getByRole('region', { name: 'Selected Area' }).getByLabel('Inverse: everything outside its Shapes')).toBeChecked()

    await dm.keyboard.press('Escape')
    await expect(newAreaInverse).not.toBeChecked()
    await drag({ x: 490, y: 490 }, { x: 630, y: 630 })
    await expect(sidebar.getByRole('region', { name: 'Selected Area' }).getByLabel('Inverse: everything outside its Shapes')).not.toBeChecked()
  }))
