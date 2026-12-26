import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { openNotes } from './dmPanels'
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

      // The Notes drawer: opening another Note offers Save too.
      const drawer = await openNotes(dm)
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Bob' }).click()
      const drawerEditor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(drawerEditor.getByRole('heading', { level: 1 })).toHaveText('Bob')
      await drawerEditor.locator('.cm-line').last().click()
      await drawerEditor.press('Control+End')
      await drawerEditor.pressSequentially(' Drawer.')
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Lila' }).click()
      await question.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(drawerEditor.getByRole('heading', { level: 1 })).toHaveText('Lila')
      expect(readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nOwes 5 gp. Drawer.')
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
