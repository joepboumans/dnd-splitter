import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, inside, onTopAt, right, windowBox } from './boxes'
import { combatColumn, combatColumnCard, openTurnSection, panelButton, selectedDetails, selectedDetailsBox, setDetailsWidth, turnBar, turnBox, turnSection, turnSectionBar, detailsTab } from './dmPanels'
import { mapFollowed, resizeDm, settled, withApp } from './electronApp'
import { combatantsOf, dispatch, onScreen } from './pixels'
import { solidPng } from './pngFixture'

// The Turn box's Traits, Legendary and Lair fold to bars, and a small bar keeps the turn while the Combat Tracker is closed (#390).

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => {
  if (shots) await dm.screenshot({ path: `${shots}/${name}.png` })
}

const long = 'Melee Weapon Attack: +17 to hit, reach 15 ft., one target. Hit: 21 (2d10 + 10) piercing damage. '.repeat(3)
const features = (what: string, count: number) => Array.from({ length: count }, (_, i) => ({ name: `${what} ${i + 1}`, text: long }))
const dragon = {
  id: 'dragon', name: 'Ancient Red Dragon', size: 'gargantuan' as const, ac: 22, hp: 546, speed: '40 ft., climb 40 ft., fly 80 ft.',
  abilities: { str: 30, dex: 10, con: 29, int: 18, wis: 15, cha: 23 },
  traits: features('Trait', 4),
  actions: features('Action', 5),
  legendaryActions: features('Legend', 3),
  lairActions: [{ name: 'Magma Eruption', text: 'Magma erupts from a point on the ground, creating a 20-foot-radius sphere of heat. ' + long }, ...features('Quake', 1)],
}
const goblin = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }, traits: features('Knack', 1), actions: features('Stab', 1) }

const tracker = (dm: Page) => dm.getByRole('complementary', { name: 'Combat Tracker' })
const rows = (dm: Page) => tracker(dm).locator('.tracker-row')
const row = (dm: Page, name: string) => tracker(dm).getByRole('listitem', { name, exact: true })
const who = (dm: Page) => turnBox(dm).getByRole('region', { name: 'Whose turn' })
const linesOf = (section: Locator) => section.locator('.turn-line')
/** A Theme colour as the page draws it. */
const role = (dm: Page, name: string) =>
  dm.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.color = `var(--${name})`
    const { color } = getComputedStyle(probe)
    probe.remove()
    return color
  }, name)

/** A Dragon with a Lair, six Goblins and Aria, a PC without a Character Sheet, in Combat. */
async function fight(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number] = [1280, 800]) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Lair' }), [...solidPng(1200, 800, [60, 90, 60])])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
  await expect(dm.locator('.map-tabs')).toContainText('Lair')
  await mapFollowed(dm)
  await dispatch(dm, { type: 'addToken', statBlock: dragon, at: { x: 700, y: 200 } })
  for (let i = 0; i < 6; i++) await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 625 + 50 * i, y: 525 } })
  await dispatch(dm, { type: 'addPc', name: 'Aria' })
  await dispatch(dm, { type: 'startCombat' })
  await expect(turnBox(dm)).toBeVisible()
}

async function turnTo(dm: Page, name: string) {
  for (let i = 0; i < 20 && !(await who(dm).textContent())!.includes(name); i++) {
    const before = (await who(dm).textContent())!
    await dm.getByRole('button', { name: 'Next turn' }).click()
    await expect(who(dm)).not.toHaveText(before)
  }
  await expect(who(dm)).toContainText(name)
}

const expectOpen = async (dm: Page, open: Record<string, boolean>) => {
  for (const [name, is] of Object.entries(open)) {
    await expect(turnSectionBar(dm, name as 'Traits'), name).toHaveAttribute('aria-expanded', String(is))
    if (is) await expect(linesOf(turnSection(dm, name as 'Traits')).first()).toBeVisible()
    else await expect(linesOf(turnSection(dm, name as 'Traits'))).toHaveCount(0)
  }
}

