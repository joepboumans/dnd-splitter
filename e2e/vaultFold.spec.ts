import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { bottom, box, inside, onTopAt, right, themeColour, windowBox, apart, type Box } from './boxes'
import { combatColumn, dock, hotbar, openRow, openVault, panelButton, selectedDetails, sendBox, vaultFold, vaultRow, vaultSection, vaultWindow } from './dmPanels'
import { fight, setTable } from './dragonFight'
import { browserWindowShowing, mapFollowed, mapPoint, resizeDm, withApp } from './electronApp'
import { dispatch } from './pixels'

// The Vault folds to its title bar (#400): by itself where the DM View is small, and by its button at any size.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/vault-fold-${name}.png` })))

const windows = (dm: Page) => dm.getByRole('dialog', { name: /^Item window / })
const win = (dm: Page, name: string) => dm.getByRole('dialog', { name: `Item window ${name}`, exact: true })
/** The mouse where nothing lights up under it. */
const mouseAway = (dm: Page) => dm.mouse.move(5, 5)

async function drag(dm: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await dm.mouse.move(from.x, from.y)
  await dm.mouse.down()
  await dm.mouse.move(from.x + dx, from.y + dy, { steps: 6 })
  await dm.mouse.up()
}

/** How much of the DM View shows the Map with nothing over it, in percent, on a grid of points. */
const mapFree = (dm: Page) =>
  dm.evaluate(() => {
    let [free, all] = [0, 0]
    for (let y = 4; y < innerHeight; y += 8)
      for (let x = 4; x < innerWidth; x += 8) {
        all++
        if (document.elementFromPoint(x, y)?.closest('.map-host')) free++
      }
    return Math.round((1000 * free) / all) / 10
  })

/** Only its title bar is left: as high as that, its two buttons whole in it, and nothing else to click or tab to. */
async function expectFolded(dm: Page, before: Box) {
  const vault = vaultWindow(dm)
  await expect(vaultFold(dm), 'folded').toHaveAttribute('aria-expanded', 'false')
  await expect(vaultSection(dm, 'Stat Blocks')).toBeHidden()
  await expect(vault.getByRole('listitem')).toHaveCount(0)
  const bar = await box(vault)
  expect({ x: bar.x, y: bar.y, width: bar.width }).toEqual({ x: before.x, y: before.y, width: before.width })
  expect(bar.height).toBeGreaterThanOrEqual(30)
  expect(bar.height).toBeLessThanOrEqual(44)
  for (const part of [vault.getByText('Vault', { exact: true }), vaultFold(dm), vault.getByRole('button', { name: 'Close Vault' })]) expect(inside(await box(part), bar), 'whole in the bar').toBe(true)
  await expect(vault).toHaveCSS('border-top-left-radius', '12px')
  await expect(vault).toHaveCSS('resize', 'none')
  expect(await vault.evaluate((el) => el.scrollHeight - el.clientHeight), 'nothing cut off').toBe(0)
  return bar
}

/** A table without Combat, in a window `size` large, frame included. */
const table = (app: ElectronApplication, dm: Page, size: readonly [number, number]) => setTable(app, dm, size, [], [])

/** Makes the page itself, without the frame, `width` px wide. */
async function pageWidth(app: ElectronApplication, dm: Page, width: number) {
  await (await browserWindowShowing(app, 'dm.html')).evaluate((w, width) => (w!.unmaximize(), w!.setContentSize(width, 800)), width)
  await expect.poll(() => dm.evaluate(() => innerWidth)).toBe(width)
}

