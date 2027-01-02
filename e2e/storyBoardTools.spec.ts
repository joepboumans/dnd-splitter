import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, cutOff, inside, onTopAt, right, themeColour, windowBox, type Box } from './boxes'
import { closeVault, openNotes, redoButton, undoButton, vaultSearch } from './dmPanels'
import { boardCard, boardEntry, boardFrame, canvas, openBoard, pressToMove, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, showAll, textCard, typedText, withBoards, zoomOf, zoomTo } from './storyBoards'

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

const TOOLS = ['Select', 'Text', 'Note or image', 'New Note', 'Web page']

for (const [size, full] of [[BIG, false], [[1280, 800], false], [[1280, 800], true]] as [[number, number], boolean][])
  test(`the tool column stands halfway up the left of the board and covers nothing after Show all, at ${size[0]}${full ? ' in full screen' : ''} (#527)`, () =>
    withBoards(SALT_ROAD_NOTES, size, async (dm) => {
      const win = await openBoard(dm, SALT_ROAD)
      await closeVault(dm)
      if (full) await pressToMove(win.getByRole('button', { name: 'Full screen' }))
      const tools = column(win)
      const clear = async () => {
        const at = await box(tools)
        const shown = win.locator('.board-card, .board-frame, .board-frame-title, .board-name span, .board-line-text').filter({ visible: true })
        for (const other of await shown.all()) expect(apart(at, await box(other)), (await other.textContent())!).toBe(true)
      }
      await pressToMove(showAll(win))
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
      await dm.mouse.move(at.x + 2, middle(at).y)
      await dm.mouse.wheel(0, -300)
      await dm.mouse.dblclick(at.x + 2, middle(at).y)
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
    // A box around cards picks them: its end is no click of the tool's.
    const keepers = middle(await box(boardCard(win, 'Lamp Keepers')))
    await dm.keyboard.down('Shift')
    await dm.mouse.move(spot.x + 30, spot.y + 20)
    await dm.mouse.down()
    await dm.mouse.move(keepers.x, keepers.y, { steps: 4 })
    await dm.mouse.up()
    await dm.keyboard.up('Shift')
    await expect(picked(win)).toHaveCount(1)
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
    await pressToMove(showAll(win))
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

const FIND_NOTES = { ...SALT_ROAD_NOTES, 'Ferry prices.md': 'Two silver.\n', 'Maps/North/Ferry deck.png': SALT_ROAD_NOTES['Story/The old watch.png'], 'Story/Ferry plot.canvas': SALT_ROAD_BOARD, 'Story/Ferry rules.pdf': 'x' }
const search = (dm: Page) => dm.getByRole('dialog', { name: 'Note or image', exact: true })
const names = (found: Locator) => found.locator('.board-find-name').allTextContents()

test('the Note or image tool searches the names of Notes and images, shows their folders, and puts the one picked where the DM clicked (#527)', () =>
  withBoards(FIND_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const spot = await emptySpot(win)
    const find = search(dm)
    const field = find.getByRole('combobox', { name: 'Search Notes and images' })
    const found = find.getByRole('option')
    await tool(win, 'Note or image').click()
    await expect(find).toHaveCount(0)
    await dm.mouse.click(spot.x, spot.y)
    await expect(field).toBeFocused()
    await expect(tool(win, 'Select')).toHaveAttribute('aria-pressed', 'true')
    // Every Note and image at first, and no other file.
    await expect(found).toHaveCount(Object.keys(FIND_NOTES).filter((path) => /\.(md|png)$/.test(path)).length)

    await dm.keyboard.type('ferry')
    await expect(found).toHaveCount(3)
    expect((await names(find)).sort()).toEqual(['Ferry deck.png', 'Ferry prices', 'The missing ferry'])
    await expect(found.filter({ hasText: 'The missing ferry' }).locator('.board-find-folder')).toHaveText('Story')
    await expect(found.filter({ hasText: 'Ferry deck' }).locator('.board-find-folder')).toHaveText('Maps/North')
    await expect(found.filter({ hasText: 'Ferry prices' }).locator('.board-find-folder')).toHaveText('')
    await shot(dm, 'search')
    const panel = await box(find)
    // Under the mouse, so the second click of a double-click doesn't close it.
    expect(await onTopAt(find, spot)).toBe(true)
    expect(Math.hypot(panel.x - spot.x, panel.y - spot.y)).toBeLessThan(8)
    expect(inside(panel, await windowBox(dm))).toBe(true)
    await expect(find).toHaveCSS('background-color', await themeColour(dm, 'panel'))
    for (const row of await found.all()) {
      const [r, name, where] = [await box(row), await box(row.locator('.board-find-name')), await box(row.locator('.board-find-folder'))]
      expect(r.height).toBeGreaterThanOrEqual(28)
      expect(right(name)).toBeLessThanOrEqual(where.x)
      expect(inside(name, r) && inside(where, r)).toBe(true)
    }
    await expect(find.locator('.board-find-folder').first()).toHaveCSS('color', await themeColour(dm, 'muted'))
    expect(await cutOff(find)).toEqual([])

    // The arrows go through what it found, Enter takes one.
    await expect(found.first()).toHaveAttribute('aria-selected', 'true')
    await dm.keyboard.press('ArrowDown')
    await expect(found.nth(1)).toHaveAttribute('aria-selected', 'true')
    const second = (await names(find))[1]
    await dm.keyboard.press('Enter')
    await expect(find).toHaveCount(0)
    const made = boardCard(win, second).last()
    await expect(made).toBeVisible()
    const b = await box(made)
    expect(Math.hypot(middle(b).x - spot.x, middle(b).y - spot.y)).toBeLessThan(3)
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)).toMatchObject({ type: 'file', width: 260 })
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)

    // By the mouse too, an image at its own size.
    await tool(win, 'Note or image').click()
    await dm.mouse.click(spot.x, spot.y)
    await dm.keyboard.type('deck')
    await found.filter({ hasText: 'Ferry deck' }).click()
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)).toMatchObject({ type: 'file', file: 'Maps/North/Ferry deck.png', width: 260, height: 180 })
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)

    // Nothing found says so and is nothing to pick; Esc closes only the search, and the next Esc is the board's.
    await tool(win, 'Note or image').click()
    await dm.mouse.click(spot.x, spot.y)
    await dm.keyboard.type('zzz')
    await expect(find).toContainText('Nothing matches.')
    expect((await box(find)).height).toBeCloseTo(panel.height, 0)
    await dm.keyboard.press('Enter')
    await expect(find).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(find).toHaveCount(0)
    await expect(win).toBeVisible()
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)
    await dm.keyboard.press('Escape')
    await expect(win).toHaveCount(0)
  }))

