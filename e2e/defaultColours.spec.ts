// Tokens and Effect Markers nobody coloured follow the Theme, and "Use the default colour" undoes a pick (#424).
import { copyFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { closeOnThisMap, openEffectMarkers, selectedDetails } from './dmPanels'
import { followSends, mapFollowed, openNarrowCombatTracker, pickTheme, resizeDm, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { hex, onScreen, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

// The spec's table (#364).
const DEFAULT = { token: '#f38ba8', marker: '#fab387' }
const DARK = { token: '#b33a3a', marker: '#ff7a1a' }
const PICKED = '#2040c0'
const GREEN = '#5b8c3a'
const FIRE = '#e8452c'

const rgb = (colour: string) => `rgb(${[1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16)).join(', ')})`

/** What a screen draws at Map points: on the band along a Token's edge, or on an Effect Marker's Origin dot. */
const drawn = async (page: Page, dm: Page, points: { x: number; y: number }[]) => (await pixelsAt(page, dm, await onScreen(page, points))).map(hex)

/** The button stands beside the colour field, or in a narrow panel right under it, inside the panel and in the Theme's looks. */
async function expectBeside(button: Locator, field: Locator, panel: Locator) {
  const [b, f, p] = await Promise.all([button, field, panel].map(async (l) => (await l.boundingBox())!))
  const gap = b.x < f.x + f.width ? b.y - (f.y + f.height) : b.x - (f.x + f.width)
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThan(20)
  if (b.x >= f.x + f.width) expect(Math.abs(b.y + b.height / 2 - (f.y + f.height / 2))).toBeLessThan(4)
  expect(b.x).toBeGreaterThan(p.x)
  expect(b.x + b.width).toBeLessThanOrEqual(p.x + p.width)
  // One line of text, none of it cut off.
  expect(b.height).toBeGreaterThan(15)
  expect(b.height).toBeLessThan(30)
  expect(await button.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
  const ofTheme = await button.evaluate((e) => {
    const probe = document.body.appendChild(document.createElement('button'))
    const { backgroundColor, color } = getComputedStyle(probe)
    probe.remove()
    const own = getComputedStyle(e)
    return own.backgroundColor === backgroundColor && own.color === color
  })
  expect(ofTheme, 'coloured as the other buttons are').toBe(true)
}

test('a Token and an Effect Marker follow the Theme until the DM picks a colour, and again after "Use the default colour", which can be undone (#424)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const ogre = { id: 'ogre', name: 'Ogre', size: 'medium', ac: 11, hp: 59, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: ogre, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addToken', statBlock: { ...ogre, id: 'goblin', name: 'Goblin', colour: '#5b8c3a' }, at: { x: 385, y: 105 } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 140, y: 350 }, sizeFt: 5, label: 'Haze' } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 420, y: 350 }, sizeFt: 5, damageType: 'fire', label: 'Blaze' } })
      await api.dispatch({ type: 'fitTableViewRectToMap' })
    }, [...solidPng(700, 700, [60, 90, 60])])
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const sentArrived = await followSends(app, player)
    const send = () => dm.getByRole('button', { name: /^Send/ }).click()
    await send()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(2)
    await sentArrived()
    await mapFollowed(dm)

    const at = { Ogre: { x: 105, y: 137 }, Goblin: { x: 385, y: 137 }, Haze: { x: 140, y: 350 }, Blaze: { x: 420, y: 350 } }
    type Name = keyof typeof at
    const shows = async (page: Page, name: Name, colour: string) => {
      await expect.poll(async () => (await drawn(page, dm, [at[name]]))[0], { message: `${name} on the ${page === dm ? 'DM View' : 'table'}` }).toBe(colour)
    }
    const chip = (name: string) => tracker.getByRole('listitem', { name: `${name} 1`, exact: true }).locator('.chip-face')
    const list = await openEffectMarkers(dm)
    const listed = (name: string) => list.getByRole('listitem').filter({ hasText: name })

    const detail = selectedDetails(dm)
    const box = dm.getByRole('region', { name: 'Selected Effect Marker' })
    const button = dm.getByRole('button', { name: 'Use the default colour' })

    // Tokens: the DM View and Combat Tracker change at once, the table on Send.
    for (const [name, inDefault, inDark] of [['Ogre', DEFAULT.token, DARK.token], ['Goblin', GREEN, GREEN]] as const) {
      await tracker.getByRole('listitem', { name: `${name} 1`, exact: true }).locator('.row-name').click()
      const field = detail.getByLabel('Colour', { exact: true })
      await expect(field).toHaveValue(inDefault)
      await expect(button).toHaveCount(0)
      await field.fill(PICKED)
      await expect(button).toBeVisible()
      await expectBeside(button, field, detail)
      if (shots && name === 'Ogre') await detail.screenshot({ path: `${shots}/default-colour-token.png` })
      await shows(dm, name, PICKED)
      await expect(chip(name)).toHaveCSS('background-color', rgb(PICKED))
      await shows(player, name, inDefault)
      await send()
      await shows(player, name, PICKED)

      await pickTheme(dm, 'Dark')
      for (const page of [dm, player]) await shows(page, name, PICKED)

      await button.click()
      await expect(button).toHaveCount(0)
      await expect(field).toHaveValue(inDark)
      await shows(dm, name, inDark)
      await expect(chip(name)).toHaveCSS('background-color', rgb(inDark))
      await shows(player, name, PICKED)
      await expect(unsent(dm)).not.toHaveText('Players see everything')
      await dm.keyboard.press('Control+z')
      await expect(button).toBeVisible()
      await shows(dm, name, PICKED)
      await dm.keyboard.press('Control+Shift+z')
      await send()
      await shows(player, name, inDark)
      await pickTheme(dm, 'Default')
      for (const page of [dm, player]) await shows(page, name, inDefault)
    }

    // Effect Markers: both screens at once, without Send.
    await expect(unsent(dm)).toHaveText('Players see everything')
    for (const [name, inDefault, inDark] of [['Haze', DEFAULT.marker, DARK.marker], ['Blaze', FIRE, FIRE]] as const) {
      await listed(name).click()
      const field = box.locator('input[type=color]')
      const everywhere = async (colour: string) => {
        for (const page of [dm, player]) await shows(page, name, colour)
        await expect(field).toHaveValue(colour)
        await expect(listed(name).locator('.swatch')).toHaveCSS('background-color', rgb(colour))
      }
      await everywhere(inDefault)
      await expect(button).toHaveCount(0)
      await field.fill(PICKED)
      await everywhere(PICKED)
      await expectBeside(button, field, box)
      if (shots && name === 'Haze') await box.screenshot({ path: `${shots}/default-colour-marker.png` })
      await pickTheme(dm, 'Dark')
      await everywhere(PICKED)
      await button.click()
      await expect(button).toHaveCount(0)
      await everywhere(inDark)
      await dm.keyboard.press('Control+z')
      await everywhere(PICKED)
      await expect(button).toBeVisible()
      await dm.keyboard.press('Control+Shift+z')
      await pickTheme(dm, 'Default')
      await everywhere(inDefault)
    }
    await expect(unsent(dm)).toHaveText('Players see everything')

    // In a smaller window the box still holds the button, and stays clear of the Send box: also where only a box without
    // the button has room to float beside that, and on a small laptop.
    await dm.keyboard.press('t')
    await expect(tracker).toBeHidden()
    await listed('Haze').click()
    await box.locator('input[type=color]').fill(PICKED)
    for (const [width, height] of [[1850, 900], [1800, 900], [1750, 900], [1700, 900], [1280, 800]] as const) {
      await resizeDm(app, dm, width, height)
      await mapFollowed(dm)
      await expectBeside(button, box.locator('input[type=color]'), box)
      const [around, sendBox] = [(await box.boundingBox())!, (await dm.getByRole('region', { name: 'Send box' }).boundingBox())!]
      expect(around.x).toBeGreaterThanOrEqual(0)
      const apart = around.x + around.width <= sendBox.x || around.y >= sendBox.y + sendBox.height || around.y + around.height <= sendBox.y
      expect(apart, `the box is clear of the Send box at ${width} px`).toBe(true)
    }
    if (shots) await dm.screenshot({ path: `${shots}/default-colour-marker-1280.png` })
  }))

