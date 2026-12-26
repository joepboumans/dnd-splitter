import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, inside, right, themeColour } from './boxes'
import { clearSelection, openTurnSection, turnSectionBar, combatColumn, combatTabs, detailsFold, detailsTab, selectedDetails, selectedDetailsBox, setDetailsWidth, turnBar, turnBox, turnTab, unfoldDetails } from './dmPanels'
import { DRAGON, dragon, features, goblin, row, setTable, tracker, turnTo } from './dragonFight'
import { mapFollowed, settled, withApp } from './electronApp'
import { dispatch, onScreen } from './pixels'
import { solidPng } from './pngFixture'

// During Combat the turn and the selected Token share the place under the Combat Tracker, as two tabs (#391).

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => {
  if (shots) await dm.screenshot({ path: `${shots}/${name}.png` })
}

const pick = (dm: Page, name: string, modifiers?: ('Control' | 'Shift')[]) => row(dm, name).locator('.row-name').click({ modifiers })
const active = (dm: Page) => tracker(dm).locator('[aria-current="step"]').getAttribute('aria-label')

/** A Dragon, three Goblins and Aria on one of two Maps. */
async function table(app: ElectronApplication, dm: Page, size: readonly [number, number] = [1280, 800]) {
  await setTable(app, dm, size, [{ statBlock: dragon, at: { x: 700, y: 200 } }, ...[625, 725, 825].map((x) => ({ statBlock: goblin, at: { x, y: 525 } }))], ['Aria'])
  await expect(row(dm, 'Goblin 3')).toBeVisible()
  await mapFollowed(dm)
}
async function fight(app: ElectronApplication, dm: Page, size?: readonly [number, number]) {
  await table(app, dm, size)
  await dispatch(dm, { type: 'startCombat' })
  await turnTo(dm, DRAGON)
}

const onTurn = async (dm: Page) => {
  await expect(turnTab(dm)).toHaveAttribute('aria-selected', 'true')
  await expect(detailsTab(dm)).toHaveAttribute('aria-selected', 'false')
  await expect(turnBox(dm)).toBeVisible()
  await expect(selectedDetails(dm)).toHaveCount(0)
}
const onDetails = async (dm: Page, name: string) => {
  await expect(detailsTab(dm)).toHaveText(name)
  await expect(detailsTab(dm)).toHaveAttribute('aria-selected', 'true')
  await expect(turnTab(dm)).toHaveAttribute('aria-selected', 'false')
  await expect(selectedDetails(dm)).toBeVisible()
  await expect(turnBox(dm)).toHaveCount(0)
}

