import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { bottom, box, right as rightOf, type Box } from './boxes'
import { closeLibrary, closeVault, combatColumn, combatColumnResizer, hotbar, libraryDrawer, openFile, openHelp, openLibrary, openNotes, openTableViewSettings, panelButton, openOnThisMap, onThisMap, onThisMapResizer, closeOnThisMap, pickTool, sendBox, sendWarning, selectedDetails, selectedDetailsBox, setDetailsWidth, toolOptions, dock, turnBox, detailsTab, vaultWindow } from './dmPanels'
import { mapFollowed, resizeDm, startCombat, withApp } from './electronApp'
import { dispatch, onScreen, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

// The Map fills the window and no panel moves it (#383, ADR-0038).

const shots = process.env.E2E_SHOTS

/** The Map's size, in one colour no panel has; a Square is 50 px. */
const MAP = { width: 1200, height: 800, colour: [60, 90, 60] as [number, number, number] }
const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const
const SIZES = [[1280, 800], [1910, 1070]] as const

const tracker = (dm: Page) => dm.getByRole('complementary', { name: 'Combat Tracker' })
const tabs = (dm: Page) => dm.locator('.map-tabs')
const row = (dm: Page, name: string) => tracker(dm).getByRole('listitem').filter({ hasText: name })

const importMap = (dm: Page, name = 'Demo') =>
  dm.evaluate(async ({ bytes, name, width, height }) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
    const all = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: width, y: height } }] })
    if (all.ok) await api.dispatch({ type: 'setRevealed', areaIds: [all.result.createdId!], revealed: true })
  }, { bytes: [...solidPng(MAP.width, MAP.height, MAP.colour)], name, width: MAP.width, height: MAP.height })

async function openMap(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number]) {
  await resizeDm(app, dm, width, height)
  await importMap(dm)
  await expect(tabs(dm)).toContainText('Demo')
  await mapFollowed(dm)
}

const addGoblin = (dm: Page, x: number, y: number) => dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x, y } })

/** Where the Map is on the page, and the canvas it is drawn on. */
async function mapNow(dm: Page) {
  await mapFollowed(dm)
  const [from, to] = await onScreen(dm, [{ x: 0, y: 0 }, { x: MAP.width, y: MAP.height }])
  return { map: { x: from.x, y: from.y, width: to.x - from.x, height: to.y - from.y }, canvas: await box(dm.locator('.map-host canvas')) }
}

/** Whether the Send box stands above the Hotbar. It follows the Combat column a moment after that opens or closes: poll it. */
const sendBoxAboveHotbar = async (dm: Page) => bottom(await box(sendBox(dm))) <= (await box(hotbar(dm))).y

/** What the panels on each side leave of the window, read from their boxes. */
async function uncovered(dm: Page, { left, right }: { left?: Locator; right?: Locator } = {}): Promise<Box> {
  const [t, d, h] = [await box(tabs(dm)), await box(dock(dm)), await box(hotbar(dm))]
  // Where the Send box has no room beside the Hotbar it stands above it.
  const s = await box(sendBox(dm))
  const foot = bottom(s) <= h.y ? ((await sendWarning(dm).isVisible()) ? (await box(sendWarning(dm))).y : s.y) : h.y
  const x = left ? rightOf(await box(left)) : 0
  const y = Math.max(t.y + t.height, d.y + d.height)
  return { x, y, width: (right ? (await box(right)).x : await dm.evaluate(() => innerWidth)) - x, height: foot - y }
}

function expectInside(inner: Box, outer: Box) {
  expect(inner.x, 'left').toBeGreaterThanOrEqual(outer.x)
  expect(inner.y, 'top').toBeGreaterThanOrEqual(outer.y)
  expect(inner.x + inner.width, 'right').toBeLessThanOrEqual(outer.x + outer.width)
  expect(inner.y + inner.height, 'bottom').toBeLessThanOrEqual(outer.y + outer.height)
}

