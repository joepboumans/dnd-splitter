import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { bottom, box, right } from './boxes'
import { combatColumn, combatColumnResizer, combatTabs, detailsTab, openTurnSection, selectedDetails, selectedDetailsBox, turnBar, turnBox } from './dmPanels'
import { barePoint, mapFollowed, resizeDm, startCombat, withApp } from './electronApp'
import { dispatch, onScreen } from './pixels'
import { solidPng } from './pngFixture'

// One panel on the left holds the Combat Tracker and, under it, the Turn box or the Details of what is selected, with a tab each while
// there are both (#384, #391, ADR-0038).

const shots = process.env.E2E_SHOTS
const SIZES = [[1280, 800], [1910, 1070]] as const
const PANEL = 'rgb(24, 24, 37)'

const long = 'Melee Weapon Attack: +17 to hit, reach 15 ft., one target. Hit: 21 (2d10 + 10) piercing damage. '.repeat(3)
const features = (what: string, count: number) => Array.from({ length: count }, (_, i) => ({ name: `${what} ${i + 1}`, text: long }))
const dragon = {
  id: 'dragon', name: 'Dragon', size: 'gargantuan' as const, ac: 22, hp: 546, speed: '40 ft., climb 40 ft., fly 80 ft.',
  abilities: { str: 30, dex: 10, con: 29, int: 18, wis: 15, cha: 23 },
  traits: features('Trait', 4), actions: features('Action', 12), legendaryActions: features('Legend', 6), lairActions: features('Quake', 6),
}
const rat = { id: 'rat', name: 'Rat', size: 'tiny' as const, ac: 10, hp: 1, speed: '20 ft.' }

const tracker = (dm: Page) => dm.getByRole('complementary', { name: 'Combat Tracker' })
const tabs = (dm: Page) => dm.locator('.map-tabs')
const row = (dm: Page, name: string) => tracker(dm).getByRole('listitem', { name, exact: true })
const who = (dm: Page) => turnBox(dm).getByRole('region', { name: 'Whose turn' })
const scrolls = (l: Locator) => l.evaluate((e) => e.scrollHeight > e.clientHeight + 1)
const shot = async (dm: Page, name: string) => {
  if (shots) await dm.screenshot({ path: `${shots}/${name}.png` })
}

/** A Map with a Dragon and `rats` Rats on it, one Square of 50 px each. */
async function lair(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number], rats = 7) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Lair' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
  }, [...solidPng(1200, 800, [60, 90, 60])])
  await expect(tabs(dm)).toContainText('Lair')
  await mapFollowed(dm)
  await dispatch(dm, { type: 'addToken', statBlock: dragon, at: { x: 600, y: 200 } })
  for (let i = 0; i < rats; i++) await dispatch(dm, { type: 'addToken', statBlock: rat, at: { x: 425 + 50 * i, y: 625 } })
  await expect(tracker(dm)).toBeVisible()
}

async function turnTo(dm: Page, name: string) {
  for (let i = 0; i < 20 && !(await who(dm).textContent())!.includes(name); i++) {
    const before = (await who(dm).textContent())!
    await dm.getByRole('button', { name: 'Next turn' }).click()
    await expect(who(dm)).not.toHaveText(before)
  }
  await expect(who(dm)).toContainText(name)
}

/** The tracker with its turn buttons, the tabs while something is selected, then `lower`, fill one panel inside the window, and the Map tabs start right of it. */
async function expectColumn(dm: Page, lower: Locator) {
  const [column, top, foot, under, strip] = await Promise.all([combatColumn(dm), tracker(dm), dm.locator('.tracker-foot'), lower, tabs(dm)].map(box))
  const between = (await combatTabs(dm).count()) ? (await box(combatTabs(dm))).height : 0
  const height = await dm.evaluate(() => innerHeight)
  expect(column.x, 'at the left edge').toBe(10)
  expect(column.y, 'top').toBeGreaterThan(0)
  expect(bottom(column), 'bottom').toBeLessThan(height)
  for (const part of [top, under]) {
    expect(part.x - column.x, 'left edge').toBeCloseTo(1, 0)
    expect(right(column) - right(part), 'right edge').toBeCloseTo(1, 0)
  }
  expect(Math.abs(bottom(foot) - bottom(top)), 'the turn buttons end the tracker').toBeLessThan(1)
  expect(Math.abs(under.y - bottom(top) - between), 'under the turn buttons').toBeLessThan(1)
  expect(Math.abs(bottom(column) - bottom(under)), 'nothing under it').toBeLessThan(2)
  expect(strip.x - right(column), 'Map tabs').toBeGreaterThan(0)
  expect(strip.x - right(column), 'Map tabs').toBeLessThan(20)
}

