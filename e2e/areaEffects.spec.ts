import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mapFit, openNarrowCombatTracker, showPlayerScreen, startCombat, windowFor, withApp } from './electronApp'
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

  await startCombat(dm)
  await tracker.getByRole('listitem', { name: 'Adult Red Dragon 1', exact: true }).locator('.row-name').click()
  await dm.getByRole('region', { name: 'Detail window' }).getByRole('button', { name: 'Place Fire Breath' }).click()

  // Straight above the dragon: the cone points up, and players watch it before it is dropped.
  const above = onPage(385, 100)
  await dm.mouse.move(above.x, above.y, { steps: 2 })
  const cone = { label: 'Fire Breath', kind: 'cone', sizeFt: 60, rotation: 270, colour: '#e8452c' }
  await expect.poll(playersSee).toEqual([cone])
  await dm.mouse.click(above.x, above.y)
  const box = dm.getByRole('region', { name: 'Selected Effect Marker' })
  await expect(box.getByRole('button', { name: 'Instantaneous', exact: true })).toBeVisible()
  return { box, player, playersSee, cone }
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
    const { box, player, playersSee, cone } = await placeFireBreath(app, dm)
    const duration = dm.getByRole('dialog', { name: 'Duration' })

    // Esc closes the Duration pop-up and leaves the marker selected.
    await box.getByRole('button', { name: 'Instantaneous' }).click()
    await expect(duration.getByRole('option', { name: 'Adult Red Dragon 1 (now)' })).toHaveCount(1)
    await dm.keyboard.press('Escape')
    await expect(duration).toHaveCount(0)
    await expect(box).toBeVisible()

    // A quick pick from the active Combatant: the start of its next turn.
    await box.getByRole('button', { name: 'Instantaneous' }).click()
    await duration.getByRole('button', { name: '1 Round' }).click()
    await expect(duration).toHaveCount(0)
    await expect(box.getByRole('button', { name: "Start of Adult Red Dragon 1's turn · Round 2" })).toBeVisible()

    await box.getByRole('button', { name: /Start of/ }).click()
    await duration.getByRole('combobox', { name: 'Start or end of the turn' }).selectOption('end')
    await duration.getByRole('combobox', { name: 'Whose turn' }).selectOption({ label: 'Adult Red Dragon 1 (now)' })
    await duration.getByRole('spinbutton', { name: 'Rounds' }).fill('1')
    await duration.getByRole('button', { name: 'Set duration' }).click()

    // The dragon's own turn: its next one is in Round 2.
    await expect(duration).toHaveCount(0)
    await expect(box.getByRole('button', { name: "End of Adult Red Dragon 1's turn · Round 2" })).toBeVisible()
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect.poll(() => player.evaluate(() => window.__playerModel?.combat?.round)).toBe(2)
    await expect.poll(playersSee).toEqual([cone])
  }))

test("the Turn box shows the active monster's actions in the Map's top-right corner, and its Place puts the area on the Map", () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await openNarrowCombatTracker(dm)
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
    // Measured before the Turn box opens: it floats over the Map, so the Map stays where it is on screen.
    const { onPage } = await mapFit(dm)
    const turnBox = dm.getByRole('region', { name: 'Turn box' })
    await expect(turnBox).toHaveCount(0)
    await startCombat(dm)

    // Nothing opens on the turn: the Turn box shows the dragon, its numbers and its actions, one line each.
    const who = turnBox.getByRole('region', { name: 'Whose turn' })
    await expect(who).toContainText('Adult Red Dragon 1')
    await expect(who).toContainText('AC 19')
    await expect(who).toContainText('256/256')
    await expect(dm.getByRole('region', { name: 'Detail window' })).toHaveCount(0)
    const actions = turnBox.getByRole('region', { name: 'Actions' })
    await expect(actions).toContainText('Fire Breath (Recharge 5–6) 63 (18d6) fire · DC 21 Dexterity')

    // It floats in the Map's top-right corner, 280 px wide, above the Send box, here a pill. The Map starts right under
    // the Map tabs.
    const box = (await turnBox.boundingBox())!
    const mapBox = (await dm.locator('.map-host').boundingBox())!
    const tabs = (await dm.locator('.map-tabs').boundingBox())!
    expect(mapBox.y).toBeCloseTo(tabs.y + tabs.height, 0)
    expect(box.width).toBeCloseTo(280, 0)
    expect(box.y).toBeGreaterThan(mapBox.y)
    expect(box.y).toBeLessThan(mapBox.y + 20)
    expect(mapBox.x + mapBox.width - (box.x + box.width)).toBeGreaterThan(0)
    expect(mapBox.x + mapBox.width - (box.x + box.width)).toBeLessThan(20)
    const sendBox = dm.getByRole('region', { name: 'Send box' })
    const pill = (await sendBox.boundingBox())!
    expect(box.y + box.height).toBeLessThanOrEqual(pill.y)

    // A click on the line shows its full text over the Map; a click on that closes it. The Turn box keeps its height.
    const popover = dm.getByRole('dialog', { name: 'Fire Breath (Recharge 5–6)' })
    await actions.getByRole('button', { name: /^Fire Breath/ }).click()
    await expect(popover).toContainText('The dragon exhales fire in a 60-foot cone.')
    expect((await turnBox.boundingBox())!.height).toBe(box.height)
    await popover.click()
    await expect(popover).toHaveCount(0)

    // Place in the Turn box places the cone from the dragon's Token, as the Stat Block's does.
    await actions.getByRole('button', { name: 'Place Fire Breath' }).click()
    const below = onPage(385, 650)
    await dm.mouse.move(below.x, below.y, { steps: 2 })
    await dm.mouse.click(below.x, below.y)
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
    await expect.poll(() => player.evaluate(() => (window.__playerModel?.effectMarkers ?? []).map((m) => ({ label: m.label, kind: m.kind, rotation: m.rotation })))).toEqual([
      { label: 'Fire Breath', kind: 'cone', rotation: 90 },
    ])

    // On a short Map its lines scroll inside it, and it reaches down to just above the pill.
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('dm.html'))!
      win.unmaximize()
      win.setFullScreen(false)
      win.setSize(1280, 280)
    })
    await expect.poll(() => dm.evaluate(() => window.outerHeight)).toBe(280)
    await expect.poll(() => turnBox.locator('.turn-lines').evaluate((lines) => lines.scrollHeight > lines.clientHeight)).toBe(true)
    const short = (await turnBox.boundingBox())!
    const shortPill = (await sendBox.boundingBox())!
    expect(short.y + short.height).toBeLessThanOrEqual(shortPill.y)
    expect(short.y + short.height).toBeGreaterThan(shortPill.y - 20)

    // A long Unsent line wraps and makes the Send box taller; the Turn box still stops above it.
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'addArea', name: 'Pit', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 70, y: 70 } }] })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 72, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
      await api.dispatch({ type: 'zoomPlayerViewport', zoom: 0.5 })
    })
    await expect(sendBox).toContainText('Calibration')
    expect((await sendBox.locator('.small').boundingBox())!.height).toBeGreaterThan(20)
    const full = (await sendBox.boundingBox())!
    const tall = (await turnBox.boundingBox())!
    expect(tall.y + tall.height).toBeLessThanOrEqual(full.y)
  }))
