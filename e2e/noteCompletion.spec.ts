import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('typing [[ picks a Note, # picks its heading, ![[ picks an image, and Ctrl+Space still searches (#310)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-completion-e2e-'))
  mkdirSync(join(folder, 'maps'))
  writeFileSync(join(folder, 'Session 1.md'), '# Session 1\n\n## The ambush at the bridge\n')
  writeFileSync(join(folder, 'Plans.md'), '# Plans\n')
  writeFileSync(join(folder, 'maps', 'Cave.png'), solidPng(4, 4, [0, 0, 0]))
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Plans' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('Plans')
      await editor.click()
      await editor.press('Control+End')
      await editor.press('Enter')

      const picker = dm.locator('.cm-tooltip-autocomplete')
      // At a person's pace: CodeMirror ignores an Enter in the first 75 ms after the list opens, so the list opens on
      // the brackets and the name comes after.
      const human = { delay: 40 }
      await editor.pressSequentially('[[')
      await expect(picker).toBeVisible()
      await editor.pressSequentially('Sess', human)
      await expect(picker.getByRole('option', { selected: true })).toContainText('[[Session 1]]')
      await expect(picker).toContainText('Enter inserts the link')
      await editor.press('Enter')
      await editor.pressSequentially('#')
      await expect(picker.getByRole('option', { selected: true })).toContainText('Session 1')
      await editor.pressSequentially('ambush', human)
      await expect(picker.getByRole('option', { selected: true })).toContainText('The ambush at the bridge')
      await editor.press('Enter')
      await expect(picker).toHaveCount(0)

      await editor.pressSequentially(' ![[')
      await expect(picker).toBeVisible()
      await editor.pressSequentially('cave', human)
      await editor.press('Enter')
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Plans.md'), 'utf8')).toBe('# Plans\n\n[[Session 1#The ambush at the bridge]] ![[Cave.png]]')

      // The picker leaves Ctrl+Space to the search.
      await editor.pressSequentially(' [[')
      await expect(picker).toBeVisible()
      await editor.press('Control+Space')
      await expect(dm.getByRole('combobox', { name: 'Search Notes and the Library' })).toBeFocused()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
