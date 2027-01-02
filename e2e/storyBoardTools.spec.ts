import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, inside, onTopAt, right, themeColour, type Box } from './boxes'
import { closeVault } from './dmPanels'
import { boardFrame, openBoard, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, showAll, typedText, withBoards, zoomOf, zoomTo } from './storyBoards'

// The tool column of a Story Board (#527): what each tool puts on the board, and where. Its right-click menus are in storyBoardMenus.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' })))

const BIG: [number, number] = [1920, 1080]
const fileOf = (folder: string, path = SALT_ROAD) => readFileSync(join(folder, path), 'utf8')
const nodesOf = (text: string) => JSON.parse(text).nodes as { id: string; type: string; text?: string; file?: string; url?: string; x: number; y: number; width: number; height: number }[]
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
const column = (win: Locator) => win.getByRole('toolbar', { name: 'Story Board tools' })
const tool = (win: Locator, name: string) => column(win).getByRole('button', { name, exact: true })
const canvasOf = (win: Locator) => win.locator('.board-canvas')
const picked = (win: Locator) => win.locator('.react-flow__node.selected')
/** An empty spot of the demo board, between its upper Frames and the lower one. */
const emptySpot = async (win: Locator) => {
  const [above, under] = [await box(boardFrame(win, 'The old forest')), await box(boardFrame(win, 'The reef'))]
  return { x: right(above) - 120, y: (bottom(above) + under.y) / 2 }
}

const TOOLS = ['Select', 'Text']

