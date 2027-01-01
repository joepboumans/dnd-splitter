import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, inside, right, themeColour, windowBox } from './boxes'
import { closeVault, combatColumnCard, dock, hotbar, noteWindow, panelButton, pinOnMap, sendBox, vaultFold, vaultWindow } from './dmPanels'
import { solidPng } from './pngFixture'
import { boardCard, boardEntry, boardWindow, canvas, noteCard, openBoard, openFromTree, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, showAll, textCard, webCard, withBoards, zoomOf } from './storyBoards'

// A Story Board's window (#524): opening it, what its cards open, and what other apps do to its file. How it looks is in storyBoardLooks.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png` })))

const windows = (dm: Page) => dm.getByRole('dialog', { name: /^Item window / })
const keepOpen = (win: Locator) => win.getByRole('button', { name: 'Keep open' })
const noteText = (win: Locator) => win.getByRole('textbox', { name: 'Note text' })
const notice = (win: Locator) => win.locator('.board-notice')

/** What the app asks the computer to open, in order, instead of opening it. */
const openedOutside = async (app: ElectronApplication) => {
  await app.evaluate(({ shell }) => {
    const opened: string[] = []
    Object.assign(globalThis, { opened })
    shell.openExternal = async (url: string) => void opened.push(url)
    shell.openPath = async (path: string) => (opened.push(path), '')
  })
  return () => app.evaluate(() => (globalThis as unknown as { opened: string[] }).opened)
}

test('in the tree a Story Board has its own icon and no .canvas, and keeps it when it is renamed (#524)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Story/The salt road.md': 'A Note of that name.\n' }, [1280, 800], async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await vaultFold(dm).click()
    const [board, note] = [boardEntry(dm, SALT_ROAD), boardEntry(dm, 'Story/The salt road.md')]
    await expect(board).toHaveText('The salt road')
    await expect(note).toHaveText('The salt road')
    await expect(board).toHaveAccessibleDescription('Story Board')
    const icon = (row: Locator) => row.locator('svg').innerHTML()
    expect(await icon(board)).not.toBe(await icon(note))
    const [drawn, name] = [await box(board.locator('svg')), await box(board.locator('.cut-short'))]
    expect(drawn.width).toBe(14)
    expect(right(drawn)).toBeLessThanOrEqual(name.x)
    await expect(board.locator('svg')).toHaveCSS('color', await themeColour(dm, 'muted'))
    // A board can't be pinned on a Map.
    await expect(pinOnMap(dm, 'The salt road')).toHaveCount(1)
    if (shots) await vaultWindow(dm).screenshot({ path: `${shots}/tree.png` })

    await board.focus()
    await dm.keyboard.press('F2')
    const field = vaultWindow(dm).getByRole('textbox', { name: 'New name' })
    await expect(field).toHaveValue('The salt road')
    await field.fill('The long road')
    await dm.keyboard.press('Enter')
    await expect(boardEntry(dm, 'Story/The long road.canvas')).toHaveText('The long road')
    expect(readFileSync(join(folder, 'Story/The long road.canvas'), 'utf8')).toBe(SALT_ROAD_BOARD)
    // Its window goes on with it.
    await expect(win).toHaveCount(0)
    await expect(boardCard(boardWindow(dm, 'The long road'), 'The missing ferry')).toBeVisible()
  }))

