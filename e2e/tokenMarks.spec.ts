import { expect, test } from '@playwright/test'
import { mapFit, showPlayerScreen, windowFor, withApp } from './electronApp'
import { dmPixel } from './pixels'
import { solidPng } from './pngFixture'

test('Token marks: the DM sees the turn halo, players see Bloodied live until the DM hides it', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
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
    const marks = () => player.evaluate(() => window.__playerModel?.tokens[0]?.marks ?? null)

    // The Map was fitted to the canvas before Combat; the Tracker Bar then pushes the canvas down without a refit.
    const { onCanvas } = await mapFit(dm)
    const sidebar = dm.locator('.sidebar')
    await sidebar.getByRole('button', { name: 'Start combat' }).click()
    await expect.poll(marks).toEqual({ active: true, health: null })

    // On its turn the Token has a gold halo outside its HP ring (a Small Token is 70 Map pixels across).
    const canvas = await dm.locator('.map-host canvas').boundingBox()
    const onPage = (x: number, y: number) => ({ x: canvas!.x + onCanvas(x, y).x, y: canvas!.y + onCanvas(x, y).y })
    await expect.poll(async () => {
      const [r, g, b] = await dmPixel(dm, onPage(315 + 46, 315))
      return r > 200 && g > 150 && b < 120
    }).toBe(true)

    // Damage reaches players at once, without Send.
    await dm.getByRole('region', { name: 'Tracker Bar' }).getByRole('listitem', { name: 'Goblin 1' }).click()
    const goblin1 = sidebar.getByRole('region', { name: 'Combatant' })
    await goblin1.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('-4')
    await goblin1.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    await expect.poll(marks).toEqual({ active: true, health: 'Bloodied' })

    // Hiding its Health Description takes the mark off the Player Screen.
    await goblin1.getByRole('button', { name: 'Hide the Health Description of Goblin 1' }).click()
    await expect.poll(marks).toEqual({ active: true, health: null })
    if (process.env.TOKEN_MARKS_SCREENSHOT) {
      await goblin1.getByRole('button', { name: 'Show the Health Description of Goblin 1' }).click()
      await expect.poll(marks).toEqual({ active: true, health: 'Bloodied' })
      await dm.screenshot({ path: `${process.env.TOKEN_MARKS_SCREENSHOT}-dm.png` })
      await player.screenshot({ path: `${process.env.TOKEN_MARKS_SCREENSHOT}-player.png` })
    }
  }))
