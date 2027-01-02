import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { bottom, box, cutOff, inside, onTopAt, right, themeColour, windowBox, type Box } from './boxes'
import { closeVault, helpDialog, noteWindow, undoButton, vaultFold, vaultWindow } from './dmPanels'
import { text } from './noteInWindow'
import { boardCard, canvas, noteCard, openBoard, openFromTree, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, showAll, textCard, typedText, withBoards, zoomOf, zoomTo } from './storyBoards'

// Typing on the cards of a Story Board (#526). What becomes of the text when something goes wrong is in storyBoardTypingSaved.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' })))

const BIG: [number, number] = [1920, 1080]
const BOARD = 'Story/Typing.canvas'
const fileOf = (folder: string, path = BOARD) => readFileSync(join(folder, path), 'utf8')
const nodesOf = (text: string) => JSON.parse(text).nodes as { id: string; type: string; text?: string; x: number; y: number; width: number; height: number }[]
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
/** Low in a card, clear of its name and of the links on the demo's cards. */
const lowIn = async (card: Locator) => box(card).then((b) => ({ x: b.x + b.width / 2, y: bottom(b) - 14 }))
const doubleClick = async (dm: Page, card: Locator) => lowIn(card).then(({ x, y }) => dm.mouse.dblclick(x, y))
/** An empty spot of the board, in its lower right corner. */
const emptySpot = async (win: Locator) => box(win.locator('.board-canvas')).then((b) => ({ x: right(b) - 20, y: bottom(b) - 14 }))
const picked = (win: Locator) => win.locator('.react-flow__node.selected')

/** Where a word is drawn in an editor. */
const wordIn = (editor: Locator, word: string): Promise<Box> =>
  editor.evaluate((el, word) => {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const at = node.textContent!.indexOf(word)
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(node, at)
      range.setEnd(node, at + word.length)
      const { x, y, width, height } = range.getBoundingClientRect()
      return { x, y, width, height }
    }
    throw new Error(`No ${word}`)
  }, word)
/** The cursor as it is drawn. */
const cursor = (dm: Page): Promise<Box> =>
  dm.evaluate(() => {
    const { x, y, width, height } = getSelection()!.getRangeAt(0).getBoundingClientRect()
    return { x, y, width, height }
  })

