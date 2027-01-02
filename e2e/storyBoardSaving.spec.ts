import { existsSync, mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { IPC } from '../src/shared/api'
import { apart, box, inside, right, windowBox } from './boxes'
import { notesSection, vaultFold, vaultWindow } from './dmPanels'
import { browserWindowShowing, clickToEnd, closed, tellStatus, withApp } from './electronApp'
import { dragEntry } from './notesFolder'
import { boardCard, boardEntry, boardWindow, canvas, noteCard, openBoard, openFromTree, SALT_ROAD, SALT_ROAD_BOARD, SALT_ROAD_NOTES, textCard, withBoards } from './storyBoards'

// A Story Board's file (#525): making one, and what becomes of the DM's changes when something goes wrong. Arranging cards is in storyBoardArrange.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' })))

const BIG: [number, number] = [1920, 1080]
const fileOf = (folder: string, path = SALT_ROAD) => readFileSync(join(folder, path), 'utf8')
const placeOf = (text: string, id: string) => JSON.parse(text).nodes.find((n: { id: string }) => n.id === id) as { x: number; y: number } | undefined
const question = (dm: Page) => dm.getByRole('alertdialog')
const leaveUnsaved = (dm: Page) => question(dm).getByRole('button', { name: 'Leave without saving' })
const close = (win: Locator) => win.getByRole('button', { name: 'Close' }).click()
/** The title's dot, for what is not saved. */
const title = (win: Locator) => win.locator('.item-window-title')

/** Drags a card by its lower edge, and lets go unless `hold`. */
async function dragCard(dm: Page, card: Locator, [dx, dy]: [number, number], { hold = false } = {}) {
  // As it is on the screen: a notice above the board makes that lower, and only in the frame that is drawn then is the same spot in its middle again (#530).
  await dm.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  const b = await box(card)
  const from = { x: b.x + b.width / 2, y: b.y + b.height - 6 }
  await dm.mouse.move(from.x, from.y)
  await dm.mouse.down()
  await dm.mouse.move(from.x + dx / 2, from.y + dy / 2, { steps: 4 })
  await dm.mouse.move(from.x + dx, from.y + dy, { steps: 4 })
  if (!hold) await dm.mouse.up()
}
const quit = (app: ElectronApplication) => app.evaluate(({ app }) => app.quit())
/** By the X of its own window. */
const pressX = async (app: ElectronApplication) => (await browserWindowShowing(app, 'dm.html')).evaluate((w) => w!.close())

/** Nothing can be written over this file until what this gives back is called. */
function block(file: string) {
  mkdirSync(`${file}.saving`)
  return () => rmdirSync(`${file}.saving`)
}

test('New Story Board, beside New Note and in the tree’s menu: its name is typed in place, it opens empty, and Undo in the tree takes it back (#525)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Loose.md': 'A loose thought.\n' }, [1280, 800], async (dm, folder) => {
    await openFromTree(dm, 'Loose.md')
    await vaultFold(dm).click()
    const head = notesSection(dm)
    const [note, board, newFolder] = ['New Note', 'New Story Board', 'New folder'].map((name) => head.getByRole('button', { name, exact: true }))
    const [a, b, c] = [await box(note), await box(board), await box(newFolder)]
    expect([b.y, b.width, b.height]).toEqual([a.y, a.width, a.height])
    expect(apart(a, b) && apart(b, c) && b.x > a.x && b.x < c.x).toBe(true)
    expect(inside(c, await box(vaultWindow(dm)))).toBe(true)
    expect((await box(board.locator('svg'))).width).toBe(16)
    await expect(board).toHaveAttribute('title', 'New Story Board\nIn the Notes folder')

    await board.click()
    const field = vaultWindow(dm).getByRole('textbox', { name: 'New Story Board name' })
    await expect(field).toBeFocused()
    if (shots) await vaultWindow(dm).screenshot({ path: `${shots}/new-board.png` })
    await field.fill('The heist')
    await field.press('Enter')
    const win = boardWindow(dm, 'The heist')
    await expect(win).toBeVisible()
    await expect.poll(() => existsSync(join(folder, 'The heist.canvas'))).toBe(true)
    expect(fileOf(folder, 'The heist.canvas')).toBe('')
    await vaultFold(dm).click()
    await expect(boardEntry(dm, 'The heist.canvas')).toHaveText('The heist')
    await shot(dm, 'new-board-open')

    // Its first card makes it a board as Obsidian writes them.
    const at = await box(win.locator('.board-canvas'))
    await dragEntry(dm, 'Loose', { x: right(at) - 60, y: at.y + at.height - 60 })
    await expect(boardCard(win, 'Loose')).toContainText('A loose thought.')
    await expect.poll(() => fileOf(folder, 'The heist.canvas')).toMatch(/^\{\n\t"nodes":\[\n\t\t\{"id":"[0-9a-f]{16}","type":"file","file":"Loose.md","x":-?\d+,"y":-?\d+,"width":260,"height":220\}\n\t\],\n\t"edges":\[\]\n\}$/)
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder, 'The heist.canvas')).toBe('')

    // The tree's own Undo takes back the board, as it does a Note: unasked while it is empty.
    await vaultWindow(dm).getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(win).toHaveCount(0)
    await expect.poll(() => existsSync(join(folder, 'The heist.canvas'))).toBe(false)

    await boardEntry(dm, 'Story/Bram the guide.md').click({ button: 'right' })
    const menu = dm.getByRole('menu', { name: 'Notes tree menu' })
    await expect(menu.getByRole('menuitem').nth(1)).toHaveText('New Story Board here')
    await expect(menu.getByRole('menuitem').nth(1)).toHaveAttribute('title', 'In Story')
    await menu.getByRole('menuitem', { name: 'New Story Board here' }).click()
    // The ending may be typed too.
    await field.fill('Act 2.canvas')
    await field.press('Enter')
    await expect(boardWindow(dm, 'Act 2')).toBeVisible()
    expect(existsSync(join(folder, 'Story/Act 2.canvas'))).toBe(true)
    // Not over one that is there.
    await vaultFold(dm).click()
    await board.click()
    await field.fill('The salt road')
    await field.press('Enter')
    await expect(dm.getByText(/already/)).toBeVisible()
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)
  }))