test('the colour field, the Effect Markers list and the Stack picker show a marker in the colour the Map does, a repainted Marker Texture’s included (#424)', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 245, y: 350 }, sizeFt: 10, label: 'Haze' } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 455, y: 350 }, sizeFt: 10, damageType: 'fire', label: 'Blaze' } })
    }, [...solidPng(700, 700, [60, 90, 60])])
    await mapFollowed(dm)
    const list = await openEffectMarkers(dm)
    const listed = (name: string) => list.getByRole('listitem').filter({ hasText: name })
    const field = dm.getByRole('region', { name: 'Selected Effect Marker' }).locator('input[type=color]')
    const picker = dm.getByRole('listbox', { name: 'Stack picker' })

    const everywhere = async (blaze: string) => {
      for (const [name, x, colour] of [['Haze', 245, DEFAULT.marker], ['Blaze', 455, blaze]] as const) {
        await expect.poll(async () => (await drawn(dm, dm, [{ x, y: 350 }]))[0]).toBe(colour)
        await expect(listed(name).locator('.swatch')).toHaveCSS('background-color', rgb(colour))
        await listed(name).click()
        await expect(field).toHaveValue(colour)
        // The default, not a pick.
        await expect(dm.getByRole('button', { name: 'Use the default colour' })).toHaveCount(0)
        await dm.keyboard.press('Escape')
        await expect(field).toHaveCount(0)
        await mapFollowed(dm)
      }
      const [between] = await onScreen(dm, [{ x: 350, y: 320 }])
      await dm.mouse.click(between.x, between.y)
      for (const [name, colour] of [['Haze', DEFAULT.marker], ['Blaze', blaze]] as const) await expect(picker.getByRole('option', { name }).locator('.stack-icon')).toHaveCSS('fill', rgb(colour))
      await expect(picker).toHaveCSS('opacity', '1')
      if (shots) await dm.screenshot({ path: `${shots}/default-colour-everywhere-${blaze.slice(1)}.png` })
      await dm.keyboard.press('Escape')
      await expect(picker).toHaveCount(0)
    }
    await everywhere(FIRE)
    await dm.evaluate(() => window.dndSplitter.library({ type: 'setMarkerTexture', damageType: 'fire', texture: { builtIn: 'fire', colour: '#2f7dff' } }))
    await everywhere('#2f7dff')
  }))