for (const [size, full] of [[BIG, false], [[1280, 800], false], [[1280, 800], true]] as [[number, number], boolean][])
  test(`the tool column stands halfway up the left of the board and covers nothing after Show all, at ${size[0]}${full ? ' in full screen' : ''} (#527)`, () =>
    withBoards(SALT_ROAD_NOTES, size, async (dm) => {
      const win = await openBoard(dm, SALT_ROAD)
      await closeVault(dm)
      if (full) await win.getByRole('button', { name: 'Full screen' }).click()
      const tools = column(win)
      const clear = async () => {
        const at = await box(tools)
        const shown = win.locator('.board-card, .board-frame, .board-frame-title, .board-name span, .board-line-text').filter({ visible: true })
        for (const other of await shown.all()) expect(apart(at, await box(other)), (await other.textContent())!).toBe(true)
      }
      await showAll(win).click()
      await expect(canvasOf(win)).not.toHaveAttribute('data-moving')
      await clear()
      const [at, area] = [await box(tools), await box(canvasOf(win))]
      expect(at.x - area.x).toBeCloseTo(12, 0)
      expect(Math.abs(middle(at).y - middle(area).y)).toBeLessThan(1.5)
      expect(at.width).toBeCloseTo(46, 0)
      await expect(tools).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      expect(await tools.getByRole('button').evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')))).toEqual(TOOLS)
      let under = at.y
      for (const button of await tools.getByRole('button').all()) {
        const b = await box(button)
        expect([b.width, b.height]).toEqual([36, 36])
        expect(b.y).toBeGreaterThan(under)
        under = bottom(b)
        expect(inside(b, at)).toBe(true)
        const icon = await box(button.locator('svg'))
        expect(icon.width).toBeCloseTo(19, 0)
        expect(Math.hypot(middle(icon).x - middle(b).x, middle(icon).y - middle(b).y)).toBeLessThan(1)
        expect(await onTopAt(button, middle(b))).toBe(true)
      }
      await expect(tool(win, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await expect(tool(win, 'Select')).toHaveCSS('background-color', await themeColour(dm, 'accent'))
      await expect(tool(win, 'Text')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
      await shot(dm, `column-${size[0]}${full ? '-full' : ''}`)
      if (!full) return
      // Wheel and double-click on it are not the board's.
      const zoom = await zoomOf(win)
      await dm.mouse.move(at.x + 2, at.y + 2)
      await dm.mouse.wheel(0, -300)
      await dm.mouse.dblclick(at.x + 2, at.y + 2)
      await expect(typedText(win)).toHaveCount(0)
      expect(await zoomOf(win)).toBe(zoom)
    }))

test('the Text tool puts a card where the DM clicks next, over a card too, and then Select is back; Esc puts a tool away (#527)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const pane = win.locator('.react-flow__pane')
    await expect(pane).toHaveCSS('cursor', 'grab')
    await tool(win, 'Text').click()
    await expect(tool(win, 'Text')).toHaveAttribute('aria-pressed', 'true')
    await expect(tool(win, 'Text')).toHaveCSS('background-color', await themeColour(dm, 'accent'))
    await expect(tool(win, 'Select')).toHaveAttribute('aria-pressed', 'false')
    await expect(pane).toHaveCSS('cursor', 'crosshair')
    await expect(win.getByRole('article').first()).toHaveCSS('cursor', 'crosshair')
    await shot(dm, 'tool-in-hand')

    // Esc puts it away, with what is picked, before it closes the window.
    await dm.keyboard.press('Escape')
    await expect(tool(win, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(pane).toHaveCSS('cursor', 'grab')
    await expect(win).toBeVisible()
    const spot = await emptySpot(win)
    await dm.mouse.click(spot.x, spot.y)
    await expect(typedText(win)).toHaveCount(0)

    // A hand that is not quite steady clicks too, and a drag still moves the board and leaves the tool in hand.
    await tool(win, 'Text').click()
    const forest = await box(boardFrame(win, 'The old forest'))
    await dm.mouse.move(spot.x, spot.y)
    await dm.mouse.down()
    await dm.mouse.move(spot.x + 30, spot.y + 20, { steps: 4 })
    await dm.mouse.up()
    await expect.poll(async () => (await box(boardFrame(win, 'The old forest'))).x - forest.x).toBeCloseTo(30, 0)
    await expect(typedText(win)).toHaveCount(0)
    await expect(tool(win, 'Text')).toHaveAttribute('aria-pressed', 'true')
    const at = await emptySpot(win)
    await dm.mouse.move(at.x, at.y)
    await dm.mouse.down()
    await dm.mouse.move(at.x + 2, at.y + 1)
    await dm.mouse.up()
    await expect(typedText(win)).toBeFocused()
    await expect(tool(win, 'Select')).toHaveAttribute('aria-pressed', 'true')
    const zoom = await zoomOf(win)
    const card = win.locator('.board-card.text', { has: dm.getByRole('textbox') })
    const b = await box(card)
    expect(Math.hypot(middle(b).x - at.x, middle(b).y - at.y)).toBeLessThan(4)
    expect(Math.abs(b.width - 220 * zoom) + Math.abs(b.height - 64 * zoom)).toBeLessThan(2)
    await dm.keyboard.type('High tide')
    await dm.keyboard.press('Escape')
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)).toMatchObject({ type: 'text', text: 'High tide', width: 220, height: 64 })
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)

    // On a web page's card the click is the tool's, and opens nothing.
    await tool(win, 'Text').click()
    const web = middle(await box(win.getByRole('button', { name: 'example.com' })))
    await dm.mouse.click(web.x, web.y)
    await expect(typedText(win)).toBeFocused()
    await expect(dm.locator('.toast')).toHaveCount(0)
    await dm.keyboard.type('Over it')
    await dm.keyboard.press('Escape')
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)!.text).toBe('Over it')
    await expect(picked(win)).toHaveCount(1)

    // A double-click with it makes one card, not two.
    await dm.keyboard.press('Control+z')
    await tool(win, 'Text').click()
    await dm.mouse.dblclick(at.x, at.y)
    await dm.keyboard.type('Once')
    await dm.keyboard.press('Escape')
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)!.text).toBe('Once')
    expect(nodesOf(fileOf(folder))).toHaveLength(nodesOf(SALT_ROAD_BOARD).length + 1)
  }))

test('from afar a card of the tool column comes at its full size to be typed in, clear of the column (#527)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    await zoomTo(dm, win, 0.3)
    await tool(win, 'Text').click()
    const at = await box(canvasOf(win))
    await dm.mouse.click(at.x + 30, at.y + 40)
    await expect(typedText(win)).toBeFocused()
    await expect.poll(() => zoomOf(win)).toBe(1)
    expect(apart(await box(win.locator('.board-typing')), await box(column(win)))).toBe(true)
    await dm.keyboard.press('Escape')

    // One that is half under the column comes clear of it too.
    const card = win.getByRole('article', { name: 'Ilse, harbour master', exact: true })
    await showAll(win).click()
    await zoomTo(dm, win, 1, card)
    const b = await box(card)
    await dm.mouse.move(at.x + at.width / 2, at.y + 20)
    await dm.mouse.down()
    await dm.mouse.move(at.x + at.width / 2 + (at.x + 20 - b.x), at.y + 20 + (middle(at).y - middle(b).y), { steps: 4 })
    await dm.mouse.up()
    await expect.poll(async () => apart(await box(card), await box(column(win)))).toBe(false)
    // Under its name, which would open the Note in its own window.
    await dm.mouse.dblclick(right(await box(card)) - 20, bottom(await box(card)) - 5)
    await expect(typedText(win)).toBeFocused()
    await expect.poll(async () => apart(await box(card), await box(column(win)))).toBe(true)
  }))
