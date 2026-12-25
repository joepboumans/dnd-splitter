import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { selectedDetails, openTableViewSettings } from './dmPanels'
import { showTableViewWindow, startCombat, windowFor, withApp, settled } from './electronApp'
import { solidPng } from './pngFixture'

/** A 700 x 700 Map revealed all over, with `count` Goblin Tokens on it; returns the Area's id. */
async function arenaWithGoblins(dm: Page, count: number): Promise<string> {
  const png = [...solidPng(700, 700, [60, 90, 60])]
  return dm.evaluate(
    async ({ bytes, count }) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      for (let i = 0; i < count; i++) await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 35 + 70 * (i % 10), y: 35 + 70 * Math.floor(i / 10) } })
      return area.ok ? area.result.createdId! : ''
    },
    { bytes: png, count },
  )
}

const box = async (l: Locator) => (await l.boundingBox())!

/** A built-in Condition Icon's path, read from the art the app ships (ADR-0032). */
const builtInPath = (condition: string) =>
  readFileSync(join(__dirname, '../src/renderer/src/assets/condition-icons', `${condition}.svg`), 'utf8').match(/<path[^>]* d="([^"]+)"/)![1]

test('a Strip card reads each Condition as "icon Name · N", with the bare Condition Icon and no timing (ADR-0032)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 1)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(1)
    // Goblin 1, the only Combatant.
    const goblin = await player.evaluate(() => window.__playerModel!.combat!.combatants[0].id)
    await dm.evaluate(async (combatantId) => {
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, condition: 'restrained', ends: { combatantId, at: 'end', rounds: 2 } })
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
    }, goblin)

    const lines = strip.getByRole('listitem').first().locator('.line')
    await expect(lines).toHaveText(['Restrained · 2', 'He Hexed'])
    // Restrained: its built-in icon, bare, in the card's text colour and at about the height of the text.
    const restrained = lines.nth(0).locator('.icon')
    await expect(restrained.locator('svg path')).toHaveAttribute('d', builtInPath('restrained'))
    const look = await restrained.evaluate((el) => {
      const icon = getComputedStyle(el)
      const line = getComputedStyle(el.parentElement!)
      return { colour: icon.color, lineColour: line.color, fill: el.querySelector('svg')!.getAttribute('fill'), height: el.getBoundingClientRect().height, font: parseFloat(line.fontSize), background: icon.backgroundColor, border: icon.borderTopWidth }
    })
    expect(look.fill).toBe('currentColor')
    expect(look.colour).toBe(look.lineColour)
    expect(look.height / look.font).toBeCloseTo(1.2, 1)
    expect(look.background).toBe('rgba(0, 0, 0, 0)')
    expect(look.border).toBe('0px')
    // Hexed, a Custom Condition with no image: its two letters, underlined, and its name neither in italics nor marked ✦.
    await expect(lines.nth(1).locator('.letters')).toHaveText('He')
    await expect(lines.nth(1).locator('.letters')).toHaveCSS('border-bottom-style', 'solid')
    await expect(lines.nth(1).getByText('Hexed', { exact: true })).toHaveCSS('font-style', 'normal')
    await expect(strip.getByText('✦')).toHaveCount(0)
  }))

