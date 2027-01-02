import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { apart, box, inside, onTopAt, right, themeColour, windowBox, type Box } from './boxes'
import { nextFrame } from './clocks'
import { aboveHotbar, closeVault, combatColumnCard, dock, helpDialog, hotbar, noteEntry, noteWindow, openOnThisMap, panelButton, sendBox, underDock, vaultFold, vaultPlace, vaultRow, vaultSearch, vaultSection, vaultWindow } from './dmPanels'
import { showTableViewWindow, unsent, windowFor } from './electronApp'
import { dragEntry } from './notesFolder'
import { dispatch, is, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'
import { boardCard, canvas, listBox, noteCard, openBoard, openFromTree, SALT_ROAD, SALT_ROAD_NOTES, boardWindow, showAll, textCard, typedText, withBoards, zoomOf } from './storyBoards'

// A Story Board in full screen (#530): what it covers and what lies on it, whose the keys are, and the steps of Esc.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png` })))

const BIG: [number, number] = [1920, 1080]
const fullButton = (win: Locator) => win.getByRole('button', { name: 'Full screen', exact: true })
const backButton = (win: Locator) => win.getByRole('button', { name: 'Leave full screen', exact: true })
const vaultButton = (win: Locator) => win.getByRole('button', { name: 'Vault', exact: true })
const bar = (win: Locator) => win.locator('.floating-bar')
const mapHost = (dm: Page) => dm.locator('.map-host')
/** The count of Unsent Changes and the Select tool's button also while a board hides them, when they have no role. */
const unsentNow = (dm: Page) => dm.locator('.send-box strong, .send-box-calm').textContent()
const selectTool = (dm: Page) => dm.locator('.hotbar').getByRole('button', { name: 'Select', exact: true, includeHidden: true })
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
/** On an empty part of its title bar. */
const onBar = async (win: Locator) => box(bar(win)).then((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }))
/** Its window fills the DM View, and the board in it has followed, which it does a frame later. */
const isFull = async (dm: Page, win: Locator) => {
  await expect.poll(async () => JSON.stringify(await box(win)) === JSON.stringify(await windowBox(dm))).toBe(true)
  await nextFrame(dm)
}
/** How far a card's middle lies from the middle of the board, on the screen. */
const fromMiddle = async (win: Locator, name: string) => {
  const [card, board] = [middle(await box(boardCard(win, name))), middle(await box(win.locator('.board-canvas')))]
  return [card.x - board.x, card.y - board.y].map(Math.round)
}
const focused = (dm: Page) => dm.evaluate(() => document.activeElement?.closest('[role=dialog]')?.getAttribute('aria-label') ?? document.activeElement?.tagName)

/** A Map in a colour nothing else has, with a Token selected, unsent, and the Table View window up: Enter on the Map Sends. */
const PINK: [number, number, number] = [255, 0, 200]
async function readyToSend(dm: Page, app: ElectronApplication) {
  await dispatch(dm, { type: 'addMap', bytes: new Uint8Array(solidPng(1200, 800, PINK)), format: 'image', name: 'Pink' })
  await showTableViewWindow(dm)
  await windowFor(app, 'player.html')
  await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 300, y: 200 } }] })
  await expect(sendBox(dm).getByRole('button', { name: /^Send/ })).toBeEnabled()
}

