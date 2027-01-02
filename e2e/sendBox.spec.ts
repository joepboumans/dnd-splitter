import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { apart, box, inside, themeColour, windowBox } from './boxes'
import { aboveHotbar, closeOnThisMap, combatColumn, dock, hotbar, openOnThisMap, pickTool, readUnsent, sendBox, sendWarning, setDetailsWidth, tableZoom, underDock } from './dmPanels'
import { barePoint, mapFollowed, resizeDm, settled, showTableViewWindow, startCombat, unsent, windowFor, withApp } from './electronApp'
import { dispatch } from './pixels'
import { solidPng } from './pngFixture'

// The Send box: one line at the bottom right with the Table Zoom, a pill when players see everything (#387, ADR-0038).

const shots = process.env.E2E_SHOTS
const AMBER = 'rgb(250, 179, 135)'
const PANEL = 'rgb(24, 24, 37)'
const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const


async function openMap(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number] = [1280, 800]) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' }), [...solidPng(1200, 800, [60, 90, 60])])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
  await mapFollowed(dm)
}

/** Everything unsent at once, off Table Scale between notches: the longest the Send box gets. */
async function everythingUnsent(dm: Page) {
  await dm.evaluate(async () => {
    const api = window.dndSplitter
    for (let i = 0; i < 120; i++) await api.dispatch({ type: 'addArea', name: `Room ${i}`, shapes: [{ kind: 'rectangle', from: { x: 5 * i, y: 100 }, to: { x: 5 * i + 50, y: 200 } }] })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 52, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
    await api.dispatch({ type: 'zoomTableViewRect', zoom: 0.15 })
  })
  await expect(tableZoom(dm).now).toHaveText('0.15×')
  await expect(unsent(dm)).toHaveText(/^1\d\d Unsent Changes$/)
}

/**
 * The Send box is one line at the bottom right of the window, clear of the Hotbar and the panels,
 * with every part inside it, whole, on one line and overlapping no other.
 */
async function expectOneLine(dm: Page, what: string) {
  const [own, bar, window] = [await box(sendBox(dm)), await box(hotbar(dm)), await windowBox(dm)]
  expect(inside(own, window), `${what}: on screen`).toBe(true)
  expect(own.height, `${what}: one line`).toBeLessThanOrEqual(48)
  expect(window.width - own.x - own.width, `${what}: at the right`).toBeLessThanOrEqual(20)
  expect(apart(own, bar), `${what}: clear of the Hotbar`).toBe(true)
  for (const panel of [dock(dm), underDock(dm), combatColumn(dm)]) if (await panel.isVisible()) expect(apart(own, await box(panel)), `${what}: clear of the panels`).toBe(true)
  const parts = await sendBox(dm).locator('.send-box-count, .send-box-calm, button').evaluateAll((all) =>
    all.map((el) => {
      const [r, text] = [el.getBoundingClientRect(), document.createRange()]
      text.selectNodeContents(el)
      const t = text.getBoundingClientRect()
      return { name: el.textContent?.trim() || el.getAttribute('aria-label'), x: r.x, y: r.y, width: r.width, height: r.height, whole: t.left >= r.left && t.right <= r.right && t.top >= r.top && t.bottom <= r.bottom && el.scrollWidth <= el.clientWidth }
    }),
  )
  const middles = parts.map((p) => p.y + p.height / 2)
  expect(Math.max(...middles) - Math.min(...middles), `${what}: all on one line`).toBeLessThan(2)
  parts.forEach((part, i) => {
    expect(part.whole, `${what}: "${part.name}" is whole`).toBe(true)
    expect(inside(part, own), `${what}: "${part.name}" inside the box`).toBe(true)
    parts.slice(i + 1).forEach((other) => expect(apart(part, other), `${what}: "${part.name}" clear of "${other.name}"`).toBe(true))
  })
  return parts.map((p) => p.name)
}

const save = async (dm: Page, name: string) => {
  if (!shots) return
  await settled(dm)
  await dm.screenshot({ path: `${shots}/send-box-${name}.png` })
  await sendBox(dm).screenshot({ path: `${shots}/send-box-${name}-close.png` })
}

