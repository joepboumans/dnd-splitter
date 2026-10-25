import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { playerScreenSettings, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/**
 * A Sent 700 x 700 Map with 70 px Squares on a Windowed Player Screen, plus helpers to drag on the DM Screen and to
 * read the Effect Markers players see.
 */
async function liveDragSetup(app: ElectronApplication, dm: Page) {
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Live drag' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  }, png)
  await (await playerScreenSettings(dm)).getByRole('button', { name: 'Show Player Screen' }).click()
  await dm.getByRole('button', { name: 'Windowed' }).click()
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(700)

  // Screen position of a Map point; the Map is fitted to the view at 95% once it arrives.
  const fit = await dm.evaluate(() => {
    const canvas = document.querySelector('.map-host canvas')!.getBoundingClientRect()
    const zoom = Math.min(canvas.width / 700, canvas.height / 700) * 0.95
    return { left: canvas.left, top: canvas.top, zoom, x0: (canvas.width - 700 * zoom) / 2, y0: (canvas.height - 700 * zoom) / 2 }
  })
  return {
    playersSee: () =>
      player.evaluate(() => (window.__playerModel?.effectMarkers ?? []).map((m) => ({ label: m.label, origin: m.origin, sizeFt: m.sizeFt, rotation: m.rotation }))),
    moveTo: (x: number, y: number) => dm.mouse.move(fit.left + fit.x0 + x * fit.zoom, fit.top + fit.y0 + y * fit.zoom, { steps: 2 }),
    tool: (name: string) => dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name, exact: true }),
    playersSeeWidths: () => player.evaluate(() => (window.__playerModel?.effectMarkers ?? []).map((m) => m.widthFt)),
    addMarkers: (
      markers: { origin: { x: number; y: number }; label: string; hiddenFromPlayers?: boolean; kind?: 'sphere' | 'cone' | 'line'; sizeFt?: number; widthFt?: number }[],
    ) =>
      dm.evaluate(async (markers) => {
        for (const m of markers) await window.dndSplitter.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', sizeFt: 5, ...m } })
      }, markers),
  }
}

const fire = (x: number, y: number) => ({ label: 'Fire', origin: { x, y }, sizeFt: 5, rotation: 0 })

test('players watch a new Effect Marker grow and turn as it is dragged out; Esc takes it away', () =>
  withApp(async (app, dm) => {
    const { playersSee, moveTo, tool } = await liveDragSetup(app, dm)
    await tool('Cone').click()

    await moveTo(140, 140)
    await dm.mouse.down()
    await moveTo(280, 140)
    await expect.poll(playersSee).toEqual([{ label: '', origin: { x: 140, y: 140 }, sizeFt: 10, rotation: 0 }])
    await moveTo(140 + 198, 140 + 198)
    await expect.poll(playersSee).toEqual([{ label: '', origin: { x: 140, y: 140 }, sizeFt: 20, rotation: 45 }])

    // Esc mid-drag: players see nothing again, and the release that follows places nothing.
    await dm.keyboard.press('Escape')
    await expect.poll(playersSee).toEqual([])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([])
  }))

test('players watch an Effect Marker follow a move; release commits one undo step, Esc puts it back', () =>
  withApp(async (app, dm) => {
    const { playersSee, moveTo, addMarkers } = await liveDragSetup(app, dm)
    await addMarkers([{ origin: { x: 140, y: 140 }, label: 'Fire' }])
    await expect.poll(playersSee).toEqual([fire(140, 140)])

    await moveTo(140, 140)
    await dm.mouse.down()
    await moveTo(280, 140)
    await expect.poll(playersSee).toEqual([fire(280, 140)])
    await moveTo(350, 210)
    await expect.poll(playersSee).toEqual([fire(350, 210)])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([fire(350, 210)])
    await dm.keyboard.press('Control+z')
    await expect.poll(playersSee).toEqual([fire(140, 140)])

    await moveTo(140, 140)
    await dm.mouse.down()
    await moveTo(420, 420)
    await expect.poll(playersSee).toEqual([fire(420, 420)])
    await dm.keyboard.press('Escape')
    await expect.poll(playersSee).toEqual([fire(140, 140)])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([fire(140, 140)])
  }))

test('a drag ended by the DM Screen losing focus puts the Effect Marker back for players, like Esc', () =>
  withApp(async (app, dm) => {
    const { playersSee, moveTo, addMarkers, tool } = await liveDragSetup(app, dm)
    await addMarkers([{ origin: { x: 140, y: 140 }, label: 'Fire' }])
    await expect.poll(playersSee).toEqual([fire(140, 140)])

    for (const lose of ['blur', 'visibilitychange'] as const) {
      await moveTo(140, 140)
      await dm.mouse.down()
      await moveTo(420, 420)
      await expect.poll(playersSee).toEqual([fire(420, 420)])
      // The window manager takes focus (Alt+Tab) or hides the window; the release then never reaches the DM Screen.
      await dm.evaluate((lose) => {
        if (lose === 'blur') window.dispatchEvent(new Event('blur'))
        else {
          Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
          document.dispatchEvent(new Event('visibilitychange'))
          delete (document as { visibilityState?: unknown }).visibilityState
        }
      }, lose)
      await expect.poll(playersSee).toEqual([fire(140, 140)])
      await dm.mouse.up()
      await dm.waitForTimeout(300)
      expect(await playersSee()).toEqual([fire(140, 140)])
    }

    // A new Effect Marker being dragged out goes away too.
    await tool('Cone').click()
    await moveTo(420, 420)
    await dm.mouse.down()
    await moveTo(560, 420)
    await expect.poll(playersSee).toHaveLength(2)
    await dm.evaluate(() => window.dispatchEvent(new Event('blur')))
    await expect.poll(playersSee).toEqual([fire(140, 140)])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([fire(140, 140)])
  }))