test('the search of the Note or image tool stays whole inside the DM View, also at its edge (#527)', () =>
  withBoards(SALT_ROAD_NOTES, [1280, 800], async (dm) => {
    const win = await openBoard(dm, SALT_ROAD)
    await pressToMove(win.getByRole('button', { name: 'Full screen' }))
    const area = await box(canvasOf(win))
    for (const [x, y] of [[right(area) - 12, bottom(area) - 12], [right(area) - 12, middle(area).y], [middle(area).x, bottom(area) - 12], [middle(area).x, area.y + 20]]) {
      await tool(win, 'Note or image').click()
      // A double-click picks nothing of what opens under it.
      await dm.mouse.dblclick(x, y)
      await expect(search(dm)).toBeVisible()
      expect(inside(await box(search(dm)), await windowBox(dm))).toBe(true)
      await dm.keyboard.press('Escape')
      await expect(search(dm)).toHaveCount(0)
    }
  }))

test('the New Note tool makes a Note with a free name in the board’s folder, typed in at once; Undo takes only its card off (#527)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Story/New Note.md': 'Mine.\n' }, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const spot = await emptySpot(win)
    const made = boardCard(win, 'New Note 1')
    await tool(win, 'New Note').click()
    await expect(made).toHaveCount(0)
    await dm.mouse.click(spot.x, spot.y)
    // Not waiting for its file, nor for its editor.
    await dm.keyboard.type('The tide turns at dusk')
    await expect(typedText(win)).toHaveText('The tide turns at dusk')
    await expect(typedText(win)).toBeFocused()
    await expect(tool(win, 'Select')).toHaveAttribute('aria-pressed', 'true')
    const zoom = await zoomOf(win)
    const b = await box(made)
    expect(Math.hypot(middle(b).x - spot.x, middle(b).y - spot.y)).toBeLessThan(4)
    expect(Math.abs(b.width - 260 * zoom) + Math.abs(b.height - 220 * zoom)).toBeLessThan(2)
    await expect(made.getByRole('button', { name: 'New Note 1' })).toBeVisible()
    await shot(dm, 'new-note')
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf(folder, 'Story/New Note 1.md')).toBe('The tide turns at dusk')
    await expect.poll(() => nodesOf(fileOf(folder)).at(-1)).toMatchObject({ type: 'file', file: 'Story/New Note 1.md', width: 260, height: 220 })
    expect(fileOf(folder, 'Story/New Note.md')).toBe('Mine.\n')
    await expect(made).toContainText('The tide turns at dusk')

    // One step for the card; the Note keeps what is typed in it.
    await dm.keyboard.press('Control+z')
    await expect(made).toHaveCount(0)
    await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)
    expect(fileOf(folder, 'Story/New Note 1.md')).toBe('The tide turns at dusk')
    await dm.keyboard.press('Control+Shift+z')
    await expect(made).toBeVisible()
    await openNotes(dm)
    await expect(boardEntry(dm, 'Story/New Note 1.md')).toBeVisible()
  }))

