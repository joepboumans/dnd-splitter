import { expect, test, type Page } from '@playwright/test'
import { showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

// 30 x 20 Squares of 70 px. The Map is pale so the dark Fog, its wisps included, is told apart from it by brightness.
const MAP = { width: 2100, height: 1400 }
const PALE: [number, number, number] = [230, 230, 230]
/** Brighter than any Fog, mist wisps included. */
const FOG_AT_MOST = 80
/** Darker than any Map pixel. */
const MAP_AT_LEAST = 215
/** The revealed Area, 4 Squares wide, centred in the Player Viewport. */
const AREA = { from: { x: 1050, y: 560 }, to: { x: 1330, y: 840 } }
const AREA_SQUARES = 4

/** The green channel of every pixel along a row of the Player Screen, at a fraction of its height. */
async function playerRow(player: Page, dm: Page, fy: number): Promise<number[]> {
  const shot = (await player.screenshot()).toString('base64')
  return dm.evaluate(
    async ({ shot, fy }) => {
      const image = new Image()
      image.src = `data:image/png;base64,${shot}`
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const context = canvas.getContext('2d')!
      context.drawImage(image, 0, 0)
      const row = context.getImageData(0, Math.round(image.height * fy), image.width, 1).data
      return Array.from({ length: image.width }, (_, x) => row[x * 4 + 1])
    },
    { shot, fy },
  )
}

interface Ramp {
  /** Pixels between the last Fog pixel and the first Map pixel. */
  width: number
  /** Where the ramp is along the row. */
  centre: number
}

/** The first ramp from Map out to Fog, going rightwards from `start` on the Map, or leftwards when `step` is -1. */
function rampFrom(row: number[], start: number, step: 1 | -1): Ramp {
  let lastMap = start
  while (row[lastMap + step] >= MAP_AT_LEAST) lastMap += step
  let firstFog = lastMap + step
  while (firstFog >= 0 && firstFog < row.length && row[firstFog] > FOG_AT_MOST) firstFog += step
  return { width: Math.abs(firstFog - lastMap) - 1, centre: (firstFog + lastMap) / 2 }
}

test('a revealed Area has a Soft Edge on the Player Screen: a short ramp from Fog to Map, narrower than half a Square', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(MAP.width, MAP.height, PALE)]
    await dm.evaluate(
      async ({ bytes, area }) => {
        const api = window.dndSplitter
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Soft Edge' })
        await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
        await api.dispatch({ type: 'addArea', name: 'Room', shapes: [{ kind: 'rectangle', ...area }] })
        await api.dispatch({ type: 'centrePlayerViewport', centre: { x: (area.from.x + area.to.x) / 2, y: (area.from.y + area.to.y) / 2 } })
      },
      { bytes: png, area: AREA },
    )
    await dm.locator('.sidebar').getByRole('region', { name: 'Areas', exact: true }).getByRole('button', { name: 'Reveal Room' }).click()
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()

    // Once the reveal has faded in, the Area's middle shows the Map and the Player Screen's left edge shows Fog.
    await expect
      .poll(
        async () => {
          const row = await playerRow(player, dm, 0.5)
          return row[Math.round(row.length / 2)] >= MAP_AT_LEAST && row[Math.round(row.length * 0.05)] <= FOG_AT_MOST
        },
        { timeout: 10_000 },
      )
      .toBe(true)

    const row = await playerRow(player, dm, 0.5)
    const middle = Math.round(row.length / 2)
    const left = rampFrom(row, middle, -1)
    const right = rampFrom(row, middle, 1)
    const squarePx = (right.centre - left.centre) / AREA_SQUARES
    // The ramp's midpoints are a Square apart for each of the Area's Squares: the edges were found, not a stray pixel.
    expect(squarePx).toBeGreaterThan(10)

    for (const ramp of [left, right]) {
      // Not a cut: several intermediate colours between Fog and Map.
      expect(ramp.width).toBeGreaterThanOrEqual(3)
      // Narrow: well within half a Square.
      expect(ramp.width).toBeLessThan(squarePx / 2)
    }
  }))
