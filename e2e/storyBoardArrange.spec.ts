import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { bottom, box, right, themeColour, type Box } from './boxes'
import { closeVault, helpDialog, noteWindow, openNotes, sendBox, toolButton, undoButton, vaultRow, vaultWindow } from './dmPanels'
import { showTableViewWindow } from './electronApp'
import { dragEntry } from './notesFolder'
import { boardCard, boardFrame, boardLine, boardWindow, canvas, line, noteCard, openBoard, pressToMove, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, showAll, textCard, typedText, withBoards, zoomOf } from './storyBoards'

// Arranging the cards of a Story Board (#525), by mouse and by keyboard. How it is saved when other things happen is in storyBoardSaving.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png` })))

const BIG: [number, number] = [1920, 1080]
const fileOf = (folder: string, path = SALT_ROAD) => readFileSync(join(folder, path), 'utf8')
/** Where a card is in the file: undefined when it isn't. */
const placeOf = (text: string, id: string): Box | undefined => {
  const node = JSON.parse(text).nodes.find((n: { id: string }) => n.id === id)
  return node && { x: node.x, y: node.y, width: node.width, height: node.height }
}
/** The board's text with the numbers a card has in it replaced. */
const withPlace = (text: string, id: string, to: Partial<Box>) => {
  const was = placeOf(text, id)!
  const numbers = ({ x, y, width, height }: Box) => `"x":${x},"y":${y},"width":${width},"height":${height}`
  const at = text.indexOf(`"id":"${id}"`)
  return text.slice(0, at) + text.slice(at).replace(numbers(was), numbers({ ...was, ...to }))
}
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
/** Where to take hold of a card: low in it, clear of its name. */
const lowIn = async (card: Locator) => box(card).then((b) => ({ x: b.x + b.width / 2, y: bottom(b) - 14 }))

/** Presses the mouse at `from`, moves it by so many pixels and lets go, unless `hold`. */
async function dragBy(dm: Page, from: { x: number; y: number }, [dx, dy]: [number, number], { hold = false } = {}) {
  await dm.mouse.move(from.x, from.y)
  await dm.mouse.down()
  // A drag starts a few pixels on, as the mouse crosses them.
  await dm.mouse.move(from.x + Math.sign(dx) * 4, from.y)
  await dm.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 })
  await dm.mouse.move(from.x + dx, from.y + dy, { steps: 4 })
  if (!hold) await dm.mouse.up()
}
const picked = (win: Locator) => win.locator('.react-flow__node.selected')
const pickedNames = (win: Locator) => picked(win).evaluateAll((all) => all.map((n) => n.querySelector('article')!.getAttribute('aria-label')))
const corners = (win: Locator) => win.locator('.react-flow__resize-control.handle').filter({ visible: true })
const opacity = (of: Locator) => of.evaluate((el) => {
  let all = 1
  for (let at: Element | null = el; at; at = at.parentElement) all *= Number(getComputedStyle(at).opacity)
  return Math.round(all * 100) / 100
})
/** An empty spot of the board, in its lower right corner. */
const emptySpot = async (win: Locator) => box(win.locator('.board-canvas')).then((b) => ({ x: right(b) - 20, y: bottom(b) - 14 }))