test('an open board goes on after it is renamed, moved or deleted in the tree and that is undone, its changes and their Undo with it (#525)', () =>
  withBoards({ ...SALT_ROAD_NOTES, 'Old/': '' }, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    await dragCard(dm, boardCard(win, 'The Reef Witch'), [60, 20])
    const entry = boardEntry(dm, SALT_ROAD)
    await entry.focus()
    await dm.keyboard.press('F2')
    await vaultWindow(dm).getByRole('textbox', { name: 'New name' }).fill('The long road')
    await dm.keyboard.press('Enter')
    const renamed = boardWindow(dm, 'The long road')
    await expect(boardCard(renamed, 'The Reef Witch')).toBeVisible()
    expect(existsSync(join(folder, SALT_ROAD))).toBe(false)
    const LONG = 'Story/The long road.canvas'
    const moved = fileOf(folder, LONG)
    expect(placeOf(moved, 'witch')!.x).toBeGreaterThan(850)
    await expect(title(renamed)).toHaveText('The long road')

    await renamed.focus()
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder, LONG)).toBe(SALT_ROAD_BOARD)
    await dm.keyboard.press('Control+Shift+z')
    await expect.poll(() => fileOf(folder, LONG)).toBe(moved)

    // Into another folder, and back by the tree's Undo.
    await boardEntry(dm, LONG).dragTo(boardEntry(dm, 'Old'))
    await expect.poll(() => existsSync(join(folder, 'Old/The long road.canvas'))).toBe(true)
    await expect(boardCard(renamed, 'The Reef Witch')).toBeVisible()
    await vaultWindow(dm).getByRole('button', { name: 'Undo', exact: true }).click()
    await expect.poll(() => existsSync(join(folder, LONG))).toBe(true)
    await dragCard(dm, boardCard(renamed, 'Bram the guide'), [-40, 30])
    await expect.poll(() => placeOf(fileOf(folder, LONG), 'bram')!.y).toBeGreaterThan(106)

    // A Note on it that gets another name keeps its card.
    await boardEntry(dm, 'Story/Bram the guide.md').focus()
    await dm.keyboard.press('F2')
    await vaultWindow(dm).getByRole('textbox', { name: 'New name' }).fill('Bram')
    await dm.keyboard.press('Enter')
    await expect(boardCard(renamed, 'Bram')).toBeVisible()
    await expect(boardCard(renamed, 'Bram the guide')).toHaveCount(0)

    await dragCard(dm, boardCard(renamed, 'Bram'), [-20, 10])
    const left = placeOf(fileOf(folder, LONG), 'bram')!
    await boardEntry(dm, LONG).focus()
    await dm.keyboard.press('Delete')
    await question(dm).getByRole('button', { name: 'Delete' }).click()
    await expect(renamed).toHaveCount(0)
    const gone = JSON.parse(readFileSync(join(folder, '.trash/The long road.canvas'), 'utf8')) as { nodes: { id: string; x: number }[] }
    expect(gone.nodes.find((n) => n.id === 'bram')!.x).toBeLessThan(left.x + 1)
    await vaultWindow(dm).getByRole('button', { name: 'Undo', exact: true }).click()
    await boardEntry(dm, LONG).click()
    await expect(boardCard(renamed, 'Bram')).toBeVisible()
  }))