test('Traits, Legendary and Lair are bars with a count that open on a click, and which are open follows the turn and the DM', () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    await turnTo(dm, 'Dragon')
    await expect(linesOf(turnSection(dm, 'Actions'))).toHaveCount(5)
    await expect(turnSection(dm, 'Actions').locator('h4 button')).toHaveCount(0)
    await expectOpen(dm, { Traits: false, Legendary: false, Lair: false })

    // Looks: each bar on one line across the box, with its count and an arrow at the right; none over another, all in view.
    const boxes = []
    for (const [name, count, colour] of [['Traits', '4', null], ['Legendary', '3', 'gold'], ['Lair', '2', 'heading']] as const) {
      const bar = turnSection(dm, name).locator('h4')
      await expect(turnSectionBar(dm, name)).toHaveAccessibleName(`${name} ${count}`)
      const [b, number, arrow, all] = [await box(bar), await box(bar.locator('.fold-count')), await box(bar.locator('.fold-count svg')), await box(turnBox(dm))]
      expect(b.height, name).toBeGreaterThanOrEqual(20)
      expect(b.height, name).toBeLessThan(30)
      expect(inside(b, all), name).toBe(true)
      expect(inside(number, b), name).toBe(true)
      expect(right(b) - right(number), name).toBeLessThan(14)
      expect(arrow.width, name).toBeGreaterThan(6)
      if (colour) {
        await expect(bar).toHaveCSS('background-color', await role(dm, colour))
        await expect(bar.locator('.fold-count')).toHaveCSS('color', await role(dm, 'bg'))
        expect(b.width).toBeGreaterThan(all.width - 20)
      } else await expect(bar.locator('.fold-count')).toHaveCSS('color', await role(dm, 'accent'))
      boxes.push(b)
    }
    for (const [i, b] of boxes.entries()) for (const other of boxes.slice(i + 1)) expect(apart(b, other)).toBe(true)
    const used = turnSection(dm, 'Lair').getByRole('button', { name: 'Used this round: Lair' })
    expect(inside(await box(used), boxes[2])).toBe(true)
    expect(apart(await box(used), await box(turnSection(dm, 'Lair').locator('.fold-count')))).toBe(true)
    await shot(dm, 'dragon-folded')

    // Used in the Lair's bar only ticks; the bar opens anywhere else on it, and comes into view with its lines.
    await used.click()
    await expect(used).toHaveAttribute('aria-pressed', 'true')
    await expectOpen(dm, { Lair: false })
    await dm.mouse.click(boxes[2].x + boxes[2].width / 2, boxes[2].y + boxes[2].height / 2)
    await expectOpen(dm, { Traits: false, Legendary: false, Lair: true })
    const [last, scroller] = [linesOf(turnSection(dm, 'Lair')).last(), turnBox(dm).locator('.turn-lines')]
    await expect.poll(async () => bottom(await box(last)) <= bottom(await box(scroller)) + 1).toBe(true)
    await turnSectionBar(dm, 'Traits').click()
    await expect(linesOf(turnSection(dm, 'Traits'))).toHaveCount(4)
    await shot(dm, 'dragon-opened')

    // The DM's choice stays: on later turns, and while the Details are in the Turn box's place.
    await row(dm, 'Goblin 1').locator('.row-name').click()
    await expect(detailsTab(dm)).toHaveText('Goblin 1')
    await dm.keyboard.press('Escape')
    await expectOpen(dm, { Traits: true, Legendary: false, Lair: true })
    await turnTo(dm, 'Goblin')
    await expectOpen(dm, { Traits: true, Legendary: false, Lair: true })
    await turnTo(dm, 'Dragon')
    await turnSectionBar(dm, 'Traits').click()
    await turnSectionBar(dm, 'Lair').click()
    await expectOpen(dm, { Traits: false, Legendary: false, Lair: false })

    // A PC without Combat options: what the others may do on it. Folded by the DM, it opens again at the next such turn.
    await turnTo(dm, 'Aria')
    await expectOpen(dm, { Legendary: true, Lair: false })
    await shot(dm, 'pc-turn')
    await turnSectionBar(dm, 'Legendary').click()
    await expectOpen(dm, { Legendary: false, Lair: false })
    await turnTo(dm, 'Lair')
    await expectOpen(dm, { Legendary: false, Lair: true })
    await shot(dm, 'lair-turn')
    await turnTo(dm, 'Dragon')
    await expectOpen(dm, { Traits: false, Legendary: false, Lair: false })
    await turnTo(dm, 'Aria')
    await expectOpen(dm, { Legendary: true, Lair: false })
  }))

