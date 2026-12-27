import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { apart, box, inside, themeColour, windowBox } from './boxes'
import { closeNotes, combatColumnCard, dock, hotbar, libraryDrawer, notesDrawer, openFile, openLibrary, openNotes, panelButton, sendBox, setDetailsWidth, underDock } from './dmPanels'
import { mapFit, mapFollowed, resizeDm, startCombat, withApp } from './electronApp'
import { dispatch } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

const NOTES = {
  'Cave.md': '# The Cave\n\nBob waits at [[Inn]], with a [[@Goblin]].\n',
  'Bob.md': '# Bob\n',
  'Inn.md': '# The Inn\n\nSee [[Long#Exits]].\n',
  'Long.md': `# Long\n\n${'Filler line.\n\n'.repeat(80)}## Exits\n\nNorth.\n`,
}

/** Runs `body` with those Notes, and a Map with a Note Pin for Cave and one for Bob, both clear of the windows they open. */
async function withPins(body: (dm: Page, folder: string, app: ElectronApplication) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-item-windows-e2e-'))
  for (const [name, text] of Object.entries(NOTES)) writeFileSync(join(folder, name), text)
  const png = [...solidPng(600, 400, [60, 90, 60])]
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      // The Map is fitted beside the open Notes drawer, so its pins stay clear of the drawer when it opens again.
      await openNotes(dm)
      await dm.evaluate(
        async (png) => {
          await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Cave.md', x: 150, y: 100 })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Bob.md', x: 300, y: 360 })
        },
        png,
      )
      await mapFollowed(dm)
      await closeNotes(dm)
      await body(dm, folder, app)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

const windows = (dm: Page) => dm.getByRole('dialog', { name: /^Item window / })
const win = (dm: Page, name: string) => dm.getByRole('dialog', { name: `Item window ${name}` })
const text = (host: Locator) => host.getByRole('textbox', { name: 'Note text' })
const heading = (host: Locator) => text(host).getByRole('heading', { level: 1 })
const pin = (dm: Page, name: string) => dm.getByRole('button', { name: `Note Pin ${name}` })
const keepOpen = (host: Locator) => host.getByRole('button', { name: 'Keep open' })

/** Opens an item from Search all, whatever windows are open. */
async function search(dm: Page, name: string, key = 'Enter') {
  await dm.keyboard.press('Control+Space')
  const box = dm.getByRole('dialog', { name: 'Search all', exact: true })
  await box.getByRole('combobox', { name: 'Search Notes and the Library' }).pressSequentially(name)
  await expect(box.getByRole('option', { selected: true })).toContainText(name)
  await dm.keyboard.press(key)
}

/** Types at the end of a Note. */
async function type(host: Locator, typed: string) {
  const editor = text(host)
  await editor.locator('.cm-line').last().click()
  await editor.press('Control+End')
  await editor.pressSequentially(typed)
  return editor
}

/** Drags a window by its name in the title bar. */
async function drag(dm: Page, host: Locator, by: { x: number; y: number }) {
  const title = host.locator('.item-window-title')
  await title.hover()
  const from = await box(title)
  const [x, y] = [from.x + from.width / 2, from.y + from.height / 2]
  await dm.mouse.move(x, y)
  await dm.mouse.down()
  await dm.mouse.move(x + by.x, y + by.y, { steps: 4 })
  await dm.mouse.up()
}

/** Which window shows at the middle of what the two have in common. */
async function onTop(dm: Page, a: Locator, b: Locator) {
  const [p, q] = [(await a.boundingBox())!, (await b.boundingBox())!]
  const [left, right] = [Math.max(p.x, q.x), Math.min(p.x + p.width, q.x + q.width)]
  const [up, down] = [Math.max(p.y, q.y), Math.min(p.y + p.height, q.y + q.height)]
  expect(right - left, 'the windows overlap').toBeGreaterThan(20)
  expect(down - up, 'the windows overlap').toBeGreaterThan(20)
  return dm.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role=dialog]')?.getAttribute('aria-label'), [(left + right) / 2, (up + down) / 2])
}