for (const zoom of [0.6, 1, 2])
  test(`at ${zoom * 100}% the lists, the cursor, a click in the text and selecting with the mouse are where the text is (#526)`, () =>
    withBoards({ [BOARD]: canvas([textCard('t', 'The first line here\n\nAnother line of text\n\nand the last', [0, 0, 260, 160]), noteCard('n', 'Story/Ferry.md', [300, 0, 260, 220])]), 'Story/Ferry.md': 'Left at dusk.\n' }, BIG, async (dm) => {
      const win = await openBoard(dm, BOARD)
      await closeVault(dm)
      const card = boardCard(win, 'Text')
      await zoomTo(dm, win, zoom, card)
      const editor = typedText(win)
      await doubleClick(dm, card)
      await expect(editor).toBeFocused()

      /** A click right behind a word puts the cursor there. */
      const click = async (word: string, at: number) => {
        const w = await wordIn(editor, word)
        await dm.mouse.click(right(w), w.y + w.height / 2)
        await dm.keyboard.type('!')
        await expect(editor).toContainText(`${word}!`)
        await dm.keyboard.press('Backspace')
        const c = await cursor(dm)
        expect(Math.abs(c.x - right(w))).toBeLessThan(2 * at + 1)
        expect(Math.abs(c.y - w.y)).toBeLessThan(2 * at + 1)
      }
      await click('Another', zoom)

      // Selecting leaves the card where it is.
      const place = await box(card)
      const [from, to] = [await wordIn(editor, 'first'), await wordIn(editor, 'here')]
      await dm.mouse.move(from.x + 1, middle(from).y)
      await dm.mouse.down()
      await dm.mouse.move(from.x + 20, middle(from).y, { steps: 4 })
      await dm.mouse.move(right(to) - 1, middle(to).y, { steps: 4 })
      await dm.mouse.up()
      const selected = () => dm.evaluate(() => getSelection()!.toString())
      expect(await selected()).toBe('first line here')
      // Also on from the cursor, with Shift: that draws no box around cards.
      await dm.mouse.click(from.x + 1, middle(from).y)
      await dm.keyboard.down('Shift')
      await dm.mouse.click(right(to) - 1, middle(to).y)
      await dm.keyboard.up('Shift')
      expect(await selected()).toBe('first line here')
      await expect(win.locator('.react-flow__selection')).toHaveCount(0)
      expect(await box(card)).toEqual(place)

      const list = dm.locator('.cm-tooltip-autocomplete')
      for (const [typed, option] of [['/head', 'Heading 1'], ['[[', 'Ferry']] as const) {
        await dm.keyboard.press('Control+End')
        await dm.keyboard.press('Enter')
        await dm.keyboard.type(typed, { delay: 40 })
        await expect(list.getByRole('option').filter({ hasText: option }).first()).toBeVisible()
        await shot(dm, `list-${typed === '[[' ? 'link' : 'slash'}-${zoom * 100}`)
        const [l, c] = [await box(list), await cursor(dm)]
        // Under the line, or over it where there is no room; whole, over the card, and as large at any zoom.
        expect(Math.min(Math.abs(l.y - bottom(c)), Math.abs(bottom(l) - c.y))).toBeLessThan(12)
        expect(Math.abs(l.x - c.x)).toBeLessThan(40 * zoom + 20)
        expect(inside(l, await windowBox(dm))).toBe(true)
        expect(await onTopAt(list, { x: l.x + 20, y: bottom(l) - 12 })).toBe(true)
        expect(l.width).toBeGreaterThan(240)
        await expect(list).toHaveCSS('background-color', await themeColour(dm, 'panel'))
        // A press on its edge is still in the list.
        await dm.mouse.click(l.x + l.width / 2, l.y + 2)
        await expect(editor).toBeFocused()
        await dm.keyboard.press('Escape')
        await expect(list).toHaveCount(0)
        await expect(editor).toBeFocused()
      }

      // Zoomed while the DM types, which goes on.
      const other = zoom === 1 ? 1.7 : 1
      await zoomTo(dm, win, other, card)
      await expect(editor).toBeFocused()
      await click('Another', other)
    }))

test('a double-click on an empty spot makes a text card there to type in; a click outside it saves it in one step of Undo, and nothing typed makes no card (#526)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const cards = await win.getByRole('article').count()
    const spot = await box(win.locator('.board-canvas')).then((b) => ({ x: right(b) - 150, y: bottom(b) - 70 }))
    await dm.mouse.dblclick(spot.x, spot.y)
    const editor = typedText(win)
    await expect(editor).toBeFocused()
    await expect(win.getByRole('article')).toHaveCount(cards + 1)
    const card = win.getByRole('article').last()
    const [b, zoom] = [await box(card), await zoomOf(win)]
    expect(Math.abs(b.width - 220 * zoom) + Math.abs(b.height - 64 * zoom)).toBeLessThan(2)
    expect(Math.abs(middle(b).x - spot.x) + Math.abs(middle(b).y - spot.y)).toBeLessThan(3)
    await expect(card).toHaveCSS('border-top-color', await themeColour(dm, 'accent'))
    await expect(editor).toHaveCSS('caret-color', await themeColour(dm, 'accent'))
    await expect(win.getByRole('toolbar', { name: 'Formatting' })).toHaveCount(0)
    await expect(win.locator('.note-format-bar')).toHaveCount(0)

    await dm.keyboard.type('The tide turns at **six**')
    await expect(win.locator('.item-window-title')).toHaveText('The salt road •')
    await expect(win.locator('.cm-editor')).toHaveCount(1)
    await shot(dm, 'typing-new-text')
    expect(fileOf(folder, SALT_ROAD)).toBe(SALT_ROAD_BOARD)
    const empty = await emptySpot(win)
    await dm.mouse.click(empty.x, empty.y)
    await expect(editor).toHaveCount(0)
    await expect(card.locator('strong')).toHaveText('six')
    await expect(win.locator('.item-window-title')).toHaveText('The salt road')
    await expect.poll(() => nodesOf(fileOf(folder, SALT_ROAD)).at(-1)).toMatchObject({ type: 'text', text: 'The tide turns at **six**', width: 220, height: 64 })

    // No click on the board first.
    await dm.mouse.dblclick(spot.x, spot.y)
    await expect(editor).toBeFocused()
    await dm.keyboard.type('!')
    await dm.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await dm.keyboard.press('Control+z')
    await expect.poll(() => nodesOf(fileOf(folder, SALT_ROAD)).at(-1)!.text).toBe('The tide turns at **six**')
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder, SALT_ROAD)).toBe(SALT_ROAD_BOARD)
    await expect(win.getByRole('article')).toHaveCount(cards)
    await dm.keyboard.press('Control+Shift+z')
    await expect.poll(() => nodesOf(fileOf(folder, SALT_ROAD)).at(-1)!.text).toBe('The tide turns at **six**')
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder, SALT_ROAD)).toBe(SALT_ROAD_BOARD)

    for (const typed of ['', '  ']) {
      await dm.mouse.dblclick(spot.x, spot.y)
      await expect(editor).toBeFocused()
      if (typed) await dm.keyboard.type(typed)
      await dm.keyboard.press('Escape')
      await expect(win.getByRole('article')).toHaveCount(cards)
    }
    // The keyboard is the board's, which has nothing picked: this closes it.
    await dm.keyboard.press('Escape')
    await expect(win).toHaveCount(0)
    expect(fileOf(folder, SALT_ROAD)).toBe(SALT_ROAD_BOARD)
  }))