test('a click picks a card: it gets corners and lies on top, what it isn’t joined to fades, and Esc or a click on an empty spot ends that (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const witch = boardCard(win, 'The Reef Witch')
    const at = await lowIn(witch)
    await dm.mouse.click(at.x, at.y)
    await expect(picked(win)).toHaveCount(1)
    const accent = await themeColour(dm, 'accent')
    await expect(witch).toHaveCSS('border-top-color', accent)
    await expect(corners(win)).toHaveCount(4)
    const card = await box(witch)
    for (const corner of await corners(win).all()) {
      const c = await box(corner)
      // As large on the screen at any zoom under 100%, and on a corner of the card.
      expect(Math.abs(c.width - 9)).toBeLessThan(0.5)
      const m = middle(c)
      expect(Math.min(Math.abs(m.x - card.x), Math.abs(m.x - right(card)))).toBeLessThan(2)
      expect(Math.min(Math.abs(m.y - card.y), Math.abs(m.y - bottom(card)))).toBeLessThan(2)
      await expect(corner).toHaveCSS('background-color', accent)
    }
    // Lamp Keepers and the bell are joined to it, in their own colours; Bram isn't.
    for (const name of ['The Reef Witch', 'Lamp Keepers', 'The drowned bell']) await expect.poll(() => opacity(boardCard(win, name))).toBe(1)
    await expect.poll(() => opacity(boardCard(win, 'Bram the guide'))).toBe(0.38)
    await expect.poll(() => opacity(boardLine(win, 'witch-bell'))).toBe(1)
    await expect.poll(() => opacity(boardLine(win, 'ilse-ferry'))).toBe(0.25)
    await expect(win.getByText('wants it back')).toBeVisible()
    await expect(win.getByText('asks for help')).toBeHidden()
    expect(await opacity(boardFrame(win, 'The old forest'))).toBe(1)
    await shot(dm, 'picked-1920')

    await dm.keyboard.press('Escape')
    await expect(picked(win)).toHaveCount(0)
    await expect(corners(win)).toHaveCount(0)
    await expect.poll(() => opacity(boardCard(win, 'Bram the guide'))).toBe(1)
    await expect.poll(() => opacity(boardLine(win, 'ilse-ferry'))).toBe(1)
    await expect(win.getByText('asks for help')).toBeVisible()
    await expect(witch).not.toHaveCSS('border-top-color', accent)

    await dm.mouse.click(at.x, at.y)
    await expect(picked(win)).toHaveCount(1)
    const empty = await emptySpot(win)
    await dm.mouse.click(empty.x, empty.y)
    await expect(picked(win)).toHaveCount(0)
    await expect.poll(() => opacity(boardCard(win, 'Bram the guide'))).toBe(1)
    // With nothing picked Esc closes the window, and all this changed nothing.
    await dm.keyboard.press('Escape')
    await expect(win).toHaveCount(0)
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)
  }))

test('dragging any part of a card moves it with its lines, on top of the others, and only its place changes in the file; Ctrl+Z takes it back in one step (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const bram = boardCard(win, 'Bram the guide')
    const before = await box(bram)
    const zoom = await zoomOf(win)
    const ends = () => boardLine(win, 'bram-watch').getAttribute('d')
    const lineBefore = await ends()
    // By its name: that opens the Note on a click, and not now. Over the picture, which comes later in the file.
    const [dx, dy] = [(await box(boardCard(win, 'The old watch.png'))).x + 20 - before.x, 30]
    await dragBy(dm, middle(before), [dx, dy], { hold: true })
    await expect.poll(async () => Math.abs((await box(bram)).x - before.x - dx)).toBeLessThan(5)
    await expect.poll(ends).not.toBe(lineBefore)
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)
    const over = middle(await box(bram))
    expect(await bram.evaluate((el, { x, y }) => document.elementsFromPoint(x, y).find((e) => e.closest('article'))!.closest('article') === el, over)).toBe(true)
    await shot(dm, 'dragging')
    await dm.mouse.up()
    await expect(noteWindow(dm, 'Bram the guide')).toHaveCount(0)

    await expect.poll(() => fileOf(folder)).not.toBe(SALT_ROAD_BOARD)
    const now = placeOf(fileOf(folder), 'bram')!
    expect(Math.abs(now.x - (1230 + dx / zoom))).toBeLessThan(6)
    expect(Math.abs(now.y - (106 + dy / zoom))).toBeLessThan(2)
    const moved = withPlace(SALT_ROAD_BOARD, 'bram', { x: now.x, y: now.y })
    expect(fileOf(folder)).toBe(moved)

    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)
    await expect.poll(async () => Math.abs((await box(bram)).x - before.x)).toBeLessThan(1)
    await expect.poll(ends).toBe(lineBefore)
    await dm.keyboard.press('Control+Shift+z')
    await expect.poll(() => fileOf(folder)).toBe(moved)
    await dm.keyboard.press('Control+z')
    await dm.keyboard.press('Control+y')
    await expect.poll(() => fileOf(folder)).toBe(moved)

    // Its window closed, there is nothing left to take back.
    await win.getByRole('button', { name: 'Close' }).click()
    await expect(win).toHaveCount(0)
    await openBoard(dm, SALT_ROAD)
    await win.focus()
    await dm.keyboard.press('Control+z')
    await expect(boardCard(win, 'Bram the guide')).toBeVisible()
    expect(fileOf(folder)).toBe(moved)
  }))

