import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

test('Tab switches the Notes search to All text; Shift+Enter opens the Note in the drawer at the matching line', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-text-search-e2e-'))
  const filler = Array.from({ length: 150 }, (_, i) => `Filler line ${i + 1}.`)
  writeFileSync(join(folder, 'Session 1.md'), ['# Session 1', ...filler, 'The owlbear sleeps in the cellar.', ...filler].join('\n'))
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n\nSells ale.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const reader = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(dm.getByRole('button', { name: 'Notes', exact: true })).toBeVisible()

      await dm.keyboard.press('Control+Space')
      const search = dm.getByRole('combobox', { name: 'Search Notes and the Library' })
      const box = dm.getByRole('dialog', { name: 'Search all', exact: true })
      const names = box.getByRole('button', { name: 'Headings', exact: true })
      const text = box.getByRole('button', { name: 'All text', exact: true })
      await expect(names).toHaveAttribute('aria-pressed', 'true')
      await search.pressSequentially('owlbear')
      await expect(dm.getByRole('option')).toHaveCount(0)

      // Tab switches the mode and keeps the cursor in the box.
      await search.press('Tab')
      await expect(text).toHaveAttribute('aria-pressed', 'true')
      await expect(search).toBeFocused()
      await expect(dm.getByRole('option', { selected: true })).toContainText('The owlbear sleeps in the cellar.')
      await search.press('Shift+Enter')
      await expect(reader.getByText('The owlbear sleeps in the cellar.')).toBeInViewport()

      // The mode is remembered next time; a click switches it back.
      await reader.press('Control+Space')
      await expect(text).toHaveAttribute('aria-pressed', 'true')
      await names.click()
      await expect(names).toHaveAttribute('aria-pressed', 'true')
      await expect(search).toBeFocused()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