test('a double-click on a Note’s card types in the Note itself: Esc saves it and leaves the window open, every card and window of it shows it, and the board’s Undo leaves it (#526)', () =>
  withBoards(
    { [BOARD]: canvas([noteCard('a', 'Story/Ferry.md', [0, 0, 260, 220]), noteCard('b', 'Story/Ferry.md', [300, 0, 260, 220]), textCard('t', 'See:\n\n![[Ferry]]', [0, 260, 260, 160])]), 'Story/Ferry.md': '---\nkind: ship\n---\n# Ferry\n\nLeft at dusk.\n' },
    BIG,
    async (dm, folder) => {
      await openFromTree(dm, 'Story/Ferry.md')
      const win = await openBoard(dm, BOARD)
      const own = noteWindow(dm, 'Ferry')
      await closeVault(dm)
      const [a, b] = [boardCard(win, 'Ferry').nth(0), boardCard(win, 'Ferry').nth(1)]
      const before = await box(a)
      const read = await wordIn(a, 'Left')
      await doubleClick(dm, a)
      const editor = typedText(win)
      await expect(editor).toBeFocused()
      // One editor; the card stays as large, with its name over the text, which is as large as before.
      await expect(win.locator('.cm-editor')).toHaveCount(1)
      await expect(b.locator('.cm-editor')).toHaveCount(0)
      await expect(win.locator('.note-format-bar')).toHaveCount(0)
      expect(await box(a)).toEqual(before)
      expect((await box(editor)).y).toBeGreaterThanOrEqual(bottom(await box(a.getByRole('button', { name: 'Ferry' }))) - 1)
      const typed = await wordIn(editor, 'Left')
      expect(Math.abs(typed.width - read.width) + Math.abs(typed.x - read.x)).toBeLessThan(2)
      expect(await cutOff(a.locator('.board-typing'))).toEqual([])

      await dm.keyboard.type('Nine aboard.')
      await shot(dm, 'typing-note')
      await expect(b).not.toContainText('Nine aboard.')
      await dm.keyboard.press('Escape')
      await expect(win).toBeVisible()
      await expect(editor).toHaveCount(0)
      const saved = '---\nkind: ship\n---\n# Ferry\n\nLeft at dusk.\nNine aboard.'
      await expect.poll(() => fileOf(folder, 'Story/Ferry.md')).toBe(saved)
      for (const shows of [a, b, win.locator('.board-card.text'), text(own)]) await expect(shows).toContainText('Nine aboard.')
      // The card is picked and has the keyboard; the board has no step for what is in the Note.
      await expect(a).toBeFocused()
      await dm.keyboard.press('Control+z')
      await dm.keyboard.press('ArrowRight')
      await expect.poll(() => nodesOf(fileOf(folder)).find((n) => n.id === 'a')!.x).toBe(12)
      expect(fileOf(folder, 'Story/Ferry.md')).toBe(saved)

      await dm.keyboard.press('Escape')
      await expect(picked(win)).toHaveCount(0)
      await expect(win).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(win).toHaveCount(0)
      await expect(own).toBeVisible()
    },
  ))

