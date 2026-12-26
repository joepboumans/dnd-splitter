import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, inside, right, type Box } from './boxes'
import { combatColumn, combatColumnResizer, turnBox } from './dmPanels'
import { mapFollowed, resizeDm, withApp } from './electronApp'
import { combatantsOf, dispatch } from './pixels'
import { solidPng } from './pngFixture'

// The Combat Tracker's short rows (#389): one line with a Combatant's numbers, under it a monster's six saves and its
// reaction, and the Conditions beside those where there is room. A PC takes one line.

const shots = process.env.E2E_SHOTS

const long = 'Melee Weapon Attack: +17 to hit, reach 15 ft., one target. Hit: 21 (2d10 + 10) piercing damage. '
const features = (what: string, count: number) => Array.from({ length: count }, (_, i) => ({ name: `${what} ${i + 1}`, text: long }))
const goblin = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }
const dragon = {
  id: 'dragon', name: 'Ancient Red Dragon', size: 'gargantuan' as const, ac: 22, hp: 546, speed: '40 ft., climb 40 ft., fly 80 ft.',
  abilities: { str: 30, dex: 10, con: 29, int: 18, wis: 15, cha: 23 }, savingThrows: { dex: 7, con: 16, wis: 9, cha: 13 },
  traits: features('Trait', 1), actions: features('Action', 6), legendaryActions: features('Legend', 3), lairActions: features('Quake', 2),
}

const tracker = (dm: Page) => dm.getByRole('complementary', { name: 'Combat Tracker' })
const row = (dm: Page, name: string) => tracker(dm).getByRole('listitem', { name, exact: true })
const shot = async (dm: Page, name: string) => {
  if (shots) await dm.screenshot({ path: `${shots}/${name}.png` })
}

/** Eight in the turn order, on the Dragon's turn: the Lair, a Group of three Goblins, the Dragon and three PCs. A Goblin and a PC sit out. */
async function fight(app: ElectronApplication, dm: Page, width: number, height: number) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Lair' }), [...solidPng(1200, 800, [60, 90, 60])])
  await mapFollowed(dm)
  const goblins: string[] = []
  for (let i = 0; i < 4; i++) goblins.push(await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 700 + 50 * i, y: 600 } }))
  const ancient = await dispatch(dm, { type: 'addToken', statBlock: dragon, at: { x: 800, y: 200 } })
  const pcs: string[] = []
  for (const name of ['Aria', 'Bram', 'Zaso', 'Dora']) pcs.push(await dispatch(dm, { type: 'addPc', name }))
  const fighting = [...goblins.slice(0, 3), ancient]
  await dispatch(dm, {
    type: 'startCombat', tokenIds: fighting, pcIds: pcs.slice(0, 3), lair: true, groups: [{ tokenIds: goblins.slice(0, 3), initiative: 13 }], initiatives: { [ancient]: 7 },
  })
  const [goblin1, , , dragon1] = await combatantsOf(dm, fighting)
  for (let i = 0; i < 8 && !(await row(dm, 'Ancient Red Dragon 1').getAttribute('aria-current')); i++) {
    const active = () => tracker(dm).locator('[aria-current="step"]').getAttribute('aria-label')
    const before = await active()
    await dm.keyboard.press('n')
    await expect.poll(active).not.toBe(before)
  }
  await expect(row(dm, 'Ancient Red Dragon 1')).toHaveAttribute('aria-current', 'step')
  await expect(turnBox(dm)).toBeVisible()
  return { ancient, goblin1, dragon1 }
}

/** Goblin 1 Poisoned and the Dragon Prone. */
async function twoConditions(dm: Page, { goblin1, dragon1 }: { goblin1: string; dragon1: string }) {
  await dispatch(dm, { type: 'addCondition', combatantId: goblin1, condition: 'poisoned' })
  await dispatch(dm, { type: 'addCondition', combatantId: dragon1, condition: 'prone' })
  await expect(row(dm, 'Ancient Red Dragon 1').locator('.condition-chip')).toBeVisible()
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
    await tracker(dm).evaluate((e) => e.scrollTo(0, 0))
    const [top, foot] = [bottom(await box(dm.locator('.tracker-header'))), (await box(dm.locator('.tracker-foot'))).y]
    const at = await Promise.all((await rows.all()).map(box))
    expect(at.filter((b) => bottom(b) > top && b.y < foot).length, JSON.stringify({ top, foot, at })).toBeGreaterThanOrEqual(7)
    await shot(dm, 'dragon-turn-340')
    await twoConditions(dm, ids)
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