test('Shift+drag picks several cards, which move together in one step; Del takes them off with their lines and leaves the Notes (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const [keepers, witch] = [await box(boardCard(win, 'Lamp Keepers')), await box(boardCard(win, 'The Reef Witch'))]
    await dm.keyboard.down('Shift')
    await dragBy(dm, { x: right(witch) + 12, y: witch.y + 40 }, [keepers.x + 20 - right(witch) - 12, keepers.y + 10 - witch.y - 40], { hold: true })
    const drawn = win.locator('.react-flow__selection')
    await expect(drawn).toHaveCSS('border-top-color', await themeColour(dm, 'accent'))
    await shot(dm, 'picking-several')
    await dm.mouse.up()
    await dm.keyboard.up('Shift')
    await expect.poll(async () => (await pickedNames(win)).sort()).toEqual(['Lamp Keepers', 'The Reef Witch'])
    // Nothing fades, has corners or lies over the cards; their lines aren't picked.
    await expect(corners(win)).toHaveCount(0)
    expect(await opacity(boardCard(win, 'Bram the guide'))).toBe(1)
    await expect(win.locator('.react-flow__edge.selected')).toHaveCount(0)
    await expect(win.locator('.react-flow__nodesselection-rect')).toBeHidden()
    await shot(dm, 'several')

    await dragBy(dm, await lowIn(boardCard(win, 'The Reef Witch')), [60, 20])
    await expect.poll(() => placeOf(fileOf(folder), 'witch')!.x).toBeGreaterThan(850)
    const [a, b] = [placeOf(fileOf(folder), 'witch')!, placeOf(fileOf(folder), 'keepers')!]
    expect([a.x - 850, a.y - 620]).toEqual([b.x - 880, b.y - 320])
    const moved = withPlace(withPlace(SALT_ROAD_BOARD, 'witch', a), 'keepers', b)
    expect(fileOf(folder)).toBe(moved)

    await dm.keyboard.press('Delete')
    await expect(boardCard(win, 'The Reef Witch')).toHaveCount(0)
    await expect(boardCard(win, 'Lamp Keepers')).toHaveCount(0)
    await expect(dm.getByRole('alertdialog')).toHaveCount(0)
    for (const id of ['watch-keepers', 'keepers-witch', 'witch-bell']) await expect(boardLine(win, id)).toHaveCount(0)
    const without = (text: string) => text.split('\n').filter((l) => !/"(witch|keepers)"/.test(l)).join('\n')
    await expect.poll(() => fileOf(folder)).toBe(without(moved))
    for (const note of ['The Reef Witch', 'Lamp Keepers']) expect(existsSync(join(folder, `Story/${note}.md`))).toBe(true)

    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(moved)
    await expect(boardCard(win, 'Lamp Keepers')).toBeVisible()
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)

    // A click on one of several picks that one; Backspace takes nothing off.
    await dm.keyboard.down('Shift')
    await dragBy(dm, { x: right(witch) + 12, y: witch.y + 40 }, [keepers.x + 20 - right(witch) - 12, keepers.y + 10 - witch.y - 40])
    await dm.keyboard.up('Shift')
    await expect(picked(win)).toHaveCount(2)
    const at = await lowIn(boardCard(win, 'The Reef Witch'))
    await dm.mouse.click(at.x, at.y)
    await expect.poll(() => pickedNames(win)).toEqual(['The Reef Witch'])
    await dm.keyboard.press('Backspace')
    await expect(boardCard(win, 'The Reef Witch')).toBeVisible()
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)
  }))