test('Enter types in the picked card; a small Note card opens first; an image opens in its own window, and so does a Note with unsaved edits there (#526)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const bram = boardCard(win, 'Bram the guide')
    const zoom = await zoomOf(win)
    // By its name a double-click opens the Note in a window of its own.
    await dm.mouse.click(...(await lowIn(boardCard(win, 'The Reef Witch')).then(({ x, y }) => [x, y] as const)))
    await dm.keyboard.press('Enter')
    const editor = typedText(win)
    await expect(editor).toBeFocused()
    await dm.keyboard.type('She waits.')
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf(folder, 'Story/The Reef Witch.md')).toBe(`${SALT_ROAD_NOTES['Story/The Reef Witch.md']}She waits.`)
    expect(fileOf(folder, SALT_ROAD)).toBe(SALT_ROAD_BOARD)

    await box(bram).then((b) => dm.mouse.dblclick(b.x + 4, bottom(b) - 4))
    await expect(editor).toBeFocused()
    await expect(bram).not.toHaveClass(/only-name/)
    const open = await box(bram)
    expect(Math.abs(open.width - 260 * zoom) + Math.abs(open.height - 220 * zoom)).toBeLessThan(2)
    await expect(editor).toContainText('Afraid of the dark.')
    await dm.keyboard.type('Asks 2 gp.')
    await shot(dm, 'typing-small-note-opened')
    const empty = await emptySpot(win)
    await dm.mouse.click(empty.x, empty.y)
    await expect.poll(() => fileOf(folder, 'Story/Bram the guide.md')).toBe('Afraid of the dark.\nAsks 2 gp.')
    await expect.poll(() => nodesOf(fileOf(folder, SALT_ROAD)).find((n) => n.id === 'bram')).toMatchObject({ x: 1230, y: 106, width: 260, height: 220 })
    // Opening it is the board's, what is typed the Note's.
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder, SALT_ROAD)).toBe(SALT_ROAD_BOARD)
    await expect(bram).toHaveClass(/only-name/)
    expect(fileOf(folder, 'Story/Bram the guide.md')).toBe('Afraid of the dark.\nAsks 2 gp.')

    const image = noteWindow(dm, 'The old watch.png')
    await doubleClick(dm, boardCard(win, 'The old watch.png'))
    await expect(image.getByRole('img')).toBeVisible()
    await expect(image.getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')
    await image.getByRole('button', { name: 'Close' }).click()

    await openFromTree(dm, 'Story/Ilse, harbour master.md')
    await vaultFold(dm).click()
    const own = noteWindow(dm, 'Ilse, harbour master')
    await text(own).click()
    await dm.keyboard.type('Mine. ')
    await showAll(win).click()
    await box(boardCard(win, 'Ilse, harbour master')).then((b) => dm.mouse.dblclick(b.x + 4, bottom(b) - 4))
    await expect.poll(() => own.evaluate((el) => el.contains(document.activeElement))).toBe(true)
    expect(Number(await own.evaluate((el) => el.style.zIndex))).toBeGreaterThan(Number(await win.evaluate((el) => el.style.zIndex)))
    await expect(editor).toHaveCount(0)
    await expect(text(own)).toContainText('Mine.')
    await expect(boardCard(win, 'Ilse, harbour master')).toHaveClass(/only-name/)
    expect(fileOf(folder, SALT_ROAD)).toBe(SALT_ROAD_BOARD)
  }))

