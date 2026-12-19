import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

test('the DM opens a Note in the Notes drawer, follows a wikilink, and edits and saves the linked Note', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  writeFileSync(join(folder, 'Session 1.md'), '# Session 1\n\nThe party meets [[Bob the Barkeep|Bob]] at the inn.\n')
  writeFileSync(join(folder, 'NPCs', 'Bob the Barkeep.md'), '# Bob\n\nSells ale.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await expect(tree.getByRole('button')).toHaveText(['NPCs', 'Bob the Barkeep', 'Session 1'])

      await tree.getByRole('button', { name: 'Session 1' }).click()
      const reader = drawer.locator('.note-reader')
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Session 1')

      await reader.getByRole('link', { name: 'Bob' }).click()
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Bob')
      await drawer.getByRole('button', { name: 'Back' }).click()
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Session 1')
      await drawer.getByRole('button', { name: 'Forward' }).click()
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Bob')

      await drawer.getByRole('button', { name: 'Edit' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await editor.press('Control+End')
      await editor.pressSequentially('Owes Lila 5 gp.')
      // L types into the Note rather than opening the Library.
      await expect(dm.getByRole('complementary', { name: 'Library' })).toHaveCount(0)
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'NPCs', 'Bob the Barkeep.md'), 'utf8')).toBe('# Bob\n\nSells ale.\nOwes Lila 5 gp.')
      await drawer.getByRole('button', { name: 'Done' }).click()
      await expect(reader).toContainText('Owes Lila 5 gp.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