test('an Effect Marker hidden from players stays hidden while it is dragged', () =>
  withApp(async (app, dm) => {
    const { playersSee, moveTo, addMarkers } = await liveDragSetup(app, dm)
    await addMarkers([
      { origin: { x: 140, y: 140 }, label: 'Fire' },
      { origin: { x: 490, y: 490 }, label: 'Trap', hiddenFromPlayers: true },
    ])
    await expect.poll(playersSee).toEqual([fire(140, 140)])

    await moveTo(490, 490)
    await dm.mouse.down()
    await moveTo(560, 420)
    await moveTo(630, 350)
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([fire(140, 140)])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([fire(140, 140)])
  }))

test('dragging a selected Effect Marker\'s handle resizes and turns it live, about its Origin, as one undo step', () =>
  withApp(async (app, dm) => {
    const { playersSee, moveTo, addMarkers } = await liveDragSetup(app, dm)
    await addMarkers([
      { kind: 'cone', origin: { x: 140, y: 140 }, sizeFt: 10, label: 'Breath' },
      { origin: { x: 490, y: 490 }, sizeFt: 10, label: 'Fire' },
    ])
    const breath = (sizeFt: number, rotation: number) => ({ label: 'Breath', origin: { x: 140, y: 140 }, sizeFt, rotation })
    const fireOf = (sizeFt: number) => ({ label: 'Fire', origin: { x: 490, y: 490 }, sizeFt, rotation: 0 })
    await expect.poll(playersSee).toEqual([breath(10, 0), fireOf(10)])

    // Select the cone by its Origin, then drag the handle at its base (10 ft = 2 Squares to the right) downwards.
    await moveTo(140, 140)
    await dm.mouse.down()
    await dm.mouse.up()
    await moveTo(280, 140)
    await dm.mouse.down()
    await moveTo(140, 140 + 210)
    await expect.poll(playersSee).toEqual([breath(15, 90), fireOf(10)])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([breath(15, 90), fireOf(10)])
    await dm.keyboard.press('Control+z')
    await expect.poll(playersSee).toEqual([breath(10, 0), fireOf(10)])

    // A sphere's handle is on its edge, to the right; it sets only the radius, and Esc puts it back.
    await moveTo(490, 490)
    await dm.mouse.down()
    await dm.mouse.up()
    await moveTo(630, 490)
    await dm.mouse.down()
    await moveTo(490, 490 - 70)
    await expect.poll(playersSee).toEqual([breath(10, 0), fireOf(5)])
    await dm.keyboard.press('Escape')
    await expect.poll(playersSee).toEqual([breath(10, 0), fireOf(10)])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([breath(10, 0), fireOf(10)])
  }))

test('dragging a selected Line\'s side handle widens it live, about its centre line, as one undo step', () =>
  withApp(async (app, dm) => {
    const { playersSee, playersSeeWidths, moveTo, addMarkers } = await liveDragSetup(app, dm)
    // A 30 ft (6 Square) Line pointing right; its width handle is half way along, 2.5 ft (35 px) below the centre line.
    await addMarkers([{ kind: 'line', origin: { x: 140, y: 140 }, sizeFt: 30, label: 'Wall' }])
    const wall = { label: 'Wall', origin: { x: 140, y: 140 }, sizeFt: 30, rotation: 0 }
    await expect.poll(playersSeeWidths).toEqual([5])

    await moveTo(245, 140)
    await dm.mouse.down()
    await dm.mouse.up()
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
    await moveTo(350, 175)
    await dm.mouse.down()
    // 1.5 Squares from the centre line is 3 Squares wide.
    await moveTo(350, 245)
    await expect.poll(playersSeeWidths).toEqual([15])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSeeWidths()).toEqual([15])
    expect(await playersSee()).toEqual([wall])
    await dm.keyboard.press('Control+z')
    await expect.poll(playersSeeWidths).toEqual([5])

    // Esc mid-drag puts the width back.
    await moveTo(350, 175)
    await dm.mouse.down()
    await moveTo(300, 0)
    await expect.poll(playersSeeWidths).toEqual([20])
    await dm.keyboard.press('Escape')
    await expect.poll(playersSeeWidths).toEqual([5])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSeeWidths()).toEqual([5])
    expect(await playersSee()).toEqual([wall])
  }))

test('a marker just placed with the Cone tool can be resized and turned by its handle without switching to Select', () =>
  withApp(async (app, dm) => {
    const { playersSee, moveTo, tool } = await liveDragSetup(app, dm)
    const cone = (sizeFt: number, rotation: number) => ({ label: '', origin: { x: 140, y: 140 }, sizeFt, rotation })
    await tool('Cone').click()

    // A click places the default 15 ft cone pointing right; it stays selected with its handle 3 Squares out.
    await moveTo(140, 140)
    await dm.mouse.down()
    await dm.mouse.up()
    await expect.poll(playersSee).toEqual([cone(15, 0)])
    // Players can see it before the DM Screen has selected it; its handle only works once it has.
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
    await moveTo(140 + 210, 140)
    await dm.mouse.down()
    await moveTo(140, 140 + 140)
    await expect.poll(playersSee).toEqual([cone(10, 90)])
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toEqual([cone(10, 90)])

    // A press anywhere else still places a new marker.
    await moveTo(490, 490)
    await dm.mouse.down()
    await dm.mouse.up()
    await expect.poll(playersSee).toEqual([cone(10, 90), { label: '', origin: { x: 490, y: 490 }, sizeFt: 15, rotation: 0 }])
  }))
