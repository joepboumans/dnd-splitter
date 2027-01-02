import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, cutOff, inside, onTopAt, right, themeColour, windowBox, type Box } from './boxes'
import { closeVault } from './dmPanels'
import { boardCard, boardFrame, openBoard, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, typedText, withBoards } from './storyBoards'

// The right-click menus of a Story Board (#527): of an empty spot and of its cards. What the tools ask is in storyBoardTools.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' })))

const BIG: [number, number] = [1920, 1080]
const fileOf = (folder: string, path = SALT_ROAD) => readFileSync(join(folder, path), 'utf8')
const nodesOf = (text: string) => JSON.parse(text).nodes as { id: string; type: string; text?: string; file?: string; url?: string; x: number; y: number; width: number; height: number }[]
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
const canvasOf = (win: Locator) => win.locator('.board-canvas')
const picked = (win: Locator) => win.locator('.react-flow__node.selected')
const spotMenu = (dm: Page) => dm.getByRole('menu', { name: 'Story Board menu', exact: true })
const entry = (menu: Locator, name: string) => menu.getByRole('menuitem', { name, exact: true })
/** An empty spot of the demo board, between its upper Frames and the lower one. */
const emptySpot = async (win: Locator) => {
  const [above, under] = [await box(boardFrame(win, 'The old forest')), await box(boardFrame(win, 'The reef'))]
  return { x: right(above) - 120, y: (bottom(above) + under.y) / 2 }
}
const rightClick = (dm: Page, { x, y }: { x: number; y: number }) => dm.mouse.click(x, y, { button: 'right' })
/** At the lower edge of a card, clear of its name and of the links on the demo's cards. */
const lowIn = async (card: Locator) => box(card).then((b) => ({ x: middle(b).x, y: bottom(b) - 4 }))
const pickCard = async (dm: Page, card: Locator) => lowIn(card).then(({ x, y }) => dm.mouse.click(x, y))
/** Whether a menu looks as one: its entries whole in it, under each other, large enough to press, and nothing cut off. */
async function looksLikeAMenu(dm: Page, menu: Locator) {
  const m = await box(menu)
  expect(inside(m, await windowBox(dm))).toBe(true)
  await expect(menu).toHaveCSS('background-color', await themeColour(dm, 'panel'))
  let under = m.y
  for (const item of await menu.getByRole('menuitem').all()) {
    const b = await box(item)
    expect(inside(b, m)).toBe(true)
    expect(b.y).toBeGreaterThanOrEqual(under)
    expect(b.height).toBeGreaterThanOrEqual(26)
    expect(await onTopAt(item, middle(b))).toBe(true)
    under = bottom(b)
  }
  expect(await cutOff(menu)).toEqual([])
}

test('a right-click on an empty spot offers the tools right there, whole inside the DM View at every edge (#527)', () =>
  withBoards(SALT_ROAD_NOTES, [1280, 800], async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await win.getByRole('button', { name: 'Full screen' }).click()
    const menu = spotMenu(dm)
    const spot = await emptySpot(win)
    await pickCard(dm, boardCard(win, 'Lamp Keepers'))
    await expect(picked(win)).toHaveCount(1)
    await rightClick(dm, spot)
    await expect(menu).toBeVisible()
    // What was picked is let go of: the menu is not about that.
    await expect(picked(win)).toHaveCount(0)
    expect(await menu.getByRole('menuitem').allTextContents()).toEqual(['Text', 'Note or image…', 'New Note', 'Web page…'])
    await looksLikeAMenu(dm, menu)
    const m = await box(menu)
    expect(Math.hypot(m.x - spot.x, m.y - spot.y)).toBeLessThan(8)
    expect(m.width).toBeGreaterThanOrEqual(190)
    await shot(dm, 'spot-menu')

    // A press beside it only closes it.
    await dm.mouse.click(spot.x, spot.y - 40)
    await expect(menu).toHaveCount(0)
    await expect(win).toBeVisible()

    // Text goes right where the mouse was, and is typed in at once.
    await rightClick(dm, spot)
    await entry(menu, 'Text').click()
    await dm.keyboard.type('Right there')
    await expect(typedText(win)).toHaveText('Right there')
    const b = await box(win.locator('.board-card.text', { has: dm.getByRole('textbox') }))
    expect(Math.hypot(middle(b).x - spot.x, middle(b).y - spot.y)).toBeLessThan(4)
    await dm.keyboard.press('Escape')
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)!.text).toBe('Right there')
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)

    // So do the others; the search opens in the menu's place.
    await rightClick(dm, spot)
    await entry(menu, 'Note or image…').click()
    await expect(menu).toHaveCount(0)
    const search = dm.getByRole('dialog', { name: 'Note or image', exact: true })
    await expect(search.getByRole('combobox')).toBeFocused()
    const s = await box(search)
    // It is wider, so the edge of the DM View moves it a little.
    expect(Math.hypot(s.x - m.x, s.y - m.y)).toBeLessThan(10)
    expect(inside(s, await windowBox(dm))).toBe(true)
    await dm.keyboard.type('bram')
    await dm.keyboard.press('Enter')
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)!.file).toBe('Story/Bram the guide.md')
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)
    await rightClick(dm, spot)
    await entry(menu, 'Web page…').click()
    await expect(dm.getByRole('dialog', { name: 'Web page', exact: true }).getByRole('textbox')).toBeFocused()
    await dm.keyboard.press('Escape')
    await rightClick(dm, spot)
    await entry(menu, 'New Note').click()
    await expect(typedText(win)).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)!.file).toBe('Story/New Note.md')
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)

    // At the edges; where the menu is then, no second one opens over it, nor the board's for the column or the title bar.
    const area = await box(canvasOf(win))
    for (const at of [
      { x: right(area) - 6, y: bottom(area) - 6 },
      { x: right(area) - 6, y: area.y + 6 },
      { x: area.x + 6, y: bottom(area) - 6 },
    ]) {
      await rightClick(dm, at)
      await expect(menu).toHaveCount(1)
      await looksLikeAMenu(dm, menu)
      await rightClick(dm, middle(await box(entry(menu, 'Text'))))
      await expect(menu).toHaveCount(1)
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
    }
    for (const at of [middle(await box(win.getByRole('toolbar', { name: 'Story Board tools' }))), { x: area.x + area.width / 2, y: area.y - 12 }]) {
      await rightClick(dm, at)
      await expect(menu).toHaveCount(0)
    }
    await expect(win).toBeVisible()
  }))

