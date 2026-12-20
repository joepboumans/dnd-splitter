import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

test('Ctrl+Space opens the search over Notes and the Library: Enter opens a Note in a Note window, Shift+Enter in the drawer, a Spell in the Library with Shift+Enter (#330, #337)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-search-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  writeFileSync(join(folder, 'Session 1.md'), '# Session 1\n\n## The ambush at the bridge\n\nGoblins.\n')
  writeFileSync(join(folder, 'NPCs', 'Bob the Barkeep.md'), '# Bob\n\nSells ale.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.evaluate(() => window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Searing Fan', shape: 'cone', size: 15 } }))
      // The Library is read again when its drawer closes.
      await dm.keyboard.press('l')
      await dm.keyboard.press('l')
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const search = dm.getByRole('combobox', { name: 'Search Notes and the Library' })

      await expect(dm.getByRole('button', { name: 'Notes', exact: true })).toBeVisible()
      // A bare Space does not open it.
      await dm.keyboard.press('Space')
      await expect(search).toHaveCount(0)

      // Enter opens a Note in a Note window; the Notes drawer stays closed.
      await dm.keyboard.press('Control+Space')
      await expect(search).toBeFocused()
      await search.pressSequentially('bbark')
      await expect(dm.getByRole('option', { selected: true })).toContainText('Note')
      await search.press('Enter')
      await expect(search).toHaveCount(0)
      const bob = dm.getByRole('dialog', { name: 'Note window Bob the Barkeep' })
      await expect(bob.getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })).toHaveText('Bob')
      await expect(drawer).toHaveCount(0)

      // Shift+Enter opens a heading hit in the Notes drawer.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('ambush')
      await expect(dm.getByRole('option', { selected: true })).toContainText('The ambush at the bridge')
      await search.press('Shift+Enter')
      await expect(drawer.getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })).toHaveText('Session 1')

      // A Library item, labelled with its kind, opens in the Library drawer with Shift+Enter.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('searing')
      const spell = dm.getByRole('option', { selected: true })
      await expect(spell).toContainText('Spell')
      await expect(spell).toContainText('Searing Fan')
      await search.press('Shift+Enter')
      const library = dm.getByRole('complementary', { name: 'Library' })
      await expect(library.locator('.library-spell-list li.selected')).toContainText('Searing Fan')

      // Esc and a click outside close it.
      await dm.keyboard.press('Control+Space')
      await search.press('Escape')
      await expect(search).toHaveCount(0)
      await dm.keyboard.press('Control+Space')
      await dm.mouse.click(5, 5)
      await expect(search).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