/** The Map is whole and centred in `area`, at 95% of the largest that fits. */
async function expectFitted(dm: Page, area: Box) {
  const { map } = await mapNow(dm)
  expectInside(map, area)
  expect(Math.max(map.width / area.width, map.height / area.height), 'size').toBeCloseTo(0.95, 1)
  expect(Math.abs(map.x + map.width / 2 - (area.x + area.width / 2)), 'centred across').toBeLessThan(3)
  expect(Math.abs(map.y + map.height / 2 - (area.y + area.height / 2)), 'centred down').toBeLessThan(3)
}

const topAt = (dm: Page, { x, y }: { x: number; y: number }) => dm.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName ?? null, [x, y])

async function dragBy(dm: Page, handle: Locator, dx: number) {
  const b = await box(handle)
  const at = { x: b.x + b.width / 2, y: b.y + b.height / 2 }
  await dm.mouse.move(at.x, at.y)
  await dm.mouse.down()
  await dm.mouse.move(at.x + dx, at.y, { steps: 5 })
  await dm.mouse.up()
}

for (const size of SIZES)
  for (const view of ['fitted', 'panned'] as const)
    test(`the Map fills a ${size.join('x')} window and stays put as every panel opens, closes and resizes: ${view} view`, () =>
      withApp(async (app, dm) => {
        await openMap(app, dm, size)
        if (view === 'panned') {
          const { map } = await mapNow(dm)
          await dm.mouse.move(map.x + map.width / 2, map.y + map.height / 2)
          await dm.mouse.wheel(0, -300)
          await dm.mouse.down()
          await dm.mouse.move(map.x + map.width / 2 + 40, map.y + map.height / 2 + 25, { steps: 5 })
          await dm.mouse.up()
        }
        const before = await mapNow(dm)
        const inner = await dm.evaluate(() => ({ width: innerWidth, height: innerHeight }))
        expect(before.canvas).toEqual({ x: 0, y: 0, ...inner })
        const stays = async (what: string) => expect(await mapNow(dm), what).toEqual(before)
        const resizer = (name: string) => dm.getByRole('separator', { name: `Resize the ${name}` })

        await openOnThisMap(dm)
        await stays('On this Map open')
        await dragBy(dm, onThisMapResizer(dm), -60)
        await expect.poll(async () => (await box(onThisMap(dm))).width).toBeCloseTo(390, 0)
        await stays('On this Map wider')
        await closeOnThisMap(dm)
        await stays('On this Map closed')

        await pickTool(dm, 'Fog')
        await expect(toolOptions(dm, 'Fog')).toBeVisible()
        await stays('tool options open')
        await pickTool(dm, 'Select')
        await expect(toolOptions(dm, 'Fog')).toHaveCount(0)
        await stays('tool options closed')

        await openLibrary(dm)
        await stays('Library open')
        if (shots) await dm.screenshot({ path: `${shots}/library-${view}-${size[0]}.png` })
        await dragBy(dm, resizer('Library'), -80)
        await expect.poll(async () => (await box(libraryDrawer(dm))).width).toBeCloseTo(460, 0)
        await stays('Library wider')
        await closeLibrary(dm)
        await stays('Library closed')

        await openNotes(dm)
        await stays('Vault open')
        await closeVault(dm)
        await stays('Vault closed')

        // The first Token opens the Combat Tracker.
        const id = await addGoblin(dm, 625, 375)
        await expect(tracker(dm)).toBeVisible()
        await stays('Combat Tracker open')
        await dragBy(dm, combatColumnResizer(dm), -20)
        await expect.poll(async () => (await box(tracker(dm))).width).toBeCloseTo(320, 0)
        await stays('Combat column narrower')

        const [token] = await onScreen(dm, [{ x: 625, y: 375 }])
        await dm.mouse.click(token.x, token.y)
        await expect(selectedDetails(dm)).toContainText('Goblin 1')
        await stays('Details open')
        if (shots) await dm.screenshot({ path: `${shots}/details-${view}-${size[0]}.png` })
        await dragBy(dm, combatColumnResizer(dm), -20)
        await expect.poll(async () => (await box(selectedDetailsBox(dm))).width).toBeCloseTo(300, 0)
        await stays('Combat column narrower with Details')
        await dm.keyboard.press('Escape')
        await expect(selectedDetails(dm)).toHaveCount(0)
        await stays('Details closed')

        await startCombat(dm)
        await expect(turnBox(dm)).toBeVisible()
        await stays('Turn box open')
        if (shots) await dm.screenshot({ path: `${shots}/combat-${view}-${size[0]}.png` })
        await dispatch(dm, { type: 'endCombat' })
        await dispatch(dm, { type: 'removeToken', tokenId: id })
        await expect(turnBox(dm)).toHaveCount(0)
        await dm.keyboard.press('t')
        await expect(tracker(dm)).toHaveCount(0)
        await stays('all closed')

        await (await openTableViewSettings(dm)).getByRole('button', { name: /Fog Edge/ }).click()
        await expect(dm.locator('.fog-edge-menu')).toBeVisible()
        await stays('Fog Edge and Backdrop menu open')
      }))

