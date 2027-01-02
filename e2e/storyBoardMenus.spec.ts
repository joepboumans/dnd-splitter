import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, cutOff, inside, onTopAt, right, themeColour, windowBox, type Box } from './boxes'
import { closeVault, noteWindow, redoButton, undoButton } from './dmPanels'
import { boardCard, boardFrame, boardWindow, canvas, noteCard, openBoard, pressToMove, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, textCard, typedText, webCard, withBoards, zoomTo } from './storyBoards'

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
const cardMenu = (dm: Page) => dm.getByRole('menu', { name: 'Card menu', exact: true })
const entry = (menu: Locator, name: string) => menu.getByRole('menuitem', { name, exact: true })
/** An empty spot of the demo board, between its upper Frames and the lower one. */
const emptySpot = async (win: Locator) => {
  const [above, under] = [await box(boardFrame(win, 'The old forest')), await box(boardFrame(win, 'The reef'))]
  return { x: right(above) - 120, y: (bottom(above) + under.y) / 2 }
}
const rightClick = (dm: Page, { x, y }: { x: number; y: number }) => dm.mouse.click(x, y, { button: 'right' })
/** At the lower edge of a card, clear of its name and of the links on the demo's cards. */
const lowIn = async (card: Locator) => box(card).then((b) => ({ x: middle(b).x, y: bottom(b) - 4 }))
const rightClickOn = async (dm: Page, card: Locator) => lowIn(card).then((at) => rightClick(dm, at))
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
    await pressToMove(win.getByRole('button', { name: 'Full screen' }))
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

const KINDS = 'Story/Kinds.canvas'
const ALL_KINDS = {
  ...SALT_ROAD_NOTES,
  'Story/Map.pdf': 'x',
  [KINDS]: canvas([
    noteCard('note', 'Story/The missing ferry.md', [0, 0, 260, 220]),
    noteCard('small', 'Story/Lamp Keepers.md', [300, 0, 200, 48]),
    noteCard('image', 'Story/The old watch.png', [540, 0, 260, 180]),
    noteCard('board', SALT_ROAD, [840, 0, 200, 60]),
    textCard('text', 'Spring tide', [0, 300, 200, 64]),
    webCard('web', 'https://www.example.com/tides', [300, 300, 220, 64]),
    noteCard('gone', 'Story/Gone.md', [540, 300, 260, 180]),
    noteCard('file', 'Story/Map.pdf', [840, 300, 200, 60]),
  ]),
}
const [OPEN, WHOLE, NAME, OFF] = ['Open in its own window', 'Show whole Note', 'Show only the name', 'Take off the board']