test('a line in a section that was folded shows its full text, which goes with its section, and places its area', () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    await turnTo(dm, 'Dragon')
    const lair = await openTurnSection(dm, 'Lair')
    const fullText = dm.getByRole('dialog', { name: 'Magma Eruption' })
    const line = lair.getByRole('button', { name: /^Magma Eruption/ })
    // The scroll that brings the lines into view closes a full text, so again if it ended after the click.
    await expect(async () => {
      if (!(await fullText.isVisible())) await line.click()
      await dm.waitForTimeout(100)
      await expect(fullText).toBeVisible({ timeout: 100 })
    }).toPass()
    await expect(fullText).toContainText('Magma erupts from a point on the ground')
    expect(inside(await box(fullText), await windowBox(dm))).toBe(true)
    await shot(dm, 'full-text')
    // Another bar moves the lines, so the full text does not stay behind, and Esc is free for the next thing.
    await turnSectionBar(dm, 'Lair').evaluate((e: HTMLElement) => e.click())
    await expect(fullText).toHaveCount(0)
    await expectOpen(dm, { Lair: false })

    await openTurnSection(dm, 'Lair')
    await lair.getByRole('button', { name: 'Place Magma Eruption' }).click()
    const [at] = await onScreen(dm, [{ x: 900, y: 350 }])
    await dm.mouse.move(at.x, at.y, { steps: 3 })
    await dm.mouse.click(at.x, at.y)
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
  }))

for (const size of [[1280, 800], [1910, 1070]] as const)
  test(`with the Combat Tracker closed during Combat a small bar keeps the turn, at ${size.join('x')}`, () =>
    withApp(async (app, dm) => {
      await fight(app, dm, size)
      await turnTo(dm, 'Dragon')
      await expect(turnBar(dm)).toHaveCount(0)
      await dm.keyboard.press('t')
      await expect(tracker(dm)).toHaveCount(0)
      const bar = turnBar(dm)
      await expect(bar).toContainText('Ancient Red Dragon 1')
      await expect(bar).toContainText('Round 1 · 546/546 HP')
      await expect(turnBox(dm)).toHaveCount(0)

      // Looks: the whole column is one low bar in the turn's colour, on one line, with the Map free under it.
      const [previous, next, open] = [bar.getByRole('button', { name: 'Previous turn' }), bar.getByRole('button', { name: 'Next turn' }), bar.getByRole('button', { name: 'Open the Combat Tracker' })]
      const name = bar.locator('.turn-bar-name')
      const [column, all] = [await box(combatColumn(dm)), await box(bar)]
      expect(column.height).toBeLessThan(60)
      expect(inside(all, column)).toBe(true)
      await expect(combatColumnCard(dm)).toHaveCSS('border-radius', '12px')
      await expect(bar).toHaveCSS('background-color', await role(dm, 'accent-soft'))
      await expect(name).toHaveCSS('color', await role(dm, 'text'))
      const parts = await Promise.all([previous, bar.locator('.turn-bar-who'), next, open].map(box))
      for (const [i, part] of parts.entries()) {
        expect(inside(part, all), `part ${i}`).toBe(true)
        if (i) expect(part.x, `part ${i}`).toBeGreaterThanOrEqual(right(parts[i - 1]))
      }
      expect(await name.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0)
      expect(apart(column, await box(dm.locator('.map-tabs')))).toBe(true)
      expect(await onTopAt(dm.locator('.map-host'), { x: 100, y: bottom(column) + 40 })).toBe(true)
      await shot(dm, `bar-${size[0]}`)

      // Its buttons and the keys take the turn on and back.
      const whose = () => name.textContent()
      await next.click()
      await expect(name).not.toHaveText('Ancient Red Dragon 1')
      const after = (await whose())!
      await previous.click()
      await expect(name).toHaveText('Ancient Red Dragon 1')
      await dm.keyboard.press('n')
      await expect(name).toHaveText(after)

      // The Details of what is selected are under it, and leave it as it is.
      const [token] = await onScreen(dm, [{ x: 700, y: 200 }])
      await dm.mouse.click(token.x, token.y)
      await expect(selectedDetails(dm)).toContainText('Ancient Red Dragon 1')
      const [withDetails, details] = [await box(bar), await box(selectedDetailsBox(dm))]
      expect(withDetails.height).toBeCloseTo(all.height, 0)
      expect(Math.abs(details.y - bottom(withDetails))).toBeLessThan(2)
      expect(bottom(await box(combatColumn(dm)))).toBeLessThan(await dm.evaluate(() => innerHeight))
      await expect(name).toHaveText(after)
      await shot(dm, `bar-details-${size[0]}`)
      await dm.keyboard.press('Escape')
      await expect(selectedDetails(dm)).toHaveCount(0)

      // It goes when the tracker opens, by its own button, the Dock's or T, and T closes that again.
      await open.click()
      await expect(tracker(dm)).toBeVisible()
      await expect(bar).toHaveCount(0)
      await expect(turnBox(dm)).toBeVisible()
      await dm.keyboard.press('t')
      await expect(bar).toBeVisible()
      await dm.keyboard.press('t')
      await expect(tracker(dm)).toBeVisible()
      await expect(bar).toHaveCount(0)
      await panelButton(dm, 'Combat Tracker').click()
      await expect(bar).toBeVisible()

      // A Map that opens now is fitted under it, not beside it as beside the whole column.
      await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' }), [...solidPng(1200, 800, [90, 60, 60])])
      await expect(dm.locator('.map-tabs')).toContainText('Cave')
      await mapFollowed(dm)
      const [corner] = await onScreen(dm, [{ x: 0, y: 0 }])
      expect(corner.y).toBeGreaterThanOrEqual(bottom(column))
      expect(corner.x).toBeLessThan(right(column))

      // And when Combat ends.
      await dispatch(dm, { type: 'endCombat' })
      await expect(combatColumn(dm)).toHaveCount(0)
      await expect(bar).toHaveCount(0)
    }))

