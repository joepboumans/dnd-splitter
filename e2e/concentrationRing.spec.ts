import { expect, test, type Page } from '@playwright/test'
import { openNarrowCombatTracker, showPlayerScreen, startCombat, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** The Concentration rings a screen draws, how often it has drawn its Tokens, and any marks labelled on them. */
const rings = (page: Page) => page.evaluate(() => window.__tokenLayer!.inspect())

test('Concentration ring: a Concentrating Combatant gets a turning ring with CONCENTRATION on both screens', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 315, y: 315 } })
    }, png)
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(1)
    await startCombat(dm)
    for (const page of [dm, player]) await expect.poll(async () => (await rings(page)).rings).toEqual([])

    // The DM marks Goblin 1 Concentrating.
    await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
    const panel = dm.getByRole('region', { name: 'Detail window' })
    await panel.getByRole('button', { name: 'Conditions of Goblin 1' }).click()
    await panel.getByRole('button', { name: 'Concentrate' }).click()

    for (const page of [dm, player]) {
      // One ring with the word along it, and no Concentrating badge besides.
      await expect.poll(async () => (await rings(page)).rings.map((r) => r.word)).toEqual(['CONCENTRATIONCONCENTRATION'])
      expect((await rings(page)).labels.filter((l) => l === 'concentrating')).toHaveLength(1)

      // It turns clockwise on its own clock, without the Token being drawn again.
      const before = await rings(page)
      await expect.poll(async () => (await rings(page)).rings[0].rotation, { timeout: 3000 }).toBeGreaterThan(before.rings[0].rotation + 0.05)
      expect((await rings(page)).draws).toBe(before.draws)
    }
  }))