for (const size of [BIG, [1280, 800] as [number, number]])
  test(`the button and a double-click on the bar fill the DM View with the board, nothing shows through, and back, at ${size[0]} (#530)`, () =>
    withBoards(SALT_ROAD_NOTES, size, async (dm, folder, app) => {
      await readyToSend(dm, app)
      await panelButton(dm, 'Combat Tracker').click()
      await openOnThisMap(dm)
      const before = readFileSync(join(folder, SALT_ROAD), 'utf8')
      const win = await openBoard(dm, SALT_ROAD)
      await closeVault(dm)
      const panels = [mapHost(dm), dock(dm), underDock(dm), sendBox(dm), hotbar(dm), combatColumnCard(dm), dm.locator('.map-tabs')]
      for (const panel of panels) await expect(panel).toBeVisible()
      const places = await Promise.all(panels.map(box))
      const window = await box(win)
      const [zoom, witch] = [await zoomOf(win), await fromMiddle(win, 'The Reef Witch')]
      await expect(vaultButton(win)).toHaveCount(0)
      await expect(bar(win)).toHaveAttribute('title', 'Drag to move, double-click for full screen')

      await fullButton(win).click()
      await isFull(dm, win)
      for (const panel of panels) await expect(panel).toBeHidden()
      for (const at of places.map(middle)) expect(await onTopAt(win, at)).toBe(true)
      for (const edge of ['border-top-width', 'border-top-left-radius', 'border-bottom-right-radius']) await expect(win).toHaveCSS(edge, '0px')
      // The same spot in the middle, at the same zoom.
      expect(await zoomOf(win)).toBe(zoom)
      expect(await fromMiddle(win, 'The Reef Witch')).toEqual(witch)
      // Not a pixel of the Map, wherever it or a panel was.
      const view = await windowBox(dm)
      await dm.mouse.move(view.width / 2, view.height - 3)
      const grid = Array.from({ length: 400 }, (_, i) => ({ x: Math.round(((i % 20) + 0.5) * (view.width / 20)), y: Math.round((Math.floor(i / 20) + 0.5) * (view.height / 20)) }))
      const pixels = await pixelsAt(dm, dm, grid)
      expect(pixels.filter((p) => is(p, '#ff00c8', 90))).toEqual([])
      const board = (await themeColour(dm, 'bg')).match(/\d+/g)!.map(Number)
      const [corner] = await pixelsAt(dm, dm, [{ x: 6, y: view.height - 6 }])
      expect(Math.max(...corner.map((v, i) => Math.abs(v - board[i])))).toBeLessThan(20)

      // In the bar, from left to right, whole and not over each other.
      const buttons = await Promise.all([showAll(win), vaultButton(win), backButton(win), win.getByRole('button', { name: 'Close', exact: true })].map(box))
      const title = await box(win.locator('.item-window-title'))
      expect((await box(win.locator('.item-window-name'))).x).toBeLessThan(40)
      for (const [i, b] of buttons.entries()) {
        expect(Math.min(b.width, b.height)).toBeGreaterThanOrEqual(26)
        expect(inside(b, await box(bar(win)))).toBe(true)
        expect(b.x).toBeGreaterThanOrEqual(right(i ? buttons[i - 1] : title))
      }
      await showAll(win).click()
      await shot(dm, `full-${size[0]}`)

      await backButton(win).click()
      await expect.poll(() => box(win)).toEqual(window)
      for (const panel of panels) await expect(panel).toBeVisible()
      await expect(vaultButton(win)).toHaveCount(0)
      const at = await onBar(win)
      await dm.mouse.dblclick(at.x, at.y)
      await isFull(dm, win)
      // It stands still while it is full: a drag of its bar moves nothing, now or after.
      await dm.mouse.move(600, 12)
      await dm.mouse.down()
      await dm.mouse.move(700, 200, { steps: 4 })
      await dm.mouse.up()
      await isFull(dm, win)
      await dm.mouse.dblclick(600, 12)
      await expect.poll(() => box(win)).toEqual(window)
      expect(readFileSync(join(folder, SALT_ROAD), 'utf8')).toBe(before)
      // And its bar moves the window again.
      const from = await onBar(win)
      await dm.mouse.move(from.x, from.y)
      await dm.mouse.down()
      await dm.mouse.move(from.x + 30, from.y + 20, { steps: 4 })
      await dm.mouse.up()
      await expect.poll(async () => (await box(win)).width).toBe(window.width)
      expect((await box(win)).y).not.toBe(window.y)
    }))