for (const size of SIZES)
  test(`the Map is fitted to what the panels leave free of a ${size.join('x')} window, until the DM pans or zooms`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      await expectFitted(dm, await uncovered(dm))
      if (shots) await dm.screenshot({ path: `${shots}/fitted-${size[0]}.png` })

      // A panel leaves the Map alone; the next size of the window fits it beside that panel.
      const before = await mapNow(dm)
      await addGoblin(dm, 625, 375)
      await expect(tracker(dm)).toBeVisible()
      await openLibrary(dm)
      expect(await mapNow(dm)).toEqual(before)
      await resizeDm(app, dm, size[0] - 20, size[1] - 40)
      await expect.poll(async () => (await mapNow(dm)).map).not.toEqual(before.map)
      await expectFitted(dm, await uncovered(dm, { left: combatColumn(dm), right: libraryDrawer(dm) }))
      if (shots) await dm.screenshot({ path: `${shots}/fitted-panels-${size[0]}.png` })

      // Another Map opens beside the panels that are open.
      await importMap(dm, 'Cellar')
      await expect(tabs(dm)).toContainText('Cellar')
      await expectFitted(dm, await uncovered(dm, { left: combatColumn(dm), right: libraryDrawer(dm) }))

      // Zoomed by the DM, the Map keeps its place as the window changes size.
      const { map } = await mapNow(dm)
      await dm.mouse.move(map.x + map.width / 2, map.y + map.height / 2)
      await dm.mouse.wheel(0, 200)
      await expect.poll(async () => (await mapNow(dm)).map.width).toBeLessThan(map.width)
      const zoomed = await mapNow(dm)
      await resizeDm(app, dm, size[0], size[1])
      await expect.poll(async () => (await box(dm.locator('.map-host canvas'))).height).toBeGreaterThan(zoomed.canvas.height)
      expect((await mapNow(dm)).map).toEqual(zoomed.map)
    }))

test('a Map that opens with the Combat column is fitted clear of the Send box, which that column puts above the Hotbar', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await addGoblin(dm, 625, 375)
    await expect(tracker(dm)).toBeVisible()
    // The Combat column so wide that the Send box has no room beside the Hotbar.
    await setDetailsWidth(dm, 360)
    await expect.poll(async () => (await box(tracker(dm))).width).toBeCloseTo(360, 0)
    await dm.keyboard.press('t')
    await expect(tracker(dm)).toHaveCount(0)
    await expect.poll(() => sendBoxAboveHotbar(dm), 'the Send box is beside the Hotbar').toBe(false)
    // The column opens at the same moment as the Map, which on a busy computer can be there before the Send box has moved up (#482).
    await dm.keyboard.press('t')
    await importMap(dm, 'Cellar')
    await expect(tabs(dm)).toContainText('Cellar')
    await expect.poll(() => sendBoxAboveHotbar(dm), 'the Send box is above the Hotbar').toBe(true)
    // Players see nothing yet; only a Map that was Sent makes Send switch them.
    await expectFitted(dm, await uncovered(dm, { left: combatColumn(dm) }))
    const { map } = await mapNow(dm)
    expect(bottom(map)).toBeLessThan((await box(sendBox(dm))).y)
    if (shots) await dm.screenshot({ path: `${shots}/fitted-send-box-above-hotbar.png` })
  }))

