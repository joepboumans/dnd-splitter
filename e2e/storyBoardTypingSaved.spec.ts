import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { bottom, box, inside, right, windowBox } from './boxes'
import { closeVault, noteEntry, notesSection, openFile, openNotes, vaultWindow } from './dmPanels'
import { resizeDm, withApp } from './electronApp'
import { importMap, setFolder, withNotes } from './notesFolder'
import { boardCard, boardWindow, canvas, noteCard, openBoard, pressToMove, textCard, typedText, withBoards } from './storyBoards'

// What the DM types on a Story Board's cards never gets lost (#526): each test reads the files on disk. Typing itself is in storyBoardTyping.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png`, animations: 'disabled' })))

const BIG: [number, number] = [1920, 1080]
const BOARD = 'Story/Typing.canvas'
const NOTE = 'Story/Ferry.md'
const text = textCard('t', 'Salt', [0, 0, 260, 100])
const note = noteCard('n', NOTE, [300, 0, 260, 220])
const other = textCard('o', 'Another', [0, 260, 260, 100])
const FILES = { [BOARD]: canvas([text, note, other]), [NOTE]: 'Left at dusk.\n' }
const fileOf = (folder: string, path: string) => (existsSync(join(folder, path)) ? readFileSync(join(folder, path), 'utf8') : null)
const textOf = (folder: string, id: string, path = BOARD) => (JSON.parse(fileOf(folder, path)!).nodes as { id: string; text?: string }[]).find((n) => n.id === id)?.text
const question = (dm: Page) => dm.getByRole('alertdialog')
const answer = (dm: Page, name: string) => question(dm).getByRole('button', { name, exact: true }).click()
const title = (win: Locator) => win.locator('.item-window-title')
const fullScreen = (win: Locator) => win.getByRole('button', { name: 'Full screen', exact: true })
const close = (win: Locator) => win.getByRole('button', { name: 'Close' }).click()
const closed = (app: ElectronApplication) => new Promise<void>((done) => app.once('close', () => done()))
const quit = (app: ElectronApplication) => app.evaluate(({ app }) => app.quit())

/** Nothing can be written over this file until what this gives back is called. */
function block(file: string) {
  mkdirSync(`${file}.saving`)
  return () => rmdirSync(`${file}.saving`)
}

/** Types behind what a card holds, and leaves the keyboard there. */
async function type(dm: Page, win: Locator, name: string, typed: string) {
  // The other text comes after it.
  const b = await box(boardCard(win, name).first())
  await dm.mouse.dblclick(b.x + b.width / 2, bottom(b) - 14)
  await expect(typedText(win)).toBeFocused()
  await dm.keyboard.type(typed)
}
/** A click on an empty spot of the board. */
async function leave(dm: Page, win: Locator) {
  const b = await box(win.locator('.board-canvas'))
  await dm.mouse.click(right(b) - 20, bottom(b) - 14)
}
/** Opens the board with the Vault out of the way. */
async function opened(dm: Page) {
  const win = await openBoard(dm, BOARD)
  await closeVault(dm)
  return win
}

test('a Note another app changed meanwhile is asked about as in its own window, and the typed text stays until the DM saves it over that (#526)', () =>
  withBoards(FILES, BIG, async (dm, folder) => {
    const win = await opened(dm)
    await type(dm, win, 'Ferry', 'Nine aboard.')
    writeFileSync(join(folder, NOTE), 'Theirs.\n')
    await dm.keyboard.press('Escape')
    await expect(question(dm)).toContainText('Ferry was changed elsewhere since it was opened here. Save over those changes?')
    await expect(question(dm).getByRole('button')).toHaveText(['Save over them', 'Cancel'])
    expect(inside(await box(question(dm)), await windowBox(dm))).toBe(true)
    await shot(dm, 'note-changed-elsewhere')
    await answer(dm, 'Cancel')
    await expect(typedText(win)).toContainText('Nine aboard.')
    await expect(title(win)).toHaveText('Typing •')
    expect(fileOf(folder, NOTE)).toBe('Theirs.\n')

    // A click in the text goes on with it, and another way to leave it asks again.
    await typedText(win).locator('.cm-line').last().click()
    await dm.keyboard.press('Control+End')
    await dm.keyboard.type(' And a dog.')
    await leave(dm, win)
    await answer(dm, 'Save over them')
    await expect(typedText(win)).toHaveCount(0)
    await expect.poll(() => fileOf(folder, NOTE)).toBe('Left at dusk.\nNine aboard. And a dog.')
    await expect(boardCard(win, 'Ferry')).toContainText('And a dog.')
    await expect(title(win)).toHaveText('Typing')
  }))