test('the small bar cuts a long name short, and keeps its buttons, at the column’s narrowest', () =>
  withApp(async (app, dm) => {
    await setDetailsWidth(dm, 280)
    await fight(app, dm)
    await dispatch(dm, { type: 'addPc', name: 'Bartholomew Featherstonehaugh the Third of Waterdeep' })
    await turnTo(dm, 'Bartholomew')
    await dm.keyboard.press('t')
    const [bar, name] = [turnBar(dm), turnBar(dm).locator('.turn-bar-name')]
    await expect(name).toContainText('Bartholomew')
    expect(await name.evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true)
    await expect(name).toHaveCSS('text-overflow', 'ellipsis')
    await expect(name).toHaveAttribute('title', 'Bartholomew Featherstonehaugh the Third of Waterdeep')
    const all = await box(bar)
    expect(all.width).toBeCloseTo(280, 0)
    for (const button of await bar.getByRole('button').all()) {
      const b = await box(button)
      expect(inside(b, all)).toBe(true)
      expect(b.width).toBeGreaterThan(20)
      expect(apart(b, await box(name))).toBe(true)
    }
    await shot(dm, 'bar-long-name')
  }))

test('the turn order keeps at least three rows whole in view at 1280x800, whatever is under it', () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    // At the head of the order: the header and the turn buttons lie over the rows that scroll under them.
    const whole = async () => {
      await tracker(dm).evaluate((e) => e.scrollTo(0, 0))
      const [head, foot] = [await box(dm.locator('.tracker-header')), await box(dm.locator('.tracker-foot'))]
      const all = await Promise.all((await rows(dm).all()).map(box))
      return all.filter((r) => r.y >= bottom(head) - 1 && bottom(r) <= foot.y + 1).length
    }
    await turnTo(dm, 'Dragon')
    expect(await whole(), 'folded').toBeGreaterThanOrEqual(3)
    for (const name of ['Traits', 'Legendary', 'Lair'] as const) await openTurnSection(dm, name)
    expect(await whole(), 'all open').toBeGreaterThanOrEqual(3)
    await shot(dm, 'three-rows')
    await row(dm, 'Ancient Red Dragon 1').locator('.row-name').click()
    await expect(selectedDetails(dm)).toBeVisible()
    expect(await whole(), 'with Details').toBeGreaterThanOrEqual(3)
  }))