test('the Vault, Item windows, menus and dialogs lie on a board in full screen, also once it is used, and J, L, Ctrl+Space, Ctrl+S and ? keep working (#530)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    await fullButton(win).click()
    await isFull(dm, win)

    await vaultButton(win).click()
    await expect(vaultWindow(dm)).toBeVisible()
    await expect(vaultButton(win)).toHaveAttribute('aria-pressed', 'true')
    await vaultSection(dm, 'Notes').click()
    await noteEntry(dm, 'Bram the guide').click()
    const note = noteWindow(dm, 'Bram the guide')
    await expect(note).toBeVisible()
    const onTop = async () => {
      for (const place of [vaultWindow(dm), note]) for (const [fx, fy] of [[0.02, 0.5], [0.5, 0.5], [0.98, 0.98]]) {
        const b = await box(place)
        expect(await onTopAt(place, { x: b.x + b.width * fx, y: b.y + b.height * fy })).toBe(true)
      }
    }
    await onTop()
    // Neither covers its bar.
    for (const place of [vaultWindow(dm), note]) expect(apart(await box(place), await box(bar(win)))).toBe(true)
    await shot(dm, 'full-vault-note')
    // The board is used: they stay where they are, on it.
    await dm.mouse.click(300, 900)
    expect(await focused(dm)).toBe('Item window The salt road')
    await onTop()

    await noteEntry(dm, 'Lamp Keepers').click({ button: 'right' })
    const menu = dm.getByRole('menu')
    await expect(menu).toBeVisible()
    expect(await onTopAt(menu, middle(await box(menu)))).toBe(true)
    await shot(dm, 'full-menu')
    await dm.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)

    // From the board: the help, Search all, the Vault, and Ctrl+S for the Note typed in last.
    await note.getByRole('textbox', { name: 'Note text' }).locator('.cm-line').last().click()
    await dm.keyboard.type('And of boats.')
    await dm.mouse.click(300, 900)
    await dm.keyboard.press('Control+s')
    await expect.poll(() => readFileSync(join(folder, 'Story/Bram the guide.md'), 'utf8')).toContain('And of boats.')
    await dm.keyboard.press('?')
    await expect(helpDialog(dm)).toBeVisible()
    expect(await onTopAt(helpDialog(dm), middle(await box(helpDialog(dm))))).toBe(true)
    await dm.keyboard.press('Escape')
    await expect(helpDialog(dm)).toHaveCount(0)
    await isFull(dm, win)
    await dm.keyboard.press('l')
    await expect(vaultWindow(dm)).toHaveCount(0)
    await dm.keyboard.press('j')
    await expect(vaultSection(dm, 'Notes')).toHaveAttribute('aria-pressed', 'true')
    // The Vault has the keyboard now; its own J closes it, and then the board has it.
    await dm.keyboard.press('j')
    await expect(vaultWindow(dm)).toHaveCount(0)
    await expect.poll(() => focused(dm)).toBe('Item window The salt road')
    await dm.keyboard.press('Control+Space')
    const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
    await expect(search).toBeVisible()
    await search.getByRole('combobox').pressSequentially('Lamp Keep')
    await expect(search.getByRole('option', { selected: true })).toContainText('Lamp Keepers')
    await shot(dm, 'full-search')
    await dm.keyboard.press('Enter')
    await expect(noteWindow(dm, 'Lamp Keepers')).toBeVisible()
    // The window that opened has the keyboard, not the board that had it before the search.
    await expect.poll(() => focused(dm)).toBe('Item window Lamp Keepers')
    await isFull(dm, win)

    // Back in its window, it is among them as any other: on top, as it was used last.
    await dm.mouse.click(300, 900)
    await backButton(win).click()
    await expect(sendBox(dm)).toBeVisible()
    const [kept, board] = [noteWindow(dm, 'Lamp Keepers'), await box(win)]
    const both = { x: board.x + board.width - 20, y: board.y + 200 }
    expect(inside({ ...both, width: 0, height: 0 }, board)).toBe(true)
    expect(await onTopAt(win, both)).toBe(true)
    await expect(kept).toBeVisible()
  }))

test('another board opened over it can fill the DM View too, and the first is under it after (#530)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Other.canvas': '{"nodes":[{"id":"a","type":"text","text":"Alone","x":0,"y":0,"width":200,"height":64}],"edges":[]}' }, BIG, async (dm) => {
    const first = await openBoard(dm, SALT_ROAD)
    await fullButton(first).click()
    await openFromTree(dm, 'Other.canvas')
    const other = boardWindow(dm, 'Other')
    await expect(other).toBeVisible()
    await vaultWindow(dm).getByRole('button', { name: 'Close Vault' }).click()
    await fullButton(other).click()
    await isFull(dm, other)
    for (const at of [{ x: 300, y: 300 }, { x: 1800, y: 1000 }]) expect(await onTopAt(other, at)).toBe(true)
    await dm.keyboard.press('Escape')
    await expect(backButton(other)).toHaveCount(0)
    await isFull(dm, first)
    await expect(sendBox(dm)).toBeHidden()
    await dm.keyboard.press('Escape')
    await expect(other).toHaveCount(0)
    await expect.poll(() => focused(dm)).toBe('Item window The salt road')
    await dm.keyboard.press('Escape')
    await expect(sendBox(dm)).toBeVisible()
    await expect(first).toBeVisible()
  }))