test('at 1280×800 in Combat a Stat Block opened from the Vault folds it to its bar and opens right under that, leaving about 45% of the Map free; unfolding does not move it (#400)', () =>
  withApp(async (app, dm) => {
    await fight(app, dm, 1280, 800)
    await openVault(dm, 'Stat Blocks')
    const full = await box(vaultWindow(dm))
    const wolf = await box(openRow(dm, 'Wolf'))
    await openRow(dm, 'Wolf').click()
    const item = win(dm, 'Wolf')
    await expect(item.getByRole('article', { name: 'Wolf Stat Block' })).toBeVisible()
    await mouseAway(dm)
    await shot(dm, 'opened-1280')
    const free = await mapFree(dm)
    console.log(`Map free at 1280x800 in Combat with a Stat Block from the Vault: ${free}%`)
    expect(free, 'percent of the Map free').toBeGreaterThanOrEqual(43)

    const bar = await expectFolded(dm, full)
    const at = await box(item)
    expect(at.y - bottom(bar), 'right under the bar').toBe(10)
    expect(right(at), 'its right edge under the bar’s').toBe(right(bar))
    expect(at.width).toBeGreaterThanOrEqual(280)
    expect(at.height).toBeGreaterThanOrEqual(300)
    expect(inside(at, await windowBox(dm))).toBe(true)
    for (const panel of [combatColumn(dm), hotbar(dm), dock(dm), sendBox(dm)]) for (const w of [at, bar]) expect(apart(w, await box(panel))).toBe(true)

    // Its button, in the theme's colours: a whole caret, and a box like that of the ✕ beside it.
    await expect(vaultWindow(dm).locator('.floating-bar')).toHaveCSS('background-color', await themeColour(dm, 'bg'))
    const caret = vaultFold(dm).locator('svg')
    expect((await box(caret)).width).toBeGreaterThanOrEqual(16)
    expect(inside(await box(caret), await box(vaultFold(dm)))).toBe(true)
    await expect(caret).toHaveCSS('color', await themeColour(dm, 'text'))
    const close = vaultWindow(dm).getByRole('button', { name: 'Close Vault' })
    for (const button of [vaultFold(dm), close]) {
      await expect(button).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
      await expect(button).toHaveCSS('border-top-color', await themeColour(dm, 'line'))
    }
    const [fold, x] = [await box(vaultFold(dm)), await box(close)]
    expect({ y: fold.y, width: fold.width, height: fold.height }).toEqual({ y: x.y, width: x.width, height: x.height })
    expect(right(fold)).toBeLessThanOrEqual(x.x)
    await vaultFold(dm).click()
    await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'true')
    expect(await box(vaultWindow(dm))).toEqual(full)
    expect(await box(item)).toEqual(at)
    expect(await box(openRow(dm, 'Wolf'))).toEqual(wolf)
    expect(await onTopAt(vaultWindow(dm), { x: wolf.x + 5, y: wolf.y + 5 }), 'over the item').toBe(true)
    await mouseAway(dm)
    await shot(dm, 'unfolded-1280')

    // The next item folds it again, and takes the place of the last one.
    await openRow(dm, 'Ogre').click()
    await expect(win(dm, 'Ogre')).toBeVisible()
    await expectFolded(dm, full)
    expect(await box(win(dm, 'Ogre'))).toEqual(at)

    // Esc closes the Reading window, then the folded Vault, and it comes back whole.
    await dm.keyboard.press('Escape')
    await expect(windows(dm)).toHaveCount(0)
    await expect(vaultWindow(dm)).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(vaultWindow(dm)).toHaveCount(0)
    await dm.keyboard.press('l')
    await expect(vaultSection(dm, 'Stat Blocks')).toBeVisible()
    expect(await box(vaultWindow(dm))).toEqual(full)
  }))