test('a change another app makes right before a save is kept, and the DM’s is made in it; of a card that is gone there it says so, and Undo starts again (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    const file = join(folder, SALT_ROAD)
    // Let go before the app can have heard of it.
    await dragCard(dm, boardCard(win, 'The Reef Witch'), [60, 20], { hold: true })
    const theirs = SALT_ROAD_BOARD.replace('Spring tide in **3 days**', 'Spring tide **tonight**').replace('{\n\t"nodes"', '{\n\t"theirs": 1,\n\t"nodes"')
    writeFileSync(file, theirs)
    await dm.mouse.up()
    await expect.poll(() => placeOf(fileOf(folder), 'witch')!.x).toBeGreaterThan(850)
    const { x, y } = placeOf(fileOf(folder), 'witch')!
    expect(fileOf(folder)).toBe(theirs.replace('"x":850,"y":620', `"x":${x},"y":${y}`))
    await expect(win.getByText('Spring tide tonight')).toBeVisible()

    // The DM's change can be undone, not what went before the other app's.
    await dm.keyboard.press('Control+z')
    await expect.poll(() => fileOf(folder)).toBe(theirs)
    await dm.keyboard.press('Control+z')
    await dragCard(dm, boardCard(win, 'Bram the guide'), [-40, 20], { hold: true })
    const without = canvas([textCard('tide', 'All that is left', [400, 790, 200, 48]), noteCard('bell', 'Story/The drowned bell.md', [400, 640, 200, 48])])
    writeFileSync(file, without)
    await dm.mouse.up()
    await expect(dm.getByText('Another app took a card you changed off the Story Board, so that change is gone.')).toBeVisible()
    await expect(win.getByText('All that is left')).toBeVisible()
    await expect(boardCard(win, 'Bram the guide')).toHaveCount(0)
    expect(fileOf(folder)).toBe(without)
  }))