/** Where a Token of one Square is on the page, its rings left out. */
async function tokenBox(dm: Page, x: number, y: number): Promise<Box> {
  await mapFollowed(dm)
  const [a, b] = await onScreen(dm, [{ x: x - 25, y: y - 25 }, { x: x + 25, y: y + 25 }])
  return { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y }
}

for (const size of SIZES)
  test(`a click on a Combat Tracker row brings its Token out from under the panels of a ${size.join('x')} window`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      await setDetailsWidth(dm, 280)
      const places = { 'Goblin 1': [25, 125], 'Goblin 2': [1175, 625], 'Goblin 3': [625, 775] } as const
      for (const [x, y] of Object.values(places)) await addGoblin(dm, x, y)
      await expect(tracker(dm)).toBeVisible()
      // Zoomed in, so the Map reaches under every panel and out of the window.
      const { map } = await mapNow(dm)
      await dm.mouse.move(map.x + map.width * 0.6, map.y + map.height / 2)
      await dm.mouse.wheel(0, -600)
      await expect.poll(async () => (await mapNow(dm)).map.width).toBeGreaterThan(map.width * 2)
      const { width } = (await mapNow(dm)).map

      for (const drawer of [false, true]) {
        if (drawer) await openLibrary(dm)
        for (const [name, [x, y]] of Object.entries(places)) {
          await row(dm, name).click()
          await expect(selectedDetails(dm)).toContainText(name)
          const area = await uncovered(dm, { left: combatColumn(dm), right: drawer ? libraryDrawer(dm) : undefined })
          await expect.poll(async () => {
            const t = await tokenBox(dm, x, y)
            // One wider than the room there is stands in its middle.
            const cx = t.x + t.width / 2
            return cx >= area.x && cx <= area.x + area.width && t.y >= area.y && t.y + t.height <= area.y + area.height && (t.width > area.width || (t.x >= area.x && t.x + t.width <= area.x + area.width))
          }, { message: name }).toBe(true)
          const t = await tokenBox(dm, x, y)
          expect(await topAt(dm, { x: t.x + t.width / 2, y: t.y + t.height / 2 }), `${name} in sight`).toBe('CANVAS')
          if (shots) await dm.screenshot({ path: `${shots}/row-${name.replace(' ', '')}${drawer ? '-library' : ''}-${size[0]}.png` })
        }
      }
      expect((await mapNow(dm)).map.width, 'the zoom stays').toBeCloseTo(width, 3)

      // One already in sight stays where it is.
      const before = await mapNow(dm)
      await row(dm, 'Goblin 3').click()
      expect(await mapNow(dm)).toEqual(before)
    }))

test('a click on the row of a Token on another Map opens that Map with the Token in sight', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await addGoblin(dm, 25, 125)
    await expect(tracker(dm)).toBeVisible()
    await startCombat(dm)
    await importMap(dm, 'Cellar')
    await expect(dm.locator('.map-tab.open')).toContainText('Cellar')
    await setDetailsWidth(dm, 280)
    await row(dm, 'Goblin 1').click()
    await expect(dm.locator('.map-tab.open')).toContainText('Demo')
    await expect(detailsTab(dm)).toHaveText('Goblin 1')
    await expect.poll(async () => {
      const t = await tokenBox(dm, 25, 125)
      const column = await box(combatColumn(dm))
      return t.x + t.width / 2 > column.x + column.width
    }).toBe(true)
  }))

