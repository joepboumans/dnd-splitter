import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

test('Ctrl+Space opens the Notes search; typing and Enter open the Note, by name or by heading', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-search-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  writeFileSync(join(folder, 'Session 1.md'), '# Session 1\n\n## The ambush at the bridge\n\nGoblins.\n')
  writeFileSync(join(folder, 'NPCs', 'Bob the Barkeep.md'), '# Bob\n\nSells ale.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const reader = drawer.locator('.note-reader')

      await expect(dm.getByRole('button', { name: 'Notes', exact: true })).toBeVisible()
      // A bare Space does not open it.
      await dm.keyboard.press('Space')
      await expect(drawer).toHaveCount(0)

      await dm.keyboard.press('Control+Space')
      const search = drawer.getByRole('combobox', { name: 'Search Notes' })
      await expect(search).toBeFocused()
      await search.pressSequentially('bbark')
      await search.press('Enter')
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Bob')
      await expect(search).toHaveCount(0)

      // From the Note editor too, and a heading hit opens its Note.
      await drawer.getByRole('button', { name: 'Edit' }).click()
      await drawer.getByRole('textbox', { name: 'Note text' }).press('Control+Space')
      await expect(search).toBeFocused()
      await search.pressSequentially('ambush')
      await expect(drawer.getByRole('option', { selected: true })).toContainText('The ambush at the bridge')
      await search.press('Enter')
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Session 1')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