test('a text goes in what another app made of the board meanwhile, also when that took its card off, and Ctrl+Z gives back what that app wrote in it (#526)', () =>
  withBoards(FILES, BIG, async (dm, folder) => {
    const win = await opened(dm)
    const file = join(folder, BOARD)
    await type(dm, win, 'Text', ' road')
    writeFileSync(file, canvas([{ ...text, x: 40, text: 'Theirs' }, note, { ...other, text: 'Changed' }]))
    await expect(win.getByText('Changed')).toBeVisible()
    // It goes on in its card, which is where that app moved it to.
    await expect(typedText(win)).toHaveText('Salt road')
    await expect(typedText(win)).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf(folder, BOARD)).toBe(canvas([{ ...text, x: 40, text: 'Salt road' }, note, { ...other, text: 'Changed' }]))
    await dm.keyboard.press('Control+z')
    await expect.poll(() => textOf(folder, 't')).toBe('Theirs')
    await dm.keyboard.press('Control+Shift+z')
    await expect.poll(() => textOf(folder, 't')).toBe('Salt road')

    await dm.keyboard.press('Enter')
    await expect(typedText(win)).toBeFocused()
    await dm.keyboard.type(' north')
    writeFileSync(file, canvas([note]))
    await expect(win.getByText('Changed')).toHaveCount(0)
    await expect(typedText(win)).toHaveText('Salt road north')
    await expect(typedText(win)).toBeFocused()
    await dm.keyboard.type('!')
    await leave(dm, win)
    await expect.poll(() => fileOf(folder, BOARD)).toBe(canvas([note, { ...text, x: 40, text: 'Salt road north!' }]))
    await expect(win.getByText('Salt road north!')).toBeVisible()

    // A Note whose card is gone is saved all the same; its card is not put back.
    await type(dm, win, 'Ferry', 'Nine aboard.')
    writeFileSync(file, canvas([other]))
    await expect(win.getByText('Another')).toBeVisible()
    await expect(typedText(win)).toContainText('Nine aboard.')
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf(folder, NOTE)).toBe('Left at dusk.\nNine aboard.')
    await expect(win.getByRole('article')).toHaveCount(1)
    expect(fileOf(folder, BOARD)).toBe(canvas([other]))
  }))

test('a Note that is deleted or renamed while the DM types in it keeps what is typed (#526)', () =>
  withBoards(FILES, BIG, async (dm, folder) => {
    const win = await opened(dm)
    await type(dm, win, 'Ferry', 'One.')
    rmSync(join(folder, NOTE))
    await dm.keyboard.type(' Two.')
    // The app has heard of it.
    await expect.poll(() => dm.evaluate((path) => window.dndSplitter.readNote(path).then((r) => r.ok), NOTE)).toBe(false)
    await expect(typedText(win)).toContainText('One. Two.')
    await dm.keyboard.press('Escape')
    await expect.poll(() => fileOf(folder, NOTE)).toBe('Left at dusk.\nOne. Two.')
    await expect(boardCard(win, 'Ferry')).toContainText('One. Two.')

    // Another app's new name is not on the board: the Note is made again by the name it has there.
    await type(dm, win, 'Ferry', ' Three.')
    renameSync(join(folder, NOTE), join(folder, 'Story/Boat.md'))
    await leave(dm, win)
    await expect.poll(() => fileOf(folder, NOTE)).toBe('Left at dusk.\nOne. Two. Three.')
    expect(fileOf(folder, 'Story/Boat.md')).toBe('Left at dusk.\nOne. Two.')

    // In the Notes tree: saved first, and the card goes along. What can't be saved keeps its Note where it is.
    await openNotes(dm)
    const rename = async (from: string, to: string) => {
      await noteEntry(dm, from).focus()
      await dm.keyboard.press('F2')
      await vaultWindow(dm).getByRole('textbox', { name: 'New name' }).fill(to)
      await dm.keyboard.press('Enter')
    }
    await type(dm, win, 'Ferry', ' Four.')
    await rename('Ferry', 'Barge')
    await expect(boardCard(win, 'Barge')).toContainText('Four.')
    expect(fileOf(folder, NOTE)).toBe(null)
    expect(fileOf(folder, 'Story/Barge.md')).toBe('Left at dusk.\nOne. Two. Three. Four.')

    await type(dm, win, 'Barge', ' Five.')
    const unblock = block(join(folder, 'Story/Barge.md'))
    await leave(dm, win)
    await expect(dm.getByText(/^What you typed could not be saved: /)).toBeVisible()
    await rename('Barge', 'Raft')
    await expect(typedText(win)).toContainText('Five.')
    expect(fileOf(folder, 'Story/Barge.md')).toBe('Left at dusk.\nOne. Two. Three. Four.')
    expect(fileOf(folder, 'Story/Raft.md')).toBe(null)
    unblock()
    await rename('Barge', 'Raft')
    await expect(boardCard(win, 'Raft')).toContainText('Five.')
    await expect(typedText(win)).toHaveCount(0)
    expect(fileOf(folder, 'Story/Raft.md')).toBe('Left at dusk.\nOne. Two. Three. Four. Five.')
    expect(fileOf(folder, 'Story/Barge.md')).toBe(null)
  }))

