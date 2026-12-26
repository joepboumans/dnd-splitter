import { expect, test, type Locator, type Page } from '@playwright/test'
import type { AppStatus } from '../src/shared/api'
import { box } from './boxes'
import { closeLibrary, combatColumnResizer, libraryDrawer, onThisMapResizer, openLibrary, openNotes, openOnThisMap, panelButton, setDetailsWidth, setLibraryWidth } from './dmPanels'
import { mapPoint, resizeDm, settled, withApp } from './electronApp'
import { dmPixel } from './pixels'
import { solidPng } from './pngFixture'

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

test('On this Map, the Library drawer and the Combat Tracker resize by their inner edge, the first two within 280-700 px, and the app remembers it', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    }, png)
    const isMap = async (p: { x: number; y: number }) => {
      const [r, g, b] = await dmPixel(dm, p)
      return Math.abs(r - 60) < 8 && Math.abs(g - 90) < 8 && Math.abs(b - 60) < 8
    }
    // Just inside the Map's left and right edge, and just past them: the whole Map is fitted to the
    // space the panels leave it as it opens (#216).
    const mapFitted = async () => {
      const seen: boolean[] = []
      for (const x of [-12, 12, 688, 712]) seen.push(await isMap(await mapPoint(dm, x, 10)))
      return seen.join() === 'false,true,true,false'
    }
    await expect.poll(mapFitted).toBe(true)
    // No panel moves or resizes the Map from here on (#383).
    const place = async () => [await mapPoint(dm, 0, 0), await mapPoint(dm, 700, 700)]
    const placed = await place()

    const lists = await openOnThisMap(dm)
    const rightEdge = onThisMapResizer(dm)
    const startWidth = (await box(lists)).width
    await dragBy(dm, rightEdge, -150)
    await expect.poll(async () => (await box(lists)).width).toBeCloseTo(startWidth + 150, 0)
    expect(await place()).toEqual(placed)
    await dragBy(dm, rightEdge, -1000)
    await expect.poll(async () => (await box(lists)).width).toBe(700)
    expect(await place()).toEqual(placed)
    await dragBy(dm, rightEdge, 1000)
    await expect.poll(async () => (await box(lists)).width).toBe(280)
    // Narrow again, the whole Map shows as it was.
    expect(await place()).toEqual(placed)
    expect(await mapFitted()).toBe(true)
    await dragBy(dm, rightEdge, -120)
    await expect.poll(async () => (await box(lists)).width).toBe(400)
    // The arrow keys move the edge too; the width is remembered once the key is let go.
    await rightEdge.focus()
    await dm.keyboard.press('ArrowLeft')
    await dm.keyboard.press('ArrowLeft')
    await expect.poll(async () => (await box(lists)).width).toBe(440)

    const drawer = await openLibrary(dm)
    await expect(drawer).toBeVisible()
    // The drawer opens under the Dock too, over the Map.
    expect(await place()).toEqual(placed)
    const libraryEdge = dm.getByRole('separator', { name: 'Resize the Library' })
    const drawerWidth = (await box(drawer)).width
    // Its inner edge is its left one: dragged right, it gets narrower.
    await dragBy(dm, libraryEdge, 60)
    await expect.poll(async () => (await box(drawer)).width).toBeCloseTo(drawerWidth - 60, 0)
    await closeLibrary(dm)

    // The Combat Tracker, left of the Map, gets wider when the Combat column's right edge is dragged right.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const trackerWidth = (await box(tracker)).width
    await dragBy(dm, combatColumnResizer(dm), 100)
    await expect.poll(async () => (await box(tracker)).width).toBeCloseTo(trackerWidth + 100, 0)
    expect(await place()).toEqual(placed)

    // The widths are app settings: the DM View gets them back after a reload, as after a restart.
    await dm.reload()
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const again = await openOnThisMap(dm)
    await expect.poll(async () => (await box(again)).width).toBe(440)
    await openLibrary(dm)
    await expect.poll(async () => (await box(libraryDrawer(dm))).width).toBeCloseTo(drawerWidth - 60, 0)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
    await expect.poll(async () => (await box(dm.getByRole('complementary', { name: 'Combat Tracker' }))).width).toBeCloseTo(trackerWidth + 100, 0)
  }))

test('an edge dragged and put back where it began is no choice: a wider width stays for when there is room, and undragged Notes stay half the window', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await setLibraryWidth(dm, 700)
    await setDetailsWidth(dm, 600)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await expect(tracker).toBeVisible()
    /** Drags an edge away, so that the panel follows, and back. */
    const thereAndBack = async (edge: Locator, panel: Locator, dx: number) => {
      // Once the panel has come in.
      await settled(dm)
      const [b, before] = [await box(edge), (await box(panel)).width]
      // Its outer side: docked Notes lie over the rest.
      const [x, y] = [b.x + 2, b.y + b.height / 2]
      await dm.mouse.move(x, y)
      await dm.mouse.down()
      await dm.mouse.move(x + dx, y, { steps: 4 })
      await expect.poll(async () => (await box(panel)).width).toBeCloseTo(before - Math.abs(dx), 0)
      await dm.mouse.move(x, y, { steps: 4 })
      await dm.mouse.up()
      await expect.poll(async () => (await box(panel)).width).toBe(before)
    }
    await thereAndBack(combatColumnResizer(dm), tracker, -50)
    const library = await openLibrary(dm)
    await thereAndBack(dm.getByRole('separator', { name: 'Resize the Library' }), library, 50)
    await closeLibrary(dm)
    const notes = await openNotes(dm)
    await thereAndBack(dm.getByRole('separator', { name: 'Resize the Notes' }), notes, 50)
    const widths = () => dm.evaluate(() => new Promise<AppStatus>((done) => {
      const stop = window.dndSplitter.onStatus((s) => (stop(), done(s)))
      window.dndSplitter.ready()
    }).then((s) => s.panelWidths))
    expect(await widths()).toMatchObject({ combatColumn: 600, libraryDrawer: 700, notesDrawer: 0 })

    // With the room for them, on this screen too.
    await resizeDm(app, dm, 1910, 1070)
    await expect.poll(async () => (await box(tracker)).width).toBe(600)
    await panelButton(dm, 'Combat Tracker').click()
    await expect.poll(async () => (await box(notes)).width).toBe(Math.round((await dm.evaluate(() => innerWidth)) / 2))
    await expect.poll(async () => (await box(await openLibrary(dm))).width).toBe(700)
  }))

test('an arrow key on the edge of a panel that is as wide as there is room for keeps the wider width the DM chose, for when there is', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await setLibraryWidth(dm, 700)
    await setDetailsWidth(dm, 700)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('t')
    await expect(dm.getByRole('complementary', { name: 'Combat Tracker' })).toBeVisible()
    const drawer = await openLibrary(dm)
    await expect.poll(async () => (await box(drawer)).width).toBeLessThan(600)
    const edge = dm.getByRole('separator', { name: 'Resize the Library' })
    const capped = (await box(drawer)).width
    await edge.focus()
    await dm.keyboard.press('ArrowLeft')
    await dm.keyboard.press('ArrowLeft')
    expect((await box(drawer)).width).toBe(capped)
    await panelButton(dm, 'Combat Tracker').click()
    await expect.poll(async () => (await box(drawer)).width).toBe(700)
    // Narrower is a choice like any other.
    await edge.focus()
    await dm.keyboard.press('ArrowRight')
    await expect.poll(async () => (await box(drawer)).width).toBe(680)
    await dm.reload()
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await expect.poll(async () => (await box(await openLibrary(dm))).width).toBe(680)
  }))