test('the Send box is one line: the Unsent Changes, Revert as an icon, Send and the Table Zoom; with nothing unsent a pill with the Table Zoom', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm)
    // With the Table View hidden, Show and Send is in Send's place until the first Send.
    expect(await expectOneLine(dm, 'nothing Sent yet')).toEqual(['1 Unsent Change', 'Revert', 'Show and Send', 'Zoom out', '1×', 'Zoom in'])
    await expect(await readUnsent(dm)).toHaveText('Nothing was Sent yet. Show and Send opens the Table View window, and players will see what is on the DM View now.')
    await sendBox(dm).getByRole('button', { name: 'Show and Send' }).click()
    await windowFor(app, 'player.html')
    await expect(unsent(dm)).toHaveText('Players see everything')
    expect(await expectOneLine(dm, 'pill')).toEqual(['Players see everything', 'Zoom out', '1×', 'Zoom in'])
    const pill = await box(sendBox(dm))
    await expect(sendBox(dm)).toHaveCSS('border-top-color', 'rgb(69, 71, 90)')
    await save(dm, 'pill')

    await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 100, y: 100 }, to: { x: 400, y: 300 } }] })
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    expect(await expectOneLine(dm, 'ready')).toEqual(['1 Unsent Change', 'Revert', 'Send to table', 'Zoom out', '1×', 'Zoom in'])
    expect(pill.width).toBeLessThan((await box(sendBox(dm))).width)
    await expect(sendBox(dm)).toHaveCSS('background-color', PANEL)
    await expect(sendBox(dm)).toHaveCSS('border-top-color', AMBER)
    const revert = sendBox(dm).getByRole('button', { name: 'Revert' })
    await expect(revert).toHaveAttribute('title', /^Revert\n.*matches what players see/)
    await expect(revert).toHaveText('')
    expect((await box(revert)).width).toBeLessThanOrEqual(32)
    for (const icon of await sendBox(dm).locator('button > svg').all()) expect((await box(icon)).width).toBeGreaterThanOrEqual(12)
    await dm.mouse.move(5, 400)
    await expect(sendBox(dm).getByRole('tooltip')).toHaveCount(0)
    await save(dm, 'ready')
  }))

test('the Unsent Changes can be read in full by pointing at their count or with the keyboard, right above the Send box, however many there are', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm)
    await showTableViewWindow(dm)
    // It appears once it has drawn (#514), over the DM View, and takes the pointer off the count when that is pointed at already.
    await windowFor(app, 'player.html')
    await sendBox(dm).getByRole('button', { name: 'Send to table' }).click()
    await expect(unsent(dm)).toHaveText('Players see everything')
    await everythingUnsent(dm)
    const text = await readUnsent(dm)
    await expect(text).toHaveText('Unsent: 120 Areas, Table View, grid overlay, Calibration.')
    const [t, own] = [await box(text), await box(sendBox(dm))]
    expect(own.y - t.y - t.height).toBeCloseTo(8, 0)
    expect(t.x).toBeGreaterThanOrEqual(own.x)
    expect(t.x + t.width).toBeLessThanOrEqual(own.x + own.width)
    expect(inside(t, await windowBox(dm))).toBe(true)
    expect(apart(t, await box(hotbar(dm)))).toBe(true)
    await expect(text).toHaveCSS('background-color', PANEL)
    await expect(text).toHaveCSS('border-top-left-radius', '8px')
    // Nothing lies over it, and nothing of it is cut off.
    expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
    await save(dm, 'unsent-text')

    await dm.mouse.move(5, 400)
    await expect(text).toHaveCount(0)
    const count = sendBox(dm).locator('.send-box-count')
    await expect(count).toHaveAccessibleDescription(/^Unsent: 120 Areas/)
    await count.focus()
    await expect(text).toBeVisible()

    // It lies over what is under the Dock, which ends right above the Send box.
    await openOnThisMap(dm)
    await readUnsent(dm)
    const over = await text.evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect()
      // It lets clicks through, so it takes them for this look only.
      el.style.pointerEvents = 'auto'
      const top = document.elementFromPoint(x + width / 2, y + height / 2)
      el.style.pointerEvents = ''
      return top === el
    })
    expect(over).toBe(true)
    await save(dm, 'unsent-text-over-on-this-map')
  }))