test('while typing, Ctrl+Z undoes the typing and never the board or the Map, and the board’s own keys are the text’s; Tab goes on to the next card (#526)', () =>
  withBoards({ [BOARD]: canvas([textCard('t', 'Salt', [0, 0, 260, 100]), noteCard('n', 'Story/Ferry.md', [300, 0, 260, 220])]), 'Story/Ferry.md': '# Ferry\n\nLeft at dusk.\n' }, BIG, async (dm, folder) => {
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] }))
    const win = await openBoard(dm, BOARD)
    await closeVault(dm)
    const before = fileOf(folder)
    const card = boardCard(win, 'Text')
    const undo = undoButton(dm)
    await expect(undo).toBeEnabled()
    // A step of the board to keep.
    await dm.mouse.click(...(await lowIn(card).then(({ x, y }) => [x, y] as const)))
    await dm.keyboard.press('ArrowDown')
    await expect.poll(() => fileOf(folder)).not.toBe(before)
    const moved = fileOf(folder)

    await dm.keyboard.press('Enter')
    const editor = typedText(win)
    await expect(editor).toBeFocused()
    await dm.keyboard.type(' road')
    await expect(editor).toHaveText('Salt road')
    await dm.keyboard.press('Control+z')
    await expect(editor).toHaveText('Salt')
    for (let i = 0; i < 3; i++) await dm.keyboard.press('Control+z')
    await expect(editor).toHaveText('Salt')
    await expect(win.locator('.item-window-title')).toHaveText('Typing')
    await dm.keyboard.press('Control+y')
    await expect(editor).toHaveText('Salt road')
    // The DM View's own Undo would take the Area away.
    await expect(undo).toBeEnabled()

    // Keys of the board, the Vault and the Map.
    const place = await box(card)
    for (const key of ['ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) await dm.keyboard.press(key)
    await dm.keyboard.press('End')
    await dm.keyboard.type(' JLR?')
    await dm.keyboard.press('Backspace')
    await dm.keyboard.press('Home')
    await dm.keyboard.press('Delete')
    await expect(editor).toHaveText('alt road JLR')
    expect(await box(card)).toEqual(place)
    await expect(dm.getByRole('dialog', { name: 'Vault', exact: true })).toHaveCount(0)
    expect(fileOf(folder)).toBe(moved)

    await dm.keyboard.press('Tab')
    await expect(editor).toHaveCount(0)
    await expect(boardCard(win, 'Ferry')).toBeFocused()
    await expect.poll(() => fileOf(folder)).toBe(moved.replace('"Salt"', '"alt road JLR"'))
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(moved)
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(before)

    // Ctrl+S saves and goes on.
    await dm.keyboard.press('Enter')
    await expect(editor).toBeFocused()
    await dm.keyboard.type('Nine aboard.')
    await dm.keyboard.press('Control+s')
    await expect.poll(() => fileOf(folder, 'Story/Ferry.md')).toBe('# Ferry\n\nLeft at dusk.\nNine aboard.')
    await expect(editor).toBeFocused()
    await expect(win.locator('.item-window-title')).toHaveText('Typing')
  }))

test('a link picked from the list, a Library item and its card show in a text card as in a Note once the DM stops typing (#526)', () =>
  withBoards({ [BOARD]: canvas([textCard('t', 'Ask', [0, 0, 340, 420]), noteCard('n', 'Story/Ferry.md', [400, 0, 260, 220])]), 'Story/Ferry.md': 'Left at dusk.\n' }, BIG, async (dm, folder) => {
    await dm.evaluate(() => window.dndSplitter.library({ type: 'addCustomCondition', entry: { name: 'Seasick', description: 'Poisoned while on deck.' } }))
    const win = await openBoard(dm, BOARD)
    await closeVault(dm)
    const card = boardCard(win, 'Text')
    await doubleClick(dm, card)
    const editor = typedText(win)
    await expect(editor).toBeFocused()
    const list = dm.locator('.cm-tooltip-autocomplete')
    await dm.keyboard.type(' [[', { delay: 40 })
    await expect(list).toBeVisible()
    await dm.keyboard.type('Fer', { delay: 40 })
    // By the mouse, in the list outside the card.
    await list.getByRole('option').filter({ hasText: 'Ferry' }).click()
    await expect(editor).toBeFocused()
    await dm.keyboard.type(' about [[@', { delay: 40 })
    // The Library's list, not the one of Notes that may be there since the brackets: while another is on its way, Enter is a new line.
    await expect(list.getByRole('option', { selected: true })).toContainText('[[@')
    await dm.keyboard.type('Seasi', { delay: 40 })
    await dm.keyboard.press('Enter')
    await dm.keyboard.type('\n\n![[@Seasick]]')
    await dm.keyboard.press('Escape')
    // The first may have closed the list.
    if (await editor.count()) await dm.keyboard.press('Escape')
    await expect.poll(() => nodesOf(fileOf(folder))[0].text).toBe('Ask [[Ferry]] about [[@Seasick]]\n\n![[@Seasick]]')
    await expect(card.getByRole('link', { name: 'Ferry' })).toHaveCSS('color', await themeColour(dm, 'gold'))
    await expect(card.getByRole('link', { name: 'Seasick' }).first()).toHaveCSS('color', await themeColour(dm, 'gold'))
    await expect(card.locator('.note-library-embed')).toContainText('Poisoned while on deck.')
    expect(inside(await box(card.locator('.note-library-embed')), await box(card))).toBe(true)
    await shot(dm, 'library-in-text')
    await card.getByRole('link', { name: 'Ferry' }).dblclick()
    await expect(noteWindow(dm, 'Ferry')).toBeVisible()
    await expect(editor).toHaveCount(0)
  }))

