import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { browserWindowShowing, mapFit, showPlayerScreen, startCombat, unsent, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('during Combat the DM moves a Token to the other Map from its menu, and its tracker row opens that Map (ADR-0029)', () =>
  withApp(async (app, dm) => {
    const dmWindow = await browserWindowShowing(app, 'dm.html')
    await expect.poll(() => dmWindow.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.waitForTimeout(300)
    // The DM Screen's latest model, for which Tokens the open Map holds.
    await dm.evaluate(() => {
      const w = window as unknown as { __tokenNames?: string[] }
      window.dndSplitter.onDmModel((m) => (w.__tokenNames = m.tokens.map((t) => t.name)))
    })
    const tavern = [...solidPng(700, 700, [60, 90, 60])]
    const cave = [...solidPng(420, 280, [90, 60, 60])]
    await dm.evaluate(
      async ({ tavern, cave }) => {
        const api = window.dndSplitter
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(tavern), name: 'Tavern' })
        await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
        await api.dispatch({ type: 'addMap', bytes: new Uint8Array(cave), name: 'Cave' })
      },
      { tavern, cave },
    )
    const tabs = dm.getByRole('tablist', { name: 'Maps' })
    const tab = (name: string) => tabs.getByRole('tab', { name, exact: true })
    await expect(tabs.getByRole('tab')).toHaveText(['Tavern', 'Cave'])
    await tab('Tavern').click()
    await expect(tab('Tavern')).toHaveAttribute('aria-selected', 'true')
    await dm.waitForTimeout(300)
    const { onPage } = await mapFit(dm)
    await dm.evaluate(async () => {
      const goblin = { id: 'goblin', name: 'Goblin', size: 'large', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await window.dndSplitter.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 350, y: 350 } })
    })
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await expect(tracker).toBeVisible()
    await startCombat(dm)
    const goblinRow = tracker.getByRole('list', { name: 'Turn order' }).getByRole('listitem', { name: 'Goblin 1', exact: true })
    await expect(goblinRow).toBeVisible()

    // A right-click on the Token opens its menu, which lists the other Map.
    const p = onPage(350, 350)
    await dm.mouse.click(p.x, p.y, { button: 'right' })
    const menu = dm.getByRole('menu', { name: 'Goblin 1 menu' })
    await expect(menu.getByRole('menuitem')).toHaveText(['Cave'])
    await menu.getByRole('menuitem', { name: 'Cave' }).click()
    await expect(menu).toHaveCount(0)

    // The Tavern stays open, without the Goblin; it keeps its place in the Combat.
    await expect(tab('Tavern')).toHaveAttribute('aria-selected', 'true')
    const tokenNames = () => dm.evaluate(() => (window as unknown as { __tokenNames?: string[] }).__tokenNames ?? null)
    await expect.poll(tokenNames).toEqual([])
    await expect(goblinRow).toBeVisible()

    // Its tracker row opens the Cave, where the Goblin now is.
    await goblinRow.locator('.row-name').click()
    await expect(tab('Cave')).toHaveAttribute('aria-selected', 'true')
    await expect.poll(tokenNames).toEqual(['Goblin 1'])

    // Its detail window moves it back with Move to Map….
    const detail = dm.getByRole('region', { name: 'Detail window' })
    await detail.getByRole('button', { name: 'Move to Map…' }).click()
    await detail.getByRole('menu', { name: 'Move to Map' }).getByRole('menuitem', { name: 'Tavern' }).click()
    await expect.poll(tokenNames).toEqual([])
    await expect(tab('Cave')).toHaveAttribute('aria-selected', 'true')
  }))

test('the DM adds a second Map from its tab row, Sends it, and the Player Screen shows it (ADR-0029)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Tavern' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
    }, png)
    const tabs = dm.getByRole('tablist', { name: 'Maps' })
    const tab = (name: string) => tabs.getByRole('tab', { name, exact: true })
    await expect(tabs.getByRole('tab')).toHaveText(['Tavern'])
    await expect(tab('Tavern')).toHaveAttribute('aria-selected', 'true')

    // Players see the Tavern: its tab gets the eye.
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: 'Send', exact: true })
    await send.click()
    await expect(tab('Tavern')).toHaveAccessibleDescription('Shown to players')
    const shownMapId = () => player.evaluate(() => window.__playerModel?.map?.id ?? null)
    await expect.poll(shownMapId).not.toBeNull()
    const tavernId = await shownMapId()
    // A fight starts in the Tavern; Combat belongs to the Project, so it goes on when another Map opens.
    await startCombat(dm)

    // + adds a Map from an image file to this Project, and opens it; players keep the Tavern.
    const userData = await app.evaluate(({ app }) => app.getPath('userData'))
    const cavePath = join(userData, 'Cave.png')
    writeFileSync(cavePath, solidPng(420, 280, [90, 60, 60]))
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog
    }, [cavePath])
    await tabs.getByRole('button', { name: 'Add Map' }).click()
    await expect(tabs.getByRole('tab')).toHaveText(['Tavern', 'Cave'])
    await expect(tab('Cave')).toHaveAttribute('aria-selected', 'true')
    await expect(tab('Tavern')).toHaveAccessibleDescription('Shown to players')
    expect(await shownMapId()).toBe(tavernId)

    // The Send box warns that players switch; Send shows them the Cave.
    await expect(dm.getByRole('region', { name: 'Send box' })).toContainText('Cave was never Sent: players switch to it.')
    await send.click()
    await expect.poll(shownMapId).not.toBe(tavernId)
    await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width ?? null)).toBe(420)
    await expect(tab('Cave')).toHaveAccessibleDescription('Shown to players')
    await expect(unsent(dm)).toHaveText('Players see everything')

    // A double-click renames a Map.
    await tab('Cave').dblclick()
    await tabs.getByRole('textbox', { name: 'Map name' }).fill('Deep Cave')
    await tabs.getByRole('textbox', { name: 'Map name' }).press('Enter')
    await expect(tabs.getByRole('tab')).toHaveText(['Tavern', 'Deep Cave'])

    // Its menu moves it left.
    await tabs.getByRole('button', { name: 'Deep Cave menu' }).click()
    await tabs.getByRole('menuitem', { name: 'Move left' }).click()
    await expect(tabs.getByRole('tab')).toHaveText(['Deep Cave', 'Tavern'])

    // Choosing the Goblin's row in the Combat Tracker opens the Tavern, where its Token is.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    await tracker.getByRole('list', { name: 'Turn order' }).getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
    await expect(tab('Tavern')).toHaveAttribute('aria-selected', 'true')
    await expect(dm.getByRole('region', { name: 'Send box' })).toContainText('Unsent: players switch to Tavern.')

    // Delete asks first, counting what goes with the Map.
    await tabs.getByRole('button', { name: 'Tavern menu' }).click()
    await tabs.getByRole('menuitem', { name: 'Delete…' }).click()
    const ask = dm.getByRole('alertdialog')
    await expect(ask).toContainText('Delete Tavern and its 1 Token (1 in Combat)?')
    await ask.getByRole('button', { name: 'Delete' }).click()
    await expect(tabs.getByRole('tab')).toHaveText(['Deep Cave'])
  }))