test('the next item replaces the Reading window at the same place and size; Keep open, a double click on the title bar or Ctrl+click makes a window stay (#394)', () =>
  withPins(async (dm) => {
    await pin(dm, 'Cave').click()
    await expect(heading(win(dm, 'Cave'))).toHaveText('The Cave')
    // Moved by its title bar and made larger by its corner.
    await expect(win(dm, 'Cave').getByTitle(/^Drag to move/)).toBeVisible()
    await drag(dm, win(dm, 'Cave'), { x: -100, y: 20 })
    const before = await box(win(dm, 'Cave'))
    await dm.mouse.move(before.x + before.width - 4, before.y + before.height - 4)
    await dm.mouse.down()
    await dm.mouse.move(before.x + before.width + 36, before.y + before.height + 26, { steps: 4 })
    await dm.mouse.up()
    const moved = await box(win(dm, 'Cave'))
    expect(moved.width - before.width).toBeGreaterThan(30)
    expect(moved.height - before.height).toBeGreaterThan(20)

    // A Library item, then a Note, each in its place.
    for (const name of ['Goblin', 'Bob']) {
      await search(dm, name)
      await expect(win(dm, name)).toBeVisible()
      await expect(windows(dm)).toHaveCount(1)
      expect(await win(dm, name).boundingBox()).toEqual(moved)
    }

    // The button: in the title bar beside the ✕, off for the Reading window.
    const button = keepOpen(win(dm, 'Bob'))
    await expect(button).toHaveAttribute('aria-pressed', 'false')
    const [b, x, title] = [(await button.boundingBox())!, (await win(dm, 'Bob').getByRole('button', { name: 'Close' }).boundingBox())!, (await win(dm, 'Bob').locator('.item-window-title').boundingBox())!]
    expect(b.width).toBeGreaterThan(20)
    expect(b.height).toBe(x.height)
    expect(b.y).toBe(x.y)
    expect(b.x + b.width).toBeLessThanOrEqual(x.x)
    expect(title.x + title.width).toBeLessThanOrEqual(b.x)
    expect(x.x + x.width).toBeLessThanOrEqual(moved.x + moved.width)
    expect((await button.locator('svg').boundingBox())!.width).toBeGreaterThan(12)
    if (shots) await dm.screenshot({ path: join(shots, 'reading-window.png') })

    // Kept: the button is filled with the accent, and the next item opens beside it.
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    const accent = await dm.evaluate(() => {
      const el = document.body.appendChild(document.createElement('i'))
      el.style.color = 'var(--accent)'
      const colour = getComputedStyle(el).color
      el.remove()
      return colour
    })
    await dm.mouse.move(5, 5)
    await expect(button).toHaveCSS('background-color', accent)
    await search(dm, 'Inn')
    await expect(windows(dm)).toHaveCount(2)
    expect(await win(dm, 'Bob').boundingBox()).toEqual(moved)
    await expect(keepOpen(win(dm, 'Inn'))).toHaveAttribute('aria-pressed', 'false')
    await expect(keepOpen(win(dm, 'Inn'))).not.toHaveCSS('background-color', accent)
    await win(dm, 'Bob').getByRole('button', { name: 'Close' }).click()

    // A double click on the title bar keeps it, a second one does not let it go.
    for (let i = 0; i < 2; i++) {
      await win(dm, 'Inn').locator('.item-window-title').dblclick()
      await expect(keepOpen(win(dm, 'Inn'))).toHaveAttribute('aria-pressed', 'true')
    }
    // Ctrl+click on a Note Pin opens it kept, and Cave's pin then opens a Reading window beside both.
    await pin(dm, 'Bob').click({ modifiers: ['Control'] })
    await expect(keepOpen(win(dm, 'Bob'))).toHaveAttribute('aria-pressed', 'true')
    await search(dm, 'Cave')
    await expect(windows(dm)).toHaveCount(3)
    await expect(keepOpen(win(dm, 'Cave'))).toHaveAttribute('aria-pressed', 'false')
    if (shots) await dm.screenshot({ path: join(shots, 'reading-and-kept.png') })
  }))

test('an item that is open comes to the front, and the window last used is on top (#394)', () =>
  withPins(async (dm) => {
    await search(dm, 'Bob', 'Shift+Enter')
    await search(dm, 'Inn', 'Shift+Enter')
    await expect(windows(dm)).toHaveCount(2)
    const [bob, inn] = [win(dm, 'Bob'), win(dm, 'Inn')]
    // It opened beside Bob.
    await drag(dm, inn, { x: 200, y: 40 })
    expect(await onTop(dm, bob, inn)).toBe('Item window Inn')
    await bob.locator('.item-window-title').click()
    expect(await onTop(dm, bob, inn)).toBe('Item window Bob')
    // With the keyboard too.
    await inn.getByRole('button', { name: 'Close' }).focus()
    expect(await onTop(dm, bob, inn)).toBe('Item window Inn')
    await search(dm, 'Bob')
    await expect(windows(dm)).toHaveCount(2)
    await expect.poll(() => onTop(dm, bob, inn)).toBe('Item window Bob')
    await expect(keepOpen(bob)).toHaveAttribute('aria-pressed', 'true')
    if (shots) await dm.screenshot({ path: join(shots, 'last-used-on-top.png') })
  }))