test('from afar a card comes at its full size to be typed in, and one that is resized or out of sight goes on being typed in (#526)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    await zoomTo(dm, win, 0.3)
    const witch = boardCard(win, 'The Reef Witch')
    await box(witch).then((b) => dm.mouse.dblclick(b.x + 4, bottom(b) - 4))
    const editor = typedText(win)
    await expect(editor).toBeFocused()
    await expect.poll(() => zoomOf(win)).toBe(1)
    expect(inside(await box(witch), await box(win.locator('.board-canvas')))).toBe(true)
    await dm.keyboard.type('She waits.')

    // Its corner belongs to it.
    const b = await box(witch)
    await dm.mouse.move(right(b), bottom(b))
    await dm.mouse.down()
    await dm.mouse.move(right(b) + 30, bottom(b) + 20, { steps: 4 })
    await dm.mouse.move(right(b) + 60, bottom(b) + 40, { steps: 4 })
    await dm.mouse.up()
    await expect(editor).toBeFocused()
    await expect.poll(() => nodesOf(fileOf(folder, SALT_ROAD)).find((n) => n.id === 'witch')!.width).toBeGreaterThan(300)
    await dm.keyboard.type(' And waits.')

    // Far away it can still be read from the file and typed in, though not seen.
    await zoomTo(dm, win, 0.2)
    await expect(editor).toBeFocused()
    await shot(dm, 'typing-far')
    await zoomTo(dm, win, 2)
    const canvasBox = await box(win.locator('.board-canvas'))
    await expect.poll(async () => inside(await box(witch), canvasBox)).toBe(false)
    await dm.keyboard.type(' Still.')
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf(folder, 'Story/The Reef Witch.md')).toBe(`${SALT_ROAD_NOTES['Story/The Reef Witch.md']}She waits. And waits. Still.`)
    // Nothing but the board itself was moved to show the cursor.
    const scrolled = () => win.evaluate((el) => [el, ...el.querySelectorAll('*')].filter((e) => (e.scrollTop || e.scrollLeft) && !e.closest('.board-card')).map((e) => e.className))
    await expect.poll(scrolled).toEqual([])

    // A new one made from afar; its text keeps to the card when the board is zoomed out again.
    await zoomTo(dm, win, 0.3)
    const at = await emptySpot(win)
    await dm.mouse.dblclick(at.x - 40, at.y - 40)
    await expect(editor).toBeFocused()
    await expect.poll(() => zoomOf(win)).toBe(1)
    const card = win.getByRole('article').last()
    expect(inside(await box(card), canvasBox)).toBe(true)
    await dm.keyboard.type('Six')
    await zoomTo(dm, win, 0.4, card)
    const [whole, typed] = [await box(card), await box(card.locator('.board-typing'))]
    expect(typed.width).toBeGreaterThan(whole.width * 0.95)
    expect(inside(typed, whole)).toBe(true)
  }))

