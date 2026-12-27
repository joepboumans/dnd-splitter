import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { noteWindow, openNote } from './dmPanels'
import { withApp } from './electronApp'

test('tables are edited in their cells: typing, Tab, Ctrl+Enter, undo, [[, Bold and the right-click menu (#311)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-tables-e2e-'))
  writeFileSync(join(folder, 'Loot.md'), 'Loot\n\n| Item | Value |\n| --- | --- |\n| Rope | 1 gp |\n\nEnd\n')
  writeFileSync(join(folder, 'Rope.md'), 'Fifty feet.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const note = await openNote(dm, 'Loot')
      const editor = note.getByRole('textbox', { name: 'Note text' })
      const cell = (name: string) => editor.getByRole('textbox', { name, exact: true })

      // Drawn as a table, with the cells' text in fields.
      await expect(editor.locator('.cm-note-table table')).toBeVisible()
      await expect(cell('Row 1, column 1')).toHaveValue('Rope')

      // Type over a cell; Tab in the last cell adds a row and goes to its first cell.
      await cell('Row 1, column 2').click()
      await dm.keyboard.press('Control+a')
      await dm.keyboard.type('2 gp')
      await dm.keyboard.press('Tab')
      await expect(cell('Row 2, column 1')).toBeFocused()

      // The [[ list works in a cell; the name typed at a person's pace, as CodeMirror ignores an Enter just after it opens.
      const list = dm.locator('.cm-tooltip-autocomplete')
      await dm.keyboard.type('[[')
      await expect(list).toBeVisible()
      await dm.keyboard.type('Ro', { delay: 40 })
      await expect(list.getByRole('option', { selected: true })).toContainText('Rope')
      await dm.keyboard.press('Enter')
      await expect(cell('Row 2, column 1')).toHaveValue('[[Rope]]')

      // Ctrl+Enter adds a row; Ctrl+Z takes back what was typed in it.
      await dm.keyboard.press('Control+Enter')
      await expect(cell('Row 3, column 1')).toBeFocused()
      await dm.keyboard.type('Lantern')
      await dm.keyboard.press('Control+z')
      await expect(cell('Row 3, column 1')).toHaveValue('')

      // Bold on a cell's selected text.
      await cell('Header, column 1').click()
      await dm.keyboard.press('Control+a')
      await dm.keyboard.press('Control+b')
      await expect(cell('Header, column 1')).toHaveValue('**Item**')

      // Esc closes the right-click menu and reaches nothing else, so a Path, a selection or the Ruler stays.
      await dm.evaluate(() => window.addEventListener('keydown', (e) => e.key === 'Escape' && document.body.classList.add('esc-got-through')))
      const menu = dm.getByRole('menu', { name: 'Table' })
      await cell('Header, column 2').click({ button: 'right' })
      await expect(menu).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(dm.locator('body')).not.toHaveClass(/esc-got-through/)

      // Right-click, Delete column.
      await cell('Header, column 2').click({ button: 'right' })
      await menu.getByRole('menuitem', { name: 'Delete column' }).click()
      await expect(cell('Header, column 2')).toHaveCount(0)

      await dm.keyboard.press('Control+s')
      await expect
        .poll(() => readFileSync(join(folder, 'Loot.md'), 'utf8'))
        .toBe('Loot\n\n| **Item** |\n| --- |\n| Rope |\n| [[Rope]] |\n|  |\n\nEnd\n')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('a link in a table cell is drawn again when the Note it names is deleted or made, without a change to the text (#399)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-tables-e2e-'))
  writeFileSync(join(folder, 'Plans.md'), 'Plans\n\n| Who | Where |\n| --- | --- |\n| [[Lila]] | [[Inn]] |\n')
  writeFileSync(join(folder, 'Lila.md'), 'An elf.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const table = (await openNote(dm, 'Plans')).locator('.cm-note-table')
      const link = (name: string) => table.locator('.cm-lp-link', { hasText: name })
      await expect(link('Lila')).not.toHaveClass(/cm-lp-missing/)
      await expect(link('Inn')).toHaveClass(/cm-lp-missing/)
      const colour = (name: string) => link(name).evaluate((el) => getComputedStyle(el).color)
      const [found, missing] = [await colour('Lila'), await colour('Inn')]
      expect(found).not.toBe(missing)

      // The files change on disk, and the DM comes back to the app.
      writeFileSync(join(folder, 'Inn.md'), 'Ale.\n')
      rmSync(join(folder, 'Lila.md'))
      await dm.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(link('Lila')).toHaveClass(/cm-lp-missing/)
      await expect(link('Lila')).not.toHaveAttribute('role', 'link')
      expect([await colour('Lila'), await colour('Inn')]).toEqual([missing, found])
      await link('Inn').click()
      await expect(noteWindow(dm, 'Inn')).toBeVisible()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
