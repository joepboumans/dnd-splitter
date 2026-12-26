import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import {
  aboveHotbar, areasList, combatColumn, dock, effectMarkersList, fileDialog, helpDialog, hotbar, libraryDrawer, notesDrawer, onThisMap, openAreas, openLibrary, openNotes, openOnThisMap,
  openTableViewSettings, panelButton, pickTool, selectArea, selectedArea, selectedAreas, tableViewSettingsDialog, toolOptions, underDock,
} from './dmPanels'
import { barePoint, mapFollowed, resizeDm, startCombat, withApp } from './electronApp'
import { dispatch, onScreen } from './pixels'
import { solidPng } from './pngFixture'

// The Dock at the top right, and what opens under it, one thing at a time (#386, ADR-0038).

const shots = process.env.E2E_SHOTS
const SIZES = [[1280, 800], [1910, 1070]] as const
const PANEL = 'rgb(24, 24, 37)'
const ACCENT = 'rgb(203, 166, 247)'
const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' } as const
const NAMES = ['On this Map', 'Combat Tracker', 'Library', 'Notes', 'Table View settings', 'File', 'Help'] as const

type Box = { x: number; y: number; width: number; height: number }
const box = async (l: Locator): Promise<Box> => (await l.boundingBox())!
const right = (b: Box) => b.x + b.width
const bottom = (b: Box) => b.y + b.height
const apart = (a: Box, b: Box) => right(a) <= b.x || right(b) <= a.x || bottom(a) <= b.y || bottom(b) <= a.y
const inner = (dm: Page) => dm.evaluate(() => ({ width: innerWidth, height: innerHeight }))
const tabs = (dm: Page) => dm.locator('.map-tabs')
const tracker = (dm: Page) => dm.getByRole('complementary', { name: 'Combat Tracker' })
const sendBox = (dm: Page) => dm.getByRole('region', { name: 'Send box' })
const fogEdgeMenu = (dm: Page) => dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
const question = (dm: Page) => dm.getByRole('alertdialog')
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png` })))

async function openMap(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number]) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Demo' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 100, y: 300 }, to: { x: 400, y: 500 } }] })
    await api.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 450, y: 300 }, to: { x: 600, y: 500 } }] })
    await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 800, y: 600 }, sizeFt: 10, label: 'Haze' } })
  }, [...solidPng(1200, 800, [60, 90, 60])])
  await expect(tabs(dm)).toContainText('Demo')
  await mapFollowed(dm)
}

const clickMapAt = async (dm: Page, x: number, y: number, options?: Parameters<Page['mouse']['click']>[2]) => {
  await mapFollowed(dm)
  const [at] = await onScreen(dm, [{ x, y }])
  await dm.mouse.click(at.x, at.y, options)
}
/** Inside the Crypt, and on no Area. */
const CRYPT = [150, 450] as const
const BARE = [250, 650] as const

const pressed = async (dm: Page) => {
  const on: string[] = []
  for (const name of NAMES) if ((await panelButton(dm, name).getAttribute('aria-pressed')) === 'true') on.push(name)
  return on
}

/** What is open hangs right under the Dock at the right edge, a panel of its own, and touches nothing else. */
async function expectUnderDock(dm: Page, what: Locator, others: Locator[] = []) {
  await expect(what).toBeVisible()
  const [bar, card, place, window] = [await box(dock(dm)), await box(what), await box(underDock(dm)), await inner(dm)]
  expect(card.y - bottom(bar), 'gap to the Dock').toBe(10)
  expect(window.width - right(card), 'gap to the right edge').toBe(10)
  expect(place).toEqual(card)
  for (const [i, other] of [dock(dm), hotbar(dm), sendBox(dm), tabs(dm), ...others].entries()) expect(apart(card, await box(other)), `clear of ${i}`).toBe(true)
  await expect(what).toHaveCSS('background-color', PANEL)
  await expect(what).toHaveCSS('border-top-left-radius', '12px')
  await expect(what).toHaveCSS('box-shadow', /42px/)
  expect(await what.evaluate((e) => e.scrollWidth <= e.clientWidth), 'nothing sticks out sideways').toBe(true)
}

for (const size of SIZES)
  test(`the Dock stands at the top right of a ${size.join('x')} window, and each button opens its place, shows that it is open, and closes it`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      expect(await dock(dm).getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual([...NAMES])
      const [bar, window] = [await box(dock(dm)), await inner(dm)]
      expect([bar.y, window.width - right(bar)]).toEqual([10, 10])
      await expect(dock(dm)).toHaveCSS('background-color', PANEL)
      await expect(dock(dm)).toHaveCSS('border-top-left-radius', '12px')
      const buttons = await Promise.all((await dock(dm).getByRole('button').all()).map(box))
      buttons.forEach((b, i) => {
        expect([b.width, b.height, b.y]).toEqual([36, 36, buttons[0].y])
        expect(b.x >= bar.x && right(b) <= right(bar) && b.y >= bar.y && bottom(b) <= bottom(bar), `button ${i} inside the Dock`).toBe(true)
        if (i) expect(b.x, `button ${i} after the one before`).toBeGreaterThanOrEqual(right(buttons[i - 1]))
      })
      for (const icon of await dock(dm).locator('button > svg').all()) expect((await box(icon)).width).toBe(20)
      expect(apart(bar, await box(tabs(dm)))).toBe(true)
      expect((await box(tabs(dm))).x).toBe(10)
      // The Tool Rail and the right panel are gone, and nothing is open yet.
      await expect(dm.getByRole('navigation', { name: 'Tool Rail' })).toHaveCount(0)
      await expect(areasList(dm)).toHaveCount(0)
      expect(await pressed(dm)).toEqual([])
      await shot(dm, `dock-${size[0]}`)

      const places = { 'On this Map': onThisMap(dm), Library: libraryDrawer(dm), Notes: notesDrawer(dm) }
      for (const [name, place] of Object.entries(places) as [keyof typeof places, Locator][]) {
        await panelButton(dm, name).click()
        await expectUnderDock(dm, place)
        expect(await pressed(dm)).toEqual([name])
        await expect(panelButton(dm, name)).toHaveCSS('background-color', ACCENT)
        await shot(dm, `under-${name.replaceAll(' ', '-').toLowerCase()}-${size[0]}`)
        await panelButton(dm, name).click()
        await expect(place).toHaveCount(0)
        expect(await pressed(dm)).toEqual([])
      }
      await panelButton(dm, 'Combat Tracker').click()
      await expect(tracker(dm)).toBeVisible()
      expect(await pressed(dm)).toEqual(['Combat Tracker'])
      await panelButton(dm, 'Combat Tracker').click()
      await expect(tracker(dm)).toHaveCount(0)
      // These open today's dialogs, over the Dock, so the keyboard closes them.
      for (const [name, dialog] of [['Table View settings', tableViewSettingsDialog(dm)], ['File', fileDialog(dm)], ['Help', helpDialog(dm)]] as const) {
        await panelButton(dm, name).click()
        await expect(dialog).toBeVisible()
        expect(await pressed(dm)).toEqual([name])
        await dm.keyboard.press('Escape')
        await expect(dialog).toHaveCount(0)
        expect(await pressed(dm)).toEqual([])
      }
      // T, L, J and ? too.
      const at = await barePoint(dm)
      await dm.mouse.click(at.x, at.y)
      for (const [key, name, place] of [['t', 'Combat Tracker', tracker(dm)], ['l', 'Library', libraryDrawer(dm)], ['j', 'Notes', notesDrawer(dm)], ['?', 'Help', helpDialog(dm)]] as const) {
        await dm.keyboard.press(key)
        await expect(place).toBeVisible()
        expect(await pressed(dm)).toEqual([name])
        await expect(panelButton(dm, name)).toHaveAttribute('title', key === '?' ? /^Help \(\?\)/ : new RegExp(`^${name} \\(${key.toUpperCase()}\\)`))
        await dm.keyboard.press(key)
        await expect(place).toHaveCount(0)
      }
    }))

for (const size of SIZES)
  test(`a selected Area opens its details under the Dock of a ${size.join('x')} window, over what was open there, until it is deselected`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      await clickMapAt(dm, ...CRYPT)
      await expectUnderDock(dm, underDock(dm).locator('.dock-card'))
      await expect(selectedArea(dm).getByRole('heading', { name: 'Crypt' })).toBeVisible()
      await shot(dm, `selected-area-${size[0]}`)
      await clickMapAt(dm, 500, 450, undefined)
      await expect(selectedArea(dm).getByRole('heading', { name: 'Hall' })).toBeVisible()
      await dm.keyboard.down('Shift')
      await clickMapAt(dm, ...CRYPT)
      await dm.keyboard.up('Shift')
      await expect(selectedAreas(dm)).toContainText('2 Areas selected')
      await clickMapAt(dm, ...BARE)
      await expect(underDock(dm)).toBeHidden()

      // Each place gives way to the Area, and comes back once it is deselected: by Esc, by a click on bare Map, by its ✕.
      for (const [name, place] of [['On this Map', onThisMap(dm)], ['Library', libraryDrawer(dm)]] as const) {
        await panelButton(dm, name).click()
        await expect(place).toBeVisible()
        await clickMapAt(dm, ...CRYPT)
        await expect(selectedArea(dm)).toBeVisible()
        await expect(place).toBeHidden()
        expect(await pressed(dm)).toEqual([])
        await dm.keyboard.press('Escape')
        await expect(selectedArea(dm)).toHaveCount(0)
        await expect(place).toBeVisible()
        expect(await pressed(dm)).toEqual([name])

        // Its button brings it in front of a selected Area, which stays selected and shows again when it closes.
        await clickMapAt(dm, ...CRYPT)
        await expect(place).toBeHidden()
        await panelButton(dm, name).click()
        await expect(place).toBeVisible()
        await expect(selectedArea(dm)).toHaveCount(0)
        await panelButton(dm, name).click()
        await expect(place).toHaveCount(0)
        await expect(selectedArea(dm)).toBeVisible()
        await selectedArea(dm).getByRole('button', { name: 'Clear selection' }).click()
        await expect(underDock(dm)).toBeHidden()
      }
    }))

test('"On this Map" holds what the right panel showed: both lists, the selected Areas and their controls', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await openOnThisMap(dm)
    await expect(areasList(dm)).toContainText('Areas (0/2 revealed)')
    await areasList(dm).getByRole('button', { name: 'Reveal Crypt' }).click()
    await expect(areasList(dm)).toContainText('Areas (1/2 revealed)')
    await expect(effectMarkersList(dm)).toContainText('Haze · 10 ft')
    const [areas, markers] = [await box(areasList(dm)), await box(effectMarkersList(dm))]
    expect(markers.y).toBeGreaterThanOrEqual(bottom(areas))
    // Only as tall as the lists.
    expect((await box(onThisMap(dm))).height).toBeLessThan(260)
    await effectMarkersList(dm).getByText('Haze').click()
    await expect(aboveHotbar(dm).getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
    await expect(onThisMap(dm)).toBeVisible()
    await selectArea(dm, 'Hall')
    for (const name of ['Rename', 'Delete Area', 'Inside', 'Outside', 'Remove']) await expect(selectedArea(dm).getByRole('button', { name, exact: true })).toBeVisible()
    // Esc deselects, then closes the list.
    await dm.keyboard.press('Escape')
    await expect(onThisMap(dm)).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(underDock(dm)).toBeHidden()

    // Many Areas scroll inside it, clear of the Send box.
    for (let i = 0; i < 40; i++) await dispatch(dm, { type: 'addArea', name: `Room ${i}`, shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 50, y: 50 } }] })
    await openOnThisMap(dm)
    await expectUnderDock(dm, onThisMap(dm))
    expect(await onThisMap(dm).evaluate((e) => e.scrollHeight > e.clientHeight)).toBe(true)
    await shot(dm, 'many-areas')
  }))

test('one thing at a time under the Dock; the Fog Edge and Backdrop menu opens there too', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    const openFogEdge = async () => (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    const only = async (shown: Locator) => {
      await expect(shown).toBeVisible()
      for (const place of [onThisMap(dm), libraryDrawer(dm), notesDrawer(dm), fogEdgeMenu(dm)]) await expect(place).toHaveCount((await place.isVisible()) ? 1 : 0)
      const visible = await Promise.all([onThisMap(dm), libraryDrawer(dm), notesDrawer(dm), fogEdgeMenu(dm)].map((l) => l.isVisible()))
      expect(visible.filter(Boolean)).toHaveLength(1)
    }
    await openLibrary(dm)
    await only(libraryDrawer(dm))
    await openAreas(dm)
    await only(onThisMap(dm))
    await openFogEdge()
    await only(fogEdgeMenu(dm))
    await expectUnderDock(dm, fogEdgeMenu(dm))
    await shot(dm, 'fog-edge')
    await openNotes(dm)
    await only(notesDrawer(dm))
    await openFogEdge()
    await only(fogEdgeMenu(dm))
    await dm.keyboard.press('Escape')
    await expect(underDock(dm)).toBeHidden()
  }))

test('leaving a drawer with unsaved edits for something else under the Dock asks; a selected Area only covers it', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await openLibrary(dm)
    await libraryDrawer(dm).getByRole('button', { name: 'New Stat Block' }).click()
    const name = libraryDrawer(dm).getByRole('form', { name: 'New Stat Block' }).getByRole('textbox').first()
    await name.fill('Owlbear')

    // The Area hides the editor and gives it back as it was, so there is nothing to ask.
    await clickMapAt(dm, ...CRYPT)
    await expect(selectedArea(dm)).toBeVisible()
    await expect(question(dm)).toHaveCount(0)
    await panelButton(dm, 'Library').click()
    await expect(question(dm)).toHaveCount(0)
    await expect(name).toHaveValue('Owlbear')

    for (const leave of [
      () => panelButton(dm, 'On this Map').click(),
      () => panelButton(dm, 'Notes').click(),
      () => panelButton(dm, 'Library').click(),
      async () => (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click(),
    ]) {
      await leave()
      await expect(question(dm)).toContainText('The Library has edits you have not saved')
      await question(dm).getByRole('button', { name: 'Cancel' }).click()
      await expect(name).toHaveValue('Owlbear')
    }
    await panelButton(dm, 'On this Map').click()
    await question(dm).getByRole('button', { name: 'Leave' }).click()
    await expect(onThisMap(dm)).toBeVisible()
    await expect(libraryDrawer(dm)).toHaveCount(0)
  }))

test('the popped-out Notes float beside what is open under the Dock, and take its place when docked', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-dock-e2e-'))
  writeFileSync(join(folder, 'A.md'), '# Alpha\n')
  try {
    await withApp(async (app, dm) => {
      await openMap(app, dm, [1280, 800])
      await dispatch(dm, { type: 'setNotesFolder', path: folder })
      await openNotes(dm)
      await notesDrawer(dm).getByRole('button', { name: 'Pop out' }).click()
      await expect(notesDrawer(dm)).toHaveCSS('position', 'fixed')
      await expect(underDock(dm)).toBeHidden()
      expect(await pressed(dm)).toEqual(['Notes'])
      const floats = await box(notesDrawer(dm))
      await openOnThisMap(dm)
      expect(await pressed(dm)).toEqual(['On this Map', 'Notes'])
      expect(await box(notesDrawer(dm))).toEqual(floats)
      await shot(dm, 'floating-notes')
      await notesDrawer(dm).getByRole('button', { name: 'Dock' }).click()
      await expect(onThisMap(dm)).toHaveCount(0)
      await expectUnderDock(dm, notesDrawer(dm))
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

for (const size of SIZES)
  test(`in Combat in a ${size.join('x')} window nothing meets the Dock or what is under it, and a tool's options stand clear of it`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      for (let i = 0; i < 6; i++) await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 625 + 50 * i, y: 175 } })
      await startCombat(dm)
      // Enough Maps to fill more than one row of tabs.
      for (const name of ['The Sunken Cathedral of Dol', 'Cellar', 'Rooftops of the Merchant Quarter', 'Forest road', 'Demo'])
        await dm.evaluate(([bytes, name]) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes as number[]), name: name as string }), [[...solidPng(1200, 800, [60, 90, 60])], name] as const)
      await expect(dm.locator('.map-tab')).toHaveCount(6)
      const fixed = [combatColumn(dm), tabs(dm), dock(dm), hotbar(dm), sendBox(dm)]
      const clear = async (what: string, locators: Locator[]) => {
        const [boxes, window] = [await Promise.all(locators.map(box)), await inner(dm)]
        boxes.forEach((b, i) => {
          expect(b.x >= 0 && b.y >= 0 && right(b) <= window.width && bottom(b) <= window.height, `${what}: ${i} in the window`).toBe(true)
          boxes.slice(i + 1).forEach((c, j) => expect(apart(b, c), `${what}: ${i} and ${i + 1 + j}`).toBe(true))
        })
      }
      await clear('nothing open', fixed)
      // The tools stay in one row, whatever opens.
      const oneRow = async () => expect(new Set(await hotbar(dm).getByRole('button').evaluateAll((all) => all.map((b) => b.getBoundingClientRect().top))).size).toBe(1)
      await oneRow()
      const bar = await box(hotbar(dm))
      for (const [name, place] of [['On this Map', onThisMap(dm)], ['Library', libraryDrawer(dm)], ['Notes', notesDrawer(dm)]] as const) {
        await panelButton(dm, name).click()
        await expectUnderDock(dm, place, [combatColumn(dm)])
        await clear(name, [...fixed, place])
        expect(await box(hotbar(dm)), 'the tools stay where they are').toEqual(bar)
        // At 1280 the Notes leave less than the options need.
        if (name !== 'Notes' || size[0] > 1280) {
          await pickTool(dm, 'Fog')
          await expect(toolOptions(dm, 'Fog')).toBeVisible()
          await clear(`${name} with options`, [...fixed, place, aboveHotbar(dm)])
          expect((await box(aboveHotbar(dm))).width).toBeGreaterThanOrEqual(280)
          expect(bar.y - bottom(await box(aboveHotbar(dm)))).toBe(8)
        }
        await shot(dm, `combat-${name.replaceAll(' ', '-').toLowerCase()}-${size[0]}`)
        await dm.keyboard.press('s')
        await panelButton(dm, name).click()
        await expect(place).toHaveCount(0)
      }
    }))