test('a card’s menu has what fits that card, and takes it off the board; of several picked it takes all of them off (#527)', () =>
  withBoards(ALL_KINDS, BIG, async (dm, folder) => {
    const win = await openBoard(dm, KINDS)
    await closeVault(dm)
    await zoomTo(dm, win, 1, boardCard(win, 'The missing ferry'))
    const menu = cardMenu(dm)
    for (const [name, entries] of [
      ['The missing ferry', [OPEN, WHOLE, NAME, OFF]],
      ['Lamp Keepers', [OPEN, WHOLE, OFF]],
      ['The old watch.png', [OPEN, NAME, OFF]],
      ['The salt road', [OPEN, OFF]],
      ['Text', [OFF]],
      ['Web page example.com', [OFF]],
      ['Gone', [OFF]],
      ['Map.pdf', [OFF]],
    ] as [string, string[]][]) {
      const card = boardCard(win, name)
      const at = await lowIn(card)
      await rightClick(dm, at)
      await expect(menu).toBeVisible()
      // It is the card that is picked now, so what the menu is about can be seen.
      await expect(picked(win)).toHaveCount(1)
      await expect(picked(win).getByRole('article')).toHaveAttribute('aria-label', name)
      expect(await menu.getByRole('menuitem').evaluateAll((all) => all.map((b) => b.firstChild!.textContent)), name).toEqual(entries)
      await looksLikeAMenu(dm, menu)
      const m = await box(menu)
      expect(Math.hypot(m.x - at.x, m.y - at.y)).toBeLessThan(8)
      if (name === 'The missing ferry') {
        // Del does the same, which its entry says, at the right.
        const [off, key] = [entry(menu, OFF), entry(menu, OFF).locator('kbd')]
        await expect(off).toHaveCSS('color', await themeColour(dm, 'danger-text'))
        await expect(key).toHaveText('Del')
        expect(right(await box(off)) - right(await box(key))).toBeLessThan(14)
        expect((await box(menu)).width).toBeGreaterThanOrEqual(190)
        await shot(dm, 'card-menu')
      }
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(picked(win)).toHaveCount(1)
      await expect(boardCard(win, name)).toBeFocused()
    }

    await rightClickOn(dm, boardCard(win, 'Lamp Keepers'))
    await entry(menu, OFF).click()
    await expect(boardCard(win, 'Lamp Keepers')).toHaveCount(0)
    await expect.poll(() => nodesOf(fileOf(folder, KINDS)).map((n) => n.id)).not.toContain('small')
    expect(readFileSync(join(folder, 'Story/Lamp Keepers.md'), 'utf8')).toBe(SALT_ROAD_NOTES['Story/Lamp Keepers.md'])
    await dm.keyboard.press('Control+z')
    await expect(boardCard(win, 'Lamp Keepers')).toBeVisible()
    await expect.poll(() => fileOf(folder, KINDS)).toBe(ALL_KINDS[KINDS])

    // Two picked by a box around them; the menu of one is of both, and has only what goes for both.
    const [a, b] = [await box(boardCard(win, 'Text')), await box(boardCard(win, 'Web page example.com'))]
    await dm.keyboard.down('Shift')
    await dm.mouse.move(a.x - 8, a.y - 8)
    await dm.mouse.down()
    await dm.mouse.move(right(b) + 8, bottom(b) + 8, { steps: 5 })
    await dm.mouse.up()
    await dm.keyboard.up('Shift')
    await expect(picked(win)).toHaveCount(2)
    await rightClickOn(dm, boardCard(win, 'Text'))
    await expect(picked(win)).toHaveCount(2)
    expect(await menu.getByRole('menuitem').evaluateAll((all) => all.map((b) => b.firstChild!.textContent))).toEqual([OFF])
    await entry(menu, OFF).click()
    await expect.poll(() => nodesOf(fileOf(folder, KINDS)).map((n) => n.id)).toEqual(['note', 'small', 'image', 'board', 'gone', 'file'])
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder, KINDS)).toBe(ALL_KINDS[KINDS])
  }))