/** The whole text is drawn, none of it cut off or under an "…", and inside its tab. */
async function expectReadable(tab: Locator) {
  const name = tab.locator('.combat-tab-name')
  const cut = await name.evaluate((e) => {
    const text = document.createRange()
    text.selectNodeContents(e)
    const [t, b] = [text.getBoundingClientRect(), e.getBoundingClientRect()]
    return { sideways: t.right > b.right + 1 || t.left < b.left - 1, below: e.scrollHeight > e.clientHeight + 1 || t.bottom > b.bottom + 1 }
  })
  expect(cut).toEqual({ sideways: false, below: false })
  expect(inside(await box(name), await box(tab))).toBe(true)
  expect(parseFloat(await name.evaluate((e) => getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(12)
}

for (const size of [[1280, 800], [1910, 1070]] as const)
  test(`during Combat the turn and what is selected each have a tab, at ${size.join('x')}`, () =>
    withApp(async (app, dm) => {
      await fight(app, dm, size)
      await expect(combatTabs(dm)).toHaveCount(0)
      await expect(turnBox(dm)).toBeVisible()

      await pick(dm, 'Goblin 1')
      await onDetails(dm, 'Goblin 1')
      await expect(turnTab(dm)).toHaveText(DRAGON)

      // Looks: one low bar right under the turn buttons, across the column, the tabs side by side with the ✕ in the Details' own.
      const looks = async (open: Locator, other: Locator, under: Locator) => {
        const [column, foot, bar, turn, details, close, below] = await Promise.all([combatColumn(dm), dm.locator('.tracker-foot'), combatTabs(dm), turnTab(dm), detailsTab(dm), clearSelection(dm), under].map(box))
        expect(bar.width).toBeCloseTo(column.width - 2, 0)
        expect(Math.abs(bar.y - bottom(foot))).toBeLessThan(2)
        expect(bar.height).toBeGreaterThan(24)
        expect(bar.height).toBeLessThan(40)
        expect(Math.abs(below.y - bottom(bar))).toBeLessThan(2)
        for (const part of [turn, details, close]) expect(inside(part, bar)).toBe(true)
        expect(details.x).toBeGreaterThanOrEqual(right(turn))
        expect(close.x).toBeGreaterThanOrEqual(right(details))
        expect(close.x - right(details)).toBeLessThan(6)
        expect(close.width).toBeGreaterThan(14)
        expect((await box(turnTab(dm).locator('svg'))).width).toBeGreaterThan(10)
        await expect(open.locator('..')).toHaveCSS('background-color', await themeColour(dm, 'accent-soft'))
        await expect(open.locator('..')).toHaveCSS('border-top-color', await themeColour(dm, 'accent'))
        await expect(open).toHaveCSS('color', await themeColour(dm, 'text'))
        await expect(other.locator('..')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
        await expect(other).toHaveCSS('color', await themeColour(dm, 'muted'))
        for (const tab of [open, other]) await expectReadable(tab)
      }
      await looks(detailsTab(dm), turnTab(dm), selectedDetailsBox(dm))
      // The tab names it, so the Details do not say it again.
      await expect(selectedDetails(dm).getByRole('heading', { level: 2 })).toHaveCount(0)
      await shot(dm, `details-${size[0]}`)

      // The turn is one click away, and back.
      await turnTab(dm).click()
      await onTurn(dm)
      await expect(turnBox(dm).getByRole('button', { name: /^Action 2/ })).toBeVisible()
      await expect(row(dm, 'Goblin 1')).toHaveClass(/selected/)
      await looks(turnTab(dm), detailsTab(dm), turnBox(dm))
      await shot(dm, `turn-${size[0]}`)
      await detailsTab(dm).click()
      await onDetails(dm, 'Goblin 1')

      // Its row shows them too, selected already or not.
      await turnTab(dm).click()
      await pick(dm, 'Goblin 1')
      await onDetails(dm, 'Goblin 1')
      await turnTab(dm).click()
      await pick(dm, 'Aria')
      await onDetails(dm, 'Aria')

      // The ✕ and Esc go back to the turn alone, from either tab.
      await clearSelection(dm).click()
      await expect(combatTabs(dm)).toHaveCount(0)
      await expect(turnBox(dm)).toBeVisible()
      await pick(dm, 'Aria')
      await turnTab(dm).click()
      await dm.keyboard.press('Escape')
      await expect(combatTabs(dm)).toHaveCount(0)
      await expect(turnBox(dm)).toBeVisible()
      await expect(row(dm, 'Aria')).not.toHaveClass(/selected/)
    }))

test('a turn change leaves the selection and the open tab alone, and the turn’s tab names the new turn', () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    await pick(dm, 'Goblin 2')
    for (const check of [() => onDetails(dm, 'Goblin 2'), () => onTurn(dm)]) {
      await check()
      for (const key of ['n', 'n', 'Shift+N']) {
        const before = await active(dm)
        await dm.keyboard.press(key)
        await expect.poll(() => active(dm)).not.toBe(before)
        await expect(turnTab(dm)).toHaveText((await active(dm))!)
        await check()
        await expect(row(dm, 'Goblin 2')).toHaveClass(/selected/)
      }
      await turnTab(dm).click()
    }
  }))

test('a drag of the selected Token leaves the turn’s tab open; a click on it or another Token shows its Details', () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    const [big, small, empty] = await onScreen(dm, [{ x: 700, y: 200 }, { x: 825, y: 525 }, { x: 1000, y: 400 }])
    await dm.mouse.click(big.x, big.y)
    await onDetails(dm, DRAGON)
    await turnTab(dm).click()
    await dm.mouse.move(big.x, big.y)
    await dm.mouse.down()
    await dm.mouse.move(big.x + 60, big.y + 40, { steps: 5 })
    await dm.mouse.up()
    await expect(dm.locator('.token-readout')).toContainText('Moved')
    await onTurn(dm)
    // A click on it, where it now is, shows them, and so does one on another.
    await dm.mouse.click(big.x + 60, big.y + 40)
    await onDetails(dm, DRAGON)
    await turnTab(dm).click()
    await dm.mouse.click(small.x, small.y)
    await onDetails(dm, 'Goblin 3')
    await dm.mouse.click(empty.x, empty.y)
    await expect(combatTabs(dm)).toHaveCount(0)
    await expect(turnBox(dm)).toBeVisible()
  }))