test('from 1600 px wide the Vault folds only by its button; just under that also when an item opens (#400)', () =>
  withApp(async (app, dm) => {
    await table(app, dm, [1280, 800])
    for (const [width, folds] of [[1600, false], [1599, true]] as const) {
      await pageWidth(app, dm, width)
      const vault = await openVault(dm, 'Stat Blocks')
      const full = await box(vault)
      await openRow(dm, 'Ogre').click()
      await expect(win(dm, 'Ogre')).toBeVisible()
      await expect(vaultFold(dm), `${width}`).toHaveAttribute('aria-expanded', String(!folds))
      if (!folds) {
        expect(await box(vault)).toEqual(full)
        await vaultFold(dm).click()
      }
      await mouseAway(dm)
      await expectFolded(dm, full)
      await win(dm, 'Ogre').getByRole('button', { name: 'Close', exact: true }).click()
      await vaultFold(dm).click()
      await expect(vaultSection(dm, 'Stat Blocks')).toBeVisible()
    }

    await resizeDm(app, dm, 1920, 1080)
    const full = await box(vaultWindow(dm))
    await openRow(dm, 'Ogre').click()
    await expect(win(dm, 'Ogre')).toBeVisible()
    expect(await box(vaultWindow(dm))).toEqual(full)
    const reading = await box(win(dm, 'Ogre'))
    expect(apart(reading, full)).toBe(true)
    // A double click there too, where the item's window opens over the row.
    await drag(dm, { x: full.x + 100, y: full.y + 15 }, reading.x - full.x, 0)
    const row = await box(openRow(dm, 'Orc'))
    await dm.mouse.dblclick(row.x + 40, row.y + 10)
    await expect(win(dm, 'Orc').getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')
    await expect(windows(dm)).toHaveCount(1)
    expect(await onTopAt(win(dm, 'Orc'), { x: row.x + 40, y: row.y + 10 })).toBe(true)
    await win(dm, 'Orc').getByRole('button', { name: 'Close', exact: true }).click()
    await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'true')
    const moved = await box(vaultWindow(dm))
    await vaultFold(dm).click()
    await expectFolded(dm, moved)
    await mouseAway(dm)
    await shot(dm, 'by-its-button-1920')
  }))

test('L, J and the Dock’s button unfold the Vault; folded it is dragged by its bar and keeps its size (#400)', () =>
  withApp(async (app, dm) => {
    await table(app, dm, [1280, 800])
    const vault = await openVault(dm, 'Stat Blocks')
    const full = await box(vault)
    // A long list is where the DM scrolled it to, once unfolded again.
    await vaultSection(dm, 'Spells').click()
    const list = vault.locator('.vault-rows')
    await expect(vaultRow(dm, 'Alarm')).toBeVisible()
    await list.evaluate((el) => el.scrollTo(0, 600))
    await vaultFold(dm).click()
    await expect(list).toBeHidden()
    await vaultFold(dm).click()
    expect(await list.evaluate((el) => el.scrollTop)).toBe(600)
    await vaultSection(dm, 'Stat Blocks').click()
    await expect(vaultRow(dm, 'Alarm')).toHaveCount(0)

    const unfolded = async (how: string) => {
      await expect(vaultFold(dm), how).toHaveAttribute('aria-expanded', 'true')
      await expect(vaultSection(dm, 'Stat Blocks'), how).toBeVisible()
      await expect(vaultSection(dm, 'Stat Blocks'), how).toHaveAttribute('aria-pressed', 'true')
    }
    const fold = async () => {
      await vaultFold(dm).click()
      return expectFolded(dm, full)
    }
    // The button keeps the focus, so Space unfolds it again.
    await fold()
    await dm.keyboard.press('Space')
    await unfolded('Space on the button')

    await fold()
    await dm.keyboard.press('l')
    await unfolded('L')
    expect(await box(vault)).toEqual(full)
    await dm.keyboard.press('l')
    await expect(vault).toHaveCount(0)
    await dm.keyboard.press('l')

    await fold()
    await expect(panelButton(dm, 'Vault')).toHaveAttribute('aria-pressed', 'true')
    await panelButton(dm, 'Vault').click()
    await unfolded('the Dock')

    // J unfolds it at the Notes, also when those showed before it was folded (#399).
    for (const from of ['Stat Blocks', 'Notes'] as const) {
      await fold()
      await dm.keyboard.press('j')
      await expect(vaultFold(dm), from).toHaveAttribute('aria-expanded', 'true')
      await expect(vaultSection(dm, 'Notes'), from).toHaveAttribute('aria-pressed', 'true')
      expect(await box(vault), from).toEqual(full)
    }
    await vaultSection(dm, 'Stat Blocks').click()

    // The bar goes further down than the whole Vault can, but stays above the Hotbar and the Send box, its buttons in reach.
    const bar = await fold()
    await drag(dm, { x: bar.x + 100, y: bar.y + 15 }, -400, 100)
    expect(await box(vault)).toEqual({ ...bar, x: bar.x - 400, y: bar.y + 100 })
    await vaultFold(dm).click()
    expect(await box(vault)).toEqual({ ...full, x: full.x - 400, y: Math.min(full.y + 100, (await windowBox(dm)).height - full.height) })
    await vaultFold(dm).click()
    await drag(dm, { x: bar.x - 300, y: bar.y + 115 }, 0, 900)
    const low = await box(vault)
    expect(low.y).toBeGreaterThan((await windowBox(dm)).height - full.height)
    for (const panel of [hotbar(dm), sendBox(dm)]) expect(bottom(low)).toBeLessThan((await box(panel)).y)
    const x = await box(vaultFold(dm))
    expect(await onTopAt(vaultFold(dm), { x: x.x + x.width / 2, y: x.y + x.height / 2 })).toBe(true)
    await dm.keyboard.press('l')
    expect(inside(await box(vault), await windowBox(dm))).toBe(true)
    expect((await box(vault)).height).toBe(full.height)
  }))