test('a long Note is typed in from where its card begins; the wheel scrolls its text, and Ctrl+Z in a cell of its table undoes that (#526)', () =>
  withBoards({ [BOARD]: canvas([{ ...noteCard('n', 'Story/Long.md', [0, 0, 300, 260]), subpath: '#Exits' }]), 'Story/Long.md': `# Long\n\n${'Filler line.\n\n'.repeat(40)}## Exits\n\n| Door | Leads to |\n| --- | --- |\n| North | Cave |\n\n${'More of it.\n\n'.repeat(40)}The last line.\n` }, BIG, async (dm, folder) => {
    const win = await openBoard(dm, BOARD)
    await closeVault(dm)
    const long = fileOf(folder, 'Story/Long.md')
    const card = boardCard(win, 'Long › Exits')
    await doubleClick(dm, card)
    const editor = typedText(win)
    await expect(editor).toBeFocused()
    const cell = card.locator('.cm-note-table td').first()
    await expect(cell).toBeVisible()
    expect(inside(await box(cell), await box(card))).toBe(true)
    await shot(dm, 'typing-long')

    const [place, zoom, inCell] = [await box(card), await zoomOf(win), middle(await box(cell))]
    await dm.mouse.move(inCell.x, inCell.y)
    await dm.mouse.wheel(0, 120)
    await expect.poll(async () => (await cell.boundingBox())?.y ?? 0).toBeLessThan(inCell.y - 60)
    expect(await zoomOf(win)).toBe(zoom)
    await dm.mouse.wheel(0, -120)
    await expect.poll(async () => middle(await box(cell)).y).toBe(inCell.y)
    expect(await box(card)).toEqual(place)

    await dm.mouse.click(inCell.x, inCell.y)
    await dm.keyboard.press('End')
    await dm.keyboard.type('ern')
    await expect(cell.locator('input')).toHaveValue('Northern')
    for (let i = 0; i < 6; i++) await dm.keyboard.press('Control+z')
    await expect(cell.locator('input')).toHaveValue('North')
    await expect(boardCard(win, 'Long › Exits')).toBeVisible()
    await dm.keyboard.type('s')
    await dm.keyboard.press('Escape')
    if (await editor.count()) await dm.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await expect(win).toBeVisible()
    await expect.poll(() => fileOf(folder, 'Story/Long.md')).toMatch(/\| *(Norths|sNorth) *\| *Cave *\|/)
    expect(fileOf(folder, 'Story/Long.md').split('\n').length).toBe(long.split('\n').length)
  }))

test('a table’s right-click menu works in a card as in a Note’s window: the typing goes on, by mouse and keyboard, and a press outside both ends it (#526)', () =>
  withBoards({ [BOARD]: canvas([noteCard('n', 'Story/Doors.md', [0, 0, 400, 300])]), 'Story/Doors.md': '| Door | Leads to |\n| --- | --- |\n| North | Cave |\n\nEnd.\n' }, BIG, async (dm, folder) => {
    const win = await openBoard(dm, BOARD)
    await closeVault(dm)
    const editor = typedText(win)
    const card = boardCard(win, 'Doors')
    const menu = dm.getByRole('menu', { name: 'Table' })
    const cells = card.locator('.cm-note-table td')
    await doubleClick(dm, card)
    await expect(editor).toBeFocused()

    await cells.first().click({ button: 'right' })
    await expect(menu).toBeVisible()
    await expect(editor).toHaveCount(1)
    await shot(dm, 'table-menu')
    const [m, c] = [await box(menu), middle(await box(cells.first()))]
    expect(Math.abs(m.x - c.x) + Math.abs(m.y - c.y)).toBeLessThan(4)
    expect(inside(m, await windowBox(dm))).toBe(true)
    expect(await onTopAt(menu, { x: m.x + m.width / 2, y: bottom(m) - 12 })).toBe(true)
    await menu.getByRole('menuitem', { name: 'Insert row below' }).click()
    await expect(menu).toHaveCount(0)
    await expect(cells).toHaveCount(4)
    await dm.keyboard.type('South')
    await expect(cells.nth(2).locator('input')).toHaveValue('South')

    // Esc closes only the menu.
    await cells.first().click({ button: 'right' })
    await expect(menu.getByRole('menuitem').first()).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(cells.first().locator('input')).toBeFocused()

    await cells.first().click({ button: 'right' })
    await expect(menu).toBeVisible()
    const empty = await emptySpot(win)
    await dm.mouse.click(empty.x, empty.y)
    await expect(menu).toHaveCount(0)
    await expect(editor).toHaveCount(0)
    await expect.poll(() => fileOf(folder, 'Story/Doors.md')).toMatch(/\| North +\| Cave +\|\n\| South +\| +\|\n\nEnd\.\n$/)
  }))