test('a change that can’t be saved stays, a message says why, and it goes with the next one; closing asks first (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    const unblock = block(join(folder, SALT_ROAD))
    const witch = boardCard(win, 'The Reef Witch')
    const before = await box(witch)
    await dragCard(dm, witch, [60, 20])
    const message = dm.getByText(/^The salt road could not be saved: .*Your changes stay here and are tried again with the next one\.$/)
    await expect(message).toBeVisible()
    await expect(title(win)).toHaveText('The salt road •')
    await expect.poll(async () => (await box(witch)).x).toBeGreaterThan(before.x + 50)
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)
    await shot(dm, 'not-saved')

    await close(win)
    await expect(question(dm)).toContainText('This Story Board has changes that could not be saved.')
    await expect(question(dm).getByRole('button')).toHaveText(['Save', 'Leave without saving', 'Cancel'])
    expect(inside(await box(question(dm)), await windowBox(dm))).toBe(true)
    await shot(dm, 'closing-asks')
    await question(dm).getByRole('button', { name: 'Cancel' }).click()
    await expect(win).toBeVisible()
    // Still blocked, Save keeps the window.
    await close(win)
    await question(dm).getByRole('button', { name: 'Save', exact: true }).click()
    await expect(question(dm)).toHaveCount(0)
    await expect(title(win)).toHaveText('The salt road •')

    unblock()
    await dragCard(dm, boardCard(win, 'Bram the guide'), [-40, 20])
    await expect.poll(() => placeOf(fileOf(folder), 'bram')!.x).toBeLessThan(1230)
    expect(placeOf(fileOf(folder), 'witch')!.x).toBeGreaterThan(850)
    await expect(title(win)).toHaveText('The salt road')
    const saved = fileOf(folder)

    // With nothing left to save it closes unasked; what the DM chooses to leave is not in the file.
    await close(win)
    await expect(win).toHaveCount(0)
    await openBoard(dm, SALT_ROAD)
    const again = block(join(folder, SALT_ROAD))
    await dragCard(dm, boardCard(win, 'Bram the guide'), [-40, 20])
    await expect(title(win)).toHaveText('The salt road •')
    await win.focus()
    await dm.keyboard.press('Escape')
    // The first one let go of the card.
    await expect(question(dm)).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await leaveUnsaved(dm).click()
    await expect(win).toHaveCount(0)
    again()
    expect(fileOf(folder)).toBe(saved)
  }))

test('a damaged file is never written over, and one deleted outside the app is never made again (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    const file = join(folder, SALT_ROAD)
    const half = SALT_ROAD_BOARD.slice(0, 200)
    writeFileSync(file, half)
    await expect(win.locator('.board-notice')).toContainText('what you change is saved then')
    await dragCard(dm, boardCard(win, 'The Reef Witch'), [60, 20])
    await expect(dm.getByText(/^The salt road could not be saved: its file is damaged\./)).toBeVisible()
    await expect(title(win)).toHaveText('The salt road •')
    expect(fileOf(folder)).toBe(half)
    // Whole again, it gets the change.
    writeFileSync(file, SALT_ROAD_BOARD)
    await expect(win.locator('.board-notice')).toHaveCount(0)
    await expect.poll(() => placeOf(fileOf(folder), 'witch')!.x).toBeGreaterThan(850)
    await expect(title(win)).toHaveText('The salt road')

    // Gone while the DM has hold of a card, before the app can have heard of it.
    await dragCard(dm, boardCard(win, 'Bram the guide'), [-40, 20], { hold: true })
    rmSync(file)
    await dm.mouse.up()
    await expect(dm.getByText(/^The salt road could not be saved: /)).toBeVisible()
    await expect(win.locator('.board-notice')).toHaveText(`Not found: ${SALT_ROAD}`)
    await close(win)
    await leaveUnsaved(dm).click()
    await expect(win).toHaveCount(0)
    expect(existsSync(file)).toBe(false)
  }))

test('a file another app empties right before it writes it keeps its board and what could not be saved, which goes in what that app wrote (#525)', () =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder) => {
    const win = await openBoard(dm, SALT_ROAD)
    const file = join(folder, SALT_ROAD)
    const unblock = block(file)
    await dragCard(dm, boardCard(win, 'The Reef Witch'), [60, 20])
    await expect(title(win)).toHaveText('The salt road •')
    const cards = await win.getByRole('article').count()
    unblock()
    writeFileSync(file, '')
    await expect(win.locator('.board-notice')).toContainText('The board stays as it was until the file can be read again')
    await expect(win.getByRole('article')).toHaveCount(cards)
    await expect(title(win)).toHaveText('The salt road •')
    await shot(dm, 'emptied')
    expect(fileOf(folder)).toBe('')

    writeFileSync(file, SALT_ROAD_BOARD.replace('Spring tide in **3 days**', 'Spring tide **tonight**'))
    await expect.poll(() => (fileOf(folder) ? placeOf(fileOf(folder), 'witch')!.x : 0)).toBeGreaterThan(850)
    expect(fileOf(folder)).toContain('Spring tide **tonight**')
    await expect(win.getByText('Spring tide tonight')).toBeVisible()
    await expect(win.locator('.board-notice')).toHaveCount(0)
    await expect(title(win)).toHaveText('The salt road')
    await expect(dm.getByText(/^Another app/)).toHaveCount(0)
  }))