test('the Turn Order Strip shows Combat live on the edge the DM picks, and stays there when the Table View rectangle turns', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 3)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()

    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip).toHaveCount(0)
    await startCombat(dm)
    // Live: no Send needed.
    await expect(strip.getByRole('listitem')).toHaveCount(3)
    await expect(player.getByText('Round 1')).toBeVisible()
    // Order only: never an initiative number on a card.
    await expect(strip.getByRole('listitem').first()).toHaveText(/^G\d+Healthy$/)
    // 5e conditions show as a line each, live; free-text tags stay with the DM.
    const firstId = await player.evaluate(() => window.__playerModel!.combat!.combatants[0].id)
    await dm.evaluate(async (combatantId) => {
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, condition: 'poisoned' })
      await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, tag: 'Hexed' })
    }, firstId)
    await expect(strip.getByRole('listitem').first().locator('.line')).toHaveText(['Poisoned'])
    await expect(strip.getByText('Hexed')).toHaveCount(0)
    // A Custom Condition (ADR-0025): players see its name, never its description.
    const blessed = await dm.evaluate(async (combatantId) => {
      const r = await window.dndSplitter.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Blessed', description: '+1d4' } })
      return r.ok ? r.result.createdId! : null
    }, firstId)
    await expect(strip.getByRole('listitem').first().getByText('Blessed', { exact: true })).toBeVisible()
    await expect(strip.getByText('+1d4')).toHaveCount(0)
    await dm.evaluate((conditionId) => window.dndSplitter.dispatch({ type: 'removeCondition', conditionId: conditionId! }), blessed)
    await expect(strip.getByText('Blessed')).toHaveCount(0)

    // Default: the left (short) edge of a landscape Table Display, reading upright for players on that side.
    const onLeft = await box(strip)
    const screen = await player.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    expect(onLeft.x).toBeLessThan(screen.width / 4)
    expect(onLeft.height).toBeGreaterThan(onLeft.width)

    // Rotating the Table View rectangle leaves it on the same edge.
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'rotateTableViewRect', rotation: 90 }))
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tableViewRect.rotation)).toBe(90)
    expect(await box(strip)).toEqual(onLeft)

    // The DM picks another edge in the Table View settings.
    const settings = await openTableViewSettings(dm)
    await settings.getByRole('group', { name: 'Turn Order Strip edge' }).getByRole('button', { name: 'Bottom' }).click()
    await expect.poll(async () => (await box(strip)).y).toBeGreaterThan(screen.height / 2)
    const onBottom = await box(strip)
    expect(onBottom.width).toBeGreaterThan(onBottom.height)
    await dm.keyboard.press('Escape')

    // Next turn, then Undo: the strip follows at once.
    const activeCard = strip.locator('[aria-current="step"]')
    const first = await activeCard.getAttribute('aria-label')
    // Mark the card elements, to see that the turn moves the same ones (so the active card slides) rather than new ones.
    await strip.getByRole('listitem').evaluateAll((els) => els.forEach((el) => ((el as HTMLElement).dataset.marked = el.getAttribute('aria-label')!)))
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('n')
    await expect(activeCard).not.toHaveAttribute('aria-label', first!)
    const marks = await strip.getByRole('listitem').evaluateAll((els) => els.map((el) => [(el as HTMLElement).dataset.marked, el.getAttribute('aria-label')]))
    expect(marks.every(([mark, label]) => mark === label)).toBe(true)
    // The newly active card slides out rather than jumping.
    expect(await activeCard.evaluate((el) => getComputedStyle(el).transitionProperty)).toContain('top')
    expect(await strip.getByRole('listitem', { name: first! }).getAttribute('aria-current')).toBeNull()
    await dm.keyboard.press('Control+z')
    await expect(activeCard).toHaveAttribute('aria-label', first!)
  }))

test('a Group has one card with a line per member, and a card once shown stays when its Token goes under Fog', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const areaId = await arenaWithGoblins(dm, 3)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(3)

    // Group the first two in the turn order: one card, a line per member, Token Label and Health Description.
    const combat = () => player.evaluate(() => window.__playerModel!.combat!)
    const ids = (await combat()).combatants.map((c) => c.id)
    await dm.evaluate((combatantIds) => window.dndSplitter.dispatch({ type: 'groupCombatants', combatantIds }), ids.slice(0, 2))
    await expect(strip.getByRole('listitem')).toHaveCount(2)
    const group = strip.getByRole('listitem', { name: 'Goblins' })
    const lines = group.locator('.member')
    await expect(lines).toHaveCount(2)
    await expect(lines.first()).toHaveText(/^G\d Healthy$/)

    // The member taking its turn has its line highlighted, and the Group's card slides out.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    while (!(await combat()).combatants.find((c) => c.active)?.groupId) await dm.keyboard.press('n')
    const active = (await combat()).combatants.find((c) => c.active)!
    await expect(group).toHaveAttribute('aria-current', 'step')
    await expect(group.locator('.member.active')).toHaveAttribute('data-combatant-id', active.id)

    // A Dead member stays, crossed out.
    const member = (await combat()).combatants.find((c) => c.id === ids[1])!
    const tokenId = await player.evaluate((label) => window.__playerModel!.tokens.find((t) => t.label === label)!.id, member.name)
    await dm.evaluate((tokenId) => window.dndSplitter.dispatch({ type: 'changeHp', tokenId, delta: -20 }), tokenId)
    await expect(group.locator('.member s')).toHaveText(`${member.name} Dead`)

    // Fog everything and Send: no Tokens on the Map, but the cards stay.
    await dm.evaluate((areaId) => window.dndSplitter.dispatch({ type: 'setRevealed', areaIds: [areaId], revealed: false }), areaId)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel!.tokens.length)).toBe(0)
    await expect(strip.getByRole('listitem')).toHaveCount(2)
  }))

