import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mapFit, openNarrowCombatTracker, showTableViewWindow, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** A 700 x 700 Map revealed on its left half (x below 350), with Goblin 1 at (175, 175), Sent to the Table View window. */
async function arena(app: ElectronApplication, dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  // Fitted beside a narrow Combat Tracker, as the other Token tests are, so `mapFit` finds the Map where it is drawn.
  await openNarrowCombatTracker(dm)
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    const area = await api.dispatch({ type: 'addArea', name: 'Left', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 350, y: 700 } }] })
    if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 175, y: 175 } })
  }, png)
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(1)
  const { onPage } = await mapFit(dm)
  const rail = dm.getByRole('navigation', { name: 'Tools' })
  return {
    player,
    onPage,
    tool: (name: string) => rail.getByRole('button', { name, exact: true }),
    dmPings: () => dm.evaluate(() => window.__dmPingsDrawn ?? []),
    playerPings: () => player.evaluate(() => window.__playerPingsDrawn ?? []),
  }
}

/** Ctrl+click (Cmd+click on macOS) at a page point. */
async function ctrlClick(dm: Page, x: number, y: number) {
  await dm.keyboard.down('ControlOrMeta')
  await dm.mouse.click(x, y)
  await dm.keyboard.up('ControlOrMeta')
}

test('Ping: Ctrl+click Goblin 1 in the Polygon tool shows the Ping on both screens and leaves the tool as it was', () =>
  withApp(async (app, dm) => {
    const { player, onPage, tool, dmPings, playerPings } = await arena(app, dm)
    await tool('Polygon').click()
    const goblin1 = player.evaluate(() => window.__playerModel!.tokens[0].id)

    const at = onPage(175, 175)
    await ctrlClick(dm, at.x, at.y)

    await expect.poll(dmPings).toEqual([{ id: expect.any(String), hidden: false }])
    await expect.poll(playerPings).toHaveLength(1)
    expect(await player.evaluate(() => window.__playerModel!.pings.map((p) => p.target))).toEqual([{ tokenId: await goblin1 }])
    await expect(tool('Polygon')).toHaveAttribute('aria-pressed', 'true')
    // It runs out after 2.5 s.
    await expect.poll(dmPings, { timeout: 5000 }).toEqual([])
    await expect.poll(playerPings, { timeout: 5000 }).toEqual([])
  }))

test('Ping: a Fogged point is the grey Ping only the DM sees', () =>
  withApp(async (app, dm) => {
    const { onPage, dmPings, playerPings } = await arena(app, dm)

    const fogged = onPage(525, 525)
    await ctrlClick(dm, fogged.x, fogged.y)
    await expect.poll(dmPings).toEqual([{ id: expect.any(String), hidden: true }])

    // A revealed point next: players get that one only.
    const revealed = onPage(175, 525)
    await ctrlClick(dm, revealed.x, revealed.y)
    await expect.poll(async () => (await dmPings()).map((p) => p.hidden)).toEqual([true, false])
    await expect.poll(playerPings).toHaveLength(1)
    expect(await playerPings()).toEqual([(await dmPings())[1].id])
  }))

test('Ping: K picks the Ping tool, and each click pings', () =>
  withApp(async (app, dm) => {
    const { onPage, tool, dmPings, playerPings } = await arena(app, dm)
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('k')
    await expect(tool('Ping')).toHaveAttribute('aria-pressed', 'true')

    const a = onPage(105, 455)
    const b = onPage(245, 455)
    await dm.mouse.click(a.x, a.y)
    await dm.mouse.click(b.x, b.y)
    await expect.poll(async () => (await dmPings()).length).toBe(2)
    await expect.poll(playerPings).toHaveLength(2)
    await expect(tool('Ping')).toHaveAttribute('aria-pressed', 'true')

    await dm.keyboard.press('Escape')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
  }))
