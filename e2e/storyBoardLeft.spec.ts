import { mkdtempSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import type { BoardView, SavedItemWindow, WindowArrangement } from '../src/core/windowArrangement'
import { box, inside, windowBox, type Box } from './boxes'
import { closeVault, notesSection, openNotes, vaultFold, vaultWindow } from './dmPanels'
import { followSends, resizeDm, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { moveTo, size } from './noteInWindow'
import { comeBack, importMap, setFolder, withNotes } from './notesFolder'
import { dispatch } from './pixels'
import { boardCard, boardEntry, boardWindow, canvas, noteCard, openBoard, pressToMove, SALT_ROAD, SALT_ROAD_NOTES, showAll, zoomOf } from './storyBoards'

// The Project keeps where each Story Board was left (#530): its window's place and size, the spot in the middle of it, and the zoom.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png` })))

const OTHER = 'Other.canvas'
const NOTES = { ...SALT_ROAD_NOTES, [OTHER]: canvas([noteCard('a', 'Story/Bram the guide.md', [-1000, 2000, 200, 64]), noteCard('b', 'Story/The drowned bell.md', [3000, 2600, 200, 64])]) }
/** The middle of each card in its file. */
const KEEPERS = { x: 980, y: 344 }
const BRAM = { x: -900, y: 2032 }

let userData: string
test.beforeEach(() => void (userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))))
test.afterEach(() => rmSync(userData, { recursive: true, force: true }))

/** The Project file the app last had open. */
const projectPath = (): string => JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8')).lastProjectPath
const arrangement = (): WindowArrangement => JSON.parse(strFromU8(unzipSync(readFileSync(projectPath()))['project.json'])).state.windowArrangement
const ofPath = (all: SavedItemWindow[], path: string) => all.find((w) => 'path' in w.item && w.item.path === path)
const paths = (all: SavedItemWindow[]) => all.map((w) => ('path' in w.item ? w.item.path : w.item.kind))
/** Whether that is the saved spot, to within the pixel the mouse moves by. */
const near = (view: BoardView | undefined, spot: { x: number; y: number }) => !!view && Math.hypot(view.x - spot.x, view.y - spot.y) * view.zoom < 2
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })
/** How many pixels a card's middle lies from the middle of its board. */
const fromMiddle = async (win: Locator, name: string) => {
  const [card, board] = [middle(await box(boardCard(win, name))), middle(await box(win.locator('.board-canvas')))]
  return Math.hypot(card.x - board.x, card.y - board.y)
}
/** Drags the board by an empty part of it until a card is in its middle. */
async function bringToMiddle(dm: Page, win: Locator, name: string) {
  const [card, board] = [middle(await box(boardCard(win, name))), middle(await box(win.locator('.board-canvas')))]
  const from = await win.locator('.board-canvas').evaluate((el) => {
    const r = el.getBoundingClientRect()
    for (let y = r.top + 15; y < r.bottom; y += 20) for (let x = r.left + 15; x < r.right; x += 20) if (document.elementFromPoint(x, y)?.classList.contains('react-flow__pane')) return { x, y }
    throw new Error('no empty part of the board in sight')
  })
  await dm.mouse.move(from.x, from.y)
  await dm.mouse.down()
  await dm.mouse.move(from.x + board.x - card.x, from.y + board.y - card.y, { steps: 6 })
  await dm.mouse.up()
  await expect.poll(() => fromMiddle(win, name)).toBeLessThan(2)
}
/** Zooms with the wheel until it is larger, or smaller, than `zoom`. */
async function wheelTo(dm: Page, win: Locator, zoom: number) {
  const { x, y } = middle(await box(win.locator('.board-canvas')))
  await dm.mouse.move(x, y)
  const larger = (await zoomOf(win)) < zoom
  while ((await zoomOf(win)) < zoom === larger) await dm.mouse.wheel(0, larger ? -60 : 60)
}

async function start(app: ElectronApplication, dm: Page, folder: string) {
  await resizeDm(app, dm, 1920, 1080)
  await setFolder(dm, folder)
  await importMap(dm)
  // A new Project has no file until its first autosave.
  await expect(() => expect(projectPath()).toBeTruthy()).toPass({ timeout: 10_000 })
}
/** Leaves Other closed and The salt road open, each with another place, size, spot and zoom. */
async function leaveThem(dm: Page) {
  const other = await openBoard(dm, OTHER)
  await closeVault(dm)
  await size(other, 700, 500)
  await moveTo(other, 200, 120)
  await pressToMove(showAll(other))
  await bringToMiddle(dm, other, 'Bram the guide')
  await wheelTo(dm, other, 0.5)
  await bringToMiddle(dm, other, 'Bram the guide')
  const closed = { box: await box(other), zoom: await zoomOf(other) }
  await other.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(other).toHaveCount(0)

  const win = await openBoard(dm, SALT_ROAD)
  await closeVault(dm)
  await size(win, 940, 560)
  await moveTo(win, 620, 400)
  await pressToMove(showAll(win))
  await wheelTo(dm, win, 1.2)
  await bringToMiddle(dm, win, 'Lamp Keepers')
  return { closed, open: { box: await box(win), zoom: await zoomOf(win) } }
}
const expectLeft = async (win: Locator, left: { box: Box; zoom: number }, card: string) => {
  await expect.poll(() => box(win)).toEqual(left.box)
  await expect.poll(() => zoomOf(win)).toBeCloseTo(left.zoom, 3)
  await expect.poll(() => fromMiddle(win, card)).toBeLessThan(2)
}

