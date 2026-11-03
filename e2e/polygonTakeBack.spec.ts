import { expect, test, type Page } from '@playwright/test'
import { mapFit, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** The colour of the DM Screen at a page point. */
async function dmPixel(dm: Page, at: { x: number; y: number }): Promise<number[]> {
  const shot = (await dm.screenshot({ clip: { x: Math.round(at.x), y: Math.round(at.y), width: 1, height: 1 } })).toString('base64')
  return dm.evaluate(async (shot) => {
    const image = new Image()
    image.src = `data:image/png;base64,${shot}`
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return [...context.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }, shot)
}

test('right-click and Backspace take back a Polygon corner; a right-drag pans instead', () =>
  withApp(async (_app, dm) => {
    // The Map is fitted to the view when it arrives, so let the view come up first.
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Take back' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 560, y: 560 }, sizeFt: 15, widthFt: 5 } })
    }, png)
    const sidebar = dm.locator('.sidebar')
    const region = (name: string) => sidebar.getByRole('region', { name, exact: true })
    const cone = region('Effect Markers').getByText('Cone · 15 ft')
    await expect(cone).toBeVisible()
    const { onPage } = await mapFit(dm)
    const corner = async (x: number, y: number) => {
      const at = onPage(x, y)
      await dm.mouse.click(at.x, at.y)
    }

    // Select the Effect Marker, then draw with the Polygon tool; the Effect Marker stays selected.
    await cone.click()
    await expect(region('Selected Effect Marker')).toBeVisible()
    await dm.keyboard.press('p')
    await corner(70, 70)
    await corner(350, 70)
    await corner(350, 350)
    await corner(630, 630)

    // A right-click, even with a small wobble, takes back the last corner without panning.
    // Just inside the Map's left edge: Map green until the view pans right.
    const edge = onPage(10, 630)
    const mapGreen = await dmPixel(dm, edge)
    const wobble = onPage(420, 420)
    await dm.mouse.move(wobble.x, wobble.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(wobble.x + 2, wobble.y + 1)
    await dm.mouse.up({ button: 'right' })
    expect(await dmPixel(dm, edge)).toEqual(mapGreen)

    // Backspace takes back another corner instead of deleting the selected Effect Marker.
    await dm.keyboard.press('Backspace')
    await corner(70, 350)

    // A right-drag pans the view and takes back nothing.
    const from = onPage(560, 140)
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(from.x + 150, from.y, { steps: 6 })
    await dm.mouse.up({ button: 'right' })
    await expect.poll(() => dmPixel(dm, edge), { timeout: 10_000 }).not.toEqual(mapGreen)

    // Enter finishes the Polygon from the corners left: (70, 70), (350, 70) and (70, 350).
    await dm.keyboard.press('Enter')
    const area = region('Selected Area')
    await expect(area.getByRole('list', { name: 'Shapes' }).getByText('Shape 1: polygon, 3 corners')).toBeVisible()

    // The Effect Marker survived; with no corners drawn, Backspace deletes the selected Effect Marker as before.
    await dm.keyboard.press('Escape')
    await dm.keyboard.press('s')
    await expect(cone).toBeVisible()
    await cone.click()
    await dm.keyboard.press('p')
    await dm.keyboard.press('Backspace')
    await dm.keyboard.press('s')
    await expect(region('Effect Markers').getByText('Cone · 15 ft')).toHaveCount(0)
  }))