test('a row clicked at the foot of the turn order, on its name or in its ±HP box, stays in view as its Details open, and the active row comes back with the turn', () =>
  withApp(async (app, dm) => {
    // The Dragon first, so what is clicked is far under it; each Goblin's Details take all the room they can get.
    const { tokens } = await setTable(app, dm, [1280, 800], [{ statBlock: dragon, at: { x: 800, y: 200 } }, ...Array.from({ length: 8 }, (_, i) => ({ statBlock: { ...goblin, actions: features('Action', 6) }, at: { x: 525 + 50 * i, y: 600 } }))], [])
    await dispatch(dm, { type: 'startCombat', tokenIds: tokens, initiatives: Object.fromEntries(tokens.map((id, i) => [id, 20 - i])) })
    /** The rows whole between the tracker's header and its turn buttons. */
    const whole = async () => {
      const [head, foot] = [await box(dm.locator('.tracker-header')), await box(dm.locator('.tracker-foot'))]
      const all = await tracker(dm).locator('.tracker-row').evaluateAll((rows) => rows.map((r) => ({ name: r.getAttribute('aria-label')!, top: r.getBoundingClientRect().top, bottom: r.getBoundingClientRect().bottom })))
      return all.filter((r) => r.top >= bottom(head) - 1 && r.bottom <= foot.y + 1).map((r) => r.name)
    }
    const first = DRAGON
    await turnTo(dm, first)
    for (const part of ['.row-name', '.hp-box']) {
      await dm.keyboard.press('Escape')
      await expect(turnBox(dm)).toBeVisible()
      await expect.poll(whole).toContain(first)
      const last = (await whole()).at(-1)!
      await row(dm, last).locator(part).click()
      await onDetails(dm, last)
      await settled(dm)
      await mapFollowed(dm)
      expect(await whole(), `${last}, clicked on its ${part}`).toContain(last)
      expect(await whole(), 'the test needs the active row out of view').not.toContain(first)
      await shot(dm, `clicked-row${part}`)
      // The turn's tab has its row in view again, and a section that opens there keeps it so.
      await turnTab(dm).click()
      await expect.poll(whole).toContain(first)
      await openTurnSection(dm, 'Legendary')
      await expect.poll(whole).toContain(first)
      await turnSectionBar(dm, 'Legendary').click()
    }
  }))

test('several Tokens are selected and Grouped as before, with the tab of the one clicked', () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    await pick(dm, 'Goblin 1')
    await turnTab(dm).click()
    await pick(dm, 'Goblin 3', ['Control'])
    await onDetails(dm, 'Goblin 3')
    for (const name of ['Goblin 1', 'Goblin 3']) await expect(row(dm, name)).toHaveClass(/selected/)
    await expect(row(dm, 'Goblin 2')).not.toHaveClass(/selected/)
    // From the turn's tab too.
    await turnTab(dm).click()
    await dm.keyboard.press('g')
    await expect(tracker(dm).locator('.group-header')).toHaveCount(1)
    await onTurn(dm)
  }))

