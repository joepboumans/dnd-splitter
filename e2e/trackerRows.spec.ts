import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, inside, right, type Box } from './boxes'
import { combatColumn, combatColumnResizer, setDetailsWidth, turnBox } from './dmPanels'
import { DRAGON, dragon, fight, row, tracker, twoConditions } from './dragonFight'
import { withApp } from './electronApp'
import { dispatch } from './pixels'

// The Combat Tracker's short rows (#389): one line with a Combatant's numbers, under it a monster's six saves and its
// reaction, and the Conditions beside those where there is room. A PC takes one line.

const shots = process.env.E2E_SHOTS

const shot = async (dm: Page, name: string) => {
  if (shots) await dm.screenshot({ path: `${shots}/${name}.png` })
}

async function widen(dm: Page, width: number) {
  const [now, handle] = [await box(combatColumn(dm)), await box(combatColumnResizer(dm))]
  const y = handle.y + 60
  await dm.mouse.move(handle.x + handle.width / 2, y)
  await dm.mouse.down()
  await dm.mouse.move(handle.x + handle.width / 2 + width + 2 - now.width, y, { steps: 5 })
  await dm.mouse.up()
  await expect.poll(async () => (await box(tracker(dm))).width).toBeCloseTo(width, 0)
}

/** Every part of a row that shows something, by what it is. */
const PARTS = '.drag-grip, .row-init, .chip-face, .row-name, .row-add-condition, .row-new, .row-ac, .hp-readout, .hp-box, .friendly-mark, .saves-line, .used-tick, .condition-chip, button.small:not(.icon)'

/** No part of a row lies over another, sticks out of the row, or cuts its own text, but for a name too long. */
async function expectClear(dm: Page, name: string) {
  const line = row(dm, name)
  await line.scrollIntoViewIfNeeded()
  const parts: { what: string; at: Box; cut: boolean }[] = await line.locator(PARTS).evaluateAll((all) =>
    all.flatMap((e) => {
      const { x, y, width, height } = e.getBoundingClientRect()
      if (getComputedStyle(e).opacity === '0') return []
      const text = document.createRange()
      text.selectNodeContents(e)
      const t = text.getBoundingClientRect()
      const cut = e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' || t.right > x + width + 1 || t.bottom > y + height + 1
      return [{ what: `${e.className} ${e.textContent}`, at: { x, y, width, height }, cut }]
    }),
  )
  expect(parts.length, name).toBeGreaterThan(2)
  const around = await box(line)
  for (const [i, a] of parts.entries()) {
    expect(inside(a.at, around), `${name}: ${a.what} in its row`).toBe(true)
    if (a.what.startsWith('chip-face')) expect(a.at.width, `${name}: its face`).toBeGreaterThanOrEqual(20)
    else if (!a.what.startsWith('row-name')) expect(a.cut, `${name}: ${a.what} is cut`).toBe(false)
    else expect(a.at.width, `${name}: some of its name shows`).toBeGreaterThan(12)
    for (const b of parts.slice(i + 1)) expect(apart(a.at, b.at), `${name}: ${a.what} and ${b.what}`).toBe(true)
  }
}

const sameLine = (a: Box, b: Box) => Math.abs(a.y + a.height / 2 - b.y - b.height / 2) < 6
const part = (line: Locator, what: string) => box(line.locator(what))

