import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { openNote } from './dmPanels'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** A Notes folder with Cave and Bob, a Map with a pin for each. */
async function setUp(dm: Page, folder: string) {
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  writeFileSync(join(folder, 'Lila.md'), '# Lila\n')
  const png = [...solidPng(600, 400, [60, 90, 60])]
  await dm.evaluate(
    async ({ path, png }) => {
      await window.dndSplitter.dispatch({ type: 'setNotesFolder', path })
      await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
      await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Cave.md', x: 150, y: 100 })
      await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Bob.md', x: 450, y: 300 })
    },
    { path: folder, png },
  )
}

/** Types at the end of an Item window's text. */
async function typeIn(dm: Page, name: string, text: string) {
  const editor = dm.getByRole('dialog', { name: `Item window ${name}` }).getByRole('textbox', { name: 'Note text' })
  await expect(editor.getByRole('heading', { level: 1 })).toBeVisible()
  await editor.locator('.cm-line').last().click()
  await editor.press('Control+End')
  await editor.pressSequentially(text)
  return editor
}

test('Esc closes the Item window that has focus, after an open editor popup, asking first when unsaved; never a kept one from outside it', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-item-window-esc-e2e-'))
  try {
    await withApp(async (_app, dm) => {
      await setUp(dm, folder)
      writeFileSync(join(folder, 'Cave.md'), '# The Cave\n\nSee [[Bob]].\n')
      const windows = dm.getByRole('dialog', { name: /^Item window / })
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click({ modifiers: ['Control'] })
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      await expect(windows).toHaveCount(2)

      // The [[ list first: Esc closes only the list.
      const editor = await typeIn(dm, 'Bob', '[[')
      const picker = dm.locator('.cm-tooltip-autocomplete')
      await expect(picker).toBeVisible()
      await editor.press('Escape')
      await expect(picker).toHaveCount(0)
      await expect(windows).toHaveCount(2)

      // Unsaved: Esc asks as the X does. Cancel keeps it; Leave without saving closes this one window only.
      await editor.press('Escape')
      const question = dm.getByRole('alertdialog')
      await expect(question).toContainText('not saved')
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(windows).toHaveCount(2)
      await editor.press('Escape')
      await question.getByRole('button', { name: 'Leave without saving' }).click()
      await expect(windows).toHaveCount(1)
      expect(readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\n')

      // Focus outside any window: Esc leaves the window that is kept open.
      await dm.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await dm.keyboard.press('Escape')
      await expect(windows).toHaveCount(1)

      // A Link preview shown in it closes first.
      const cave = dm.getByRole('dialog', { name: 'Item window Cave' })
      await cave.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Bob' }).hover()
      const preview = cave.locator('.note-preview')
      await expect(preview).toBeVisible()
      // Focus on a header button, no edits: Esc closes the preview, then the window without asking.
      await cave.getByRole('button', { name: 'Keep open' }).focus()
      await dm.keyboard.press('Escape')
      await expect(preview).toHaveCount(0)
      await expect(windows).toHaveCount(1)
      await dm.keyboard.press('Escape')
      await expect(windows).toHaveCount(0)
      await expect(question).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('leaving a Note with unsaved edits offers Save first: it saves and goes on, and a save kept back stays put', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-leave-save-e2e-'))
  try {
    await withApp(async (_app, dm) => {
      await setUp(dm, folder)
      const windows = dm.getByRole('dialog', { name: /^Item window / })
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()

      // An Item window's X: Save (the primary button, first), Leave without saving, Cancel.
      const cave = dm.getByRole('dialog', { name: 'Item window Cave' })
      await typeIn(dm, 'Cave', 'Dark.')
      // An outside change since: the save asks first, and Cancel there keeps the window and its edits.
      writeFileSync(join(folder, 'Cave.md'), '# The Cave\nWet.\n')
      await cave.getByRole('button', { name: 'Close' }).click()
      const question = dm.getByRole('alertdialog')
      const buttons = question.getByRole('button')
      await expect(buttons).toHaveText(['Save', 'Leave without saving', 'Cancel'])
      await expect(buttons.first()).toBeFocused()
      await expect(buttons.first()).toHaveClass(/primary/)
      const colour = (i: number) => buttons.nth(i).evaluate((b) => getComputedStyle(b).backgroundColor)
      expect(await colour(0)).not.toBe(await colour(1))
      if (shots) await question.screenshot({ path: join(shots, 'leave-unsaved-save.png') })
      await buttons.first().click()
      const conflict = dm.getByRole('alertdialog')
      await expect(conflict).toContainText('changed elsewhere')
      await conflict.getByRole('button', { name: 'Cancel' }).click()
      await expect(windows).toHaveCount(1)
      expect(readFileSync(join(folder, 'Cave.md'), 'utf8')).toBe('# The Cave\nWet.\n')

      // Save again, over the outside change: saved, and the window closes.
      await cave.getByRole('button', { name: 'Close' }).click()
      await question.getByRole('button', { name: 'Save', exact: true }).click()
      await conflict.getByRole('button', { name: 'Save over them' }).click()
      await expect(windows).toHaveCount(0)
      expect(readFileSync(join(folder, 'Cave.md'), 'utf8')).toBe('# The Cave\nDark.')

      // Show to players closes the window: Save saves it first.
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      await typeIn(dm, 'Bob', 'Owes 5 gp.')
      await dm.getByRole('dialog', { name: 'Item window Bob' }).getByRole('button', { name: 'Show to players' }).click()
      await question.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(windows).toHaveCount(0)
      await expect.poll(() => readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nOwes 5 gp.')

      // A link in it that opens in the same window: Save saves it and goes on.
      writeFileSync(join(folder, 'Bob.md'), '# Bob\n\nSee [[Lila]].\n')
      const bob = await openNote(dm, 'Bob')
      await typeIn(dm, 'Bob', 'Owes 6 gp.')
      await bob.getByRole('link', { name: 'Lila' }).click()
      await question.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(dm.getByRole('dialog', { name: 'Item window Lila' }).getByRole('heading', { level: 1 })).toHaveText('Lila')
      await expect(windows).toHaveCount(1)
      expect(readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\n\nSee [[Lila]].\nOwes 6 gp.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

/** Holds back what React draws later, as a computer too busy for it does, until the returned function is called. A key's own changes it still draws. */
async function holdDrawing(dm: Page): Promise<() => Promise<void>> {
  await dm.evaluate(() => {
    const post = MessagePort.prototype.postMessage
    const held: (() => void)[] = []
    // React asks itself for its next turn with a message.
    MessagePort.prototype.postMessage = function (this: MessagePort, ...args: unknown[]) {
      held.push(() => post.apply(this, args as Parameters<typeof post>))
    } as typeof post
    Object.assign(window, { drawAgain: () => (Object.assign(MessagePort.prototype, { postMessage: post }), held.forEach((go) => go())) })
  })
  return () => dm.evaluate(() => (window as unknown as { drawAgain: () => void }).drawAgain())
}

test('a computer too busy to draw a Note\'s save still saves what is typed next, unasked (#398)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-busy-e2e-'))
  const read = (name: string) => readFileSync(join(folder, name), 'utf8')
  try {
    await withApp(async (_app, dm) => {
      await setUp(dm, folder)
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await typeIn(dm, 'Cave', 'D')
      const drawAgain = await holdDrawing(dm)
      await dm.keyboard.press('Control+s')
      await expect.poll(() => read('Cave.md')).toBe('# The Cave\nD')
      await dm.keyboard.type('E')
      await dm.keyboard.press('Control+s')
      await expect.poll(() => read('Cave.md'), 'the second save is not taken for a change made elsewhere').toBe('# The Cave\nDE')
      await drawAgain()
      await expect(dm.getByRole('alertdialog')).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('a computer too busy to draw a Note\'s save keeps an Undo made right after it (#398)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-busy-undo-e2e-'))
  try {
    await withApp(async (_app, dm) => {
      await setUp(dm, folder)
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      const bob = await typeIn(dm, 'Bob', 'X')
      // The app hears of its own save as of any change of the file.
      const heard = dm.evaluate(() => new Promise<void>((done) => {
        const stop = window.dndSplitter.onNoteChanged((change) => change.path === 'Bob.md' && (stop(), done()))
      }))
      const drawAgain = await holdDrawing(dm)
      await dm.keyboard.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nX')
      await dm.keyboard.press('Control+z')
      await heard
      await drawAgain()
      await expect(dm.getByRole('dialog', { name: 'Item window Bob' }).locator('.item-window-title'), 'the Undo is an edit not saved yet').toHaveText('Bob •')
      await expect(bob).not.toContainText('X')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('an Item window opened from a Note Pin or Search all has focus, so Esc closes it at once; an image window too', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-item-window-focus-e2e-'))
  try {
    await withApp(async (_app, dm) => {
      await setUp(dm, folder)
      writeFileSync(join(folder, 'Fire.png'), Buffer.from(solidPng(40, 40, [200, 100, 30])))
      await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Fire.png', x: 300, y: 200 }))
      const windows = dm.getByRole('dialog', { name: /^Item window / })

      // From a pin: Esc with no click inside.
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await expect(windows).toHaveCount(1)
      await dm.keyboard.press('Escape')
      await expect(windows).toHaveCount(0)

      // An image from its pin: Esc, then again after clicking the picture.
      await dm.getByRole('button', { name: 'Note Pin Fire.png' }).click()
      await expect(windows).toHaveCount(1)
      await dm.keyboard.press('Escape')
      await expect(windows).toHaveCount(0)
      await dm.getByRole('button', { name: 'Note Pin Fire.png' }).click()
      await dm.getByRole('dialog', { name: 'Item window Fire.png' }).locator('img').click()
      await dm.keyboard.press('Escape')
      await expect(windows).toHaveCount(0)

      // From Search all.
      await dm.keyboard.press('Control+Space')
      const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
      await search.getByRole('combobox', { name: 'Search Notes and the Library' }).fill('Lila')
      await expect(search.getByRole('option').first()).toContainText('Lila')
      await dm.keyboard.press('Enter')
      await expect(dm.getByRole('dialog', { name: 'Item window Lila' })).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(windows).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