test('clicks, wheels and drags between the panels reach the Map; those on a panel do not', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1600, 1000])
    await addGoblin(dm, 625, 375)
    await expect(tracker(dm)).toBeVisible()
    // Zoomed in until the Map lies under every panel.
    const [middle] = await onScreen(dm, [{ x: 625, y: 375 }])
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.wheel(0, -700)
    await expect.poll(async () => (await mapNow(dm)).map.width).toBeGreaterThan(1600)
    const before = await mapNow(dm)

    await openOnThisMap(dm)
    // On the panels: no pan, no zoom, and the selection stays.
    await dm.mouse.click(middle.x, middle.y)
    await expect(selectedDetails(dm)).toContainText('Goblin 1')
    for (const panel of [dock(dm), hotbar(dm), tracker(dm), selectedDetailsBox(dm), onThisMap(dm), tabs(dm)]) {
      const b = await box(panel)
      const at = { x: b.x + b.width - 12, y: b.y + b.height - 6 }
      await dm.mouse.move(at.x, at.y)
      expect(await topAt(dm, at)).not.toBe('CANVAS')
      await dm.mouse.wheel(0, 200)
      await dm.mouse.down()
      await dm.mouse.move(at.x - 8, at.y - 3, { steps: 3 })
      await dm.mouse.up()
      await expect(selectedDetails(dm)).toContainText('Goblin 1')
      expect(await mapNow(dm)).toEqual(before)
    }
    // Each has a background of its own, so the Map does not show through.
    for (const panel of [dock(dm), hotbar(dm), tracker(dm), selectedDetailsBox(dm), onThisMap(dm), tabs(dm)]) await expect(panel).toHaveCSS('background-color', 'rgb(24, 24, 37)')

    // Nor between two that touch.
    const [left, details] = [await box(tracker(dm)), await box(selectedDetailsBox(dm))]
    expect(details.y).toBeCloseTo(left.y + left.height, 1)

    // Between them, up to the resize edge of a panel and down to the Hotbar: the Map.
    const gap = await uncovered(dm, { left: combatColumn(dm), right: onThisMap(dm) })
    const spots = [{ x: gap.x + 8, y: gap.y + 4 }, { x: gap.x + 8, y: gap.y + gap.height - 3 }, { x: gap.x + gap.width - 8, y: gap.y + gap.height / 2 }, { x: gap.x + gap.width - 8, y: gap.y + 4 }]
    for (const at of spots) expect(await topAt(dm, at), JSON.stringify(at)).toBe('CANVAS')
    // Past the shadows of the Combat column and of the Hotbar.
    const colours = await pixelsAt(dm, dm, [{ x: gap.x + 60, y: spots[2].y }, spots[2]])
    for (const c of colours) c.forEach((v, i) => expect(Math.abs(v - MAP.colour[i]), JSON.stringify(colours)).toBeLessThan(6))

    // A drag there pans, and goes on under a panel without selecting its text.
    await dm.mouse.move(spots[1].x, spots[1].y)
    await dm.mouse.down()
    await dm.mouse.move(spots[1].x - 300, spots[1].y - 40, { steps: 8 })
    await dm.mouse.up()
    const after = await mapNow(dm)
    expect(after.map.x - before.map.x).toBeCloseTo(-300, 0)
    expect(after.map.y - before.map.y).toBeCloseTo(-40, 0)
    expect(await dm.evaluate(() => getSelection()?.toString() ?? '')).toBe('')
    // A click there on nothing but the Area selects it, so the Details close.
    await dm.mouse.click(spots[2].x, spots[2].y)
    await expect(selectedDetails(dm)).toHaveCount(0)
  }))