test('in full screen no key of the Map does anything and Enter Sends nothing, wherever the focus is (#530)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, _folder, app) => {
    await readyToSend(dm, app)
    const win = await openBoard(dm, SALT_ROAD)
    await noteEntry(dm, 'Bram the guide').click()
    const note = noteWindow(dm, 'Bram the guide')
    await expect(note).toBeVisible()
    await bar(win).click({ position: { x: 300, y: 10 } })
    await fullButton(win).click()
    await isFull(dm, win)
    // Every Command the Session gets comes back as a model.
    await dm.evaluate(() => {
      const w = window as unknown as { __models: number }
      w.__models = 0
      window.dndSplitter.onDmModel(() => w.__models++)
    })
    const models = () => dm.evaluate(() => (window as unknown as { __models: number }).__models)
    const count = await unsentNow(dm)
    const untouched = async (where: string) => {
      expect(await unsentNow(dm), where).toBe(count)
      await expect(selectTool(dm), where).toHaveAttribute('aria-pressed', 'true')
      await expect(aboveHotbar(dm).locator('*'), where).toHaveCount(0)
      await expect(combatColumnCard(dm), where).toHaveCount(0)
      await isFull(dm, win)
    }
    const MAP_KEYS = ['Enter', 'Control+z', 'Control+y', 'Delete', 'Backspace', 't', 'g', 'n', 'p', 'r', 'k', 'f', '+', '-', '0', 'ArrowLeft', 'F7']
    const press = async (where: string, keys: string[], focus: () => Promise<unknown>) => {
      const before = await models()
      for (const key of keys) {
        await focus()
        await dm.keyboard.press(key)
      }
      await dm.waitForTimeout(150)
      expect(await models(), `no Command from ${where}`).toBe(before)
      await untouched(where)
    }

    await press('the board', MAP_KEYS, () => win.evaluate((el: HTMLElement) => el.focus()))
    await press('a card', MAP_KEYS.filter((k) => k !== 'Delete'), () => boardCard(win, 'Bram the guide').evaluate((el: HTMLElement) => el.focus()))
    await press('a button in its bar', MAP_KEYS, () => showAll(win).focus())
    await press('an Item window', MAP_KEYS, () => note.evaluate((el: HTMLElement) => el.focus()))
    await press('a button of an Item window', ['Enter', ...MAP_KEYS.slice(1)], () => note.getByRole('button', { name: 'Keep open' }).focus())
    await press('nothing', MAP_KEYS, async () => {
      await dm.evaluate(() => (document.activeElement as HTMLElement).blur())
      expect(await focused(dm)).toBe('BODY')
    })

    await expect(vaultWindow(dm)).toBeVisible()
    await press('the Vault', MAP_KEYS, () => vaultWindow(dm).evaluate((el: HTMLElement) => el.focus()))
    await press('a section of the Vault', MAP_KEYS, () => vaultSection(dm, 'Notes').focus())
    // Ctrl+Z in a field with nothing left to undo is the Project's elsewhere.
    await press('the Vault’s search', ['Enter', 'Control+z', 'Control+y'], () => vaultSearch(dm).focus())
    await noteEntry(dm, 'Lamp Keepers').click({ button: 'right' })
    const menu = dm.getByRole('menu')
    await expect(menu).toBeVisible()
    await press('a menu', ['t', 'n', 'Control+z', '+'], async () => {})
    await menu.getByRole('menuitem', { name: 'Move to…' }).focus()
    await dm.keyboard.press('Enter')
    await expect(menu).toHaveCount(0)
    await expect(dm.getByRole('dialog', { name: /Move/ })).toBeVisible()
    await dm.keyboard.press('Escape')
    await untouched('a menu')

    // Once the DM is back at the Map, Enter Sends.
    await backButton(win).click()
    await dm.evaluate(() => (document.activeElement as HTMLElement).blur())
    await dm.keyboard.press('Enter')
    await expect(unsent(dm)).not.toHaveText(count!)
  }))