test('a corner of a picked card resizes it, to no less than 120 by 44, in one step; a low one shows only its name meanwhile (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const ferry = boardCard(win, 'The missing ferry')
    const at = await lowIn(ferry)
    await dm.mouse.click(at.x, at.y)
    await expect(corners(win)).toHaveCount(4)
    const zoom = await zoomOf(win)
    const corner = { x: right(await box(ferry)), y: bottom(await box(ferry)) }
    await dragBy(dm, corner, [40 * zoom, -100 * zoom])
    await expect.poll(() => fileOf(folder)).not.toBe(SALT_ROAD_BOARD)
    const size = placeOf(fileOf(folder), 'ferry')!
    expect(Math.abs(size.width - 300)).toBeLessThan(3)
    expect(Math.abs(size.height - 230)).toBeLessThan(3)
    expect(fileOf(folder)).toBe(withPlace(SALT_ROAD_BOARD, 'ferry', { width: size.width, height: size.height }))
    // Its lines leave from its new sides.
    const end = await boardLine(win, 'ferry-bell').evaluate((path: SVGPathElement) => path.getPointAtLength(0).matrixTransform(path.getScreenCTM()!).y)
    expect(Math.abs(end - bottom(await box(ferry)))).toBeLessThan(2)

    // By the other corner, smaller than it can be.
    const first = await box(ferry)
    await dragBy(dm, { x: first.x, y: first.y }, [first.width + 50, first.height + 50], { hold: true })
    await expect(ferry).toHaveClass(/only-name/)
    await expect(ferry).not.toContainText('Left at dusk')
    await shot(dm, 'resized-small')
    await dm.mouse.up()
    await expect.poll(() => placeOf(fileOf(folder), 'ferry')).toMatchObject({ width: 120, height: 44 })
    const small = placeOf(fileOf(folder), 'ferry')!
    expect([small.x + small.width, small.y + small.height]).toEqual([size.x + size.width, size.y + size.height])
    await dm.keyboard.press('Control+z')
    await expect.poll(() => placeOf(fileOf(folder), 'ferry')).toEqual(size)
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)
    await expect(ferry).toContainText('Left at dusk')
  }))

test('the wheel scrolls a picked card while the mouse is on its text, and zooms anywhere else; Ctrl+wheel always zooms (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const ferry = boardCard(win, 'The missing ferry')
    const text = ferry.locator('.board-text')
    const scrolled = () => text.evaluate((el) => el.scrollTop)
    const wheel = async (by: number) => {
      const [zoom, top] = [await zoomOf(win), await scrolled()]
      await dm.mouse.wheel(0, by)
      await expect.poll(async () => (await zoomOf(win)) !== zoom || (await scrolled()) !== top).toBe(true)
      return { zoomed: (await zoomOf(win)) !== zoom, scrolled: (await scrolled()) !== top }
    }
    const at = middle(await box(ferry))
    await dm.mouse.move(at.x, at.y)
    expect(await wheel(-60)).toEqual({ zoomed: true, scrolled: false })
    await dm.mouse.click(at.x, at.y)
    await expect(picked(win)).toHaveCount(1)
    expect(await wheel(60)).toEqual({ zoomed: false, scrolled: true })
    await dm.keyboard.down('Control')
    expect(await wheel(60)).toEqual({ zoomed: true, scrolled: false })
    await dm.keyboard.up('Control')
    await pressToMove(showAll(win))
    const empty = await emptySpot(win)
    await dm.mouse.move(empty.x, empty.y)
    expect(await wheel(60)).toEqual({ zoomed: true, scrolled: false })
  }))

const ROW = canvas(
  [
    noteCard('one', 'One.md', [0, 0, 260, 120]),
    textCard('two', 'Two', [300, 0, 220, 64]),
    // Far out of view at 100%.
    noteCard('three', 'Three.md', [6000, 2000, 260, 120]),
  ],
  [line('one', 'three')],
)
const ROW_FILES = { 'Row.canvas': ROW, 'One.md': 'First.\n', 'Three.md': 'Third.\n' }