test('a Note another app changes before anything is typed is followed in its card (#526)', () =>
  withBoards({ [BOARD]: canvas([noteCard('n', 'Story/Ferry.md', [0, 0, 260, 220])]), 'Story/Ferry.md': 'Left at dusk.\n' }, BIG, async (dm, folder) => {
    const win = await openBoard(dm, BOARD)
    await closeVault(dm)
    await doubleClick(dm, boardCard(win, 'Ferry'))
    const editor = typedText(win)
    await expect(editor).toBeFocused()
    writeFileSync(join(folder, 'Story/Ferry.md'), 'Left at dawn.\n')
    await expect(editor).toContainText('Left at dawn.')
    await expect(editor).toBeFocused()
    await dm.keyboard.type('Nine aboard.')
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf(folder, 'Story/Ferry.md')).toBe('Left at dawn.\nNine aboard.')
  }))

test('keys pressed before the editor is there are typed in the card and never the board’s: while the Note before it is being saved, and while its own is read (#526)', () => {
  const notes = Object.fromEntries(['One', 'Two', 'Low', 'Far'].map((name) => [`Story/${name}.md`, `${name}.\n`]))
  const cards = [noteCard('one', 'Story/One.md', [0, 0, 260, 220]), noteCard('two', 'Story/Two.md', [300, 0, 260, 220]), noteCard('low', 'Story/Low.md', [600, 0, 260, 48]), noteCard('far', 'Story/Far.md', [6000, 0, 260, 220])]
  return withBoards({ [BOARD]: canvas(cards), ...notes }, BIG, async (dm, folder) => {
    const win = await openBoard(dm, BOARD)
    await closeVault(dm)
    const before = fileOf(folder)
    const editor = typedText(win)
    /** All at once, as fast as they can come. */
    const press = (...keys: string[]) => Promise.all(keys.map((key) => dm.keyboard.press(key)))
    // On the board J opens the Vault and ? the help, Delete takes the card off and the arrow moves it.
    const KEYS = ['j', 'Delete', 'ArrowLeft', 'k', 'L', 'Backspace', ' ', 'Enter', '?']
    const TYPED = 'k \n?j'
    const typedIn = async (name: string, text = `${name}.\n${TYPED}`) => {
      await expect(editor).toBeFocused()
      await expect(editor).toContainText('?')
      await dm.keyboard.press('Control+s')
      await expect.poll(() => fileOf(folder, `Story/${name}.md`)).toBe(text)
      await expect(vaultWindow(dm)).toHaveCount(0)
      await expect(helpDialog(dm)).toHaveCount(0)
      // For the next to wait for.
      await dm.keyboard.type('x')
    }
    await box(boardCard(win, 'One')).then((b) => dm.mouse.dblclick(b.x + 4, bottom(b) - 4))
    await expect(editor).toBeFocused()
    await expect.poll(() => zoomOf(win)).toBe(1)
    await dm.keyboard.type('x')
    await press('Tab', 'Enter', ...KEYS)
    await typedIn('Two')
    await press('Tab', 'Enter', ...KEYS)
    await typedIn('Low')
    const one = await lowIn(boardCard(win, 'One'))
    await Promise.all([dm.mouse.dblclick(one.x, one.y), press(...KEYS)])
    await typedIn('One', `One.\nx${TYPED}`)
    // Only the low card was made larger for it. After an Esc among them the keys are the board's.
    const larger = nodesOf(before).map((n) => (n.id === 'low' ? { ...n, height: 220 } : n))
    expect(nodesOf(fileOf(folder))).toEqual(larger)
    await press('Tab', 'Enter', 'j', 'Escape', 'ArrowRight')
    await expect(editor).toHaveCount(0)
    await expect.poll(() => nodesOf(fileOf(folder))).toEqual(larger.map((n) => (n.id === 'two' ? { ...n, x: 312 } : n)))
    await expect.poll(() => fileOf(folder, 'Story/Two.md')).toBe('Two.\nk \n?xjj')
    await press('Control+z')
    await press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(before)

    // Opened where it was left, which is not near the last card: that one is not read yet.
    await win.getByRole('button', { name: 'Close' }).click()
    await expect(win).toHaveCount(0)
    await openBoard(dm, BOARD)
    await closeVault(dm)
    await expect(boardCard(win, 'Far')).toHaveCount(0)
    await box(boardCard(win, 'Low')).then((b) => dm.mouse.click(b.x + 4, bottom(b) - 4))
    await press('Tab', 'Enter', ...KEYS)
    await typedIn('Far')
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf(folder)).toBe(before)
  })
})
