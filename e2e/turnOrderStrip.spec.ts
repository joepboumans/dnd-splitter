import { expect, test, type Locator, type Page } from '@playwright/test'
import { playerScreenSettings, showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** A 700 x 700 Map revealed all over, with `count` Goblin Tokens on it, Sent. */
async function arenaWithGoblins(dm: Page, count: number) {
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(
    async ({ bytes, count }) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      for (let i = 0; i < count; i++) await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 35 + 70 * (i % 10), y: 35 + 70 * Math.floor(i / 10) } })
    },
    { bytes: png, count },
  )
}

const box = async (l: Locator) => (await l.boundingBox())!

test('the Turn Order Strip shows Combat live on the edge the DM picks, and stays there when the Player Viewport turns', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 3)
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()

    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip).toHaveCount(0)
    await dm.locator('.sidebar').getByRole('button', { name: 'Start combat' }).click()
    // Live: no Send needed.
    await expect(strip.getByRole('listitem')).toHaveCount(3)
    await expect(player.getByText('Round 1')).toBeVisible()
    // Order only: never an initiative number on a card.
    await expect(strip.getByRole('listitem').first()).toHaveText(/^G\d+Healthy$/)
    // 5e conditions show as icons, live; free-text tags stay with the DM.
    const firstId = await player.evaluate(() => window.__playerModel!.combat!.combatants[0].id)
    await dm.evaluate(async (combatantId) => {
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, condition: 'poisoned' })
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, tag: 'Hexed' })
    }, firstId)
    await expect(strip.getByRole('listitem').first().getByRole('img', { name: 'Poisoned' })).toBeVisible()
    await expect(strip.getByText('Hexed')).toHaveCount(0)

    // Default: the left (short) edge of a landscape Player Display, reading upright for players on that side.
    const onLeft = await box(strip)
    const screen = await player.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    expect(onLeft.x).toBeLessThan(screen.width / 4)
    expect(onLeft.height).toBeGreaterThan(onLeft.width)

    // Rotating the Player Viewport leaves it on the same edge.
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'rotatePlayerViewport', rotation: 90 }))
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.viewport.rotation)).toBe(90)
    expect(await box(strip)).toEqual(onLeft)

    // The DM picks another edge in the Player Screen settings.
    const settings = await playerScreenSettings(dm)
    await settings.getByRole('group', { name: 'Turn Order Strip edge' }).getByRole('button', { name: 'Bottom' }).click()
    await expect.poll(async () => (await box(strip)).y).toBeGreaterThan(screen.height / 2)
    const onBottom = await box(strip)
    expect(onBottom.width).toBeGreaterThan(onBottom.height)
    await dm.keyboard.press('Escape')

    // Next turn, then Undo: the strip follows at once.
    const activeCard = strip.locator('[aria-current="step"]')
    const first = await activeCard.getAttribute('aria-label')
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect(activeCard).not.toHaveAttribute('aria-label', first!)
    await dm.keyboard.press('Control+z')
    await expect(activeCard).toHaveAttribute('aria-label', first!)
  }))

test('with more Combatants than fit, the active one, the one before and the next two are full-size and the rest stack', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 24)
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await dm.locator('.sidebar').getByRole('button', { name: 'Start combat' }).click()

    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    const cards = strip.getByRole('listitem')
    await expect(cards).toHaveCount(24)
    // Move the turn into the middle of the order.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    for (let i = 0; i < 8; i++) await dm.keyboard.press('n')
    await expect(cards.nth(8)).toHaveAttribute('aria-current', 'step')

    if (process.env.STRIP_SCREENSHOT) await player.screenshot({ path: process.env.STRIP_SCREENSHOT })
    const stripBox = await box(strip)
    const boxes = await Promise.all((await cards.all()).map(box))
    const full = await cards.evaluateAll((els) => els.flatMap((el, i) => (el.getAttribute('data-full') === 'true' ? [i] : [])))
    expect(full).toEqual([7, 8, 9, 10])
    // Every card stays on the strip.
    for (const b of boxes) {
      expect(b.y).toBeGreaterThanOrEqual(stripBox.y - 1)
      expect(b.y + b.height).toBeLessThanOrEqual(stripBox.y + stripBox.height + 1)
    }
    // Full-size cards sit one after another; stacked ones overlap their neighbours.
    for (const i of [7, 8, 9]) expect(boxes[i + 1].y).toBeCloseTo(boxes[i].y + boxes[i].height, 0)
    expect(boxes[1].y - boxes[0].y).toBeLessThan(boxes[0].height)
    expect(boxes[20].y - boxes[19].y).toBeLessThan(boxes[19].height)
    // The active card is about a quarter of the way along the strip.
    const quarter = (boxes[8].y - stripBox.y) / stripBox.height
    expect(quarter).toBeGreaterThan(0.15)
    expect(quarter).toBeLessThan(0.35)
    // The active card is drawn on top of every other.
    const z = await cards.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).zIndex)))
    expect(Math.max(...z)).toBe(z[8])
    expect(z.filter((v) => v === z[8])).toHaveLength(1)
  }))