/** A button in Send's place has the theme's main colours, as Send has, and an icon. */
async function looksLikeSend(dm: Page, button: Locator) {
  // Off it, as it has a hover colour.
  await dm.mouse.move(5, 400)
  await settled(dm)
  await expect(button).toHaveCSS('background-color', await themeColour(dm, 'primary'))
  await expect(button).toHaveCSS('color', await themeColour(dm, 'text'))
  expect((await box(button.locator('svg'))).width).toBeGreaterThanOrEqual(12)
}

for (const size of [[1280, 800], [1910, 1070]] as const)
  test(`the Send box never touches the Hotbar of a ${size.join('x')} window, also with the longest texts`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      const everywhere = async (what: string) => {
        await expectOneLine(dm, what)
        // A tool's options stand above the Hotbar.
        await pickTool(dm, 'Table View')
        await expectOneLine(dm, `${what}, with options`)
        expect(apart(await box(sendBox(dm)), await box(aboveHotbar(dm))), `${what}: clear of the options`).toBe(true)
        await pickTool(dm, 'Select')
      }
      const button = (name: string) => sendBox(dm).getByRole('button', { name, exact: true })
      await everywhere('nothing Sent yet')
      await looksLikeSend(dm, button('Show and Send'))
      await save(dm, `show-and-send-${size[0]}`)
      const text = await readUnsent(dm)
      const [t, own] = [await box(text), await box(sendBox(dm))]
      expect(inside(t, await windowBox(dm)) && apart(t, own) && apart(t, await box(hotbar(dm))), 'its text is on the screen, clear of the box and the Hotbar').toBe(true)
      expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), 'its text is whole').toBe(true)
      await expect(text).toHaveCSS('background-color', PANEL)
      await save(dm, `show-and-send-text-${size[0]}`)
      await button('Show and Send').click()
      await expect(unsent(dm)).toHaveText('Players see everything')

      await everythingUnsent(dm)
      await everywhere('ready')
      await save(dm, `longest-${size[0]}`)
      // Hidden again, now with a last Send to show: the widest button.
      await dm.evaluate(() => window.dndSplitter.hideTableViewWindow())
      await expect(button('Show Table View')).toBeVisible()
      await everywhere('hidden')
      await expect(await readUnsent(dm)).toHaveText('The Table View window is hidden, so nothing can be Sent.')
      await save(dm, `hidden-${size[0]}`)
      await button('Show Table View').click()
      await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 625, y: 375 } })
      await startCombat(dm)
      await everywhere('Combat')
      await save(dm, `longest-combat-${size[0]}`)
      await setDetailsWidth(dm, 300)
      // That leaves room for it beside the Hotbar, where it goes a frame after the column.
      await expect.poll(async () => (await box(sendBox(dm))).y + 10 > (await box(hotbar(dm))).y).toBe(true)
      await everywhere('a narrow Combat column')
    }))