test('a new Note of a board at the top of the Notes folder is made there too, and empty it stays (#527)', () =>
  withBoards({ 'Plot.canvas': canvas([textCard('a', 'Here', [0, 0, 200, 64])]) }, [1280, 800], async (dm, folder) => {
    const win = await openBoard(dm, 'Plot.canvas')
    await closeVault(dm)
    const at = middle(await box(canvasOf(win)))
    for (const name of ['New Note', 'New Note 1']) {
      await tool(win, 'New Note').click()
      await dm.mouse.click(at.x, at.y + 150)
      await expect(typedText(win)).toBeFocused()
      // Nothing typed, the Note is there all the same.
      await dm.keyboard.press('Escape')
      await expect.poll(() => nodesOf(fileOf(folder, 'Plot.canvas')).at(-1)!.file).toBe(`${name}.md`)
      expect(fileOf(folder, `${name}.md`)).toBe('')
      await dm.keyboard.press('Control+z')
      await expect(boardCard(win, name)).toHaveCount(0)
    }
  }))

/** A page that counts who asks for it. */
async function withPage(body: (url: string, asked: string[]) => Promise<void>) {
  const asked: string[] = []
  const server = createServer((req, res) => (asked.push(req.url!), res.end('<title>Tides</title>')))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  await body(`http://127.0.0.1:${(server.address() as AddressInfo).port}/tides`, asked).finally(() => server.close())
}
/**
 * Pastes `text`. Not through the clipboard, which the DM's own apps use too. In a field the browser gives it to that, and else to where text was
 * last selected, whatever has the keyboard: a real Ctrl+V on the board goes to a row of the Vault.
 */
const paste = (dm: Page, text: string) =>
  dm.evaluate((text) => {
    const data = new DataTransfer()
    data.setData('text/plain', text)
    const at = document.activeElement!.closest('input, .cm-content') ?? document.querySelector('nav')!
    at.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
  }, text)
const NO_WEB_PAGE = ['javascript:alert(1)', 'file:///etc/passwd', 'obsidian://open?path=x', 'mailto:a@b.c', 'example.com/tides', 'https://', 'https://example.com and more']
/** Whether the site's name on it is the large text, and the address the small one. */
async function looksLikeAWebPage(dm: Page, card: Locator, zoom: number) {
  const [site, address] = [card.locator('.board-name span'), card.locator('small')]
  await expect(site).toHaveCSS('font-size', '15.5px')
  await expect(address).toHaveCSS('font-size', '12px')
  await expect(address).toHaveCSS('color', await themeColour(dm, 'muted'))
  const [b, s, a] = [await box(card), await box(site), await box(address)]
  expect(inside(s, b) && inside(a, b) && bottom(s) <= a.y + 1).toBe(true)
  expect(Math.abs(b.width - 220 * zoom) + Math.abs(b.height - 64 * zoom)).toBeLessThan(2)
}

