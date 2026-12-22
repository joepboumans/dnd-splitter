import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

test('tables are edited in their cells: typing, Tab, Ctrl+Enter, undo, [[, Bold and the right-click menu (#311)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-tables-e2e-'))
  writeFileSync(join(folder, 'Loot.md'), 'Loot\n\n| Item | Value |\n| --- | --- |\n| Rope | 1 gp |\n\nEnd\n')
  writeFileSync(join(folder, 'Rope.md'), 'Fifty feet.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Loot' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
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
