import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { IPC, type AppStatus } from '../src/shared/api'
import { apart, box, inside, windowBox, type Box } from './boxes'
import {
  aboveHotbar, effectMarkersButton, effectMarkersMenu, hotbar, openAreas, openEffectMarkers, openLibrary, openNotes, panelButton, pickEffectMarkerTool, pickTool, redoButton, selectArea, selectedArea,
  selectEffectMarker, toolButton, toolOptions, dock, undoButton, combatColumn, sendBox, setDetailsWidth, type MarkerToolName, type ToolName,
} from './dmPanels'
import { barePoint, browserWindowShowing, mapFollowed, resizeDm, showTableViewWindow, startCombat, unsent, withApp } from './electronApp'
import { dispatch } from './pixels'
import { solidPng } from './pngFixture'

// The Hotbar: the tools, Undo and Redo at the bottom centre, and what sits right above it (#385, ADR-0038).

const shots = process.env.E2E_SHOTS
const SIZES = [[1280, 800], [1910, 1070]] as const
const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const

const middle = (b: Box) => b.x + b.width / 2

/** Opens the Combat Tracker, and so the Combat column. */
async function panelTracker(dm: Page) {
  await panelButton(dm, 'Combat Tracker').click()
  await expect(combatColumn(dm)).toBeVisible()
}
const tracker = (dm: Page) => dm.getByRole('complementary', { name: 'Combat Tracker' })
const mapBox = (dm: Page) => dm.getByRole('region', { name: 'Selected Effect Marker' })

async function openMap(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number]) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Demo' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 100, y: 100 }, to: { x: 400, y: 300 } }] })
  }, [...solidPng(1200, 800, [60, 90, 60])])
  await expect(dm.locator('.map-tabs')).toContainText('Demo')
  await mapFollowed(dm)
}

/** The Hotbar lies whole in the window, at its foot, with each button inside it, no two overlapping, and clear of `others`. */
async function expectWhole(dm: Page, others: Locator[]) {
  const [bar, window] = [await box(hotbar(dm)), await windowBox(dm)]
  expect(inside(bar, window), 'inside the window').toBe(true)
  expect(window.height - bar.y - bar.height, 'gap under it').toBe(10)
  const buttons = await Promise.all((await hotbar(dm).getByRole('button').all()).map(box))
  buttons.forEach((b, i) => {
    expect(inside(b, bar), `button ${i} inside the Hotbar`).toBe(true)
    expect([b.width, b.height]).toEqual([36, 36])
    buttons.slice(i + 1).forEach((c) => expect(apart(b, c), `button ${i} overlaps no other`).toBe(true))
  })
  for (const [i, other] of others.entries()) expect(apart(bar, await box(other)), `clear of panel ${i}`).toBe(true)
}

for (const size of SIZES)
  test(`Undo, Redo and the tools stand in one row at the bottom centre of a ${size.join('x')} window`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      expect(await hotbar(dm).getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual([
        'Undo', 'Redo', 'Select', 'Table View', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Ruler', 'Effect Markers',
      ])
      await expectWhole(dm, [dock(dm), sendBox(dm)])
      const tops = await hotbar(dm).getByRole('button').evaluateAll((all) => all.map((b) => b.getBoundingClientRect().top))
      expect(new Set(tops).size, 'one row').toBe(1)
      const window = await windowBox(dm)
      // In the middle, or as near as the Send box's room (426 px) allows.
      const bar = await box(hotbar(dm))
      expect(Math.abs(middle(bar) - Math.min(window.width / 2, window.width - 426 - bar.width / 2))).toBeLessThan(1)
      await expect(hotbar(dm)).toHaveCSS('background-color', 'rgb(24, 24, 37)')
      await expect(hotbar(dm)).toHaveCSS('border-top-left-radius', '12px')
      for (const icon of await hotbar(dm).locator('button > svg').all()) expect((await box(icon)).width).toBe(20)
      await expect(toolButton(dm, 'Select')).toHaveCSS('background-color', 'rgb(203, 166, 247)')

      if (shots) await dm.screenshot({ path: `${shots}/hotbar-${size[0]}.png` })
    }))