test('a Note that can’t be saved leaves the text in its card and says why: no other card is begun, and closing and quitting ask (#526)', () =>
  withBoards(FILES, BIG, async (dm, folder, app) => {
    const win = await opened(dm)
    const unblock = block(join(folder, NOTE))
    await type(dm, win, 'Ferry', 'Nine aboard.')
    await dm.keyboard.press('Escape')
    await expect(dm.getByText(/^What you typed could not be saved: .*\. It stays in its card\.$/)).toBeVisible()
    await expect(typedText(win)).toContainText('Nine aboard.')
    await expect(title(win)).toHaveText('Typing •')
    await shot(dm, 'note-not-saved')
    // The card has the keyboard; Enter goes on in its text.
    await dm.keyboard.press('Enter')
    await expect(typedText(win)).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect(typedText(win)).not.toBeFocused()
    const b = await box(boardCard(win, 'Text').first())
    await dm.mouse.dblclick(b.x + b.width / 2, bottom(b) - 14)
    await expect(typedText(win)).toHaveCount(1)
    await expect(typedText(win)).toContainText('Nine aboard.')

    await close(win)
    await expect(question(dm)).toContainText('This Story Board has changes that could not be saved.')
    await answer(dm, 'Cancel')
    await quit(app)
    await expect(question(dm)).toContainText('This Story Board has changes that could not be saved.')
    await answer(dm, 'Cancel')
    await expect(typedText(win)).toContainText('Nine aboard.')
    expect(fileOf(folder, NOTE)).toBe('Left at dusk.\n')

    const ended = closed(app)
    await quit(app)
    await expect(question(dm)).toBeVisible()
    unblock()
    await answer(dm, 'Save')
    await ended
    expect(fileOf(folder, NOTE)).toBe('Left at dusk.\nNine aboard.')
  }))