const kept = (host: Locator) => host.getByRole('button', { name: 'Keep open' })

/**
 * Moves the Vault left and makes it wider than an item's window, which opens under the right end of its bar: once it has folded,
 * the left end of its rows has the Map under it, there with a Token as big as can be. Returns that place on the row `name`.
 */
async function overAToken(dm: Page, name = 'Orc') {
  const at = await box(vaultWindow(dm))
  await drag(dm, { x: at.x + 100, y: at.y + 15 }, -800, 0)
  await drag(dm, { x: right(at) - 804, y: bottom(at) - 4 }, 300, 0)
  expect((await box(vaultWindow(dm))).width).toBeGreaterThan(600)
  const row = await box(openRow(dm, name))
  const statBlock = { id: 'g', name: 'Guard', size: 'gargantuan' as const, ac: 10, hp: 5, speed: '30 ft.' }
  const [o, one] = [await mapPoint(dm, 0, 0), await mapPoint(dm, 1, 1)]
  const spot = { x: row.x + 40, y: row.y + 10 }
  await dispatch(dm, { type: 'addToken', statBlock, at: { x: (spot.x - o.x) / (one.x - o.x), y: (spot.y - o.y) / (one.y - o.y) } })
  await mapFollowed(dm)
  return spot
}

/** A press and release where the mouse is, the `clickCount`th by the system's count. */
async function press(dm: Page, clickCount: number) {
  await dm.mouse.down({ clickCount })
  await dm.mouse.up({ clickCount })
}

test('a double click on a row keeps the item open though the Vault folds at the first click, and touches nothing under it; two kept windows stay clear of each other (#400)', () =>
  withApp(async (app, dm) => {
    await table(app, dm, [1280, 800])
    const vault = await openVault(dm, 'Stat Blocks')
    const spot = await overAToken(dm)
    await dm.mouse.dblclick(spot.x, spot.y)
    await expect(kept(win(dm, 'Orc'))).toHaveAttribute('aria-pressed', 'true')
    expect(await onTopAt(dm.locator('.map-host'), spot), 'the Map is there now').toBe(true)
    await expect(windows(dm)).toHaveCount(1)
    await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'false')
    await expect(selectedDetails(dm)).toHaveCount(0)

    // Clicks work again at once, also in the same place without the mouse moving first.
    await vaultFold(dm).click()
    await openRow(dm, 'Wolf').click({ modifiers: ['Control'] })
    await expect(kept(win(dm, 'Wolf'))).toHaveAttribute('aria-pressed', 'true')
    await expect(windows(dm)).toHaveCount(2)
    await mouseAway(dm)
    await shot(dm, 'two-kept-1280')
    const [orc, wolf, bar] = [await box(win(dm, 'Orc')), await box(win(dm, 'Wolf')), await box(vault)]
    expect(apart(orc, wolf)).toBe(true)
    for (const w of [orc, wolf]) expect(apart(w, bar)).toBe(true)
  }))