for (const [width, height, rows] of [[1280, 800, 1], [1910, 1070, 1], [760, 800, 2]] as const)
  test(`a message and the update notice stand right above a Hotbar of ${rows} row${rows > 1 ? 's' : ''} in a ${width}x${height} window, over nothing of it`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, [width, height])
      if (rows > 1) {
        await setDetailsWidth(dm, 440)
        await panelTracker(dm)
      }
      const rowsNow = () => hotbar(dm).getByRole('button').evaluateAll((all) => new Set(all.map((b) => b.getBoundingClientRect().top)).size)
      await expect.poll(rowsNow).toBe(rows)
      // What the updates and a failed save send the DM View.
      const status = await dm.evaluate(() => new Promise<AppStatus>((done) => {
        const stop = window.dndSplitter.onStatus((s) => (stop(), done(s)))
        window.dndSplitter.ready()
      }))
      await (await browserWindowShowing(app, 'dm.html')).evaluate((w, { channel, status }) => w!.webContents.send(channel, status), {
        channel: IPC.status, status: { ...status, updateReady: '9.9.9', lastError: 'The Project could not be saved: the disk is full' },
      })
      const [toast, notice] = [dm.getByRole('alert'), dm.locator('.update-notice')]
      await expect(toast).toContainText('the disk is full')
      await expect(notice).toContainText('Update ready')
      const [t, n, bar, whole] = [await box(toast), await box(notice), await box(hotbar(dm)), await windowBox(dm)]
      if (shots) await dm.screenshot({ path: `${shots}/messages-${width}.png` })
      for (const [what, b] of [['the message', t], ['the notice', n]] as const) {
        expect(inside(b, whole), `${what} is whole`).toBe(true)
        // Clear of the Hotbar, and near it.
        expect(bar.y - b.y - b.height, what).toBeGreaterThanOrEqual(8)
        expect(bar.y - b.y - b.height, what).toBeLessThanOrEqual(20)
      }
      expect(Math.abs(middle(t) - whole.width / 2)).toBeLessThan(1)
      expect(n.x).toBe(10)
      expect(await toast.evaluate((el) => el.contains(document.elementFromPoint(innerWidth / 2, el.getBoundingClientRect().top + 5)))).toBe(true)
    }))

test('Undo and Redo work from the Hotbar, also when nothing is unsent, and are not in the Send box', () =>
  withApp(async (app, dm) => {
    await expect(undoButton(dm)).toBeDisabled()
    await expect(redoButton(dm)).toBeDisabled()
    await openMap(app, dm, [1280, 800])
    await showTableViewWindow(dm)
    await sendBox(dm).getByRole('button', { name: 'Send to table' }).click()
    await expect(unsent(dm)).toHaveText('Players see everything')
    for (const name of ['Undo', 'Redo']) await expect(sendBox(dm).getByRole('button', { name })).toHaveCount(0)
    await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 600, y: 200 }, sizeFt: 10, label: 'Haze' } })
    // An Effect Marker reaches players live, so there is something to undo and nothing to Send.
    await expect(unsent(dm)).toHaveText('Players see everything')
    const list = await openEffectMarkers(dm)
    await expect(list).toContainText('Haze')
    await expect(redoButton(dm)).toBeDisabled()
    await undoButton(dm).click()
    await expect(list).not.toContainText('Haze')
    await redoButton(dm).click()
    await expect(list).toContainText('Haze')
    await expect(undoButton(dm)).toHaveAttribute('title', 'Undo (Ctrl+Z)')
    await expect(redoButton(dm)).toHaveAttribute('title', 'Redo (Ctrl+Shift+Z)')
    if (shots) await dm.screenshot({ path: `${shots}/hotbar-all-sent.png` })
  }))