test('a window with unsaved edits is never replaced: it stays, kept open, and the next item opens beside it (#394)', () =>
  withPins(async (dm, folder, app) => {
    await pin(dm, 'Bob').click()
    await type(win(dm, 'Bob'), 'Owes 5 gp.')
    await search(dm, 'Inn')
    await expect(heading(win(dm, 'Inn'))).toHaveText('The Inn')
    await expect(windows(dm)).toHaveCount(2)
    await expect(dm.getByRole('alertdialog')).toHaveCount(0)
    await expect(text(win(dm, 'Bob'))).toContainText('Owes 5 gp.')
    await expect(keepOpen(win(dm, 'Bob'))).toHaveAttribute('aria-pressed', 'true')
    expect(readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\n')

    // A Library item in Edit likewise.
    await search(dm, 'Goblin')
    const goblin = win(dm, 'Goblin')
    await goblin.getByRole('button', { name: 'Edit Goblin' }).click()
    const name = goblin.getByRole('form', { name: 'Edit Goblin' }).getByRole('textbox', { name: 'Name', exact: true })
    await name.fill('Goblin king')
    // Also after the DM chose to leave the edits, and then opened no other Project after all.
    await app.evaluate(({ dialog }) => {
      dialog.showOpenDialog = (async () => ({ canceled: true, filePaths: [] })) as typeof dialog.showOpenDialog
    })
    const file = await openFile(dm)
    await file.getByRole('button', { name: /^Open/ }).first().click()
    await dm.getByRole('alertdialog').getByRole('button', { name: 'Leave without saving' }).click()
    await expect(dm.getByRole('alertdialog')).toHaveCount(0)
    await expect(file).toHaveCount(0)
    await expect(name).toHaveValue('Goblin king')
    await search(dm, 'Cave')
    await expect(heading(win(dm, 'Cave'))).toHaveText('The Cave')
    await expect(name).toHaveValue('Goblin king')
    await expect(windows(dm)).toHaveCount(3)
    if (shots) await dm.screenshot({ path: join(shots, 'unsaved-stays.png') })
  }))

test('Esc on the Map closes the Reading window and never a kept one, asking first about unsaved edits; inside a window it closes that one (#394)', () =>
  withPins(async (dm) => {
    const blur = () => dm.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await search(dm, 'Bob', 'Shift+Enter')
    await search(dm, 'Inn', 'Shift+Enter')
    await search(dm, 'Cave')
    await expect(windows(dm)).toHaveCount(3)

    // The Reading window goes before what is open under the Dock, though a kept one is on top.
    await dm.locator('body').press('l')
    await expect(libraryDrawer(dm)).toBeVisible()
    await win(dm, 'Bob').locator('.item-window-title').click()
    await blur()
    await dm.keyboard.press('Escape')
    await expect(win(dm, 'Cave')).toHaveCount(0)
    await expect(windows(dm)).toHaveCount(2)
    await expect(libraryDrawer(dm)).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(libraryDrawer(dm)).toBeHidden()
    await dm.keyboard.press('Escape')
    await expect(windows(dm)).toHaveCount(2)

    // Unsaved edits: it asks, from the Map too.
    await search(dm, 'Cave')
    await type(win(dm, 'Cave'), 'Dark.')
    await blur()
    await dm.keyboard.press('Escape')
    const question = dm.getByRole('alertdialog')
    await expect(question).toContainText('not saved')
    await question.getByRole('button', { name: 'Cancel' }).click()
    await expect(win(dm, 'Cave')).toBeVisible()
    await blur()
    await dm.keyboard.press('Escape')
    await question.getByRole('button', { name: 'Leave without saving' }).click()
    await expect(windows(dm)).toHaveCount(2)

    // Inside a kept window it closes that one, and only that one.
    await search(dm, 'Cave')
    await win(dm, 'Bob').locator('.item-window-title').click()
    await dm.keyboard.press('Escape')
    await expect(win(dm, 'Bob')).toHaveCount(0)
    await expect(windows(dm)).toHaveCount(2)
  }))

test('a link opens in the same window with Back, Ctrl+click in one that is kept open, a Library reference in one of its own, kept open; Notes save (#318, #394)', () =>
  withPins(async (dm, folder) => {
    await pin(dm, 'Cave').click()
    const [cave, inn] = [win(dm, 'Cave'), win(dm, 'Inn')]
    await text(cave).getByRole('link', { name: 'Inn' }).click()
    await expect(heading(inn)).toHaveText('The Inn')
    await expect(windows(dm)).toHaveCount(1)
    await inn.getByRole('button', { name: 'Back' }).click()
    await expect(heading(cave)).toHaveText('The Cave')

    await text(cave).getByRole('link', { name: 'Goblin', exact: true }).click()
    const goblin = win(dm, 'Goblin')
    await expect(goblin.getByRole('article', { name: 'Goblin Stat Block' })).toBeVisible()
    await expect(keepOpen(goblin)).toHaveAttribute('aria-pressed', 'true')
    await expect(keepOpen(cave)).toHaveAttribute('aria-pressed', 'false')
    if (shots) await dm.screenshot({ path: join(shots, 'library-reference.png') })
    await goblin.getByRole('button', { name: 'Close' }).click()

    await text(cave).getByRole('link', { name: 'Inn' }).click({ modifiers: ['Control'] })
    await expect(heading(inn)).toHaveText('The Inn')
    await expect(windows(dm)).toHaveCount(2)
    await expect(keepOpen(inn)).toHaveAttribute('aria-pressed', 'true')
    // It opened beside Cave.
    await drag(dm, inn, { x: 200, y: 40 })
    // A plain click on it now brings that window to the front: one window per item.
    await cave.locator('.item-window-title').click()
    expect(await onTop(dm, cave, inn)).toBe('Item window Cave')
    await text(cave).getByRole('link', { name: 'Inn' }).click()
    await expect.poll(() => onTop(dm, cave, inn)).toBe('Item window Inn')
    await expect(windows(dm)).toHaveCount(2)

    // Ctrl+click a link with a heading: the new window opens at that heading.
    await expect(text(inn).getByRole('link', { name: 'Long › Exits' })).toBeVisible()
    await text(inn).getByRole('link', { name: 'Long › Exits' }).click({ modifiers: ['Control'] })
    await expect(win(dm, 'Long').getByText('North.')).toBeInViewport()
    // Cave too, or Bob would take its place, under the drawer.
    for (const name of ['Long', 'Inn', 'Cave']) await win(dm, name).getByRole('button', { name: 'Close' }).click()

    // Bob open in the drawer and a window: a save over the other copy's saved edits asks first, so neither is lost.
    const drawer = await openNotes(dm)
    await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Bob', exact: true }).click()
    await expect(heading(drawer)).toHaveText('Bob')
    const drawerEditor = await type(notesDrawer(dm), 'Drawer.')
    await pin(dm, 'Bob').click()
    await expect(heading(win(dm, 'Bob'))).toHaveText('Bob')
    await (await type(win(dm, 'Bob'), 'Window.')).press('Control+s')
    await expect.poll(() => readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nWindow.')
    await drawerEditor.press('Control+s')
    const conflict = dm.getByRole('alertdialog')
    await expect(conflict).toContainText('changed')
    await conflict.getByRole('button', { name: 'Cancel' }).click()
    expect(readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nWindow.')
    await expect(drawerEditor).toContainText('Drawer.')
  }))

test('Esc after the button or text with the focus is gone still belongs to its window, not the Map: Save, a link, Alt+Left, Back and Edit (#394)', () =>
  withPins(async (dm) => {
    const [cave, inn, bob, goblin] = ['Cave', 'Inn', 'Bob', 'Goblin'].map((name) => win(dm, name))
    /** Esc closes `host`, and leaves the Reading window. */
    const escCloses = async (host: Locator) => {
      await dm.keyboard.press('Escape')
      await expect(host).toHaveCount(0)
      await expect(bob).toBeVisible()
    }
    await search(dm, 'Bob')
    await expect(heading(bob)).toHaveText('Bob')

    // Save, which is off once it has saved.
    await search(dm, 'Cave', 'Shift+Enter')
    await type(cave, 'Dark.')
    const save = cave.getByRole('button', { name: 'Save' })
    await save.click()
    await expect(save).toBeDisabled()
    await escCloses(cave)

    // A link followed from the text, then Alt+Left from the text, each of which shows another text.
    await search(dm, 'Cave', 'Shift+Enter')
    await text(cave).locator('.cm-line').last().click()
    await text(cave).getByRole('link', { name: 'Inn' }).click()
    await expect(heading(inn)).toHaveText('The Inn')
    await escCloses(inn)
    await search(dm, 'Cave', 'Shift+Enter')
    await text(cave).getByRole('link', { name: 'Inn' }).click()
    await expect(heading(inn)).toHaveText('The Inn')
    await text(inn).locator('.cm-line').last().click()
    await dm.keyboard.press('Alt+ArrowLeft')
    await expect(heading(cave)).toHaveText('The Cave')
    await escCloses(cave)

    // Back, off at the first Note.
    await search(dm, 'Cave', 'Shift+Enter')
    await text(cave).getByRole('link', { name: 'Inn' }).click()
    await inn.getByRole('button', { name: 'Back' }).click()
    await expect(cave.getByRole('button', { name: 'Back' })).toBeDisabled()
    await escCloses(cave)

    // Edit, gone once the editor shows: Esc goes back to the card, and a second Esc closes the window.
    await search(dm, 'Goblin', 'Shift+Enter')
    await goblin.getByRole('button', { name: 'Edit Goblin' }).click()
    await expect(goblin.getByRole('form', { name: 'Edit Goblin' })).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(goblin.getByRole('article', { name: 'Goblin Stat Block' })).toBeVisible()
    await expect(bob).toBeVisible()
    await escCloses(goblin)

    // The focus the DM took out of a window stays out, also when what had it goes: Esc is then the Map's.
    await search(dm, 'Cave', 'Shift+Enter')
    await type(cave, 'Wet.')
    await save.focus()
    await hotbar(dm).getByRole('button', { name: 'Select', exact: true }).click()
    await dm.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
    await dm.keyboard.press('Control+s')
    await expect(save).toBeDisabled()
    await dm.keyboard.press('Escape')
    await expect(bob).toHaveCount(0)
    await expect(cave).toBeVisible()
  }))

test('renaming or deleting a Note in the tree saves the unsaved edits its Item window has first, and is called off when they are not saved (#394)', () =>
  withPins(async (dm, folder) => {
    const drawer = await openNotes(dm)
    const tree = drawer.getByRole('list', { name: 'Notes folder' })
    const rename = async (from: string, to: string) => {
      await tree.getByRole('button', { name: from, exact: true }).click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'Rename' }).click()
      await dm.keyboard.press('Control+a')
      await dm.keyboard.type(to)
      await dm.keyboard.press('Enter')
    }
    const read = (path: string) => (existsSync(join(folder, path)) ? readFileSync(join(folder, path), 'utf8') : null)
    await pin(dm, 'Bob').click()
    await type(win(dm, 'Bob'), 'Owes 5 gp.')

    await rename('Bob', 'Rob')
    await expect.poll(() => read('Rob.md')).toBe('# Bob\nOwes 5 gp.')
    await expect(text(win(dm, 'Rob'))).toContainText('Owes 5 gp.')

    // Changed on disk too: the save asks, and Cancel there leaves the Note where it is and the edits in the window.
    await type(win(dm, 'Rob'), ' Paid.')
    writeFileSync(join(folder, 'Rob.md'), '# Rob\n')
    const question = dm.getByRole('alertdialog')
    await rename('Rob', 'Bob')
    await expect(question).toContainText('changed elsewhere')
    await question.getByRole('button', { name: 'Cancel' }).click()
    await expect(text(win(dm, 'Rob'))).toContainText('Owes 5 gp. Paid.')
    expect(read('Bob.md')).toBeNull()
    expect(read('Rob.md')).toBe('# Rob\n')

    // Deleted: what was typed goes with it to .trash, where Undo brings it back from. Another Note's edits stay unsaved.
    await search(dm, 'Inn', 'Shift+Enter')
    await type(win(dm, 'Inn'), 'Full.')
    await tree.getByRole('button', { name: 'Rob', exact: true }).focus()
    await dm.keyboard.press('Delete')
    await question.getByRole('button', { name: 'Delete' }).click()
    await question.getByRole('button', { name: 'Save over them' }).click()
    await expect.poll(() => read('.trash/Rob.md')).toBe('# Bob\nOwes 5 gp. Paid.')
    await expect(win(dm, 'Rob')).toHaveCount(0)
    expect(read('Inn.md')).toBe(NOTES['Inn.md'])
    await expect(text(win(dm, 'Inn'))).toContainText('Full.')
  }))

test('deleting the Note open in the Notes drawer saves its unsaved edits first, so .trash has them (#394)', () =>
  withPins(async (dm, folder) => {
    const drawer = await openNotes(dm)
    const bob = drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Bob', exact: true })
    await bob.click()
    await expect(heading(drawer)).toHaveText('Bob')
    await type(drawer, 'Owes 5 gp.')
    await bob.focus()
    await dm.keyboard.press('Delete')
    await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
    await expect.poll(() => existsSync(join(folder, '.trash', 'Bob.md'))).toBe(true)
    expect(readFileSync(join(folder, '.trash', 'Bob.md'), 'utf8')).toBe('# Bob\nOwes 5 gp.')
  }))

test('a Note Pin’s split button: Open here, Show to players and Keep open, three icons of one size side by side (#394)', () =>
  withPins(async (dm) => {
    await pin(dm, 'Bob').hover()
    const split = pin(dm, 'Bob').getByRole('group', { name: 'Open' })
    const buttons = split.getByRole('button')
    await expect(buttons).toHaveCount(3)
    await expect(split.getByRole('button', { name: /drawer/ })).toHaveCount(0)
    const boxes = await buttons.evaluateAll((all) => all.map((b) => ({ ...b.getBoundingClientRect().toJSON(), icon: b.querySelector('svg')!.getBoundingClientRect().width })))
    for (const [i, b] of boxes.entries()) {
      expect(b.icon).toBeGreaterThan(10)
      expect(b.height).toBe(boxes[0].height)
      expect(b.top).toBe(boxes[0].top)
      if (i) expect(Math.abs(b.left - boxes[i - 1].right)).toBeLessThanOrEqual(1)
    }
    const slip = (await pin(dm, 'Bob').locator('.pin-slip').boundingBox())!
    expect(boxes[0].bottom).toBeLessThanOrEqual(slip.y + 1)
    const last = split.getByRole('button', { name: 'Keep Bob open' })
    await expect(last).toHaveAttribute('title', /^Keep open/)
    if (shots) await dm.screenshot({ path: join(shots, 'pin-split.png') })
    await last.click()
    await expect(keepOpen(win(dm, 'Bob'))).toHaveAttribute('aria-pressed', 'true')
    // Open here is the Reading window, beside it.
    await pin(dm, 'Cave').hover()
    await dm.getByRole('button', { name: 'Open Cave here' }).click()
    await expect(keepOpen(win(dm, 'Cave'))).toHaveAttribute('aria-pressed', 'false')
    await expect(windows(dm)).toHaveCount(2)
    // Ctrl+click on it keeps the window open, as on the pin itself.
    await win(dm, 'Cave').getByRole('button', { name: 'Close' }).click()
    await pin(dm, 'Cave').hover()
    await dm.getByRole('button', { name: 'Open Cave here' }).click({ modifiers: ['Control'] })
    await expect(keepOpen(win(dm, 'Cave'))).toHaveAttribute('aria-pressed', 'true')
  }))

/** Whether the whole name shows in the title bar. */
const nameShows = (host: Locator) => host.locator('.item-window-title').evaluate((el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth)

/** How an Item window lies as drawn now: whether whole in the DM View, and over which windows and fixed panels. */
async function lies(dm: Page, name: string) {
  const own = await box(win(dm, name))
  const over: string[] = []
  for (const other of await windows(dm).all()) {
    const label = (await other.getAttribute('aria-label'))!
    if (label !== `Item window ${name}` && !apart(own, await box(other))) over.push(label)
  }
  const panels = { 'Combat column': combatColumnCard(dm), 'Map tabs': dm.locator('.map-tabs'), Dock: dock(dm), 'under the Dock': underDock(dm), Hotbar: hotbar(dm), 'Send box': sendBox(dm), Notes: notesDrawer(dm) }
  for (const [label, panel] of Object.entries(panels)) {
    const b = (await panel.count()) ? await panel.boundingBox() : null
    if (b?.width && b.height && !apart(own, b)) over.push(label)
  }
  return { whole: inside(own, await windowBox(dm)), over }
}
const FREE = { whole: true, over: [] }

test('at 1920x1080 three windows open whole beside each other, clear of every panel; dragging does not keep clear (#395)', () =>
  withPins(async (dm, _folder, app) => {
    await resizeDm(app, dm, 1920, 1080)
    await mapFollowed(dm)
    const names = ['Cave', 'Inn', 'Goblin']
    for (const name of names) {
      await search(dm, name, 'Shift+Enter')
      await expect(win(dm, name)).toBeVisible()
    }
    if (shots) await dm.screenshot({ path: join(shots, 'three-at-1920.png') })
    for (const name of names) {
      expect(await lies(dm, name), name).toEqual(FREE)
      const { width, height } = await box(win(dm, name))
      expect([width, height], `${name} has the size it likes: there is room`).toEqual([400, 560])
      await expect(win(dm, name)).toHaveCSS('background-color', await themeColour(dm, 'panel'))
    }
    // In a row, the first beside the place where the Library opens, 380 px wide.
    const [cave, inn, goblin] = await Promise.all(names.map((name) => box(win(dm, name))))
    const { width: edge } = await windowBox(dm)
    expect(cave.x + cave.width).toBe(edge - 10 - 380 - 10)
    expect([inn.y, goblin.y]).toEqual([cave.y, cave.y])
    expect([inn.x, goblin.x]).toEqual([cave.x - 410, cave.x - 820])

    // The Library then covers none.
    await openLibrary(dm)
    for (const name of names) expect((await lies(dm, name)).over, name).toEqual([])

    // Dragged over another it stays there.
    await drag(dm, win(dm, 'Inn'), { x: 200, y: 40 })
    const dragged = await box(win(dm, 'Inn'))
    expect(Math.abs(dragged.x - inn.x - 200)).toBeLessThanOrEqual(1)
    expect(Math.abs(dragged.y - inn.y - 40)).toBeLessThanOrEqual(1)
    expect((await lies(dm, 'Inn')).over).toEqual(['Item window Cave'])
  }))

test('with the Combat column and the Library open, windows get smaller before they overlap and never open partly off screen or over a panel; the Reading window keeps its place (#395)', () =>
  withPins(async (dm, _folder, app) => {
    for (const name of ['Aria', 'Bram', 'Zaso']) await dispatch(dm, { type: 'addPc', name })
    await setDetailsWidth(dm, 440)
    await openLibrary(dm)
    if (!(await combatColumnCard(dm).isVisible())) await panelButton(dm, 'Combat Tracker').click()
    await startCombat(dm)
    const names = ['Cave', 'Inn', 'Goblin', 'Long']
    for (const [width, height] of [[1920, 1080], [1280, 800]] as const) {
      await resizeDm(app, dm, width, height)
      await mapFollowed(dm)
      const sizes: number[][] = []
      for (const name of names) {
        await search(dm, name, 'Shift+Enter')
        const own = win(dm, name)
        await expect(own).toBeVisible()
        const { whole, over } = await lies(dm, name)
        expect(whole, `${name} is whole in the DM View`).toBe(true)
        expect(over.filter((what) => !what.startsWith('Item window')), `${name} is clear of the panels`).toEqual([])
        if (width === 1920) expect(over, name).toEqual([])
        const at = await box(own)
        sizes.push([at.width, at.height])
        // Its title bar is all there: the whole name, and every button in it.
        expect(await nameShows(own), `${name}'s name`).toBe(true)
        for (const button of await own.locator('.notes-header').getByRole('button').all()) expect(inside(await box(button), at)).toBe(true)
      }
      if (shots) await dm.screenshot({ path: join(shots, `crowded-${width}.png`) })
      expect(sizes[0]).toEqual([400, 560])
      for (const [w, h] of sizes) {
        expect(w).toBeGreaterThanOrEqual(280)
        expect(h).toBeGreaterThanOrEqual(200)
      }
      if (width === 1920) expect(sizes[3][1], 'the fourth is smaller').toBeLessThan(560)
      for (const name of [...names].reverse()) await win(dm, name).getByRole('button', { name: 'Close' }).click()
    }

    // The next item takes the Reading window's place, also where a panel has opened over it since.
    await panelButton(dm, 'Library').click()
    await expect(libraryDrawer(dm)).toBeHidden()
    await search(dm, 'Cave')
    const place = await box(win(dm, 'Cave'))
    expect(apart(place, await box(await openNotes(dm)))).toBe(false)
    await search(dm, 'Bob')
    await expect(win(dm, 'Bob')).toBeVisible()
    await expect(windows(dm)).toHaveCount(1)
    expect(await box(win(dm, 'Bob'))).toEqual(place)
  }))

test('a window opened from a Note Pin leaves the pin in sight, and one opens clear of the popped-out Notes (#395)', () =>
  withPins(async (dm, _folder, app) => {
    await resizeDm(app, dm, 1920, 1080)
    // A pin where a window opens first: left of the Library's place under the Dock.
    const { onPage } = await mapFit(dm)
    const [from, one] = [onPage(0, 0), onPage(1, 1)]
    const { width } = await windowBox(dm)
    await dispatch(dm, { type: 'addNotePin', path: 'Inn.md', x: (width - 600 - from.x) / (one.x - from.x), y: (250 - from.y) / (one.y - from.y) })
    await pin(dm, 'Inn').click()
    await expect(win(dm, 'Inn')).toBeVisible()
    if (shots) await dm.screenshot({ path: join(shots, 'beside-the-pin.png') })
    await pin(dm, 'Inn').hover()
    for (const part of [pin(dm, 'Inn').locator('.pin-slip'), pin(dm, 'Inn').getByRole('group', { name: 'Open' })]) expect(apart(await box(part), await box(win(dm, 'Inn')))).toBe(true)
    expect(await lies(dm, 'Inn')).toEqual(FREE)

    // At the smallest a window opens, its buttons are icons and the whole name still shows.
    const inn = win(dm, 'Inn')
    const full = await box(inn)
    await dm.mouse.move(full.x + full.width - 4, full.y + full.height - 4)
    await dm.mouse.down()
    await dm.mouse.move(full.x + 276, full.y + 196, { steps: 4 })
    await dm.mouse.up()
    const small = await box(inn)
    expect(Math.abs(small.width - 280)).toBeLessThanOrEqual(2)
    expect(await nameShows(inn)).toBe(true)
    for (const name of ['Back', 'Forward', 'Show to players', 'Save', 'Keep open', 'Close']) {
      const button = inn.getByRole('button', { name })
      expect(inside(await box(button), small), name).toBe(true)
      expect((await box(button.locator('svg'))).width, name).toBeGreaterThan(12)
    }
    if (shots) await inn.screenshot({ path: join(shots, 'smallest.png') })
    await inn.getByRole('button', { name: 'Close' }).click()

    await (await openNotes(dm)).getByRole('button', { name: 'Pop out' }).click()
    await search(dm, 'Bob')
    await expect(win(dm, 'Bob')).toBeVisible()
    if (shots) await dm.screenshot({ path: join(shots, 'beside-floating-notes.png') })
    expect(await lies(dm, 'Bob')).toEqual(FREE)
  }))

test('a window dragged partly off screen stays there, but comes whole into view when an item opens in it or its own item is opened again (#395)', () =>
  withPins(async (dm) => {
    await search(dm, 'Cave')
    await expect(win(dm, 'Cave')).toBeVisible()
    const { width, height } = await windowBox(dm)
    /** Drags a window until `off` px of it are past the right and the bottom edge. */
    const dragOff = async (host: Locator, off: { right: number; bottom: number }) => {
      const at = await box(host)
      await drag(dm, host, { x: width + off.right - at.x - at.width, y: height + off.bottom - at.y - at.height })
      const now = await box(host)
      expect(Math.abs(now.x + now.width - width - off.right), 'dragging avoids nothing').toBeLessThanOrEqual(1)
      expect(Math.abs(now.y + now.height - height - off.bottom), 'dragging avoids nothing').toBeLessThanOrEqual(1)
      return now
    }

    // Into the Reading window: at the edges it was past, as large as it was.
    const off = await dragOff(win(dm, 'Cave'), { right: 130, bottom: 200 })
    await search(dm, 'Bob')
    await expect(win(dm, 'Bob')).toBeVisible()
    await expect(windows(dm)).toHaveCount(1)
    expect(await box(win(dm, 'Bob'))).toEqual({ x: width - off.width, y: height - off.height, width: off.width, height: off.height })
    if (shots) await dm.screenshot({ path: join(shots, 'back-in-view.png') })

    // Its own item again: past one edge only, it moves only from that one.
    const again = await dragOff(win(dm, 'Bob'), { right: 90, bottom: -60 })
    await search(dm, 'Bob')
    await expect.poll(() => box(win(dm, 'Bob'))).toEqual({ ...again, x: width - again.width })
    // Whole in view it keeps its place.
    await search(dm, 'Bob')
    await search(dm, 'Inn')
    await expect(win(dm, 'Inn')).toBeVisible()
    expect(await box(win(dm, 'Inn'))).toEqual({ ...again, x: width - again.width })
  }))

test('a window opened from a Note Pin with a long name leaves the whole name in sight (#395)', () =>
  withPins(async (dm, folder, app) => {
    await resizeDm(app, dm, 1920, 1080)
    const name = 'The cellar of the forgotten kings'
    writeFileSync(join(folder, `${name}.md`), `# ${name}\n`)
    // Under where a window opens first, so that it goes to the left of the pin.
    const { onPage } = await mapFit(dm)
    const [from, one] = [onPage(0, 0), onPage(1, 1)]
    const { width } = await windowBox(dm)
    await dispatch(dm, { type: 'addNotePin', path: `${name}.md`, x: (width - 600 - from.x) / (one.x - from.x), y: (500 - from.y) / (one.y - from.y) })
    const label = pin(dm, name).locator('.pin-label')
    await expect(label).toHaveText(name)
    expect((await box(label)).width).toBeGreaterThan(120)
    await pin(dm, name).locator('.pin-slip').click()
    await expect(win(dm, name)).toBeVisible()
    if (shots) await dm.screenshot({ path: join(shots, 'beside-a-long-name.png') })
    expect(apart(await box(label), await box(win(dm, name)))).toBe(true)
    expect(await lies(dm, name)).toEqual(FREE)
  }))