test('both names are whole at the narrowest column, and a longer one ends in … beside a short one that stays whole', () =>
  withApp(async (app, dm) => {
    await setDetailsWidth(dm, 280)
    await table(app, dm)
    await dispatch(dm, { type: 'addToken', statBlock: dragon, at: { x: 300, y: 500 } })
    await dispatch(dm, { type: 'startCombat' })
    await turnTo(dm, DRAGON)
    const fits = async () => {
      const [bar, turn, details, close] = await Promise.all([combatTabs(dm), turnTab(dm), detailsTab(dm), clearSelection(dm)].map(box))
      expect(bar.width).toBeCloseTo(280, 0)
      for (const part of [turn, details, close]) expect(inside(part, bar)).toBe(true)
      expect(apart(turn, details) && apart(details, close)).toBe(true)
    }
    for (const name of ['Goblin 1', 'Ancient Red Dragon 2', DRAGON]) {
      await pick(dm, name)
      await onDetails(dm, name)
      await fits()
      await expectReadable(turnTab(dm))
      await expectReadable(detailsTab(dm))
      await shot(dm, `narrow-${name}`)
    }
    const long = 'Bartholomew Featherstonehaugh the Third of Waterdeep, Keeper of Keys'
    await dispatch(dm, { type: 'addPc', name: long })
    await pick(dm, 'Goblin 1')
    await turnTo(dm, long)
    await fits()
    await expectReadable(detailsTab(dm))
    await expect(turnTab(dm)).toHaveAttribute('title', new RegExp(long))
    const name = turnTab(dm).locator('.combat-tab-name')
    expect(await name.evaluate((e) => getComputedStyle(e).webkitLineClamp)).toBe('2')
    expect((await box(combatTabs(dm))).height).toBeLessThan(50)
    await shot(dm, 'narrow-long')
  }))