for (const size of SIZES)
  test(`the Details take the Turn box's place in the Combat column until deselected, at ${size.join('x')}`, () =>
    withApp(async (app, dm) => {
      await lair(app, dm, size)
      await startCombat(dm)
      await turnTo(dm, 'Dragon 1')
      await expect(selectedDetails(dm)).toHaveCount(0)
      await expectColumn(dm, turnBox(dm))
      await expect(combatColumn(dm)).toHaveCSS('width', '442px')
      const card = combatColumn(dm).locator('.combat-column-card')
      await expect(card).toHaveCSS('border-radius', '12px')
      await expect(card).toHaveCSS('background-color', PANEL)
      await expect(card).toHaveCSS('box-shadow', /42px/)
      await shot(dm, `turn-${size[0]}`)
      const strip = await box(tabs(dm))

      // A row: its Details, in the same place and as wide.
      await row(dm, 'Rat 2').locator('.row-name').click()
      await expect(detailsTab(dm)).toHaveText('Rat 2')
      await expect(turnBox(dm)).toHaveCount(0)
      await expectColumn(dm, selectedDetailsBox(dm))
      expect(await selectedDetailsBox(dm).evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      expect(await box(tabs(dm))).toEqual(strip)
      await shot(dm, `details-${size[0]}`)

      // The next turn leaves the selection, and so the Details, alone.
      const active = () => tracker(dm).locator('[aria-current="step"]').getAttribute('aria-label')
      const before = await active()
      await dm.keyboard.press('n')
      await expect.poll(active).not.toBe(before)
      await expect(detailsTab(dm)).toHaveText('Rat 2')
      await expect(row(dm, 'Rat 2')).toHaveClass(/selected/)

      // Esc brings the Turn box back, at the turn it is now.
      await dm.keyboard.press('Escape')
      await expect(selectedDetails(dm)).toHaveCount(0)
      await expect(who(dm)).toContainText((await active())!)
      await expectColumn(dm, turnBox(dm))

      // A Token does the same as its row, and a click on empty Map the same as Esc.
      await row(dm, 'Dragon 1').locator('.row-name').click()
      await dm.keyboard.press('Escape')
      await mapFollowed(dm)
      const [token] = await onScreen(dm, [{ x: 600, y: 200 }])
      await dm.mouse.click(token.x, token.y)
      await expect(detailsTab(dm)).toHaveText('Dragon 1')
      await expect(turnBox(dm)).toHaveCount(0)
      const [empty] = await onScreen(dm, [{ x: 900, y: 425 }])
      await dm.mouse.click(empty.x, empty.y)
      await expect(selectedDetails(dm)).toHaveCount(0)
      await expect(turnBox(dm)).toBeVisible()
    }))

for (const size of SIZES)
  test(`the part under the Combat Tracker is as tall as it needs and scrolls on its own, at ${size.join('x')}`, () =>
    withApp(async (app, dm) => {
      await lair(app, dm, size, 14)
      await dispatch(dm, { type: 'addPc', name: 'Aria' })
      await dispatch(dm, { type: 'startCombat' })
      const lines = turnBox(dm).locator('.turn-lines')

      // Both too long, with every section open: half each, each with its own scroll.
      await turnTo(dm, 'Dragon 1')
      for (const name of ['Traits', 'Legendary', 'Lair'] as const) await openTurnSection(dm, name)
      await lines.evaluate((e) => e.scrollTo(0, 0))
      expect(await scrolls(lines)).toBe(true)
      expect(await scrolls(tracker(dm))).toBe(true)
      await expectColumn(dm, turnBox(dm))
      const [top, under] = [await box(tracker(dm)), await box(turnBox(dm))]
      expect(Math.abs(top.height - under.height)).toBeLessThan(3)
      const scrolled = (l: Locator) => l.evaluate((e) => e.scrollTop)
      await tracker(dm).evaluate((e) => e.scrollTo(0, 0))
      await dm.mouse.move(under.x + 100, under.y + under.height - 40)
      await dm.mouse.wheel(0, 120)
      await expect.poll(() => scrolled(lines)).toBeGreaterThan(20)
      expect(await scrolled(tracker(dm))).toBe(0)
      await dm.mouse.move(top.x + 100, top.y + top.height / 2)
      await dm.mouse.wheel(0, 120)
      await expect.poll(() => scrolled(tracker(dm))).toBeGreaterThan(20)
      await lines.evaluate((e) => e.scrollTo(0, e.scrollHeight))
      const lairPart = await box(turnBox(dm).getByRole('region', { name: 'Lair', exact: true }))
      expect(bottom(lairPart), 'the last line can be read').toBeLessThanOrEqual(bottom(await box(lines)))

      // A selected Token's Details are long too, and scroll in the same place.
      await row(dm, 'Dragon 1').locator('.row-name').click()
      await expect(selectedDetails(dm)).toBeVisible()
      expect(await scrolls(selectedDetailsBox(dm))).toBe(true)
      expect(Math.abs((await box(selectedDetailsBox(dm))).height - (await box(tracker(dm))).height), 'half each of what the tabs leave').toBeLessThan(3)

      // A PC without a sheet has short ones: no scroll, no empty room, and the turn order gets the rest.
      await row(dm, 'Aria').locator('.row-name').click()
      await expect(detailsTab(dm)).toHaveText('Aria')
      const short = await box(selectedDetailsBox(dm))
      expect(await scrolls(selectedDetailsBox(dm))).toBe(false)
      expect(bottom(short) - bottom(await box(selectedDetails(dm)))).toBeLessThan(3)
      expect((await box(tracker(dm))).height).toBeGreaterThan(top.height + 50)
      await expectColumn(dm, selectedDetailsBox(dm))
      await shot(dm, `short-${size[0]}`)
    }))

test('each turn scrolls its row into view, between the tracker’s header and its turn buttons', () =>
  withApp(async (app, dm) => {
    await lair(app, dm, [1280, 800], 14)
    await dispatch(dm, { type: 'startCombat' })
    await expect(turnBox(dm)).toBeVisible()
    const inView = async (step: number) => {
      const [head, active, foot] = await Promise.all([dm.locator('.tracker-header'), tracker(dm).locator('[aria-current="step"]'), dm.locator('.tracker-foot')].map(box))
      expect(active.y, `turn ${step}`).toBeGreaterThanOrEqual(bottom(head) - 1)
      expect(bottom(active), `turn ${step}`).toBeLessThanOrEqual(foot.y + 1)
    }
    const active = () => tracker(dm).locator('[aria-current="step"]').getAttribute('aria-label')
    for (let i = 0; i < 24; i++) {
      const before = await active()
      await dm.keyboard.press(i < 14 ? 'n' : 'Shift+N')
      await expect.poll(active).not.toBe(before)
      await inView(i)
    }
  }))

test('the Map tabs stand right of the Combat column, and at the left edge while it is closed', () =>
  withApp(async (app, dm) => {
    await lair(app, dm, [1280, 800], 1)
    const [token] = await onScreen(dm, [{ x: 600, y: 200 }])
    const beside = async () => {
      const [column, strip] = [await box(combatColumn(dm)), await box(tabs(dm))]
      return strip.x > right(column) && strip.x < right(column) + 20
    }
    const atLeftEdge = async () => (await box(tabs(dm))).x < 20
    await expect(tabs(dm)).toHaveCSS('background-color', PANEL)
    await expect(tabs(dm)).toHaveCSS('border-radius', '12px')
    expect(await beside()).toBe(true)
    // Outside Combat with nothing selected it is the tracker alone, no taller than it needs.
    await expect(turnBox(dm)).toHaveCount(0)
    expect((await box(combatColumn(dm))).height).toBeLessThan(500)
    await shot(dm, 'tracker-alone')

    await dm.keyboard.press('t')
    await expect(combatColumn(dm)).toHaveCount(0)
    expect(await atLeftEdge()).toBe(true)
    await shot(dm, 'closed')

    // With the tracker closed a selected Token still shows its Details, and Combat whose turn it is: the column is only that.
    await dm.mouse.click(token.x, token.y)
    await expect(selectedDetails(dm)).toContainText('Dragon 1')
    await expect(tracker(dm)).toHaveCount(0)
    expect(await beside()).toBe(true)
    expect(bottom(await box(combatColumn(dm)))).toBeLessThan(await dm.evaluate(() => innerHeight))
    await shot(dm, 'details-alone')
    await dm.keyboard.press('Escape')
    await expect(combatColumn(dm)).toHaveCount(0)
    expect(await atLeftEdge()).toBe(true)
    await dispatch(dm, { type: 'startCombat' })
    await expect(turnBar(dm)).toBeVisible()
    await expect(turnBox(dm)).toHaveCount(0)
    await expect(tracker(dm)).toHaveCount(0)
    expect(await beside()).toBe(true)

    // They follow its edge as it is dragged.
    const width = (await box(combatColumn(dm))).width
    const handle = await box(combatColumnResizer(dm))
    expect(Math.abs(handle.x + handle.width / 2 - right(await box(combatColumn(dm))))).toBeLessThan(3)
    await dm.mouse.move(handle.x + handle.width / 2, handle.y + 20)
    await dm.mouse.down()
    await dm.mouse.move(handle.x + handle.width / 2 - 100, handle.y + 20, { steps: 4 })
    await dm.mouse.up()
    await expect.poll(async () => (await box(combatColumn(dm))).width).toBeCloseTo(width - 100, 0)
    expect(await beside()).toBe(true)
  }))

test('in Combat at 1280x800 with every panel at its first width, a row click brings its Token into sight', () =>
  withApp(async (app, dm) => {
    await lair(app, dm, [1280, 800], 3)
    await startCombat(dm)
    // Pushed under the panels on the left.
    const from = await barePoint(dm)
    await dm.mouse.move(from.x, from.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(80, from.y, { steps: 5 })
    await dm.mouse.up({ button: 'right' })
    for (const [name, at] of [['Rat 1', { x: 425, y: 625 }], ['Rat 3', { x: 525, y: 625 }]] as const) {
      await row(dm, name).locator('.row-name').click()
      await expect(detailsTab(dm)).toHaveText(name)
      await expect.poll(async () => {
        const [{ x, y }] = await onScreen(dm, [at])
        return dm.evaluate(([x, y]) => [[-12, 0], [12, 0], [0, -12], [0, 12]].every(([dx, dy]) => document.elementFromPoint(x + dx, y + dy)?.matches('.map-host canvas')), [x, y])
      }, { message: name }).toBe(true)
      await shot(dm, `row-${name}`)
    }
  }))

test('the full text of a line low in the Turn box stays in the window', () =>
  withApp(async (app, dm) => {
    await lair(app, dm, [1280, 800], 3)
    await startCombat(dm)
    await turnTo(dm, 'Dragon 1')
    const height = await dm.evaluate(() => innerHeight)
    const lines = turnBox(dm).locator('.turn-line-text')
    const visible = await lines.evaluateAll((all) => all.flatMap((e, i) => (e.getBoundingClientRect().bottom < e.closest('.turn-lines')!.getBoundingClientRect().bottom ? [i] : [])))
    for (const i of [visible[0], visible.at(-1)!]) {
      await lines.nth(i).click()
      const popover = dm.locator('.turn-popover')
      await expect(popover).toBeVisible()
      const [line, text] = [await box(lines.nth(i)), await box(popover)]
      expect(text.y).toBeGreaterThan(0)
      expect(bottom(text)).toBeLessThan(height)
      // Under its line, or above it: never over it, so a second click there closes it.
      expect(text.y >= bottom(line) - 1 || bottom(text) <= line.y + 1).toBe(true)
      await shot(dm, `full-text-${i}`)
      await lines.nth(i).click()
      await expect(popover).toHaveCount(0)
    }
  }))