test('quitting the app saves what was just changed on a board, and asks first when that can’t be (#525)', async () => {
  await withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder, app) => {
    const win = await openBoard(dm, SALT_ROAD)
    const unblock = block(join(folder, SALT_ROAD))
    await dragCard(dm, boardCard(win, 'The Reef Witch'), [60, 20])
    await expect(title(win)).toHaveText('The salt road •')
    await quit(app)
    await expect(question(dm)).toContainText('This Story Board has changes that could not be saved.')
    await question(dm).getByRole('button', { name: 'Cancel' }).click()
    await expect(question(dm)).toHaveCount(0)
    await expect(title(win)).toHaveText('The salt road •')

    // By the X of its own window as well.
    await pressX(app)
    await expect(question(dm)).toBeVisible()
    unblock()
    await clickToEnd(app, question(dm).getByRole('button', { name: 'Save', exact: true }))
    expect(placeOf(fileOf(folder), 'witch')!.x).toBeGreaterThan(850)
  })
  await withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder, app) => {
    const win = await openBoard(dm, SALT_ROAD)
    await dragCard(dm, boardCard(win, 'The Reef Witch'), [60, 20], { hold: true })
    // Quit comes at the drop itself: the page tells of that before the board gets it, and is then held up, so main closes it before it heard of the change.
    await app.evaluate(({ app }, w) => void w!.webContents.on('console-message', ({ message }) => message === 'dropped' && app.quit()), await browserWindowShowing(app, 'dm.html'))
    await dm.evaluate(() => addEventListener('pointerup', () => {
      console.log('dropped')
      const end = performance.now() + 200
      while (performance.now() < end);
    }, { capture: true, once: true }))
    const ended = closed(app)
    // The app can be gone before it answers: the file shows that the card was let go.
    await dm.mouse.up().catch(() => {})
    await ended
    expect(placeOf(fileOf(folder), 'witch')!.x).toBeGreaterThan(850)
  })
  await withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder, app) => {
    const win = await openBoard(dm, SALT_ROAD)
    block(join(folder, SALT_ROAD))
    await dragCard(dm, boardCard(win, 'The Reef Witch'), [60, 20])
    await expect(title(win)).toHaveText('The salt road •')
    await quit(app)
    await clickToEnd(app, leaveUnsaved(dm))
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)
  })
})

for (const gone of ['page', 'window'])
  test(`a second Quit in the middle of the DM View’s closing, right as its ${gone} is gone, still ends the app (#525)`, () =>
    withApp(async (app) => {
      const ended = closed(app)
      await app.evaluate(({ app }, [w, gone]) => {
        // Before the app itself hears that it is gone.
        if (gone === 'page') w!.webContents.prependOnceListener('destroyed', () => app.quit())
        else w!.prependOnceListener('closed', () => app.quit())
        app.quit()
      }, [await browserWindowShowing(app, 'dm.html'), gone] as const)
      await ended
    }))

/** Runs `body` with a board's change that can't be saved, which must not be in the file after. */
const withUnsaved = (body: (dm: Page, app: ElectronApplication) => Promise<void>) =>
  withBoards(SALT_ROAD_NOTES, BIG, async (dm, folder, app) => {
    const win = await openBoard(dm, SALT_ROAD)
    block(join(folder, SALT_ROAD))
    await dragCard(dm, boardCard(win, 'The Reef Witch'), [60, 20])
    await expect(title(win)).toHaveText('The salt road •')
    // Chromium closes the window of a page that is busy for over half a second, whatever that says later. It doesn't while a test is attached, so here the app never heeds it.
    await (await browserWindowShowing(app, 'dm.html')).evaluate((w) => void w!.webContents.on('will-prevent-unload', (e) => e.preventDefault()))
    await body(dm, app)
    expect(fileOf(folder)).toBe(SALT_ROAD_BOARD)
  })