test('a Project saved by v1.3.0 opens with its old default colours following the Theme and all others kept, on both screens (#424)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    // A copy: the open Project autosaves over it.
    const project = join(mkdtempSync(join(tmpdir(), 'dnd-splitter-colours-')), 'colours.dndsplit')
    copyFileSync('src/main/fixtures/v1.3.0/colours.dndsplit', project)
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [filePath] })) as typeof dialog.showOpenDialog
    }, project)
    await dm.evaluate(() => window.dndSplitter.openProject())
    // Its Goblin is not the Library's; that is for another day.
    const duplicates = dm.getByRole('dialog', { name: 'Resolve duplicates' })
    await expect(duplicates).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(duplicates).toHaveCount(0)
    await expect((await openEffectMarkers(dm)).getByRole('listitem')).toHaveCount(6)
    await closeOnThisMap(dm)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const sentArrived = await followSends(app, player)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(5)
    await sentArrived()
    await mapFollowed(dm)

    // On each Token's band, and each Effect Marker's Origin dot, in the order they were made.
    const points = [...[105, 245, 385, 525, 665].map((x) => ({ x, y: 137 })), ...[280, 455].flatMap((y) => [105, 315, 525].map((x) => ({ x, y })))]
    for (const [theme, colours] of [['Default', DEFAULT], ['Dark', DARK]] as const) {
      await pickTheme(dm, theme)
      const expected = [colours.token, PICKED, GREEN, '#b33a3a', '#c0a020', colours.marker, PICKED, FIRE, FIRE, '#e040d0', '#ff7a1a']
      for (const page of [dm, player]) await expect.poll(() => drawn(page, dm, points), { message: `${theme}, ${page === dm ? 'DM View' : 'table'}` }).toEqual(expected)
      if (shots) {
        await dm.screenshot({ path: `${shots}/default-colour-v1.3.0-${theme}-dm.png` })
        await player.screenshot({ path: `${shots}/default-colour-v1.3.0-${theme}-table.png` })
      }
    }
  }))
