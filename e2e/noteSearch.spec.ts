import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { closeVault, openVault, panelButton, vaultRow, vaultWindow } from './dmPanels'
import { withApp } from './electronApp'

test('Ctrl+Space opens the search over Notes and the Library: Enter opens in the Reading window, Shift+Enter in one that is kept open, a Note at its heading (#330, #337, #394)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-search-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  writeFileSync(join(folder, 'Session 1.md'), '# Session 1\n\n## The ambush at the bridge\n\nGoblins.\n')
  writeFileSync(join(folder, 'NPCs', 'Bob the Barkeep.md'), '# Bob\n\nSells ale.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.evaluate(() => window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Searing Fan', shape: 'cone', size: 15 } }))
      // The Library is read again when the Vault opens.
      await openVault(dm, 'Spells')
      await expect(vaultRow(dm, 'Searing Fan')).toBeVisible()
      await closeVault(dm)
      const vault = vaultWindow(dm)
      const search = dm.getByRole('combobox', { name: 'Search Notes and the Library' })

      await expect(panelButton(dm, 'Vault')).toBeVisible()
      // A bare Space does not open it. On the Vault's button, which has the focus now, it would press that.
      await panelButton(dm, 'Vault').blur()
      await dm.keyboard.press('Space')
      await expect(search).toHaveCount(0)

      // Enter opens a Note in the Reading window; the Vault stays closed.
      await dm.keyboard.press('Control+Space')
      await expect(search).toBeFocused()
      await search.pressSequentially('bbark')
      await expect(dm.getByRole('option', { selected: true })).toContainText('Note')
      await search.press('Enter')
      await expect(search).toHaveCount(0)
      const bob = dm.getByRole('dialog', { name: 'Item window Bob the Barkeep' })
      await expect(bob.getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })).toHaveText('Bob')
      await expect(vault).toHaveCount(0)

      // Shift+Enter opens a heading hit in a window that is kept open, at that heading, beside the Reading window.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('ambush')
      await expect(dm.getByRole('option', { selected: true })).toContainText('The ambush at the bridge')
      await search.press('Shift+Enter')
      const session = dm.getByRole('dialog', { name: 'Item window Session 1' })
      await expect(session.getByRole('heading', { name: 'The ambush at the bridge' })).toBeInViewport()
      await expect(session.getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')
      await expect(bob).toBeVisible()

      // A Library item, labelled with its kind, replaces the Note in the Reading window with Enter.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('searing')
      const spell = dm.getByRole('option', { selected: true })
      await expect(spell).toContainText('Spell')
      await expect(spell).toContainText('Searing Fan')
      await search.press('Enter')
      await expect(dm.getByRole('dialog', { name: 'Item window Searing Fan' }).getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'false')
      await expect(bob).toHaveCount(0)
      await expect(session).toBeVisible()
      await expect(vault).toHaveCount(0)

      // Shift+click on a row keeps it open too.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('bbark')
      await dm.getByRole('option').first().click({ modifiers: ['Shift'] })
      await expect(bob.getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')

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
