import { expect, test, type Locator, type Page } from '@playwright/test'
import { mapFit, withApp } from './electronApp'
import { dmPixel } from './pixels'
import { solidPng } from './pngFixture'

const box = async (l: Locator) => (await l.boundingBox())!

/** Drags `handle` sideways by `dx` CSS pixels. */
async function dragBy(dm: Page, handle: Locator, dx: number) {
  const b = await box(handle)
  const y = b.y + b.height / 2
  await dm.mouse.move(b.x + b.width / 2, y)
  await dm.mouse.down()
  await dm.mouse.move(b.x + b.width / 2 + dx / 2, y, { steps: 4 })
  await dm.mouse.move(b.x + b.width / 2 + dx, y, { steps: 4 })
  await dm.mouse.up()
}

test('the right panel, the Library drawer and the Combat Tracker resize by their inner edge, within 280-700 px, and the app remembers it', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    }, png)
    const { onPage } = await mapFit(dm)
    const isMap = async (p: { x: number; y: number }) => {
      const [r, g, b] = await dmPixel(dm, p)
      return Math.abs(r - 60) < 8 && Math.abs(g - 90) < 8 && Math.abs(b - 60) < 8
    }
    // A point on the Map that no panel covers here, and one just past the Map's right edge: the Map stays put while
    // the panels change the canvas's size, so the first stays Map and the second stays background.
    const inside = onPage(450, 10)
    const outside = onPage(712, 10)
    const mapInPlace = async () => (await isMap(inside)) && !(await isMap(outside))
    await expect.poll(mapInPlace).toBe(true)

    const sidebar = dm.locator('.sidebar')
    const rightEdge = dm.getByRole('separator', { name: 'Resize the right panel' })
    const startWidth = (await box(sidebar)).width
    await dragBy(dm, rightEdge, -150)
    await expect.poll(async () => (await box(sidebar)).width).toBeCloseTo(startWidth + 150, 0)
    // The Map fills the space left without moving.
    await expect.poll(mapInPlace).toBe(true)
    await dragBy(dm, rightEdge, -1000)
    await expect.poll(async () => (await box(sidebar)).width).toBe(700)
    await dragBy(dm, rightEdge, 1000)
    await expect.poll(async () => (await box(sidebar)).width).toBe(280)
    await dragBy(dm, rightEdge, -120)
    await expect.poll(async () => (await box(sidebar)).width).toBe(400)
    // The arrow keys move the edge too; the width is remembered once the key is let go.
    await rightEdge.focus()
    await dm.keyboard.press('ArrowLeft')
    await dm.keyboard.press('ArrowLeft')
    await expect.poll(async () => (await box(sidebar)).width).toBe(440)

    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const drawer = dm.getByRole('complementary', { name: 'Library' })
    await expect(drawer).toBeVisible()
    // The drawer opens on the right, over the right panel; the Map stays where it was on screen.
    await expect.poll(mapInPlace).toBe(true)
    const libraryEdge = dm.getByRole('separator', { name: 'Resize the Library' })
    const drawerWidth = (await box(drawer)).width
    // Its inner edge is its left one: dragged right, it gets narrower.
    await dragBy(dm, libraryEdge, 60)
    await expect.poll(async () => (await box(drawer)).width).toBeCloseTo(drawerWidth - 60, 0)
    await dm.getByRole('button', { name: 'Library', exact: true }).click()

    // The Combat Tracker, left of the Map, gets wider when its right edge is dragged right.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const trackerWidth = (await box(tracker)).width
    await dragBy(dm, dm.getByRole('separator', { name: 'Resize the Combat Tracker' }), 100)
    await expect.poll(async () => (await box(tracker)).width).toBeCloseTo(trackerWidth + 100, 0)
    await expect.poll(mapInPlace).toBe(true)

    // The widths are app settings: the DM Screen gets them back after a reload, as after a restart.
    await dm.reload()
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await expect.poll(async () => (await box(dm.locator('.sidebar'))).width).toBe(440)
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    await expect.poll(async () => (await box(dm.getByRole('complementary', { name: 'Library' }))).width).toBeCloseTo(drawerWidth - 60, 0)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
    await expect.poll(async () => (await box(dm.getByRole('complementary', { name: 'Combat Tracker' }))).width).toBeCloseTo(trackerWidth + 100, 0)
  }))