test('while a Stat Block is placed from the Vault the board in full screen fades and lets clicks through, and a dragged Note is its card (#530)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder, app) => {
    await readyToSend(dm, app)
    const count = await unsent(dm).textContent()
    const win = await openBoard(dm, SALT_ROAD)
    await fullButton(win).click()
    await isFull(dm, win)

    // A Note dragged from the Vault becomes a card: the board doesn't fade.
    await dragEntry(dm, 'Lamp Keepers', { x: 200, y: 800 }, { hold: true })
    await expect(win).toHaveCSS('opacity', '1')
    await expect(mapHost(dm)).toBeHidden()
    await dm.mouse.up()
    await expect.poll(() => readFileSync(join(folder, SALT_ROAD), 'utf8').split('Story/Lamp Keepers.md').length).toBe(3)

    await vaultSection(dm, 'Stat Blocks').click()
    await vaultSearch(dm).fill('Goblin')
    await vaultRow(dm, 'Goblin').hover()
    await vaultPlace(dm, 'Goblin').click()
    await expect(win).toHaveCSS('opacity', '0.25')
    await expect(win).toHaveCSS('pointer-events', 'none')
    await expect(mapHost(dm)).toBeVisible()
    await expect(sendBox(dm)).toBeVisible()
    await shot(dm, 'full-placing')
    const at = { x: 700, y: 600 }
    expect(await onTopAt(mapHost(dm), at)).toBe(true)
    await dm.mouse.click(at.x, at.y)
    await expect(unsent(dm)).not.toHaveText(count!)
    const placed = await unsent(dm).textContent()
    // Enter Sends nothing now either, and Esc puts the tool away: the board is back, as it was.
    await dm.keyboard.press('Enter')
    await dm.keyboard.press('Escape')
    await expect(win).toHaveCSS('opacity', '1')
    await expect(mapHost(dm)).toBeHidden()
    await isFull(dm, win)
    expect(await unsentNow(dm)).toBe(placed)
    await expect.poll(() => focused(dm)).toBe('Item window The salt road')

    // So it goes for a row that is dragged to the Map, and for a Spell.
    const had = (await unsentNow(dm))!
    await vaultRow(dm, 'Goblin').hover()
    await dm.mouse.down()
    await dm.mouse.move(900, 700, { steps: 8 })
    await expect(win).toHaveCSS('opacity', '0.25')
    await expect(mapHost(dm)).toBeVisible()
    await dm.mouse.move(840, 640, { steps: 3 })
    await dm.mouse.up()
    await expect.poll(() => unsentNow(dm)).not.toBe(had)
    await expect(win).toHaveCSS('opacity', '1')
    await expect(mapHost(dm)).toBeHidden()
    await vaultSection(dm, 'Spells').click()
    await vaultSearch(dm).fill('Fireball')
    await vaultRow(dm, 'Fireball').hover()
    await vaultPlace(dm, 'Fireball').click()
    await expect(win).toHaveCSS('opacity', '0.25')
    await expect(sendBox(dm)).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(win).toHaveCSS('opacity', '1')
    await isFull(dm, win)
  }))