test('a text stays in its card while the board’s file can’t be written, is damaged, empty or gone, and is saved once it can be (#526)', () =>
  withBoards(FILES, BIG, async (dm, folder) => {
    const win = await opened(dm)
    const file = join(folder, BOARD)
    const unblock = block(file)
    await type(dm, win, 'Text', ' 1')
    await dm.keyboard.press('Escape')
    await expect(dm.getByText(/^Typing could not be saved: /)).toBeVisible()
    await expect(win.getByText('Salt 1')).toBeVisible()
    await expect(title(win)).toHaveText('Typing •')
    expect(fileOf(folder, BOARD)).toBe(FILES[BOARD])
    await close(win)
    await expect(question(dm)).toContainText('This Story Board has changes that could not be saved.')
    unblock()
    await answer(dm, 'Save')
    await expect(win).toHaveCount(0)
    await expect.poll(() => textOf(folder, 't')).toBe('Salt 1')

    await opened(dm)
    const last = fileOf(folder, BOARD)!
    for (const [broken, typed] of [[last.slice(0, 60), ' 2'], ['', ' 3']] as const) {
      const before = fileOf(folder, BOARD)!
      await type(dm, win, 'Text', typed)
      writeFileSync(file, broken)
      await expect(win.locator('.board-notice')).toContainText('what you change is saved then')
      await expect(typedText(win)).toBeFocused()
      await leave(dm, win)
      await expect(win.getByText(`Salt 1${typed === ' 3' ? ' 2' : ''}${typed}`)).toBeVisible()
      expect(fileOf(folder, BOARD)).toBe(broken)
      writeFileSync(file, before)
      await expect.poll(() => (fileOf(folder, BOARD) ? textOf(folder, 't') : '')).toContain(typed)
    }

    // Gone: the card stays in sight with what is typed, which can still be copied, until the board is back.
    const whole = fileOf(folder, BOARD)!
    await type(dm, win, 'Text', ' 4')
    rmSync(file)
    await expect(win.locator('.board-notice')).toHaveText(`Not found: ${BOARD}`)
    await expect(typedText(win)).toHaveText('Salt 1 2 3 4')
    await expect(typedText(win)).toBeFocused()
    await dm.keyboard.press('Escape')
    await expect(dm.getByText('What you typed could not be saved: Typing is not in the Notes folder any more. It stays in its card.')).toBeVisible()
    await expect(typedText(win)).toHaveText('Salt 1 2 3 4')
    await shot(dm, 'board-gone-while-typing')
    expect(existsSync(file)).toBe(false)
    await close(win)
    await expect(question(dm)).toBeVisible()
    await answer(dm, 'Cancel')
    writeFileSync(file, whole)
    await expect(win.locator('.board-notice')).toHaveCount(0)
    await expect(typedText(win)).toHaveText('Salt 1 2 3 4')
    await close(win)
    await expect(win).toHaveCount(0)
    await expect.poll(() => textOf(folder, 't')).toBe('Salt 1 2 3 4')
  }))

test('closing the window, another Project and another Notes folder save what the DM is typing first, unasked (#526)', () =>
  withBoards({ ...FILES, 'Elsewhere/': '' }, BIG, async (dm, folder, app) => {
    let win = await opened(dm)
    await type(dm, win, 'Text', ' road')
    await close(win)
    await expect(win).toHaveCount(0)
    await expect.poll(() => textOf(folder, 't')).toBe('Salt road')

    win = await opened(dm)
    await type(dm, win, 'Ferry', 'Nine aboard.')
    await close(win)
    await expect(win).toHaveCount(0)
    await expect.poll(() => fileOf(folder, NOTE)).toBe('Left at dusk.\nNine aboard.')

    // By the keyboard nothing takes the focus from the card first.
    win = await opened(dm)
    await type(dm, win, 'Text', ' north')
    await app.evaluate(({ dialog }, path) => void (dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog), join(folder, 'Elsewhere'))
    await openNotes(dm)
    await notesSection(dm).getByRole('button', { name: 'Choose Notes folder' }).click()
    await expect(win).toHaveCount(0)
    expect(textOf(folder, 't')).toBe('Salt road north')

    await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
    win = await opened(dm)
    await type(dm, win, 'Ferry', ' And a dog.')
    await (await openFile(dm)).getByRole('button', { name: 'New Project' }).click()
    // About the Project itself, which was never saved to a file.
    await expect(question(dm)).toContainText('This Project is not saved to a file yet')
    await answer(dm, 'New Project')
    await expect(boardWindow(dm, 'Typing')).toHaveCount(0)
    await expect(question(dm)).toHaveCount(0)
    expect(fileOf(folder, NOTE)).toBe('Left at dusk.\nNine aboard. And a dog.')
  }))

for (const [name, typed, saved] of [
  ['Text', ' road', (folder: string) => textOf(folder, 't') === 'Salt road'],
  ['Ferry', 'Nine aboard.', (folder: string) => fileOf(folder, NOTE) === 'Left at dusk.\nNine aboard.'],
] as const)
  for (const full of [false, true])
    test(`quitting the app${full ? ' by the X of the DM View, in full screen,' : ''} right after the last letter in a ${name === 'Text' ? 'text' : 'Note'} saves it first (#526)`, () =>
      withBoards(FILES, BIG, async (dm, folder, app) => {
        const win = await opened(dm)
        if (full) await pressToMove(fullScreen(win))
        await type(dm, win, name, typed)
        const ended = closed(app)
        await (full ? app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('dm.html'))!.close()) : quit(app))
        await ended
        expect(saved(folder)).toBe(true)
      }))