for (const size of [[1920, 1080], [1280, 800]] as [number, number][])
  test(`its window opens at two thirds of the free area, over no panel, and leaves the Reading window alone, at ${size[0]} (#524)`, () =>
    withBoards(SALT_ROAD_NOTES, size, async (dm) => {
      await panelButton(dm, 'Combat Tracker').click()
      await expect(combatColumnCard(dm)).toBeVisible()
      await openFromTree(dm, 'Story/Bram the guide.md')
      const note = noteWindow(dm, 'Bram the guide')
      await expect(noteText(note)).toContainText('Afraid of the dark')
      const before = await box(note)
      const win = await openBoard(dm, SALT_ROAD)

      const at = await box(win)
      const panels = await Promise.all([combatColumnCard(dm), dock(dm), hotbar(dm), sendBox(dm)].map(box))
      for (const panel of panels) expect(apart(at, panel)).toBe(true)
      expect(inside(at, await windowBox(dm))).toBe(true)
      const [column, top, bar] = panels
      const [freeWidth, freeHeight] = [size[0] - 10 - (right(column) + 10), bar.y - 10 - (bottom(top) + 10)]
      expect((at.width * at.height) / (freeWidth * freeHeight)).toBeGreaterThan(0.64)
      expect((at.width * at.height) / (freeWidth * freeHeight)).toBeLessThan(0.69)

      await expect(keepOpen(win)).toHaveCount(0)
      for (const name of ['Show all', 'Close']) expect((await box(win.getByRole('button', { name }))).width).toBeGreaterThan(20)
      await expect(win.locator('.item-window-name')).toHaveText('Story /The salt road')
      // The Reading window stays the one that the next Note replaces.
      expect(await box(note)).toEqual(before)
      await expect(keepOpen(note)).toHaveAttribute('aria-pressed', 'false')

      // Opened again, it comes to the front.
      const z = (w: Locator) => w.evaluate((el) => Number(getComputedStyle(el).zIndex))
      await dm.mouse.click(right(before) - 150, before.y + 12)
      expect(await z(note)).toBeGreaterThan(await z(win))
      await openFromTree(dm, SALT_ROAD)
      await expect.poll(async () => (await z(win)) > (await z(note))).toBe(true)
      await expect(windows(dm)).toHaveCount(2)
      expect(await box(win)).toEqual(at)
      await shot(dm, `window-${size[0]}`)

      // Esc closes it, and the Note stays.
      await win.focus()
      await dm.keyboard.press('Escape')
      await expect(win).toHaveCount(0)
      await expect(note).toBeVisible()
    }))

test('nothing opens a Story Board as a Note: not a link in a Note, and not Search all (#524)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Plans.md': 'See [[The salt road.canvas]].\n' }, [1920, 1080], async (dm, folder) => {
    await openFromTree(dm, 'Plans.md')
    const plans = noteWindow(dm, 'Plans')
    await noteText(plans).getByRole('link', { name: 'The salt road.canvas' }).click()
    const win = boardWindow(dm, 'The salt road')
    await expect(boardCard(win, 'The missing ferry')).toBeVisible()
    await expect(plans).toBeVisible()
    await win.getByRole('button', { name: 'Close' }).click()
    await expect(win).toHaveCount(0)

    await dm.keyboard.press('Control+Space')
    const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
    await search.getByRole('combobox', { name: 'Search Notes and the Library' }).pressSequentially('salt road')
    await expect(search.getByRole('option', { selected: true })).toContainText('The salt road')
    await dm.keyboard.press('Enter')
    await expect(boardCard(win, 'The missing ferry')).toBeVisible()
    await expect(noteText(win)).toHaveCount(0)
    expect(readFileSync(join(folder, SALT_ROAD), 'utf8')).toBe(SALT_ROAD_BOARD)
  }))