test('Ctrl+double click on a row that folds the Vault keeps the item open and pings nothing on the Map under it (#400)', () =>
  withApp(async (app, dm) => {
    await table(app, dm, [1280, 800])
    await openVault(dm, 'Stat Blocks')
    const spot = await overAToken(dm)
    await dm.evaluate(() => {
      const seen = window as unknown as { pinged: number }
      seen.pinged = 0
      window.dndSplitter.onDmModel((m) => (seen.pinged = Math.max(seen.pinged, m.pings.length)))
    })
    const pinged = () => dm.evaluate(() => (window as unknown as { pinged: number }).pinged)
    await dm.keyboard.down('Control')
    await dm.mouse.dblclick(spot.x, spot.y)
    await expect(kept(win(dm, 'Orc'))).toHaveAttribute('aria-pressed', 'true')
    await expect(windows(dm)).toHaveCount(1)
    // The Map still pings once the mouse has moved, so a Ping of the double click would have come before this one.
    expect(await pinged()).toBe(0)
    await dm.mouse.click(spot.x + 20, spot.y)
    await dm.keyboard.up('Control')
    await expect.poll(pinged).toBe(1)
  }))

test('fast clicks after a double click on a row do not reach the Map either; one the system counts as a new click does (#400)', () =>
  withApp(async (app, dm) => {
    await table(app, dm, [1280, 800])
    await openVault(dm, 'Stat Blocks')
    const spot = await overAToken(dm)
    await dm.mouse.move(spot.x, spot.y)
    for (const count of [1, 2, 3, 4]) await press(dm, count)
    await expect(kept(win(dm, 'Orc'))).toHaveAttribute('aria-pressed', 'true')
    await expect(windows(dm)).toHaveCount(1)
    await expect(selectedDetails(dm)).toHaveCount(0)
    await press(dm, 1)
    await expect(selectedDetails(dm)).toBeVisible()
    await expect(selectedDetails(dm)).toContainText('Guard')
  }))

test('the system says what a double click is: a slow one it counts keeps the item open, folded or not (#400)', () =>
  withApp(async (app, dm) => {
    await table(app, dm, [1280, 800])
    await openVault(dm, 'Stat Blocks')
    const spot = await overAToken(dm)
    const slow = async () => {
      await press(dm, 1)
      await expect(win(dm, 'Orc')).toBeVisible()
      // Slower than the Map's own double click, which the DM's system may well allow.
      await dm.waitForTimeout(700)
      await press(dm, 2)
      await expect(kept(win(dm, 'Orc'))).toHaveAttribute('aria-pressed', 'true')
    }
    await dm.mouse.move(spot.x, spot.y)
    await slow()
    await expect(selectedDetails(dm)).toHaveCount(0)
    await win(dm, 'Orc').getByRole('button', { name: 'Close', exact: true }).click()

    await resizeDm(app, dm, 1700, 900)
    await openVault(dm)
    const row = await box(openRow(dm, 'Orc'))
    await dm.mouse.move(row.x + 40, row.y + 10)
    await slow()
    await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'true')
  }))

test('on a touch screen a second tap elsewhere is a tap there, and one at the same place keeps the item open (#400)', () =>
  withApp(async (app, dm) => {
    await table(app, dm, [1280, 800])
    await openVault(dm, 'Stat Blocks')
    const spot = await overAToken(dm)
    const cdp = await dm.context().newCDPSession(dm)
    const tap = async (at: { x: number; y: number }) => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await tap(spot)
    await tap({ x: spot.x, y: spot.y + 40 })
    await expect(selectedDetails(dm)).toContainText('Guard')
    await expect(kept(win(dm, 'Orc'))).toHaveAttribute('aria-pressed', 'false')

    await dm.keyboard.press('Escape')
    await expect(selectedDetails(dm)).toHaveCount(0)
    await openVault(dm)
    const wolf = await box(openRow(dm, 'Wolf'))
    await tap({ x: wolf.x + 40, y: wolf.y + 10 })
    await tap({ x: wolf.x + 40, y: wolf.y + 10 })
    await expect(kept(win(dm, 'Wolf'))).toHaveAttribute('aria-pressed', 'true')
    await expect(selectedDetails(dm)).toHaveCount(0)
  }))
