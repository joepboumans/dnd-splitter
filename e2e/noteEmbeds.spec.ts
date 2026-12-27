import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { noteWindow, openNote } from './dmPanels'
import { withApp } from './electronApp'

const FLAME_TONGUE = '---\nRarity: Rare\nTags:\n  - weapon\n  - fire\n---\nA sword wreathed in fire.\n\n## Lore\nForged by fire giants.\n'

function itemFolder(): string {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-embeds-e2e-'))
  mkdirSync(join(folder, 'Items'))
  writeFileSync(join(folder, 'Items', 'Flame Tongue.md'), FLAME_TONGUE)
  writeFileSync(join(folder, 'Loot.md'), '# Loot\n\nThe chest holds [[Flame Tongue]].\n\n![[Flame Tongue]]\n\n![[Flame Tongue#Lore]]\n\n![[Vorpal Blade]]\n')
  return folder
}

test('Embeds show an item Note framed and stay live; resting on a link shows a Link preview; properties show as a table (#312)', async () => {
  const folder = itemFolder()
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const loot = await openNote(dm, 'Loot')
      const editor = loot.getByRole('textbox', { name: 'Note text' })

      // The whole Note, and a section of it, framed under their names; the item's properties stay out of the Embed.
      const embeds = editor.locator('.note-embed')
      await expect(embeds.nth(0)).toContainText('A sword wreathed in fire.')
      await expect(embeds.nth(0)).toContainText('Forged by fire giants.')
      await expect(embeds.nth(0)).not.toContainText('Rare')
      await expect(embeds.nth(1).locator('.note-embed-title')).toHaveText('Flame Tongue › Lore')
      await expect(embeds.nth(1)).not.toContainText('wreathed')
      await expect(embeds.nth(2)).toContainText('Not found: Vorpal Blade')

      // Resting on a link shows its Note's properties and first paragraph.
      await editor.getByRole('link', { name: 'Flame Tongue', exact: true }).first().hover()
      const preview = dm.locator('.note-preview')
      await expect(preview).toBeVisible()
      await expect(preview.locator('.note-properties')).toContainText('Rarity')
      await expect(preview.locator('.note-properties')).toContainText('weapon, fire')
      await expect(preview).toContainText('A sword wreathed in fire.')
      await editor.getByRole('heading', { level: 1 }).hover()
      await expect(preview).toHaveCount(0)

      // An edit outside the app shows once the DM comes back to it.
      writeFileSync(join(folder, 'Items', 'Flame Tongue.md'), FLAME_TONGUE.replace('wreathed in fire', 'of living flame'))
      await dm.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(embeds.nth(0)).toContainText('A sword of living flame.')

      // Clicking the frame shows the ![[…]] written there, to change it, with the frame still under it (#336).
      await embeds.nth(1).getByText('Forged by fire giants.').click()
      await expect(editor).toContainText('![[Flame Tongue#Lore]]')
      await expect(embeds).toHaveCount(3)
      await editor.blur()

      // Create makes the missing Note next to this one and opens it in the same window.
      await embeds.nth(2).getByRole('button', { name: 'Create' }).click()
      const blade = noteWindow(dm, 'Vorpal Blade')
      await expect(blade).toBeVisible()
      await expect(loot).toHaveCount(0)
      expect(existsSync(join(folder, 'Vorpal Blade.md'))).toBe(true)
      await blade.getByRole('button', { name: 'Back' }).click()

      // The name on top opens the embedded Note, where its properties show as a table.
      await embeds.nth(0).getByRole('link', { name: 'Flame Tongue', exact: true }).click()
      const item = noteWindow(dm, 'Flame Tongue')
      await expect(item.locator('.note-properties')).toContainText('Rarity')
      await expect(item.locator('.note-properties')).toContainText('Rare')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