test('what is typed stays in its card while the board goes to full screen and back and the DM View gets another size, and is in the file after a restart in the middle of it (#526, #530)', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  await withNotes(FILES, async (folder) => {
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, ...BIG)
      await setFolder(dm, folder)
      await importMap(dm)
      // A new Project has no file until its first autosave.
      await expect.poll(() => !!JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8')).lastProjectPath, { timeout: 10_000 }).toBe(true)
      const win = await opened(dm)
      const inSight = async () => expect.poll(async () => inside(await box(boardCard(win, 'Ferry')), await box(win.locator('.board-canvas')))).toBe(true)
      // Its buttons end the typing, but not while the Note can't be saved.
      const unblock = block(join(folder, NOTE))
      await type(dm, win, 'Ferry', 'One.')
      await fullScreen(win).click()
      await expect(win.getByRole('button', { name: 'Leave full screen' })).toBeVisible()
      await expect(typedText(win)).toContainText('One.')
      await expect(title(win)).toHaveText('Typing •')
      await inSight()
      const goOn = async (text: string) => {
        await typedText(win).locator('.cm-line').last().click()
        await dm.keyboard.press('Control+End')
        await dm.keyboard.type(text)
      }
      await goOn(' Two.')
      await resizeDm(app, dm, 1280, 800)
      await inSight()
      await expect(typedText(win)).toBeFocused()
      await dm.keyboard.type(' Three.')
      await resizeDm(app, dm, ...BIG)
      await expect(typedText(win)).toBeFocused()
      await dm.keyboard.type(' Four.')
      await win.getByRole('button', { name: 'Leave full screen' }).click()
      await expect(fullScreen(win)).toBeVisible()
      await goOn(' Five.')
      expect(fileOf(folder, NOTE)).toBe('Left at dusk.\n')
      unblock()
      await fullScreen(win).click()
      await expect(typedText(win)).toHaveCount(0)
      await expect.poll(() => fileOf(folder, NOTE)).toBe('Left at dusk.\nOne. Two. Three. Four. Five.')
      await type(dm, win, 'Ferry', ' Six.')
    }, userData)
    expect(fileOf(folder, NOTE)).toBe('Left at dusk.\nOne. Two. Three. Four. Five. Six.')
    expect(fileOf(folder, BOARD)).toBe(FILES[BOARD])
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, ...BIG)
      const win = boardWindow(dm, 'Typing')
      await expect(boardCard(win, 'Ferry')).toContainText('Six.')
      await expect(typedText(win)).toHaveCount(0)
      await expect(title(win)).toHaveText('Typing')
      await type(dm, win, 'Text', ' road')
    }, userData)
    expect(textOf(folder, 't')).toBe('Salt road')
  })
  rmSync(userData, { recursive: true, force: true })
})

test('a new card keeps its text when the window closes or its board changes right after it is made (#526)', () =>
  withBoards(FILES, BIG, async (dm, folder) => {
    const win = await opened(dm)
    const b = await box(win.locator('.board-canvas'))
    await dm.mouse.dblclick(right(b) - 160, bottom(b) - 80)
    await expect(typedText(win)).toBeFocused()
    // Its corner makes it larger while it is only here.
    await expect(win.locator('.react-flow__resize-control.handle:visible')).toHaveCount(4)
    const card = await box(win.getByRole('article').last())
    await dm.mouse.move(right(card), bottom(card))
    await dm.mouse.down()
    await dm.mouse.move(right(card) + 20, bottom(card) + 10, { steps: 4 })
    await dm.mouse.move(right(card) + 40, bottom(card) + 20, { steps: 4 })
    await dm.mouse.up()
    await expect(typedText(win)).toBeFocused()
    await expect.poll(async () => (await box(win.getByRole('article').last())).width).toBeGreaterThan(card.width + 30)
    expect(fileOf(folder, BOARD)).toBe(FILES[BOARD])
    await dm.keyboard.type('New here')
    writeFileSync(join(folder, BOARD), canvas([other]))
    await expect(win.getByRole('article')).toHaveCount(2)
    await close(win)
    await expect(win).toHaveCount(0)
    await expect.poll(() => (JSON.parse(fileOf(folder, BOARD)!) as { nodes: unknown[] }).nodes.length).toBe(2)
    const made = (JSON.parse(fileOf(folder, BOARD)!) as { nodes: { text: string; width: number }[] }).nodes[1]
    expect(made.text).toBe('New here')
    expect(made.width).toBeGreaterThan(250)
  }))