test('while typing in full screen each Esc does one thing: closes the list, ends the typing and saves, lets go of the card, leaves full screen, closes the window; Ctrl+Z and the keys of the Map never leave the card (#526, #530)', () =>
  withBoards({ 'Typing.canvas': canvas([noteCard('n', 'Ferry.md', [0, 0, 260, 220]), textCard('t', 'Salt', [300, 0, 260, 100])]), 'Ferry.md': 'Left at dusk.\n' }, BIG, async (dm, folder, app) => {
    await readyToSend(dm, app)
    const fileOf = (path: string) => readFileSync(join(folder, path), 'utf8')
    const before = fileOf('Typing.canvas')
    const win = await openBoard(dm, 'Typing.canvas')
    await closeVault(dm)
    const place = await box(win)
    await fullButton(win).click()
    await isFull(dm, win)
    await dm.evaluate(() => {
      const w = window as unknown as { __models: number }
      w.__models = 0
      window.dndSplitter.onDmModel(() => w.__models++)
    })
    const editor = typedText(win)
    const picked = win.locator('.react-flow__node.selected')
    const list = dm.locator('.cm-tooltip-autocomplete')
    const type = async (name: string, text: string) => {
      await box(boardCard(win, name)).then((b) => dm.mouse.dblclick(b.x + b.width / 2, b.y + b.height - 14))
      await expect(editor).toBeFocused()
      await dm.keyboard.type(text, { delay: 20 })
    }

    await type('Ferry', 'Nine r t Enter ')
    for (let i = 0; i < 8; i++) await dm.keyboard.press('Control+z')
    await expect(editor).toHaveText('Left at dusk.')
    for (const key of ['Delete', 'Control+y', 'F7', 'Control+End']) await dm.keyboard.press(key)
    await dm.keyboard.type('[[Fer', { delay: 20 })
    await expect(list.getByRole('option').filter({ hasText: 'Ferry' })).toBeVisible()
    const at = await listBox(list)
    expect(await onTopAt(list, { x: at.x + 20, y: at.y + at.height - 12 })).toBe(true)
    await shot(dm, 'full-typing')

    await dm.keyboard.press('Escape')
    await expect(list).toHaveCount(0)
    await expect(editor).toBeFocused()
    expect(fileOf('Ferry.md')).toBe('Left at dusk.\n')
    await dm.keyboard.press('Escape')
    await expect(editor).toHaveCount(0)
    await expect.poll(() => fileOf('Ferry.md')).toMatch(/\[\[Fer\]{0,2}$/)
    await expect(picked).toHaveCount(1)
    await isFull(dm, win)
    await dm.keyboard.press('Escape')
    await expect(picked).toHaveCount(0)
    await isFull(dm, win)

    // A text is the board's to undo, and with nothing left to undo nothing else is.
    await type('Text', ' road')
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf('Typing.canvas')).toBe(before.replace('Salt', 'Salt road'))
    for (let i = 0; i < 4; i++) await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf('Typing.canvas')).toBe(before)
    await dm.keyboard.press('Escape')
    await expect(picked).toHaveCount(0)
    await isFull(dm, win)
    expect(await dm.evaluate(() => (window as unknown as { __models: number }).__models)).toBe(0)
    await dm.keyboard.press('Escape')
    await expect.poll(() => box(win)).toEqual(place)
    await dm.keyboard.press('Escape')
    await expect(win).toHaveCount(0)
  }))

test('Esc lets go of what is picked, then leaves full screen, then closes the window; one press one step, also from the Vault and from nowhere (#530)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const window = await box(win)
    await fullButton(win).click()
    await isFull(dm, win)
    const card = await box(boardCard(win, 'The Reef Witch'))
    await dm.mouse.click(card.x + card.width / 2, card.y + card.height - 14)
    await expect(win.locator('.react-flow__node.selected')).toHaveCount(1)
    await dm.keyboard.press('Escape')
    await expect(win.locator('.react-flow__node.selected')).toHaveCount(0)
    await isFull(dm, win)
    // Held down, it only leaves full screen.
    await dm.keyboard.down('Escape')
    await dm.keyboard.down('Escape')
    await dm.keyboard.down('Escape')
    await dm.keyboard.up('Escape')
    await expect.poll(() => box(win)).toEqual(window)
    await expect(sendBox(dm)).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(win).toHaveCount(0)

    // From the Vault: the Reading window, then the Vault, as anywhere, and the board stays full.
    await openBoard(dm, SALT_ROAD)
    await noteEntry(dm, 'Bram the guide').click()
    await expect(noteWindow(dm, 'Bram the guide')).toBeVisible()
    await bar(win).click({ position: { x: 300, y: 10 } })
    await fullButton(win).click()
    await isFull(dm, win)
    await vaultFold(dm).focus()
    await dm.keyboard.press('Escape')
    await expect(noteWindow(dm, 'Bram the guide')).toHaveCount(0)
    await expect(vaultWindow(dm)).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(vaultWindow(dm)).toHaveCount(0)
    await isFull(dm, win)
    await dm.evaluate(() => (document.activeElement as HTMLElement).blur())
    await dm.keyboard.press('Escape')
    await expect.poll(() => box(win)).toEqual(window)

    // The guided tour points at the panels, so the board goes back to its window for it.
    await fullButton(win).click()
    await isFull(dm, win)
    await dm.keyboard.press('?')
    await helpDialog(dm).getByRole('button', { name: 'Take the tour again' }).click()
    await expect(dm.getByRole('dialog', { name: 'Guided tour' })).toBeVisible()
    await expect(sendBox(dm)).toBeVisible()
    expect(await box(win)).toEqual(window)
  }))