test('the Web page tool asks for an address, takes only http and https, and never asks the page for anything (#527)', () =>
  withPage((url, asked) =>
    withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
      const win = await openBoard(dm, SALT_ROAD)
      await closeVault(dm)
      // Something of the Map to undo, which the board and its fields leave alone.
      await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] }))
      await expect(undoButton(dm)).toBeEnabled()
      const spot = await emptySpot(win)
      const ask = dm.getByRole('dialog', { name: 'Web page', exact: true })
      const field = ask.getByRole('textbox', { name: 'Address' })
      const button = ask.getByRole('button', { name: 'Add web page' })
      await tool(win, 'Web page').click()
      await dm.mouse.click(spot.x, spot.y)
      await expect(field).toBeFocused()
      await expect(button).toBeDisabled()
      await expect(ask).toContainText('http:// or https://')
      await dm.keyboard.press('Control+z')
      await expect(redoButton(dm)).toBeDisabled()
      for (const no of NO_WEB_PAGE) {
        await field.fill(no)
        await expect(button, no).toBeDisabled()
        await dm.keyboard.press('Enter')
        await expect(ask).toBeVisible()
      }
      await shot(dm, 'web-page')
      const panel = await box(ask)
      expect(await onTopAt(ask, spot)).toBe(true)
      for (const part of [field, button, ask.locator('p')]) expect(inside(await box(part), panel)).toBe(true)
      expect((await box(field)).width).toBeGreaterThan(280)
      expect(await cutOff(ask)).toEqual([])
      expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)

      await field.fill(`  ${url}  `)
      await expect(button).toBeEnabled()
      await dm.keyboard.press('Enter')
      await expect(ask).toHaveCount(0)
      const made = boardCard(win, 'Web page 127.0.0.1')
      await expect(made).toBeVisible()
      await looksLikeAWebPage(dm, made, await zoomOf(win))
      const b = await box(made)
      expect(Math.hypot(middle(b).x - spot.x, middle(b).y - spot.y)).toBeLessThan(3)
      await shot(dm, 'web-page-made')
      await expect.poll(() => nodesOf(fileOf(folder)).at(-1)).toMatchObject({ type: 'link', url, width: 220, height: 64 })
      await dm.keyboard.press('Control+z')
      await expect(made).toHaveCount(0)
      await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)
      await expect(undoButton(dm)).toBeEnabled()
      await expect(redoButton(dm)).toBeDisabled()
      expect(asked).toEqual([])
    }),
  ))

test('a web address pasted on the board becomes the same card, in sight and clear of the others; nothing else does (#527)', () =>
  withPage((url, asked) =>
    withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
      const win = await openBoard(dm, SALT_ROAD)
      // Nor anywhere else than on the board.
      await vaultSearch(dm).focus()
      await paste(dm, url)
      await closeVault(dm)
      const spot = await emptySpot(win)
      await dm.mouse.click(spot.x, spot.y)
      for (const no of [...NO_WEB_PAGE, `${url}\n${url}`, '']) await paste(dm, no)
      expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)

      // The Reef Witch is in the middle of what shows: the card comes under it, with the keyboard.
      await zoomTo(dm, win, 1, boardCard(win, 'The Reef Witch'))
      const [area, witch] = [await box(canvasOf(win)), await box(boardCard(win, 'The Reef Witch'))]
      await dm.mouse.move(area.x + 200, area.y + 100)
      await dm.mouse.down()
      await dm.mouse.move(area.x + 200 + middle(area).x - middle(witch).x, area.y + 100 + middle(area).y - middle(witch).y, { steps: 4 })
      await dm.mouse.up()
      await paste(dm, ` ${url}\n`)
      const made = boardCard(win, 'Web page 127.0.0.1')
      await expect(made).toBeFocused()
      await expect(picked(win)).toHaveCount(1)
      await expect(canvasOf(win)).not.toHaveAttribute('data-moving')
      await looksLikeAWebPage(dm, made, 1)
      await shot(dm, 'pasted')
      const b = await box(made)
      expect(inside(b, area)).toBe(true)
      for (const other of await win.getByRole('article').filter({ visible: true }).all())
        if ((await other.getAttribute('aria-label')) !== 'Web page 127.0.0.1') expect(apart(b, await box(other)), (await other.getAttribute('aria-label'))!).toBe(true)
      await expect.poll(() => nodesOf(fileOf(folder)).at(-1)).toMatchObject({ type: 'link', url, width: 220, height: 64 })

      // Undo takes it off; the keys stay the board's.
      await dm.keyboard.press('Control+z')
      await expect(made).toHaveCount(0)
      await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)
      await dm.keyboard.press('Control+Shift+z')
      await expect(made).toBeVisible()
      await dm.keyboard.press('Control+z')
      await expect.poll(() => fileOf(folder)).toBe(SALT_ROAD_BOARD)

      // In a card the DM types in, it is text.
      await boardCard(win, 'Text').filter({ hasText: 'Spring tide' }).dblclick({ position: { x: 190, y: 40 } })
      await expect(typedText(win)).toBeFocused()
      await dm.keyboard.press('Control+End')
      await paste(dm, ` ${url}`)
      await dm.keyboard.press('Escape')
      await expect.poll(() => nodesOf(fileOf(folder)).find((n) => n.id === 'tide')!.text).toBe(`Spring tide in **3 days** ${url}`)
      expect(nodesOf(fileOf(folder))).toHaveLength(nodesOf(SALT_ROAD_BOARD).length)
      expect(asked).toEqual([])
    }),
  ))