test('Tab goes through the cards in the file’s order, bringing each into view, and then on; the arrow keys move the one it picked (#525)', () =>
  withBoards(ROW_FILES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, 'Row.canvas')
    await closeVault(dm)
    // At 100%, at the first two: the third isn't drawn.
    const canvasAt = await box(win.locator('.board-canvas'))
    const one = boardCard(win, 'One')
    await dm.mouse.move(middle(await box(one)).x, middle(await box(one)).y)
    await dm.mouse.wheel(0, -2000)
    await expect.poll(() => zoomOf(win)).toBeGreaterThan(1)
    await expect(boardCard(win, 'Three')).toHaveCount(0)
    const zoom = await zoomOf(win)

    await win.getByRole('button', { name: 'Close' }).focus()
    await dm.keyboard.press('Tab')
    await expect(one).toBeFocused()
    expect(await pickedNames(win)).toEqual(['One'])
    await expect(one).toHaveCSS('outline-style', 'solid')
    await expect(one).toHaveCSS('outline-color', await themeColour(dm, 'accent'))
    await shot(dm, 'tab')
    await dm.keyboard.press('Tab')
    await expect(boardCard(win, 'Text')).toBeFocused()
    await dm.keyboard.press('Tab')
    const three = boardCard(win, 'Three')
    await expect(three).toBeFocused()
    await expect.poll(async () => {
      const at = await box(three)
      return at.x >= canvasAt.x && right(at) <= right(canvasAt) && at.y >= canvasAt.y && bottom(at) <= bottom(canvasAt)
    }).toBe(true)
    expect(await zoomOf(win)).toBe(zoom)
    await dm.keyboard.press('Shift+Tab')
    await expect(boardCard(win, 'Text')).toBeFocused()
    await dm.keyboard.press('Tab')
    await expect(three).toBeFocused()

    // Held down, the keys make one step for Undo.
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight']) await dm.keyboard.down(key)
    expect(fileOf(folder, 'Row.canvas')).toBe(ROW)
    await dm.keyboard.up('ArrowRight')
    await expect.poll(() => placeOf(fileOf(folder, 'Row.canvas'), 'three')).toEqual({ x: 6036, y: 2000, width: 260, height: 120 })
    await dm.keyboard.press('ArrowUp')
    await expect.poll(() => placeOf(fileOf(folder, 'Row.canvas'), 'three')!.y).toBe(1988)
    await dm.keyboard.press('Control+z')
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder, 'Row.canvas')).toBe(ROW)

    // Panned out of view it keeps the keyboard.
    const empty = { x: canvasAt.x + 30, y: bottom(canvasAt) - 30 }
    await dm.mouse.move(empty.x, empty.y)
    await dm.keyboard.press('ArrowDown')
    await expect.poll(() => placeOf(fileOf(folder, 'Row.canvas'), 'three')!.y).toBe(2012)
    await showAll(win).click()
    await three.focus()

    await dm.keyboard.press('Tab')
    const outside = () => dm.evaluate(() => !document.activeElement!.closest('.item-window') && document.activeElement !== document.body)
    await expect.poll(outside).toBe(true)
    await dm.keyboard.press('Shift+Tab')
    await expect(three).toBeFocused()
    await dm.keyboard.press('Shift+Tab')
    await dm.keyboard.press('Shift+Tab')
    await expect(one).toBeFocused()
    await dm.keyboard.press('Shift+Tab')
    await expect(win.getByRole('button', { name: 'Close' })).toBeFocused()
  }))

test('a key pressed in a Story Board never reaches the Map, but those that open the Vault, Search all and the help do (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm) => {
    // Something to Send, and a step to undo.
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] }))
    await expect(undoButton(dm)).toBeEnabled()
    await showTableViewWindow(dm)
    const unsent = sendBox(dm).getByRole('button', { name: 'Send to table' })
    await expect(unsent).toBeVisible()
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const at = await lowIn(boardCard(win, 'The Reef Witch'))
    const pressAll = async (enter = ['Enter']) => {
      for (const key of ['r', 'f', 't', 'n', 'g', 'v', '+', '[', ...enter, 'ArrowLeft', 'Delete', 'Control+z', 'Control+z', 'Control+y', 'F7']) await dm.keyboard.press(key)
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await expect(unsent).toBeVisible()
      await expect(undoButton(dm)).toBeEnabled()
      await expect(dm.locator('.combat-column-card')).toHaveCount(0)
    }
    await win.focus()
    await pressAll()
    await dm.mouse.click(at.x, at.y)
    await expect(picked(win)).toHaveCount(1)
    // On a picked card Enter begins to type (#526), in which they are letters.
    await pressAll([])
    await dm.mouse.click(at.x, at.y)
    await dm.keyboard.press('Enter')
    await expect(typedText(win)).toBeFocused()
    await pressAll()
    await expect(typedText(win)).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect(typedText(win)).toHaveCount(0)

    await dm.keyboard.press('l')
    await expect(vaultWindow(dm)).toBeVisible()
    await win.focus()
    await dm.keyboard.press('l')
    await expect(vaultWindow(dm)).toHaveCount(0)
    await dm.keyboard.press('j')
    await expect(vaultWindow(dm)).toBeVisible()
    await win.focus()
    await dm.keyboard.press('Control+Space')
    const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
    await expect(search).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(search).toHaveCount(0)
    await win.focus()
    await dm.keyboard.press('?')
    await expect(helpDialog(dm)).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(helpDialog(dm)).toHaveCount(0)
    await expect(win).toBeVisible()

    // On the Map they work again.
    await win.getByRole('button', { name: 'Close' }).click()
    await expect(win).toHaveCount(0)
    await dm.evaluate(() => (document.activeElement as HTMLElement).blur())
    await dm.keyboard.press('Enter')
    await expect(unsent).toHaveCount(0)
  }))