test('a card’s Note, image or Story Board opens in its own window from its menu, kept open; the keys open the menu on the picked card (#527)', () =>
  withBoards(ALL_KINDS, BIG, async (dm, folder) => {
    const win = await openBoard(dm, KINDS)
    await closeVault(dm)
    const menu = cardMenu(dm)
    for (const name of ['The missing ferry', 'The old watch.png', 'The salt road']) {
      await rightClickOn(dm, boardCard(win, name))
      await entry(menu, OPEN).click()
      await expect(menu).toHaveCount(0)
      const opened = name === 'The salt road' ? boardWindow(dm, name) : noteWindow(dm, name)
      await expect(opened).toBeVisible()
      if (name !== 'The salt road') await expect(opened.getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')
      await opened.getByRole('button', { name: 'Close' }).click()
      await expect(opened).toHaveCount(0)
    }

    // By the keys, with the card picked: at the card, and the focus is back at it after.
    for (const key of ['ContextMenu', 'Shift+F10']) {
      const card = boardCard(win, 'Lamp Keepers')
      await pickCard(dm, card)
      await expect(picked(win)).toHaveCount(1)
      await dm.keyboard.press(key)
      await expect(entry(menu, OPEN)).toBeFocused()
      const [m, c] = [await box(menu), await box(card)]
      expect(apart(m, c)).toBe(false)
      await looksLikeAMenu(dm, menu)
      await dm.keyboard.press('ArrowUp')
      await expect(entry(menu, OFF)).toBeFocused()
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(card).toBeFocused()
      await dm.keyboard.press(key)
      await dm.keyboard.press('ArrowUp')
      await dm.keyboard.press('Enter')
      await expect(card).toHaveCount(0)
      await dm.keyboard.press('Control+z')
      await expect(card).toBeVisible()
      await expect.poll(() => fileOf(folder, KINDS)).toBe(ALL_KINDS[KINDS])
    }
    // Of a card that is out of sight it opens in sight, on the board.
    await pickCard(dm, boardCard(win, 'Lamp Keepers'))
    const area = await box(canvasOf(win))
    await dm.mouse.move(area.x + 300, bottom(area) - 20)
    for (let i = 0; i < 2; i++) {
      await dm.mouse.move(area.x + 300, bottom(area) - 20)
      await dm.mouse.down()
      await dm.mouse.move(area.x + 300, area.y + 20, { steps: 4 })
      await dm.mouse.up()
    }
    await expect.poll(async () => bottom(await box(boardCard(win, 'Lamp Keepers')))).toBeLessThan(area.y)
    await dm.keyboard.press('Shift+F10')
    await expect(entry(menu, OPEN)).toBeFocused()
    // At the edge it went past.
    const edge = await box(menu)
    expect(Math.abs(edge.y - area.y)).toBeLessThan(8)
    await looksLikeAMenu(dm, menu)
    await dm.keyboard.press('Enter')
    await expect(noteWindow(dm, 'Lamp Keepers')).toBeVisible()
  }))

const SIZES = 'Story/Sizes.canvas'
const LIT = '![[The old watch.png]]\n\nWhat they saw:\n\n![[Lamp Keepers]]\n\nAnd the last line.\n'
/** A board of Notes' cards with these heights: cut off, only a name, one heading, and one with an image and a Note in it. */
const sizes = ({ ferry = 120, witch = 48, clues = 90, lit = 48 } = {}) =>
  canvas([
    noteCard('ferry', 'Story/The missing ferry.md', [0, 0, 260, ferry]),
    noteCard('witch', 'Story/The Reef Witch.md', [300, 0, 200, witch], '1'),
    { ...noteCard('clues', 'Story/The missing ferry.md', [540, 0, 260, clues]), subpath: '#Clues' },
    noteCard('lit', 'Story/Lit.md', [840, 0, 260, lit]),
  ])

for (const zoom of [1, 0.3])
  test(`"Show whole Note" makes a card as tall as its text and "Show only the name" 48 high, each one step and nothing else in the file, at ${zoom * 100}% (#527)`, () =>
    withBoards({ ...SALT_ROAD_NOTES, 'Story/Lit.md': LIT, [SIZES]: sizes() }, BIG, async (dm, folder) => {
      const win = await openBoard(dm, SIZES)
      await closeVault(dm)
      await zoomTo(dm, win, zoom, boardCard(win, 'The missing ferry'))
      const menu = cardMenu(dm)
      const heightOf = (id: string) => nodesOf(fileOf(folder, SIZES)).find((n) => n.id === id)!.height
      for (const [id, name, last] of [
        ['ferry', 'The missing ferry', 'The bell'],
        ['witch', 'The Reef Witch', 'The sea goes still'],
        ['clues', 'The missing ferry › Clues', 'Wet footprints'],
        // Its image and the Note in it are first asked for now.
        ['lit', 'Lit', 'And the last line.'],
      ] as ['ferry' | 'witch' | 'clues' | 'lit', string, string][]) {
        const card = boardCard(win, name)
        const before = await box(card)
        await rightClickOn(dm, card)
        await entry(menu, WHOLE).click()
        await expect.poll(async () => fileOf(folder, SIZES), name).not.toBe(sizes())
        const height = heightOf(id)
        expect(fileOf(folder, SIZES)).toBe(sizes({ [id]: height }))
        const after = await box(card)
        expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThan(1)
        expect(after.height).toBeCloseTo(height * zoom, 0)
        if (zoom === 1) {
          const text = card.locator('.board-text')
          await expect(text).toContainText(last)
          // All of it, without room left over.
          const [whole, shown, end] = await text.evaluate((el) => {
            const at = document.createRange()
            at.selectNodeContents(el)
            return [el.scrollHeight, el.clientHeight, at.getBoundingClientRect().bottom]
          })
          expect(whole).toBeLessThanOrEqual(shown)
          expect(bottom(after) - end).toBeGreaterThan(4)
          expect(bottom(after) - end).toBeLessThan(20)
          await shot(dm, `whole-${id}`)
        }

        await rightClickOn(dm, card)
        await entry(menu, NAME).click()
        await expect.poll(() => fileOf(folder, SIZES)).toBe(sizes({ [id]: 48 }))
        // From afar a name can be larger than its card.
        if (zoom === 1) {
          await expect.poll(async () => (await box(card)).height).toBeCloseTo(48, 0)
          await expect(card.locator('.board-text')).toHaveCount(0)
        }
        // One step each, which Ctrl+Z takes back right after.
        await dm.keyboard.press('Control+z')
        await expect.poll(() => fileOf(folder, SIZES)).toBe(sizes({ [id]: height }))
        await dm.keyboard.press('Control+z')
        await expect.poll(() => fileOf(folder, SIZES)).toBe(sizes())
      }
    }))

test('the menu of the card the DM types in leaves the typing as it is, and what it does goes with what is typed (#527)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Story/Doors.md': 'Before.\n\n| Door | Leads to |\n| --- | --- |\n| North | Cave |\n\nEnd.\n', [KINDS]: canvas([noteCard('ferry', 'Story/Lamp Keepers.md', [0, 0, 260, 120]), noteCard('doors', 'Story/Doors.md', [300, 0, 260, 220])]) }, BIG, async (dm, folder) => {
    const win = await openBoard(dm, KINDS)
    await closeVault(dm)
    const card = boardCard(win, 'Lamp Keepers')
    await zoomTo(dm, win, 1, card)
    const editor = typedText(win)
    const menu = cardMenu(dm)
    const note = () => fileOf(folder, 'Story/Lamp Keepers.md')
    const board = fileOf(folder, KINDS)
    const type = async (text: string) => {
      const at = await lowIn(card)
      await dm.mouse.dblclick(at.x, at.y - 10)
      await expect(editor).toBeFocused()
      await dm.keyboard.press('Control+End')
      await dm.keyboard.type(text)
    }

    await type('One.')
    // In its text, beside its name, and with the keys: each time the typing just goes on.
    const open = [
      async () => rightClick(dm, await lowIn(card)),
      async () => box(card).then((b) => rightClick(dm, { x: right(b) - 40, y: b.y + 14 })),
      async () => dm.keyboard.press('Shift+F10'),
    ]
    for (const [i, openIt] of open.entries()) {
      await openIt()
      await expect(menu).toBeVisible()
      await looksLikeAMenu(dm, menu)
      await expect(editor).toHaveCount(1)
      expect(note()).toBe('Keep the lamps lit.\n')
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(editor).toBeFocused()
      await dm.keyboard.press('Control+End')
      await dm.keyboard.type(` ${i}.`)
    }
    await expect(editor).toContainText('One. 0. 1. 2.')
    await rightClick(dm, await lowIn(card))
    await shot(dm, 'menu-while-typing')

    // As tall as the text with what is typed, which goes on.
    await dm.keyboard.press('Escape')
    await dm.keyboard.type(`\n\n${'A long line of more about them. '.repeat(12)}`)
    await rightClick(dm, await lowIn(card))
    await entry(menu, WHOLE).click()
    await expect.poll(async () => (await box(card)).height).toBeGreaterThan(200)
    await expect(editor).toBeFocused()
    expect(note()).toContain('more about them')
    await dm.keyboard.press('Control+End')
    await dm.keyboard.type('Last.')
    await expect(editor).toContainText('Last.')

    // The others end it, and save it first.
    await rightClick(dm, await lowIn(card))
    await entry(menu, NAME).click()
    await expect(editor).toHaveCount(0)
    await expect.poll(() => nodesOf(fileOf(folder, KINDS))[0].height).toBe(48)
    await expect.poll(note).toContain('Last.')
    // The board's own steps, one for each size.
    await dm.keyboard.press('Control+z')
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder, KINDS)).toBe(board)
    await type(' And in its window.')
    await rightClick(dm, await lowIn(card))
    await entry(menu, OPEN).click()
    await expect(noteWindow(dm, 'Lamp Keepers')).toContainText('And in its window.')
    await expect(editor).toHaveCount(0)
    expect(note()).toContain('And in its window.')
    await noteWindow(dm, 'Lamp Keepers').getByRole('button', { name: 'Close' }).click()

    // A table in the text has a menu of its own.
    const doors = boardCard(win, 'Doors')
    const at = await lowIn(doors)
    await dm.mouse.dblclick(at.x, at.y)
    await expect(editor).toBeFocused()
    await editor.locator('.cm-note-table').getByRole('cell').first().click({ button: 'right' })
    await expect(dm.locator('.note-table-menu')).toBeVisible()
    await expect(menu).toHaveCount(0)
    await dm.keyboard.press('Escape')
    // A right-click on another card ends it, as any press there does, and is about that card.
    await rightClick(dm, await lowIn(card))
    await expect(editor).toHaveCount(0)
    await expect(menu).toBeVisible()
    await expect(picked(win).getByRole('article')).toHaveAttribute('aria-label', 'Lamp Keepers')
    await dm.keyboard.press('Escape')

    // A new card that is not on the board yet, with something typed in it: taken off it is not there either.
    const area = await box(canvasOf(win))
    await dm.mouse.dblclick(area.x + 300, bottom(area) - 100)
    await expect(editor).toBeFocused()
    await dm.keyboard.type('Never mind')
    await rightClick(dm, { x: area.x + 300, y: bottom(area) - 100 })
    await entry(menu, OFF).click()
    await expect(editor).toHaveCount(0)
    await expect(boardCard(win, 'Text')).toHaveCount(0)
    await expect.poll(() => fileOf(folder, KINDS)).toBe(board)
  }))

test('a question that comes over a menu gives the keyboard back to the board, not to the Map (#527)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] }))
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    await pickCard(dm, boardCard(win, 'Lamp Keepers'))
    await dm.keyboard.press('Enter')
    await expect(typedText(win)).toBeFocused()
    await dm.keyboard.type('Mine. ')
    writeFileSync(join(folder, 'Story/Lamp Keepers.md'), 'Theirs.\n')
    // The press ends the typing, and what another app wrote is asked about once the menu is there.
    await rightClick(dm, await emptySpot(win))
    const question = dm.getByRole('alertdialog')
    await expect(question).toBeVisible()
    await expect(spotMenu(dm)).toHaveCount(0)
    await expect(question.getByRole('button', { name: 'Save over them' })).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect(question).toHaveCount(0)
    await expect(win).toBeFocused()
    await expect(typedText(win)).toContainText('Mine.')
    await dm.keyboard.press('Control+z')
    await expect(undoButton(dm)).toBeEnabled()
    await expect(redoButton(dm)).toBeDisabled()
  }))