for (const size of [[1280, 800], [1910, 1070]] as const)
  test(`the Send box of a ${size.join('x')} window says in amber, without pointing, that players are off Table Scale and that Send switches them to another Map`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      await showTableViewWindow(dm)
      const send = sendBox(dm).getByRole('button', { name: 'Send to table' })
      const warning = sendWarning(dm)
      /** It stands right above the Send box, as wide, whole, in amber, with nothing over it and over no panel; the box stays one line. */
      const standsOpen = async (text: string, what: string) => {
        await dm.mouse.move(size[0] / 2, 300)
        await expect(sendBox(dm).getByRole('tooltip'), what).toHaveCount(0)
        await expect(warning, what).toHaveText(text)
        await expect(warning, what).toHaveCSS('color', AMBER)
        await expect(warning, what).toHaveCSS('background-color', PANEL)
        await expectOneLine(dm, what)
        const [w, own] = [await box(warning), await box(sendBox(dm))]
        expect(Math.abs(w.x - own.x) + Math.abs(w.width - own.width), `${what}: as wide as the box`).toBeLessThan(1)
        expect(own.y - w.y - w.height, `${what}: right above it`).toBeCloseTo(8, 0)
        expect(await warning.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight), `${what}: whole`).toBe(true)
        expect(await warning.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), { x: w.x + w.width / 2, y: w.y + w.height / 2 }), `${what}: on top`).toBe(true)
        for (const panel of [hotbar(dm), dock(dm), aboveHotbar(dm), underDock(dm), combatColumn(dm)]) if (await panel.isVisible()) expect(apart(w, await box(panel)), `${what}: clear of the panels`).toBe(true)
      }
      const everywhere = async (text: string, name: string) => {
        await standsOpen(text, name)
        await save(dm, `${name}-${size[0]}`)
        await pickTool(dm, 'Table View')
        await standsOpen(text, `${name}, with options`)
        await openOnThisMap(dm)
        await standsOpen(text, `${name}, with options and On this Map`)
        await save(dm, `${name}-on-this-map-${size[0]}`)
        await closeOnThisMap(dm)
        await pickTool(dm, 'Select')
      }
      await tableZoom(dm).out.click()
      await send.click()
      await expect(unsent(dm)).toHaveText('Players see everything')
      await expect(warning).toHaveCount(0)
      await expect(tableZoom(dm).now).toHaveCSS('color', AMBER)
      await tableZoom(dm).now.click()
      const zoom = 'Players are still at ½×, not Table Scale.'
      await everywhere(zoom, 'players-off-scale')

      // Another Map, at Table Scale: both at once, also in Combat, and what is unsent can still be read.
      await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 625, y: 375 } })
      await startCombat(dm)
      await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name: 'Rooftops of the Merchant Quarter' }), [...solidPng(1200, 800, [60, 90, 60])])
      const both = `Send switches players to Rooftops of the Merchant Quarter.${zoom}`
      await everywhere(both, 'switches-players')
      const text = await box(await readUnsent(dm))
      expect(text.y + text.height).toBeLessThanOrEqual((await box(warning)).y)
      await expect(warning).toHaveText(both)
      await send.click()
      await expect(unsent(dm)).toHaveText('Players see everything')
      await expect(warning).toHaveCount(0)
    }))

test('the Table Zoom in the Send box steps, goes back to 1× and is amber when off Table Scale, also in the pill; Enter, 0, + and - work after it', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const playersZoom = () => player.evaluate(() => window.__playerModel?.tableViewRect.zoom)
    const zoom = tableZoom(dm)
    const isAmber = async (label: string, amber: boolean) => {
      // Off the button, which has a hover edge.
      await dm.mouse.move(5, 400)
      await expect(zoom.now).toHaveText(label)
      await expect(zoom.now).toHaveCSS('color', amber ? AMBER : 'rgb(205, 214, 244)')
      await expect(zoom.now).toHaveCSS('border-top-color', amber ? AMBER : 'rgba(0, 0, 0, 0)')
      await expect(zoom.now).toHaveAttribute('title', amber ? /not at Table Scale.*Click or press 0/i : /^Table Scale/)
    }
    await isAmber('1×', false)
    await zoom.out.click()
    await isAmber('½×', true)
    await zoom.out.click()
    await isAmber('⅓×', true)
    // Enter Sends, though a button was just clicked, and the pill keeps the Table Zoom.
    await dm.keyboard.press('Enter')
    await expect(unsent(dm)).toHaveText('Players see everything')
    await expect.poll(playersZoom).toBeCloseTo(1 / 3)
    await isAmber('⅓×', true)
    await expectOneLine(dm, 'pill')
    await save(dm, 'pill-off-scale')

    // From the pill: back to 1×, which players see only after Send.
    await zoom.now.click()
    await isAmber('1×', false)
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await expect(await readUnsent(dm)).toHaveText('Unsent: Table View.')
    await expect(sendWarning(dm)).toHaveText('Players are still at ⅓×, not Table Scale.')
    await expect.poll(playersZoom).toBeCloseTo(1 / 3)
    await sendBox(dm).getByRole('button', { name: 'Send to table' }).click()
    await expect.poll(playersZoom).toBe(1)

    // As far in as it goes, then the keys.
    await zoom.in.click()
    await isAmber('2×', true)
    await expect(zoom.in).toBeDisabled()
    const { x, y } = await barePoint(dm)
    await dm.mouse.move(x, y)
    await dm.keyboard.press('-')
    await isAmber('1×', false)
    await dm.keyboard.press('-')
    await isAmber('½×', true)
    await dm.keyboard.press('+')
    await isAmber('1×', false)
    await dm.keyboard.press('+')
    await isAmber('2×', true)
    await dm.keyboard.press('0')
    await isAmber('1×', false)
  }))