/** Every tool with options and how the DM takes it in hand. */
const TOOLS: { name: ToolName | MarkerToolName | 'Map Pieces' | 'Calibrate'; take: (dm: Page) => Promise<void> }[] = [
  ...(['Table View', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Ruler'] as const).map((name) => ({ name, take: (dm: Page) => pickTool(dm, name) })),
  { name: 'Cone', take: (dm) => pickEffectMarkerTool(dm, 'Cone') },
  ...(['Map Pieces', 'Calibrate'] as const).map((name) => ({
    name,
    take: async (dm: Page) => {
      await dm.getByRole('button', { name: 'Demo menu' }).click()
      await dm.getByRole('menuitem', { name: `${name}…` }).click()
    },
  })),
]

for (const size of SIZES)
  for (const combat of [false, true])
    test(`each tool's options sit right above the Hotbar of a ${size.join('x')} window${combat ? ' in Combat' : ''}, clear of every panel`, () =>
      withApp(async (app, dm) => {
        await openMap(app, dm, size)
        const others = [dock(dm), sendBox(dm)]
        if (combat) {
          await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 625, y: 375 } })
          await startCombat(dm)
          others.push(tracker(dm), dm.locator('.turn-box'))
        }
        await expectWhole(dm, others)
        await expect(aboveHotbar(dm)).toHaveCount(0)
        for (const { name, take } of TOOLS) {
          await take(dm)
          const options = toolOptions(dm, name)
          await expect(options.getByRole('heading', { name, exact: true })).toBeVisible()
          const [above, bar, window] = [await box(aboveHotbar(dm)), await box(hotbar(dm)), await windowBox(dm)]
          expect(bar.y - above.y - above.height, `${name}: gap to the Hotbar`).toBe(8)
          // Over the Hotbar's middle, or as near as the Send box's room (426 px, with the margin between them) allows.
          expect(Math.abs(middle(above) - Math.min(middle(bar), window.width - 426 - above.width / 2)), `${name}: over the Hotbar's middle`).toBeLessThan(1)
          expect(inside(above, window), `${name}: inside the window`).toBe(true)
          expect(above.width).toBeGreaterThan(370)
          expect(above.width).toBeLessThanOrEqual(500)
          expect(above.height, `${name}: at most half the window`).toBeLessThanOrEqual(window.height / 2)
          for (const [i, other] of others.entries()) expect(apart(above, await box(other)), `${name}: clear of panel ${i}`).toBe(true)
          // Nothing sticks out sideways.
          expect(await options.evaluate((el) => el.scrollWidth <= el.clientWidth), name).toBe(true)
          await expect(options).toHaveCSS('background-color', 'rgb(24, 24, 37)')
          await expectWhole(dm, others)
          if (shots) await dm.screenshot({ path: `${shots}/options-${name.replace(' ', '-').toLowerCase()}${combat ? '-combat' : ''}-${size[0]}.png` })
        }
        await dm.keyboard.press('Escape')
        await expect(aboveHotbar(dm)).toHaveCount(0)
        await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      }))

test('one thing at a time sits above the Hotbar: the options of the tool just taken in hand, or the Map box of the Effect Marker just selected', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'line', origin: { x: 600, y: 200 }, sizeFt: 30, widthFt: 5, colour: '#336699', label: 'Wall' } })
    await selectEffectMarker(dm, 'Wall')
    await expect(mapBox(dm)).toBeVisible()
    const [marker, bar] = [await box(mapBox(dm)), await box(hotbar(dm))]
    expect(bar.y - marker.y - marker.height).toBe(8)
    expect(Math.abs(middle(marker) - middle(bar))).toBeLessThan(1)
    expect(marker.width).toBeLessThanOrEqual(500)
    expect(apart(marker, await box(sendBox(dm)))).toBe(true)
    for (const control of await mapBox(dm).locator('button, input').all()) expect(inside(await box(control), marker)).toBe(true)
    if (shots) await dm.screenshot({ path: `${shots}/map-box-1280.png` })

    // The tool the DM takes in hand shows its options at once; back in Select the marker is still selected.
    for (const name of ['Polygon', 'Fog'] as const) {
      await pickTool(dm, name)
      await expect(toolOptions(dm, name)).toBeVisible()
      await expect(mapBox(dm)).toHaveCount(0)
    }
    await pickTool(dm, 'Select')
    await expect(mapBox(dm)).toBeVisible()
    await pickEffectMarkerTool(dm, 'Cone')
    await expect(toolOptions(dm, 'Cone')).toBeVisible()
    await expect(mapBox(dm)).toHaveCount(0)

    // A click on its row in the list shows its Map box, also with another tool in hand, which stays; Esc brings back the options.
    await pickTool(dm, 'Polygon')
    await selectEffectMarker(dm, 'Wall')
    await expect(mapBox(dm)).toBeVisible()
    await expect(aboveHotbar(dm).getByRole('region')).toHaveCount(1)
    await expect(toolButton(dm, 'Polygon')).toHaveAttribute('aria-pressed', 'true')
    await dm.keyboard.press('Escape')
    await expect(mapBox(dm)).toHaveCount(0)
    await expect(toolOptions(dm, 'Polygon')).toBeVisible()

    // Esc leaves an Effect Marker tool for Select.
    await dm.keyboard.press('m')
    await expect(toolOptions(dm, 'Sphere')).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(aboveHotbar(dm)).toHaveCount(0)

    // A selected Area has the place under the Dock, so the options stay: they say where the next Shape goes, once.
    await selectArea(dm, 'Crypt')
    await pickTool(dm, 'Rectangle')
    await expect(selectedArea(dm)).toBeVisible()
    await expect(toolOptions(dm, 'Rectangle').getByText('Adds a Shape to Crypt.')).toBeVisible()
    await expect(dm.getByText('Adds a Shape to Crypt.')).toHaveCount(1)
  }))

