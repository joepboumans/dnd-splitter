import { expect, test } from '@playwright/test'
import { mapFit, mapPoint, openNarrowCombatTracker, showPlayerScreen, unsent, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('a Token placed from the Library in a hidden Area reaches the Player Screen only after reveal and Send', () =>
  withApp(async (app, dm) => {
    // The Map is fitted to the view when it arrives, so let the view come up, with the Combat Tracker and Library open, first.
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await expect(library.getByRole('searchbox', { name: 'Search the Library' })).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Den', shapes: [{ kind: 'rectangle', from: { x: 140, y: 140 }, to: { x: 420, y: 420 } }] })
    }, png)

    // Pick the Goblin and click once inside the Den; Esc stops placing.
    await library.getByRole('searchbox', { name: 'Search the Library' }).fill('goblin')
    await library.getByRole('button', { name: 'Place Goblin', exact: true }).click()
    await expect(library.getByRole('button', { name: 'Place Goblin', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const { onCanvas } = await mapFit(dm)
    await dm.locator('.map-host canvas').click({ position: onCanvas(250, 260) })
    await dm.keyboard.press('Escape')

    // The Token is listed in the Combat Tracker; the right panel has no Tokens list.
    const sidebar = dm.locator('.sidebar')
    const tokens = tracker.getByRole('list', { name: 'Tokens and PCs' })
    await expect(tokens.getByRole('listitem', { name: 'Goblin 1', exact: true })).toBeVisible()
    await expect(sidebar.getByRole('region', { name: 'Tokens' })).toHaveCount(0)
    await dm.getByRole('button', { name: 'Library', exact: true }).click()

    // Sent while the Den is hidden: players see no Token.
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length ?? null)).toBe(0)

    // Revealing the Den is an Unsent Change; only the Send shows players the Goblin, as its Token Label only.
    await sidebar.getByRole('region', { name: 'Areas', exact: true }).getByRole('button', { name: 'Reveal Den' }).click()
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    expect(await player.evaluate(() => window.__playerModel?.tokens.length)).toBe(0)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect
      .poll(() => player.evaluate(() => window.__playerModel?.tokens ?? null))
      .toEqual([{ id: expect.any(String), label: 'G1', colour: '#5b8c3a', imageId: null, centre: { x: 245, y: 245 }, diameterPx: 70 }])

    if (process.env.TOKENS_SCREENSHOT) {
      await tokens.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
      await dm.screenshot({ path: `${process.env.TOKENS_SCREENSHOT}-dm.png` })
      await player.screenshot({ path: `${process.env.TOKENS_SCREENSHOT}-player.png` })
    }
  }))

test('a Token placed from a new Stat Block keeps its copy when the Stat Block is edited afterwards', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await expect(library.getByRole('searchbox', { name: 'Search the Library' })).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    }, png)

    // Create a Stat Block in the Library drawer.
    await library.getByRole('button', { name: 'New Stat Block' }).click()
    const editor = library.getByRole('form', { name: 'New Stat Block' })
    await editor.getByLabel('Name', { exact: true }).fill('Cave Troll')
    await editor.getByLabel('Size').selectOption('large')
    await editor.getByLabel('AC', { exact: true }).fill('15')
    await editor.getByLabel('HP', { exact: true }).fill('84')
    await editor.getByRole('button', { name: 'Save' }).click()
    await expect(library.getByLabel('Cave Troll Stat Block')).toBeVisible()

    // Place a Token from it.
    await library.getByRole('searchbox', { name: 'Search the Library' }).fill('troll')
    await library.getByRole('button', { name: 'Place Cave Troll', exact: true }).click()
    /** Where the DM sees the Map point now: placing or selecting a Token narrows the Map's column. */
    const clickMap = async (x: number, y: number) => {
      const at = await mapPoint(dm, x, y)
      await dm.mouse.click(at.x, at.y)
    }
    await clickMap(210, 210)
    await dm.keyboard.press('Escape')
    const tokens = tracker.getByRole('list', { name: 'Tokens and PCs' })
    const row = (name: string) => tokens.getByRole('listitem', { name, exact: true })
    await expect(row('Cave Troll 1')).toBeVisible()

    // Editing the Stat Block changes the next Token placed, not the one already on the Map.
    await library.getByRole('button', { name: 'Edit Cave Troll' }).click()
    const edit = library.getByRole('form', { name: 'Edit Cave Troll' })
    await edit.getByLabel('HP', { exact: true }).fill('100')
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(library.getByLabel('Cave Troll Stat Block')).toContainText('Hit Points100')
    await library.getByRole('button', { name: 'Place Cave Troll', exact: true }).click()
    await clickMap(490, 490)
    await dm.keyboard.press('Escape')
    await expect(row('Cave Troll 2')).toBeVisible()

    // A row, or the Token on the Map, opens the detail window with the Token's own copy of the Stat Block.
    const selected = dm.getByRole('region', { name: 'Detail window' })
    await row('Cave Troll 1').locator('.row-name').click()
    await expect(selected).toContainText('Hit Points84')
    await clickMap(490, 490)
    await expect(selected).toContainText('Cave Troll 2')
    await expect(selected).toContainText('Hit Points100')
  }))