test('during Combat the name, colour, hide, delete and move are folded, and stay as the DM leaves them', () =>
  withApp(async (app, dm) => {
    await table(app, dm)
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name: 'Cellar' }), [...solidPng(400, 400, [90, 60, 60])])
    await dm.locator('.map-tab').filter({ hasText: 'Lair' }).getByRole('tab').click()
    await expect(row(dm, 'Goblin 1')).toBeVisible()
    const details = selectedDetails(dm)
    const controls = [
      details.getByRole('textbox', { name: 'Token name' }),
      details.getByRole('textbox', { name: 'Token Label' }),
      details.getByLabel('Colour', { exact: true }),
      details.getByRole('button', { name: 'Hidden from players' }),
      details.getByRole('button', { name: 'Delete Token' }),
      details.getByRole('button', { name: 'Move to Map…' }),
    ]
    const removePc = details.getByRole('button', { name: 'Remove PC' })

    // Outside Combat: no tabs, no fold, everything there.
    await pick(dm, 'Goblin 1')
    await expect(details.getByRole('heading', { level: 2 })).toContainText('Goblin 1')
    await expect(combatTabs(dm)).toHaveCount(0)
    await expect(detailsFold(dm)).toHaveCount(0)
    for (const control of controls) await expect(control).toBeVisible()
    await shot(dm, 'outside-combat')

    await dispatch(dm, { type: 'startCombat' })
    await onDetails(dm, 'Goblin 1')
    const fold = detailsFold(dm)
    await expect(fold).toHaveText('Name, colour, hide, delete, move')
    await expect(fold).toHaveAttribute('aria-expanded', 'false')
    for (const control of controls) await expect(control).toHaveCount(0)
    // Looks: one muted line under the HP, above the Stat Block, which is in view.
    const [bar, hp, saves, all] = await Promise.all([fold, details.locator('.hp-fields').first(), details.locator('.token-stat-block'), selectedDetailsBox(dm)].map(box))
    expect(bar.height).toBeGreaterThanOrEqual(18)
    expect(bar.height).toBeLessThan(30)
    expect(bar.y).toBeGreaterThanOrEqual(bottom(hp))
    expect(saves.y).toBeGreaterThanOrEqual(bottom(bar))
    expect(inside(bar, all)).toBe(true)
    expect(saves.y).toBeLessThan(bottom(all))
    expect((await box(fold.locator('svg'))).width).toBeGreaterThan(6)
    await expect(fold).toHaveCSS('color', await themeColour(dm, 'muted'))
    await expect(fold).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    // Its tab has no room for the unsent tag, so it is beside the bar.
    const unsent = await box(details.locator('.unsent-tag'))
    expect(unsent.x).toBeGreaterThanOrEqual(right(bar))
    expect(Math.abs(unsent.y + unsent.height / 2 - bar.y - bar.height / 2)).toBeLessThan(3)
    await shot(dm, 'folded')

    // Opened it has them all, under the bar, and stays open for the next one selected, a PC too, until folded.
    await unfoldDetails(dm)
    for (const control of controls) {
      await expect(control).toBeVisible()
      expect((await box(control)).y).toBeGreaterThanOrEqual(bottom(await box(fold)))
    }
    await shot(dm, 'unfolded')
    await pick(dm, 'Aria')
    await expect(fold).toHaveText('Name, colour, remove')
    await expect(removePc).toBeVisible()
    await turnTab(dm).click()
    await detailsTab(dm).click()
    await expect(removePc).toBeVisible()
    await fold.click()
    await expect(removePc).toHaveCount(0)
    await expect(details.getByRole('textbox', { name: 'PC name Aria' })).toHaveCount(0)
    await shot(dm, 'pc-folded')
    await pick(dm, 'Goblin 2')
    await expect(controls[0]).toHaveCount(0)

    // What the DM needs to know or do now is not in the fold.
    await details.getByRole('button', { name: 'Take Goblin 2 out of combat' }).click()
    const add = details.getByRole('button', { name: 'Add to combat' })
    await expect(add).toBeVisible()
    await expect(controls[0]).toHaveCount(0)
    await expect(details).toContainText('Under Fog')
    await shot(dm, 'not-in-combat')
    await add.click()
    await expect(details.getByRole('button', { name: 'Take Goblin 2 out of combat' })).toBeVisible()

    // Combat over: unfolded, no tabs, from the turn's tab too.
    await turnTab(dm).click()
    await dispatch(dm, { type: 'endCombat' })
    await expect(combatTabs(dm)).toHaveCount(0)
    await expect(details.getByRole('heading', { level: 2 })).toContainText('Goblin 2')
    await expect(detailsFold(dm)).toHaveCount(0)
    for (const control of controls) await expect(control).toBeVisible()
  }))

test('with the Combat Tracker closed the Turn bar has the turn, and the Details are under it without tabs', () =>
  withApp(async (app, dm) => {
    await fight(app, dm)
    await pick(dm, 'Goblin 1')
    await turnTab(dm).click()
    await dm.keyboard.press('t')
    await expect(turnBar(dm)).toContainText(DRAGON)
    await expect(combatTabs(dm)).toHaveCount(0)
    await expect(selectedDetails(dm).getByRole('heading', { level: 2 })).toContainText('Goblin 1')
    await expect(detailsFold(dm)).toHaveAttribute('aria-expanded', 'false')
    expect(Math.abs((await box(selectedDetailsBox(dm))).y - bottom(await box(turnBar(dm))))).toBeLessThan(2)
    await shot(dm, 'closed-tracker')
    // Open again it is as the DM left it.
    await dm.keyboard.press('t')
    await onTurn(dm)
    await dm.keyboard.press('t')
    await clearSelection(dm).click()
    await expect(selectedDetails(dm)).toHaveCount(0)
    await expect(turnBar(dm)).toBeVisible()
  }))
