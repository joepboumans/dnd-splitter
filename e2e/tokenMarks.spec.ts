import { expect, test } from '@playwright/test'
import { mapFit, openNarrowCombatTracker, showTableViewWindow, startCombat, windowFor, withApp } from './electronApp'
import { dmPixel } from './pixels'
import { solidPng } from './pngFixture'

test('Token marks: the DM sees the turn halo, both screens show Wounds live, players lose them when the DM hides its health, and Wounds outlast Combat', () =>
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
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(1)
    const marks = () => player.evaluate(() => window.__playerModel?.tokens[0]?.marks ?? null)
    const wounds = (page: typeof dm) => page.evaluate(() => window.__tokenWounds ?? null)

    // The Map was fitted to the canvas beside the open Combat Tracker.
    const { onPage } = await mapFit(dm)
    await startCombat(dm)
    await expect.poll(marks).toEqual({ active: true, health: null })

    // On its turn the Token has a gold halo outside its HP ring (a Small Token is 70 Map pixels across).
    await expect.poll(async () => {
      const [r, g, b] = await dmPixel(dm, onPage(315 + 46, 315))
      return r > 200 && g > 150 && b < 120
    }).toBe(true)

    // Damage reaches players at once, without Send.
    await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
    const goblin1 = dm.getByRole('region', { name: 'Detail window' })
    await goblin1.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('-4')
    await goblin1.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    await expect.poll(marks).toEqual({ active: true, health: 'Bloodied' })
    // Both screens draw its Wounds and no Bloodied or Looking Rough badge: no other mark is drawn.
    // The two unnamed Graphics are the disc and its edge.
    const labels = (page: typeof dm) => page.evaluate(() => window.__tokenLayer!.inspect().labels.sort())
    await expect.poll(() => labels(dm)).toEqual(['Graphics', 'Graphics', 'hpRing', 'label', 'marks', 'turn', 'wounds'])
    await expect.poll(() => labels(player)).toEqual(['Graphics', 'Graphics', 'label', 'marks', 'turn', 'wounds'])
    const tokenId = await player.evaluate(() => window.__playerModel!.tokens[0].id)
    await expect.poll(() => wounds(player)).toEqual({ [tokenId]: 'Bloodied' })
    await expect.poll(() => wounds(dm)).toEqual({ [tokenId]: 'Bloodied' })

    // Zooming the DM's view out bakes the Wounds again at the smaller size on screen.
    const bakedAt = () => dm.evaluate(() => window.__tokenLayer!.inspect().wounds)
    const before = (await bakedAt())[tokenId]
    expect(before).toMatch(/^Bloodied\|\d+$/)
    await dm.mouse.move(onPage(350, 350).x, onPage(350, 350).y)
    await dm.mouse.wheel(0, 800)
    await expect.poll(async () => Number((await bakedAt())[tokenId]?.split('|')[1])).toBeLessThan(Number(before.split('|')[1]))

    // Hiding its Health Description takes the mark and the Wounds off the Table View window; the DM still sees them.
    await goblin1.getByRole('button', { name: 'Hide the Health Description of Goblin 1' }).click()
    await expect.poll(marks).toEqual({ active: true, health: null })
    await expect.poll(() => wounds(player)).toEqual({})
    expect(await wounds(dm)).toEqual({ [tokenId]: 'Bloodied' })
    if (process.env.TOKEN_MARKS_SCREENSHOT) {
      await goblin1.getByRole('button', { name: 'Show the Health Description of Goblin 1' }).click()
      await expect.poll(marks).toEqual({ active: true, health: 'Bloodied' })
      await dm.screenshot({ path: `${process.env.TOKEN_MARKS_SCREENSHOT}-dm.png` })
      await player.screenshot({ path: `${process.env.TOKEN_MARKS_SCREENSHOT}-player.png` })
    } else {
      await goblin1.getByRole('button', { name: 'Show the Health Description of Goblin 1' }).click()
      await expect.poll(marks).toEqual({ active: true, health: 'Bloodied' })
    }

    // End combat keeps the Wounds and the DM's HP ring, without the turn halo (#269).
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'endCombat' }))
    await expect.poll(marks).toEqual({ active: false, health: 'Bloodied' })
    await expect.poll(() => labels(dm)).toEqual(['Graphics', 'Graphics', 'hpRing', 'label', 'marks', 'wounds'])
    await expect.poll(() => labels(player)).toEqual(['Graphics', 'Graphics', 'label', 'marks', 'wounds'])

    // Outside Combat a kill reaches players on Send; the Health toggle is in the Token's detail window.
    await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).getByText('Goblin 1').click()
    await expect(goblin1.getByRole('button', { name: 'Hide the Health Description of Goblin 1' })).toHaveText(/Bloodied/)
    await goblin1.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('-4')
    await goblin1.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    await expect.poll(() => labels(dm)).toContain('dead')
    expect(await marks()).toEqual({ active: false, health: 'Bloodied' })
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(marks).toEqual({ active: false, health: 'Dead' })
  }))