test('quitting asks about a change that can’t be saved however busy the page is, and brings a minimized DM View back for it; a page that stays busy closes at the second try, and one that crashed closes too (#525)', async () => {
  const keepBusy = (dm: Page) => dm.evaluate(() => void setTimeout(() => { const end = performance.now() + 1500; while (performance.now() < end); }))

  await withUnsaved(async (dm, app) => {
    const state = async () => (await browserWindowShowing(app, 'dm.html')).evaluate((w) => ({ minimized: w!.isMinimized(), focused: w!.isFocused() }))
    const quitFromTray = async () => {
      await (await browserWindowShowing(app, 'dm.html')).evaluate((w) => w!.minimize())
      await expect.poll(async () => (await state()).minimized).toBe(true)
      await app.evaluate(() => globalThis.__appTray!.menu.items.find((item) => item.label === 'Quit')!.click())
      await expect.poll(state).toEqual({ minimized: false, focused: true })
    }
    for (const leave of [() => quit(app), () => pressX(app), quitFromTray]) {
      await keepBusy(dm)
      await leave()
      await expect(question(dm)).toContainText('This Story Board has changes that could not be saved.')
      // Once more changes nothing while the question is there.
      await quit(app)
      await question(dm).getByRole('button', { name: 'Cancel' }).click()
      await expect(question(dm)).toHaveCount(0)
    }
    const ended = closed(app)
    await keepBusy(dm)
    // Both at once: a page that has answered in between is rightly asked again, and then this never closes.
    await app.evaluate(({ app }, w) => {
      w!.close()
      app.quit()
    }, await browserWindowShowing(app, 'dm.html'))
    await ended
  })

  await withUnsaved(async (_dm, app) => {
    const ended = closed(app)
    await (await browserWindowShowing(app, 'dm.html')).evaluate((w) => new Promise<void>((done) => {
      w!.webContents.once('render-process-gone', () => done())
      // Not `forcefullyCrashRenderer`: Linux then first writes a core dump of some 800 MB, and the page is not gone until that is done. In the PR pipeline it was not within 108 seconds.
      process.kill(w!.webContents.getOSProcessId(), 'SIGKILL')
    }))
    await pressX(app)
    await ended
  })
})

test('Restart now asks about a change that can’t be saved, once (#525)', () =>
  withUnsaved(async (dm, app) => {
    await tellStatus(app, dm, { updateReady: '99.0.0' })
    // What electron-updater does once the installer runs.
    await app.evaluate(({ app, ipcMain }, channel) => {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, () => void setImmediate(() => app.quit()))
    }, IPC.restartToInstall)
    const restart = dm.getByRole('button', { name: 'Restart now' })
    await restart.click()
    await question(dm).getByRole('button', { name: 'Cancel' }).click()
    await expect(question(dm)).toHaveCount(0)
    await restart.click()
    await clickToEnd(app, leaveUnsaved(dm))
  }))

for (const switching of [false, true])
  test(`the Table View window${switching ? ', also while it switches,' : ''} stays while the DM is asked about a change that can’t be saved, and goes with the app (#515, #525)`, () =>
    withUnsaved(async (dm, app) => {
      const tableViews = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().includes('player.html')).map((w) => w.isVisible()).sort())
      // Fullscreen: nobody can close it by itself.
      await dm.evaluate((id) => window.dndSplitter.chooseTableDisplay(id), await app.evaluate(({ screen }) => screen.getPrimaryDisplay().id))
      await dm.evaluate(() => window.dndSplitter.showTableViewWindow())
      await expect.poll(tableViews).toEqual([true])
      if (switching) {
        // The Windowed one never says that it has drawn, so for seconds players keep the other.
        await app.evaluate(({ ipcMain }, channel) => {
          ipcMain.removeHandler(channel)
          ipcMain.handle(channel, () => new Promise(() => {}))
        }, IPC.playerModelDrawn)
        await dm.evaluate(() => window.dndSplitter.chooseTableDisplay(null))
        await expect.poll(tableViews).toEqual([false, true])
      }

      await quit(app)
      await question(dm).getByRole('button', { name: 'Cancel' }).click()
      await expect(question(dm)).toHaveCount(0)
      expect(await tableViews()).toContain(true)
      await quit(app)
      await clickToEnd(app, leaveUnsaved(dm))
    }))