test('with 8 Combatants on a dragon’s turn at 1280x800, rows are short and still show the saves', () =>
  withApp(async (app, dm) => {
    const ids = await fight(app, dm, 1280, 800)
    await widen(dm, 340)

    // One line of numbers in their order, the saves and the reaction under it.
    const goblin2 = row(dm, 'Goblin 2')
    const line = await Promise.all(['.row-init', '.row-name', '.row-ac', '.hp-readout', '.hp-box'].map((p) => part(goblin2, p)))
    for (const [i, b] of line.entries()) if (i) {
      expect(sameLine(line[0], b), `part ${i}`).toBe(true)
      expect(b.x, `part ${i}`).toBeGreaterThanOrEqual(right(line[i - 1]))
    }
    const [saves, reaction] = [await part(goblin2, '.saves-line'), await part(goblin2, '.used-tick')]
    expect(saves.y).toBeGreaterThanOrEqual(bottom(line[1]))
    expect(sameLine(saves, reaction)).toBe(true)
    expect(reaction.x - right(saves)).toBeLessThan(12)
    expect((await box(goblin2)).height).toBeLessThanOrEqual(46)

    // Every monster shows its six saves, proficient ones bold and in the heading colour.
    for (const name of ['Goblin 1', 'Goblin 2', 'Goblin 3'])
      await expect(row(dm, name).locator('.saves-line')).toHaveText('Str −1 · Dex +2 · Con +0 · Int +0 · Wis −1 · Cha −1')
    const dragonSaves = row(dm, 'Ancient Red Dragon 1').locator('.saves-line')
    await expect(dragonSaves).toHaveText('Str +10 · Dex +7 · Con +16 · Int +4 · Wis +9 · Cha +13')
    await expect(dragonSaves.locator('strong')).toHaveText(['Dex +7', 'Con +16', 'Wis +9', 'Cha +13'])
    await expect(dragonSaves.locator('strong').first()).toHaveCSS('font-weight', '700')

    // A PC is one line, its reaction on it.
    const aria = row(dm, 'Aria')
    expect((await box(aria)).height).toBeLessThanOrEqual(32)
    expect(sameLine(await part(aria, '.row-name'), await part(aria, '.used-tick'))).toBe(true)

    // With the Turn box folded, seven rows are at least partly between the tracker's header and its turn buttons.
    const rows = tracker(dm).getByRole('list', { name: 'Turn order' }).locator('.tracker-row')
    await expect(rows).toHaveCount(8)
    // Not by a sliver: at least 8 px of each, and all of the Turn box's own lines.
    const expectSeven = async (what: string) => {
      await tracker(dm).evaluate((e) => e.scrollTo(0, 0))
      const [top, foot] = [bottom(await box(dm.locator('.tracker-header'))), (await box(dm.locator('.tracker-foot'))).y]
      const at = await Promise.all((await rows.all()).map(box))
      expect(at.filter((b) => bottom(b) >= top + 8 && b.y <= foot - 8).length, JSON.stringify({ what, top, foot, at })).toBeGreaterThanOrEqual(7)
      expect(await turnBox(dm).locator('.turn-lines').evaluate((e) => e.scrollHeight - e.clientHeight), what).toBe(0)
    }
    await expectSeven('no Conditions')
    await shot(dm, 'dragon-turn-340')
    await twoConditions(dm, ids)
    await expect(turnBox(dm).locator('.condition-chip')).toHaveText('Prone')
    await expectSeven('with two Conditions')
    await shot(dm, 'dragon-turn-340-conditions')
  }))

for (const width of [280, 340, 600])
  test(`nothing on a row overlaps or is cut but a long name, at ${width} px`, () =>
    withApp(async (app, dm) => {
      const { ancient, goblin1, dragon1 } = await fight(app, dm, 1910, 1070)
      await twoConditions(dm, { goblin1, dragon1 })
      const names = ['Lair', 'Goblin 1', 'Goblin 2', 'Goblin 3', 'Ancient Red Dragon 1', 'Aria', 'Bram', 'Zaso', 'Goblin 4', 'Dora']
      await dm.getByText('Not in combat (2)').click()
      await widen(dm, width)
      const everyRow = async () => {
        for (const name of names) {
          await expectClear(dm, name)
          // Under the pointer it also has its + for a Condition, without moving the rest.
          const before = await box(row(dm, name))
          await row(dm, name).hover()
          await expectClear(dm, name)
          expect((await box(row(dm, name))).height, name).toBe(before.height)
        }
        expect(await tracker(dm).evaluate((e) => e.scrollWidth - e.clientWidth), 'nothing sideways').toBe(0)
      }
      await everyRow()
      await shot(dm, `rows-${width}`)
      // The numbers take one line, the saves and the reaction the next, and a Condition goes beside those only with room.
      for (const name of ['Goblin 2', 'Ancient Red Dragon 1']) {
        expect(sameLine(await part(row(dm, name), '.row-init'), await part(row(dm, name), '.hp-box')), name).toBe(true)
        expect(sameLine(await part(row(dm, name), '.saves-line'), await part(row(dm, name), '.used-tick')), name).toBe(true)
      }
      const ancientRow = row(dm, 'Ancient Red Dragon 1')
      expect(sameLine(await part(ancientRow, '.used-tick'), await part(ancientRow, '.condition-chips')), 'Prone beside the saves').toBe(width === 600)
      if (width === 600) expect((await box(ancientRow)).height).toBeLessThanOrEqual(46)

      // The fullest rows there are: many Conditions, a spell, temporary HP, Friendly and new.
      for (const condition of ['blinded', 'charmed', 'frightened', 'restrained'] as const) {
        await dispatch(dm, { type: 'addCondition', combatantId: goblin1, condition })
        await dispatch(dm, { type: 'addCondition', combatantId: dragon1, condition })
      }
      await dispatch(dm, { type: 'addCondition', combatantId: dragon1, custom: { name: 'Marked by the very old and very angry Queen of the Fey' } })
      await dispatch(dm, { type: 'setConcentration', combatantId: dragon1, spell: 'Protection from Evil and Good' })
      await dispatch(dm, { type: 'setHp', tokenId: ancient, hp: { temp: 100 } })
      await dispatch(dm, { type: 'setFriendly', combatantId: dragon1, friendly: true })
      const late = await dispatch(dm, { type: 'addToken', statBlock: { ...dragon, id: 'drake', name: 'Dragon' }, at: { x: 300, y: 200 } })
      names.push('Dragon 1')
      await expect(row(dm, 'Dragon 1').locator('.row-new')).toBeVisible()
      await everyRow()
      await dispatch(dm, { type: 'setHp', tokenId: late, hp: { temp: 100 } })
      await everyRow()
      await shot(dm, `full-rows-${width}`)
    }))