test('at 1280×800 the Effect Markers menu opens upwards, whole on screen, whatever is open beside it', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    const opensUpwards = async (what: string) => {
      await effectMarkersButton(dm).click()
      const menu = effectMarkersMenu(dm)
      await expect(menu.getByRole('menuitemradio')).toHaveText(['Sphere', 'Cone', 'Line', 'Cube'])
      const [m, b] = [await box(menu), await box(effectMarkersButton(dm))]
      expect(inside(m, await windowBox(dm)), what).toBe(true)
      expect(b.y - m.y - m.height, `${what}: right above its button`).toBe(6)
      expect(m.x + m.width, `${what}: ends with its button`).toBeCloseTo(b.x + b.width, 0)
      expect(m.width).toBeLessThan(240)
      await expect(menu).toHaveCSS('background-color', 'rgb(24, 24, 37)')
      // Nothing lies over any of its entries, and the page did not grow a scrollbar.
      for (const item of await menu.getByRole('menuitemradio').all()) {
        const i = await box(item)
        for (const x of [i.x + 3, i.x + i.width - 3]) expect(await dm.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[role=menu]'), [x, i.y + i.height / 2]), what).toBe(true)
      }
      expect(await dm.evaluate(() => document.documentElement.scrollWidth <= innerWidth && document.documentElement.scrollHeight <= innerHeight)).toBe(true)
      if (shots) await dm.screenshot({ path: `${shots}/markers-menu-${what}.png` })
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
    }
    await opensUpwards('map')
    await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 625, y: 375 } })
    await expect(tracker(dm)).toBeVisible()
    await opensUpwards('tracker')
    await openLibrary(dm)
    await opensUpwards('tracker-library')
    await openNotes(dm)
    await opensUpwards('tracker-notes')
    // With the Fog tool's options open under it.
    await pickTool(dm, 'Fog')
    await opensUpwards('options')
  }))

test('an open drawer leaves the options above the Hotbar in reach, and a click beside the Hotbar reaches the Map', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await openAreas(dm)
    const bar = await box(hotbar(dm))
    const besides = await dm.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [bar.x - 4, bar.y + bar.height / 2])
    expect(besides).toBe('CANVAS')
    const under = await dm.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [bar.x + bar.width / 2, bar.y + bar.height + 5])
    expect(under).toBe('CANVAS')
    await openLibrary(dm)
    await pickTool(dm, 'Fog')
    await toolOptions(dm, 'Fog').getByRole('button', { name: 'Brush', exact: true }).click()
    await expect(toolOptions(dm, 'Fog').getByRole('button', { name: 'Brush', exact: true })).toHaveAttribute('aria-pressed', 'true')
    // The keys do too, with the pointer over the Map.
    const at = await barePoint(dm)
    await dm.mouse.move(at.x, at.y)
    for (const [key, name] of [['s', 'Select'], ['v', 'Table View'], ['w', 'Path'], ['p', 'Polygon'], ['b', 'Rectangle'], ['e', 'Edit corners'], ['f', 'Fog'], ['k', 'Ping'], ['r', 'Ruler']] as const) {
      await dm.keyboard.press(key)
      await expect(toolButton(dm, name)).toHaveAttribute('aria-pressed', 'true')
      await expect(toolButton(dm, name)).toHaveAttribute('title', new RegExp(`^${name} \\(${key.toUpperCase()}\\)\n`))
    }
  }))