test('a Token pressed where its Details open stays under the pointer, and lands where it is let go', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1600, 1000])
    // Wide enough to open over where the Token is dragged.
    await setDetailsWidth(dm, 440)
    await addGoblin(dm, 325, 225)
    await expect(tracker(dm)).toBeVisible()
    const before = await mapNow(dm)
    await dm.keyboard.press('t')
    await expect(tracker(dm)).toHaveCount(0)
    const [from, over, to] = await onScreen(dm, [{ x: 325, y: 225 }, { x: 225, y: 225 }, { x: 725, y: 425 }])
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down()
    // The press opens the Details, under the pointer.
    await expect(selectedDetails(dm)).toContainText('Goblin 1')
    await expect.poll(() => topAt(dm, over)).not.toBe('CANVAS')
    await toggleTrackerMidDrag(dm)
    await dm.mouse.move(over.x, over.y, { steps: 4 })
    await dm.mouse.move(to.x, to.y, { steps: 6 })
    expect((await mapNow(dm)).map).toEqual(before.map)
    await dm.mouse.up()
    const where = () => dm.evaluate(() => new Promise((done) => {
      const stop = window.dndSplitter.onDmModel((m) => (stop(), done(m.tokens[0].centre)))
      window.dndSplitter.ready()
    }))
    await expect.poll(where).toEqual({ x: 725, y: 425 })
    if (shots) await dm.screenshot({ path: `${shots}/dragged-from-under-details.png` })

    // Let go over a panel, it lands on the Map under it.
    const [back, under] = await onScreen(dm, [{ x: 725, y: 425 }, { x: 175, y: 225 }])
    await dm.mouse.move(back.x, back.y)
    await dm.mouse.down()
    await dm.mouse.move(under.x, under.y, { steps: 6 })
    expect(await topAt(dm, under)).not.toBe('CANVAS')
    await dm.mouse.up()
    await expect.poll(where).toEqual({ x: 175, y: 225 })
    expect((await mapNow(dm)).map).toEqual(before.map)
  }))

/** Opens the Combat Tracker by its key and closes it again, with a mouse button down. */
async function toggleTrackerMidDrag(dm: Page) {
  await dm.keyboard.press('t')
  await expect(tracker(dm)).toBeVisible()
  await dm.keyboard.press('t')
  await expect(tracker(dm)).toHaveCount(0)
}

test('dialogs lie above every panel', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1600, 1000])
    await addGoblin(dm, 625, 375)
    await expect(tracker(dm)).toBeVisible()
    const startsCombat = async () => {
      await tracker(dm).getByRole('button', { name: 'Start combat' }).click()
      return dm.getByRole('dialog', { name: 'Start combat' })
    }
    await row(dm, 'Goblin 1').click()
    await expect(selectedDetails(dm)).toBeVisible()
    await openOnThisMap(dm)
    const aboveAll = async (open: () => Promise<Locator>, panels: Locator[]) => {
      const boxes = await Promise.all(panels.map(box))
      const dialog = await open()
      await expect(dialog).toBeVisible()
      for (const [i, b] of boxes.entries()) {
        const covered = await dm.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.modal-backdrop, .dock-popup, .dock-popup-behind'), [b.x + b.width / 2, b.y + b.height / 2])
        expect(covered, `panel ${i}`).toBe(true)
      }
      await dm.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
    }
    // File and Settings leave the Dock in reach.
    const underPopups = [hotbar(dm), tabs(dm), tracker(dm), selectedDetailsBox(dm), sendBox(dm)]
    const fixed = [dock(dm), ...underPopups]
    await aboveAll(() => openFile(dm), [...underPopups, onThisMap(dm)])
    await aboveAll(() => openHelp(dm), [...fixed, onThisMap(dm)])
    await openLibrary(dm)
    await aboveAll(startsCombat, [...fixed, libraryDrawer(dm)])
    await openNotes(dm)
    await aboveAll(() => openTableViewSettings(dm), [...underPopups, vaultWindow(dm)])
    await expect(panelButton(dm, 'Vault')).toHaveAttribute('aria-pressed', 'true')
  }))