for (const width of [280, 340])
  test(`a click anywhere on a long name selects its row, and nothing on it moves as the + for a Condition shows, at ${width} px`, () =>
    withApp(async (app, dm) => {
      await setDetailsWidth(dm, width)
      const { dragon1 } = await fight(app, dm, 1280, 800)
      const pc = 'Bartholomew Featherstonehaugh the Third of Waterdeep'
      await dispatch(dm, { type: 'addPc', name: pc })
      for (const name of [DRAGON, pc]) {
        const line = row(dm, name)
        await line.scrollIntoViewIfNeeded()
        await dm.mouse.move(900, 400)
        await expect(line.locator('.row-add-condition')).toHaveCSS('opacity', '0')
        const places = () => line.locator(PARTS).evaluateAll((all) => all.map((e) => [e.className, ...Object.values(e.getBoundingClientRect().toJSON())]))
        const [before, shown] = [await places(), await part(line, '.row-name')]
        expect(await line.locator('.row-name').evaluate((e) => e.scrollWidth > e.clientWidth), 'too long for its row').toBe(true)
        // Its last pixels, the pointer resting there first.
        const [x, y] = [right(shown) - 3, shown.y + shown.height / 2]
        await dm.mouse.move(x, y)
        await expect(line.locator('.row-add-condition')).toHaveCSS('opacity', '1')
        expect(await places(), name).toEqual(before)
        await dm.mouse.click(x, y)
        await expect(line).toHaveClass(/selected/)
        await expect(dm.locator('.conditions-box')).toHaveCount(0)
        // The + is on the row's last line, clear of the rest, and opens the box without selecting.
        const plus = line.locator('.row-add-condition')
        expect((await box(plus)).width).toBeGreaterThanOrEqual(14)
        expect(sameLine(await box(plus), await part(line, '.used-tick')), 'no line of its own').toBe(true)
        await dm.keyboard.press('Escape')
        // The box closes when the tracker scrolls: only then a click.
        await plus.scrollIntoViewIfNeeded()
        await dm.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
        await plus.click()
        await expect(dm.getByRole('dialog', { name: `Add a Condition to ${name}` })).toBeVisible()
        await expect(line).not.toHaveClass(/selected/)
        await shot(dm, `plus-${width}-${name.slice(0, 7)}`)
        await dm.keyboard.press('Escape')
      }
      expect(dragon1).toBeTruthy()
    }))

test('on its short row a PC keeps its reaction and Condition, a Combatant sitting out joins, and + is there for the keyboard', () =>
  withApp(async (app, dm) => {
    await fight(app, dm, 1280, 800)
    await widen(dm, 340)
    await dm.getByText('Not in combat (2)').click()

    await row(dm, 'Dora').scrollIntoViewIfNeeded()
    await shot(dm, 'sitting-out-340')
    // Add to combat stands beside the saves, or on a PC's one line.
    const join = (name: string) => row(dm, name).getByRole('button', { name: 'Add to combat' })
    expect(sameLine(await box(join('Goblin 4')), await part(row(dm, 'Goblin 4'), '.saves-line'))).toBe(true)
    expect(sameLine(await box(join('Dora')), await part(row(dm, 'Dora'), '.row-name'))).toBe(true)
    await join('Goblin 4').click()
    await join('Dora').click()
    const turnOrder = tracker(dm).getByRole('list', { name: 'Turn order' })
    for (const name of ['Goblin 4', 'Dora']) await expect(turnOrder.getByRole('listitem', { name, exact: true })).toBeVisible()
    await expect(tracker(dm).getByText(/^Not in combat/)).toHaveCount(0)

    // The + is out of sight until it has the focus; Space then opens the Conditions box.
    await dm.keyboard.press('Escape')
    await dm.mouse.move(900, 400)
    const aria = row(dm, 'Aria')
    const plus = aria.locator('.row-add-condition')
    await expect(plus).toHaveCSS('opacity', '0')
    await aria.getByRole('button', { name: 'Reaction used: Aria' }).focus()
    await dm.keyboard.press('Shift+Tab')
    await expect(plus).toBeFocused()
    await expect(plus).toHaveCSS('opacity', '1')
    expect((await box(plus)).width).toBe(18)
    // Between the reaction and the row's edge.
    expect((await box(plus)).x).toBeGreaterThanOrEqual(right(await part(aria, '.used-tick')))
    await dm.keyboard.press('Space')
    await dm.getByRole('combobox', { name: 'Find a Condition for Aria' }).fill('Prone')
    await dm.keyboard.press('Enter')
    await dm.locator('.conditions-box-step').waitFor()
    await dm.keyboard.press('Enter')
    const chip = aria.locator('.condition-chip')
    await expect(chip).toContainText('Prone')
    expect(sameLine(await box(chip), await part(aria, '.used-tick')), 'a PC’s Condition on its one line').toBe(true)
    await expectClear(dm, 'Aria')
  }))