test('with more Combatants than fit, the hand overlaps more, the active card slides out in full and the rest sit half off the screen', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 24)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)

    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    const cards = strip.getByRole('listitem')
    await expect(cards).toHaveCount(24)
    // Move the turn into the middle of the order.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    for (let i = 0; i < 8; i++) await dm.keyboard.press('n')
    await expect(cards.nth(8)).toHaveAttribute('aria-current', 'step')

    // The cards slide to their new places; measure them once they are there.
    await settled(player)
    if (process.env.STRIP_SCREENSHOT) await player.screenshot({ path: process.env.STRIP_SCREENSHOT })
    const screen = await player.evaluate(() => ({ width: innerWidth, height: innerHeight }))
    const boxes = await Promise.all((await cards.all()).map(box))
    // Windowed, the Table Display is centred in the window, so its left edge is the window's only when their shapes
    // match (a Windows title bar takes some of the height). What is past that edge is cut off.
    const edge = await player.evaluate(() => {
      const { widthPx, heightPx } = window.__playerModel!.display
      return (innerWidth - widthPx * Math.min(innerWidth / widthPx, innerHeight / heightPx)) / 2
    })
    await expect(player.locator('.turn-order-strip')).toHaveCSS('overflow', 'hidden')
    expect((await box(player.locator('.turn-order-strip'))).x).toBeCloseTo(edge, 0)
    // Every card is the same size. On the left edge a card's depth runs across the screen, its width along the edge.
    for (const b of boxes) {
      expect(b.width).toBeCloseTo(boxes[0].width, 0)
      expect(b.height).toBeCloseTo(boxes[0].height, 0)
    }
    const { width: depth, height: width } = boxes[0]
    // The active card shows in full; every other card sits half off the screen.
    boxes.forEach((b, i) => {
      if (i === 8) {
        expect(b.x).toBeGreaterThanOrEqual(edge - 1)
        expect(b.x + b.width).toBeCloseTo(edge + depth, 0)
      } else {
        expect(b.x).toBeCloseTo(edge - depth / 2, 0)
      }
    })
    // In turn order along the edge, overlapping by more than the usual 10% so the whole hand stays on the screen.
    for (let i = 1; i < boxes.length; i++) {
      const step = boxes[i].y - boxes[i - 1].y
      expect(step).toBeGreaterThan(0)
      expect(step).toBeLessThan(width * 0.9)
    }
    expect(boxes[0].y).toBeGreaterThanOrEqual(-1)
    expect(boxes[23].y + width).toBeLessThanOrEqual(screen.height + 1)
    // The active card is drawn on top of every other.
    const z = await cards.evaluateAll((els) => els.map((el) => Number(getComputedStyle(el).zIndex)))
    expect(Math.max(...z)).toBe(z[8])
    expect(z.filter((v) => v === z[8])).toHaveLength(1)
  }))

test('the DM sets "Strip size" to 2 and the Turn Order Strip grows on the Table View window, live', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 2)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(2)
    const card = strip.getByRole('listitem').last()
    const before = await box(card)
    const textBefore = await card.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))

    const settings = await openTableViewSettings(dm)
    const size = settings.getByRole('group', { name: 'Strip size' })
    await expect(size.getByRole('button', { name: '1×' })).toHaveAttribute('aria-pressed', 'true')
    await size.getByRole('button', { name: '2×' }).click()

    // On the left edge a card's width runs down the screen and its depth across it: both double, and so does its text.
    await expect.poll(async () => (await box(card)).height).toBeCloseTo(before.height * 2, 0)
    expect((await box(card)).width).toBeCloseTo(before.width * 2, 0)
    expect(await card.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeCloseTo(textBefore * 2, 1)
    await expect(size.getByRole('button', { name: '2×' })).toHaveAttribute('aria-pressed', 'true')
  }))

test('a Goblin marked Friendly gets a green band on the Table View window, and its card turns from green to yellow when hurt', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await arenaWithGoblins(dm, 2)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await startCombat(dm)
    const strip = player.getByRole('list', { name: 'Turn Order Strip' })
    await expect(strip.getByRole('listitem')).toHaveCount(2)
    const card = strip.getByRole('listitem', { name: 'G1' })
    const band = card.locator('.band')
    // An enemy: the red NPC band, on a card filled Healthy green.
    await expect(band).toHaveCSS('background-color', 'rgb(179, 38, 30)')
    await expect(card).toHaveCSS('background-color', 'rgb(63, 185, 80)')

    // Marked Friendly in its detail window: green band, live, without Send; its tracker row shows the green mark.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const row = tracker.getByRole('list', { name: 'Turn order' }).getByRole('listitem', { name: 'Goblin 1', exact: true })
    await expect(row.getByRole('img', { name: 'Friendly' })).toHaveCount(0)
    await row.locator('.row-name').click()
    const friendly = selectedDetails(dm).getByRole('button', { name: 'Friendly: Goblin 1' })
    await friendly.click()
    await expect(friendly).toHaveAttribute('aria-pressed', 'true')
    await expect(band).toHaveCSS('background-color', 'rgb(15, 122, 58)')
    await expect(card).toHaveCSS('border-top-color', 'rgb(15, 122, 58)')
    await expect(row.getByRole('img', { name: 'Friendly' })).toBeVisible()
    await expect(tracker.getByRole('button', { name: /^Friendly/ })).toHaveCount(0)

    // 1 damage of 7 HP: Hurt, so the card turns yellow, and flashes red as it gets worse.
    // Through the Combat Tracker's row: another panel can show a box of the same name.
    await tracker.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).fill('1')
    await tracker.getByRole('textbox', { name: 'Damage or heal Goblin 1' }).press('Enter')
    await expect(card).toHaveCSS('background-color', 'rgb(227, 195, 65)')
    await expect(card).toHaveText(/^G1Hurt$/)
    await expect(card).toHaveClass(/flash-worse/)
  }))