test('a card’s name opens its Note, a link on a card opens as in a Note, and a web page opens in the DM’s browser (#524)', () =>
  withBoards(
    {
      ...SALT_ROAD_NOTES,
      'rules.pdf': '%PDF-1.4',
      'Links.canvas': canvas([
        noteCard('bram', 'Story/Bram the guide.md', [0, 0, 260, 120]),
        textCard('links', 'Ask [[Lamp Keepers]], then [[rules.pdf]] and [[The missing ferry#Clues]]. A [[@Goblin]] waits.', [300, 0, 260, 120]),
        webCard('web', 'https://www.example.com/tides', [0, 160, 260, 64]),
        webCard('trap', 'file:///etc/passwd', [300, 160, 260, 64]),
        noteCard('rules', 'rules.pdf', [0, 260, 260, 48]),
        noteCard('board', SALT_ROAD, [300, 260, 260, 48]),
      ]),
    },
    [1920, 1080],
    async (dm, folder, app) => {
      const opened = await openedOutside(app)
      const win = await openBoard(dm, 'Links.canvas')
      await closeVault(dm)

      await boardCard(win, 'Bram the guide').getByRole('button', { name: 'Bram the guide' }).click()
      const bram = noteWindow(dm, 'Bram the guide')
      await expect(noteText(bram)).toContainText('Afraid of the dark')
      await expect(keepOpen(bram)).toHaveAttribute('aria-pressed', 'false')
      expect(apart(await box(bram), await box(win))).toBe(true)

      // The next one takes the Reading window's place; with Ctrl it is kept open beside it.
      await win.getByRole('link', { name: 'Lamp Keepers' }).click()
      await expect(noteWindow(dm, 'Lamp Keepers')).toBeVisible()
      await expect(bram).toHaveCount(0)
      await win.getByRole('link', { name: 'The missing ferry > Clues' }).click({ modifiers: ['Control'] })
      await expect(keepOpen(noteWindow(dm, 'The missing ferry'))).toHaveAttribute('aria-pressed', 'true')
      await expect(noteWindow(dm, 'Lamp Keepers')).toBeVisible()
      await win.getByRole('link', { name: 'Goblin' }).click()
      await expect(dm.getByRole('dialog', { name: 'Item window Goblin', exact: true })).toBeVisible()

      await win.getByRole('link', { name: 'rules.pdf' }).click()
      await expect.poll(opened).toEqual([join(folder, 'rules.pdf')])
      await boardCard(win, 'rules.pdf').getByRole('button').click()
      await expect.poll(opened).toEqual([join(folder, 'rules.pdf'), join(folder, 'rules.pdf')])
      await win.getByRole('button', { name: 'example.com' }).click()
      await expect.poll(opened).toHaveLength(3)
      expect((await opened())[2]).toBe('https://www.example.com/tides')

      // Only a web page: anything else could start a program.
      await win.getByRole('button', { name: 'file:///etc/passwd' }).click()
      await expect(dm.getByText('Only a web page (http or https) can be opened')).toBeVisible()
      for (const url of ['javascript:alert(1)', 'obsidian://open?path=x', '']) expect(await dm.evaluate((url) => window.dndSplitter.openWebPage(url), url)).toMatchObject({ ok: false })
      expect(await opened()).toHaveLength(3)

      await boardCard(win, 'The salt road').getByRole('button').click()
      await expect(boardCard(boardWindow(dm, 'The salt road'), 'The missing ferry')).toBeVisible()
    },
  ))