test('a Note or image dragged from the Vault becomes a card where it is dropped, and doesn’t go through to the Map; the other windows fade meanwhile (#525)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Loose.md': 'A loose thought.\n', 'Chapter 2.canvas': '{}' }, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await openNotes(dm)
    await dm.locator('[data-path="Loose.md"]').click()
    const other = noteWindow(dm, 'Loose')
    await expect(other).toBeVisible()
    const empty = await emptySpot(win).then(({ x, y }) => ({ x: x - 160, y: y - 120 }))
    const zoom = await zoomOf(win)
    // The board's point under the mouse, from a card whose place is known.
    const ilse = await box(boardCard(win, 'Ilse, harbour master'))
    const spot = { x: 30 + (empty.x - ilse.x) / zoom, y: 50 + (empty.y - ilse.y) / zoom }

    await dragEntry(dm, 'Loose', empty, { hold: true })
    await expect.poll(() => opacity(other)).toBe(0.25)
    expect(await opacity(win)).toBe(1)
    await shot(dm, 'dropping')
    await dm.mouse.up()
    const card = boardCard(win, 'Loose')
    await expect(card).toContainText('A loose thought.')
    await expect.poll(() => opacity(other)).toBe(1)
    const added = JSON.parse(fileOf(folder)).nodes.at(-1)
    expect(added).toEqual({ id: expect.stringMatching(/^[0-9a-f]{16}$/), type: 'file', file: 'Loose.md', x: expect.any(Number), y: expect.any(Number), width: 260, height: 220 })
    expect(Math.abs(added.x + 130 - spot.x)).toBeLessThan(2)
    expect(Math.abs(added.y + 110 - spot.y)).toBeLessThan(2)
    await expect.poll(async () => Math.abs(middle(await box(card)).x - empty.x)).toBeLessThan(2)
    // No Note Pin on the Map, and the new card stands out by nothing but its place.
    await expect(dm.locator('.note-pin')).toHaveCount(0)
    await expect(picked(win)).toHaveCount(0)
    await shot(dm, 'dropped')

    // The keyboard is the board's now, so Ctrl+Z takes the card off and not what the tree did last.
    await dm.keyboard.press('Control+z')
    await expect(card).toHaveCount(0)
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)
    await dragEntry(dm, 'The old watch.png', { x: empty.x - 300, y: empty.y })
    await expect.poll(() => JSON.parse(fileOf(folder)).nodes.at(-1)).toMatchObject({ file: 'Story/The old watch.png', width: 260, height: 180 })
    // Another Story Board is a card with its name, no higher than that needs.
    await dragEntry(dm, 'Chapter 2', { x: empty.x - 300, y: empty.y })
    await expect.poll(() => JSON.parse(fileOf(folder)).nodes.at(-1)).toMatchObject({ file: 'Chapter 2.canvas', width: 260, height: 60 })
    await expect(boardCard(win, 'Chapter 2').locator('svg')).toBeVisible()
    await expect(dm.locator('.note-pin')).toHaveCount(0)
    await shot(dm, 'dropped-board')
  }))

test('while a Stat Block is placed a Story Board fades and lets clicks through to the Map (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm) => {
    const win = await openBoard(dm, SALT_ROAD)
    await vaultWindow(dm).getByRole('group', { name: 'Sections' }).getByRole('button', { name: 'Stat Blocks', exact: true }).click()
    await vaultRow(dm, 'Goblin').getByRole('button', { name: 'Place Goblin' }).click()
    await expect.poll(() => opacity(win)).toBe(0.25)
    const at = middle(await box(win))
    expect(await win.evaluate((el, { x, y }) => el.contains(document.elementFromPoint(x, y)), at)).toBe(false)
    await dm.keyboard.press('Escape')
    await expect.poll(() => opacity(win)).toBe(1)
    await expect(boardWindow(dm, 'The salt road')).toBeVisible()
  }))