test('after a restart a board that was open is back where it was left, not in full screen and without the focus, and one that was closed opens there (#530)', () =>
  withNotes(NOTES, async (folder) => {
    let left: Awaited<ReturnType<typeof leaveThem>>
    await withApp(async (app, dm) => {
      await start(app, dm, folder)
      left = await leaveThem(dm)
      await shot(dm, 'left-before')
      await expect.poll(() => near(ofPath(arrangement().windows, SALT_ROAD)?.view, KEEPERS)).toBe(true)
      expect(ofPath(arrangement().windows, SALT_ROAD)).toMatchObject({ box: left.open.box, view: { zoom: expect.closeTo(left.open.zoom, 3) } })
      expect(near(ofPath(arrangement().closedBoards, OTHER)?.view, BRAM)).toBe(true)
      expect(ofPath(arrangement().closedBoards, OTHER)).toMatchObject({ box: left.closed.box, view: { zoom: expect.closeTo(left.closed.zoom, 3) } })
      // Closed and opened again in the same run, and the app is quit in full screen.
      const other = await openBoard(dm, OTHER)
      await expectLeft(other, left.closed, 'Bram the guide')
      await other.getByRole('button', { name: 'Close', exact: true }).click()
      await closeVault(dm)
      const win = boardWindow(dm, 'The salt road')
      await pressToMove(win.getByRole('button', { name: 'Full screen', exact: true }))
      await expect.poll(() => box(win)).toEqual(await windowBox(dm))
      expect(await fromMiddle(win, 'Lamp Keepers')).toBeLessThan(2)
    }, userData)
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1920, 1080)
      const win = boardWindow(dm, 'The salt road')
      await expect(boardCard(win, 'Lamp Keepers')).toBeVisible()
      await expectLeft(win, left.open, 'Lamp Keepers')
      await expect(win.getByRole('button', { name: 'Full screen', exact: true })).toBeVisible()
      await expect(dm.locator('.map-host')).toBeVisible()
      await expect(dm.locator('.item-windows > [role=dialog]')).toHaveCount(1)
      expect(await dm.evaluate(() => document.activeElement === document.body)).toBe(true)
      await shot(dm, 'left-after')
      const other = await openBoard(dm, OTHER)
      await expectLeft(other, left.closed, 'Bram the guide')
      // Show all is a move too. It leaves 40 px more at the left than at the right, for the tools.
      await pressToMove(showAll(other))
      await expect.poll(async () => ofPath(arrangement().windows, OTHER)?.view?.zoom).toBeCloseTo(await zoomOf(other), 3)
      const zoom = await zoomOf(other)
      await expect.poll(() => near(ofPath(arrangement().windows, OTHER)?.view, { x: (-1000 + 3200) / 2 - 20 / zoom, y: (2000 + 2664) / 2 })).toBe(true)
    }, userData)
  }))