test('a change by another app shows by itself; a damaged file keeps what it showed, and a deleted one says so (#524)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Story/Broken.canvas': '{"nodes":[' }, [1920, 1080], async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    const file = join(folder, SALT_ROAD)
    await expect(boardCard(win, 'The missing ferry')).toContainText('nine aboard')
    await expect(win.locator('.board-line')).toHaveCount(10)

    // A Note on a card, an image on one, and the board itself.
    writeFileSync(join(folder, 'Story/The missing ferry.md'), 'All of them came back.\n')
    await expect(boardCard(win, 'The missing ferry')).toContainText('All of them came back.')
    await expect(boardCard(win, 'The missing ferry')).not.toContainText('nine aboard')
    const picture = boardCard(win, 'The old watch.png').getByRole('img')
    const source = await picture.getAttribute('src')
    writeFileSync(join(folder, 'Story/The old watch.png'), solidPng(40, 30, [200, 30, 30]))
    await expect(picture).not.toHaveAttribute('src', source!)
    await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(40)
    writeFileSync(join(folder, 'Story/New clue.md'), 'A wet coin.\n')
    writeFileSync(file, SALT_ROAD_BOARD.replace('Spring tide in **3 days**', 'Spring tide **tonight**').replace('Story/Bram the guide.md', 'Story/New clue.md'))
    await expect(win.getByText('Spring tide tonight')).toBeVisible()
    await expect(boardCard(win, 'New clue')).toBeVisible()
    await expect(boardCard(win, 'Bram the guide')).toHaveCount(0)

    // A card's Note is gone, and comes back.
    rmSync(join(folder, 'Story/Lamp Keepers.md'))
    await expect(boardCard(win, 'Lamp Keepers')).toContainText('Not found')
    writeFileSync(join(folder, 'Story/Lamp Keepers.md'), 'Back.\n')
    await expect(boardCard(win, 'Lamp Keepers')).not.toContainText('Not found')

    writeFileSync(file, '{"nodes":[{"id":')
    await expect(notice(win)).toContainText('This file was damaged by another app')
    await expect(boardCard(win, 'New clue')).toBeVisible()
    const [strip, drawn] = [await box(notice(win)), await box(win.locator('.board-canvas'))]
    expect(bottom(strip)).toBeLessThanOrEqual(drawn.y)
    await expect(notice(win)).toHaveCSS('background-color', await themeColour(dm, 'notice-bg'))
    await shot(dm, 'damaged-while-open')
    expect(readFileSync(file, 'utf8')).toBe('{"nodes":[{"id":')
    writeFileSync(file, SALT_ROAD_BOARD)
    await expect(notice(win)).toHaveCount(0)
    await expect(boardCard(win, 'Bram the guide')).toBeVisible()

    renameSync(file, `${file}.gone`)
    await expect(notice(win)).toHaveText(`Not found: ${SALT_ROAD}`)
    await expect(win.locator('.board-canvas')).toHaveCount(0)
    await shot(dm, 'deleted')
    renameSync(`${file}.gone`, file)
    await expect(boardCard(win, 'Bram the guide')).toBeVisible()

    // Damaged from the start.
    await boardEntry(dm, 'Story/Broken.canvas').click()
    await expect(notice(boardWindow(dm, 'Broken'))).toContainText('This file is damaged')
    await shot(dm, 'damaged')
  }))

test('React Flow is loaded when the first board opens; and opening, moving around in and closing one leaves its file as it was (#524)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Empty.canvas': '' }, [1920, 1080], async (dm, folder) => {
    const files = [SALT_ROAD, 'Empty.canvas'].map((path) => join(folder, path))
    const before = files.map((file) => ({ bytes: readFileSync(file, 'utf8'), changed: statSync(file).mtimeMs }))
    const loaded = () => dm.evaluate(() => !!document.querySelector('head link[href*="/Board-"]'))
    expect(await loaded()).toBe(false)
    await openBoard(dm, 'Empty.canvas')
    expect(await loaded()).toBe(true)
    await expect(notice(boardWindow(dm, 'Empty'))).toHaveCount(0)

    const win = await openBoard(dm, SALT_ROAD)
    const at = await box(win.locator('.board-canvas'))
    await dm.mouse.move(at.x + at.width / 2, at.y + at.height - 12)
    await dm.mouse.down()
    await dm.mouse.move(at.x + 80, at.y + 300, { steps: 5 })
    await dm.mouse.up()
    await dm.mouse.wheel(0, -300)
    await expect.poll(() => zoomOf(win)).toBeGreaterThan(1)
    await showAll(win).click()
    // Of a card that is picked nothing is kept either.
    await boardCard(win, 'The Reef Witch').click({ position: { x: 20, y: 150 } })
    for (const name of ['The salt road', 'Empty']) await boardWindow(dm, name).getByRole('button', { name: 'Close' }).click()
    await expect(windows(dm)).toHaveCount(0)
    files.forEach((file, i) => expect({ bytes: readFileSync(file, 'utf8'), changed: statSync(file).mtimeMs }).toEqual(before[i]))
  }))
