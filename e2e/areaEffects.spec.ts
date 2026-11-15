import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mapFit, openNarrowCombatTracker, showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'
import type { StatBlock } from '../src/core/library'

/** Test fixture: the sample Library has no Adult Red Dragon. */
const adultRedDragon: StatBlock = {
  id: 'adult-red-dragon',
  name: 'Adult Red Dragon',
  size: 'huge',
  ac: 19,
  hp: 256,
  speed: '40 ft., fly 80 ft.',
  abilities: { str: 27, dex: 10, con: 25, int: 16, wis: 13, cha: 21 },
  actions: [{ name: 'Fire Breath (Recharge 5–6)', text: 'The dragon exhales fire in a 60-foot cone. Each creature in that area must make a DC 21 Dexterity saving throw, taking 63 (18d6) fire damage on a failed save.' }],
}

/** Puts the dragon on a revealed Map, Sends it, starts Combat and places Fire Breath straight above it. */
async function placeFireBreath(app: ElectronApplication, dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  const tracker = await openNarrowCombatTracker(dm)
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(
    async ({ bytes, dragon }) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Lair' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: dragon, at: { x: 385, y: 455 } })
    },
    { bytes: png, dragon: adultRedDragon },
  )
  await showPlayerScreen(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(700)
  const playersSee = () => player.evaluate(() => (window.__playerModel?.effectMarkers ?? []).map((m) => ({ label: m.label, kind: m.kind, sizeFt: m.sizeFt, rotation: m.rotation, colour: m.colour })))
  const { onPage } = await mapFit(dm)

  const sidebar = dm.locator('.sidebar')
  await tracker.getByRole('button', { name: 'Start combat' }).click()
  await tracker.getByRole('listitem', { name: 'Adult Red Dragon 1', exact: true }).locator('.row-name').click()
  await dm.getByRole('region', { name: 'Detail window' }).getByRole('button', { name: 'Place Fire Breath' }).click()

  // Straight above the dragon: the cone points up, and players watch it before it is dropped.
  const above = onPage(385, 100)
  await dm.mouse.move(above.x, above.y, { steps: 2 })
  const cone = { label: 'Fire Breath', kind: 'cone', sizeFt: 60, rotation: 270, colour: '#e8452c' }
  await expect.poll(playersSee).toEqual([cone])
  await dm.mouse.click(above.x, above.y)
  await expect(sidebar.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
  await expect(sidebar.getByText('Instantaneous: cleared when the turn moves on.')).toBeVisible()
  return { sidebar, player, playersSee, cone }
}

test("a Stat Block's place button puts a live Fire Breath cone at the dragon, pointing at the mouse; N clears it", () =>
  withApp(async (app, dm) => {
    const { playersSee, cone } = await placeFireBreath(app, dm)
    await expect.poll(playersSee).toEqual([cone])

    // An instantaneous effect clears when the turn moves on.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect.poll(playersSee).toEqual([])
  }))

test("the DM gives a placed marker a duration like a Condition's: the end of a chosen Combatant's turn", () =>
  withApp(async (app, dm) => {
    const { sidebar, player, playersSee, cone } = await placeFireBreath(app, dm)
    const duration = sidebar.getByLabel('Duration', { exact: true })

    await duration.getByRole('combobox', { name: 'Start or end of the turn' }).selectOption('end')
    await duration.getByRole('combobox', { name: 'Whose turn' }).selectOption({ label: 'Adult Red Dragon 1' })
    await duration.getByRole('spinbutton', { name: 'Rounds' }).fill('1')
    await duration.getByRole('button', { name: 'Set duration' }).click()

    // The dragon's own turn: its next one is in Round 2.
    await expect(sidebar.getByText("Ends at the end of Adult Red Dragon 1's turn, Round 2.")).toBeVisible()
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect.poll(() => player.evaluate(() => window.__playerModel?.combat?.round)).toBe(2)
    await expect.poll(playersSee).toEqual([cone])
  }))