test('where a board was left follows its new name and folder, goes with its file, and stays while the Notes folder can’t be found (#530)', () =>
  withNotes(NOTES, async (folder) => {
    const away = `${folder}-away`
    let left: Awaited<ReturnType<typeof leaveThem>>
    await withApp(async (app, dm) => {
      await start(app, dm, folder)
      left = await leaveThem(dm)
      await expect.poll(() => near(ofPath(arrangement().windows, SALT_ROAD)?.view, KEEPERS)).toBe(true)
      const before = arrangement()
      await openNotes(dm)
      const rename = async (path: string, name: string) => {
        await boardEntry(dm, path).focus()
        await dm.keyboard.press('F2')
        await vaultWindow(dm).getByRole('textbox', { name: 'New name' }).fill(name)
        await dm.keyboard.press('Enter')
      }
      await rename(OTHER, 'Else')
      await rename('Story', 'Tale')
      await expect(boardEntry(dm, 'Tale/The salt road.canvas')).toBeVisible()
      await expect.poll(() => paths(arrangement().windows)).toEqual(['Tale/The salt road.canvas'])
      expect(paths(arrangement().closedBoards)).toEqual(['Else.canvas'])
      const { item: _open, ...open } = before.windows[0]
      const { item: _closed, ...closed } = before.closedBoards[0]
      expect(arrangement().windows[0]).toMatchObject(open)
      expect(arrangement().closedBoards[0]).toMatchObject(closed)

      // The folder goes while the app runs: a board that is closed stays in the file, as the one that waits.
      await boardWindow(dm, 'The salt road').getByRole('button', { name: 'Close', exact: true }).click()
      await expect.poll(() => paths(arrangement().closedBoards)).toEqual(['Tale/The salt road.canvas', 'Else.canvas'])
      renameSync(folder, away)
      await comeBack(dm)
      await expect(notesSection(dm).getByRole('button', { name: 'Choose Notes folder' })).toBeVisible()
      // Another change is saved with it.
      await vaultFold(dm).click()
      await expect.poll(() => arrangement().vault.folded).toBe(true)
      expect(paths(arrangement().closedBoards)).toEqual(['Tale/The salt road.canvas', 'Else.canvas'])
    }, userData)
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1920, 1080)
      await openNotes(dm)
      await expect(notesSection(dm).getByRole('button', { name: 'Choose Notes folder' })).toBeVisible()
      await expect.poll(() => arrangement().vault.folded).toBe(false)
      expect(paths(arrangement().closedBoards)).toEqual(['Tale/The salt road.canvas', 'Else.canvas'])

      // It is back, with one file fewer; then the DM deletes the other.
      renameSync(away, folder)
      rmSync(join(folder, 'Tale/The salt road.canvas'))
      await comeBack(dm)
      await expect.poll(() => paths(arrangement().closedBoards)).toEqual(['Else.canvas'])
      const other = await openBoard(dm, 'Else.canvas')
      await expectLeft(other, left.closed, 'Bram the guide')
      await other.getByRole('button', { name: 'Close', exact: true }).click()
      await boardEntry(dm, 'Else.canvas').focus()
      await dm.keyboard.press('Delete')
      await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await expect(boardEntry(dm, 'Else.canvas')).toHaveCount(0)
      await expect.poll(() => paths(arrangement().closedBoards)).toEqual([])
    }, userData)
  }))

test('on a smaller DM View a board is in view with the same spot in its middle; what is saved changes when the DM moves it, and never undone, Unsent or seen by players (#530)', () =>
  withNotes(NOTES, (folder) =>
    withApp(async (app, dm) => {
      await start(app, dm, folder)
      await showTableViewWindow(dm)
      const table = await windowFor(app, 'player.html')
      const sentArrived = await followSends(app, table)
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(unsent(dm)).toHaveText('Players see everything')
      await sentArrived()
      const left = await leaveThem(dm)
      await expect.poll(() => near(ofPath(arrangement().windows, SALT_ROAD)?.view, KEEPERS)).toBe(true)
      const before = arrangement()
      const win = boardWindow(dm, 'The salt road')

      await resizeDm(app, dm, 1000, 700)
      await expect.poll(async () => inside(await box(win), await windowBox(dm))).toBe(true)
      await expect.poll(() => fromMiddle(win, 'Lamp Keepers')).toBeLessThan(2)
      expect(await zoomOf(win)).toBeCloseTo(left.open.zoom, 3)
      const small = await box(win)
      expect(Math.min(small.width, small.height)).toBeGreaterThanOrEqual(300)
      await shot(dm, 'left-smaller')
      // Full screen and back there is no move of its window either.
      await win.getByRole('button', { name: 'Full screen', exact: true }).click()
      await expect.poll(() => box(win)).toEqual(await windowBox(dm))
      await win.getByRole('button', { name: 'Leave full screen', exact: true }).click()
      await expect.poll(() => box(win)).toEqual(small)
      await openNotes(dm)
      await expect.poll(() => arrangement().vault.open).toBe(true)
      expect(arrangement().windows).toEqual(before.windows)
      await closeVault(dm)

      await resizeDm(app, dm, 1920, 1080)
      await expectLeft(win, left.open, 'Lamp Keepers')
      await resizeDm(app, dm, 1000, 700)
      await expect.poll(async () => inside(await box(win), await windowBox(dm))).toBe(true)
      await moveTo(win, 20, 90)
      await expect.poll(() => ofPath(arrangement().windows, SALT_ROAD)?.box).toEqual(await box(win))
      expect(near(ofPath(arrangement().windows, SALT_ROAD)?.view, KEEPERS)).toBe(true)

      await expect(unsent(dm)).toHaveText('Players see everything')
      await expect(dm.getByRole('button', { name: /^Undo/ })).toBeDisabled()
      await dispatch(dm, { type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 300, y: 200 } }] })
      await expect(unsent(dm)).toHaveText('1 Unsent Change')
      await dm.getByRole('button', { name: /^Send/ }).click()
      await sentArrived()
      expect(await table.evaluate(() => window.__playerModel!.areas.length)).toBe(1)
      const players = await table.evaluate(() => JSON.stringify(window.__playerModel))
      for (const word of ['.canvas', 'closedBoards', 'windowArrangement']) expect(players).not.toContain(word)
    }, userData),
  ))