test('the Menu key and Shift+F10 open it with nothing picked, the arrows and Enter use it, and the board has the keyboard after (#527)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    await win.focus()
    const menu = spotMenu(dm)
    const area = await box(canvasOf(win))
    for (const key of ['ContextMenu', 'Shift+F10']) {
      await dm.keyboard.press(key)
      await expect(entry(menu, 'Text')).toBeFocused()
      await looksLikeAMenu(dm, menu)
      expect(inside(await box(menu), area)).toBe(true)
      for (const [press, name] of [['ArrowDown', 'Note or image…'], ['Tab', 'New Note'], ['ArrowUp', 'Note or image…'], ['Shift+Tab', 'Text'], ['ArrowUp', 'Web page…'], ['ArrowDown', 'Text']]) {
        await dm.keyboard.press(press)
        await expect(entry(menu, name)).toBeFocused()
      }
      // Its keys are its own, and Esc closes only the menu.
      for (const press of ['j', 'l', 'Delete', 'Control+z']) await dm.keyboard.press(press)
      await expect(entry(menu, 'Text')).toBeFocused()
      if (key === 'ContextMenu') await shot(dm, 'spot-menu-keys')
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(win).toBeFocused()
    }
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)

    // A card comes in sight and clear of the others, whichever it is; Ctrl+Z works right after.
    const others = await win.getByRole('article').all()
    for (const [downs, name] of [[0, 'Text'], [1, 'Bram the guide'], [2, 'New Note'], [3, 'Web page example.com']] as [number, string][]) {
      await dm.keyboard.press('Shift+F10')
      for (let i = 0; i < downs; i++) await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('Enter')
      await expect(menu).toHaveCount(0)
      if (name === 'Text') await dm.keyboard.type('By the keys')
      if (['Text', 'New Note'].includes(name)) {
        await expect(typedText(win)).toBeFocused()
        await dm.keyboard.press('Escape')
      } else {
        await expect(dm.locator('.board-menu input')).toBeFocused()
        await dm.keyboard.type(name.startsWith('Web') ? 'https://www.example.com/tides' : 'bram')
        await dm.keyboard.press('Enter')
      }
      const made = boardCard(win, name).last()
      await expect(made).toBeFocused()
      await expect(picked(win)).toHaveCount(1)
      await expect(canvasOf(win)).not.toHaveAttribute('data-moving')
      const b = await box(made)
      expect(inside(b, area), name).toBe(true)
      for (const other of others) expect(apart(b, await box(other)), name).toBe(true)
      await expect.poll(() => nodesOf(fileOf(folder))).toHaveLength(nodesOf(SALT_ROAD_BOARD).length + 1)
      await dm.keyboard.press('Control+z')
      await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)
      await expect(win.getByRole('article')).toHaveCount(others.length)
    }
  }))