for (const width of [280, 340])
  test(`the top of the Turn box is the name, the numbers, and the Conditions beside the speed; the Round is in the tracker’s header, at ${width} px`, () =>
    withApp(async (app, dm) => {
      await setDetailsWidth(dm, width)
      await fight(app, dm)
      await turnTo(dm, 'Dragon')
      const before = (await box(who(dm))).height
      const [dragon1] = await combatantsOf(dm, [await dm.evaluate(() => new Promise<string>((done) => {
        const stop = window.dndSplitter.onDmModel((m) => (stop(), done(m.tokens.find((t) => t.name.startsWith('Ancient'))!.id)))
        window.dndSplitter.ready()
      }))])
      await dispatch(dm, { type: 'addCondition', combatantId: dragon1, condition: 'prone' })
      const chips = who(dm).getByRole('list', { name: 'Conditions this turn' }).getByRole('listitem')
      await expect(chips).toHaveText(['Prone'])

      await expect(who(dm)).not.toContainText('Round')
      await expect(tracker(dm).locator('.tracker-round')).toHaveText('Round 1')
      const [all, name, ac, speed, reaction, chip] = await Promise.all([who(dm), who(dm).locator('.turn-name'), who(dm).getByText('AC 22'), who(dm).getByText('40 ft., climb'), who(dm).locator('.used-tick'), chips.first()].map(box))
      const line = (a: typeof all, b: typeof all) => Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 4
      expect(name.y - all.y, 'nothing above the name').toBeLessThan(10)
      expect(ac.y).toBeGreaterThanOrEqual(bottom(name) - 1)
      expect(speed.y).toBeGreaterThanOrEqual(bottom(ac) - 1)
      expect(line(speed, reaction) && line(speed, chip), 'the speed, the reaction and Prone on one line').toBe(true)
      expect(reaction.x).toBeGreaterThanOrEqual(right(speed))
      expect(chip.x).toBeGreaterThanOrEqual(right(reaction))
      expect(inside(chip, all)).toBe(true)
      expect((await box(who(dm))).height, 'no taller for it').toBeCloseTo(before, 0)

      // More than fit there go on under it, whole and clear of each other.
      for (const condition of ['blinded', 'charmed', 'frightened', 'restrained', 'poisoned', 'deafened'] as const) await dispatch(dm, { type: 'addCondition', combatantId: dragon1, condition })
      await dispatch(dm, { type: 'addCondition', combatantId: dragon1, custom: { name: 'Marked by the very old and very angry Queen of the Fey' } })
      await dispatch(dm, { type: 'setConcentration', combatantId: dragon1, spell: 'Protection from Evil and Good' })
      await expect(chips).toHaveCount(9)
      const [card, many] = [await box(who(dm)), await Promise.all((await chips.all()).map(box))]
      const parts = [await box(who(dm).getByText('40 ft., climb')), await box(who(dm).locator('.used-tick')), ...many]
      for (const [i, a] of parts.entries()) {
        expect(inside(a, card), `part ${i}`).toBe(true)
        for (const b of parts.slice(i + 1)) expect(apart(a, b), `part ${i}`).toBe(true)
      }
      await shot(dm, `who-${width}`)
    }))

test('opening a section of the Turn box leaves the active row whole in view, and a row the DM scrolled to alone', () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    const last = (await rows(dm).last().getAttribute('aria-label'))!
    const whole = async (name: string) => {
      const [head, foot, r] = [await box(dm.locator('.tracker-header')), await box(dm.locator('.tracker-foot')), await box(row(dm, name))]
      return r.y >= bottom(head) - 1 && bottom(r) <= foot.y + 1
    }
    for (const name of new Set(['Ancient Red Dragon 1', 'Goblin 6', last])) {
      await turnTo(dm, name)
      for (const section of ['Traits', 'Legendary', 'Lair'] as const) if ((await turnSectionBar(dm, section).count()) && (await turnSectionBar(dm, section).getAttribute('aria-expanded')) === 'true') await turnSectionBar(dm, section).click()
      await expect.poll(() => whole(name), `${name}, folded`).toBe(true)
      for (const section of ['Traits', 'Legendary', 'Lair'] as const) {
        if (!(await turnSectionBar(dm, section).count())) continue
        await openTurnSection(dm, section)
        await expect.poll(() => whole(name), `${name}, with ${section} open`).toBe(true)
      }
      await shot(dm, `active-row-${name.replaceAll(' ', '-')}`)
    }

    // The DM looks elsewhere in the order: folding does not pull them back.
    await turnTo(dm, 'Goblin 6')
    await tracker(dm).evaluate((e) => e.scrollTo(0, 0))
    if (!(await whole('Goblin 6'))) {
      await turnSectionBar(dm, 'Traits').click()
      await turnSectionBar(dm, 'Traits').click()
      await settled(dm)
      expect(await tracker(dm).evaluate((e) => e.scrollTop)).toBe(0)
    }
  }))
