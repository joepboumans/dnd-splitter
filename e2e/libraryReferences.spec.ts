import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('Library references: [[@ picks from the Library, hover shows the card, click opens it, ![[@…]] embeds it; a Handout shows a Stat Block by name until Show HP and AC (#327)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-library-refs-e2e-'))
  writeFileSync(join(folder, 'Plans.md'), '# Plans\n\nBeware [[@Owlbear]].\n\n![[Camp]]\n')
  writeFileSync(join(folder, 'Camp.md'), 'The guard is [[@Prone]].\n')
  writeFileSync(join(folder, 'Ambush.md'), '# Ambush\n\nGoblins wait in the reeds.\n\n![[@Goblin]]\n\n![[@Prone]]\n\n![[@Owlbear]]\n')
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Plans' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('Plans')
      await editor.click()
      await editor.press('Control+End')
      await editor.press('Enter')

      // [[@ lists the Library only, each row with its kind; Enter writes the reference.
      const picker = dm.locator('.cm-tooltip-autocomplete')
      const human = { delay: 40 }
      await editor.pressSequentially('[[@')
      await expect(picker).toBeVisible()
      await editor.pressSequentially('gob', human)
      const option = picker.getByRole('option', { selected: true })
      await expect(option).toContainText('Goblin')
      await expect(option).toContainText('Stat Block')
      await expect(option).toContainText('[[@Goblin]]')
      await editor.press('Enter')
      await editor.press('Enter')
      await editor.pressSequentially('Then rest.')
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Plans.md'), 'utf8')).toContain('[[@Goblin]]')

      // One not in the Library says so on hover; one inside an Embed shows its card.
      await editor.locator('.cm-lp-missing', { hasText: 'Owlbear' }).hover()
      await expect(dm.locator('.note-preview')).toContainText('Not in Library: @Owlbear')
      await editor.locator('.cm-lp-embed a[data-library]', { hasText: 'Prone' }).hover()
      await expect(dm.locator('.note-embed-library-preview')).toContainText('Prone')

      // Resting on it shows its card; clicking it opens it in a Note window (#337).
      const link = editor.getByRole('link', { name: 'Goblin', exact: true })
      await link.hover()
      const preview = dm.locator('.note-library-preview')
      await expect(preview).toContainText('Armor Class')
      await expect(preview).toContainText('2d6')
      await link.click()
      await expect(dm.getByRole('dialog', { name: 'Note window Goblin' }).getByRole('article', { name: 'Goblin Stat Block' })).toBeVisible()

      // A reference inside an Embed opens its item too, a Condition; Open in drawer selects it on the Library's tab and closes the window.
      await editor.locator('.cm-lp-embed a[data-library]', { hasText: 'Prone' }).click()
      const prone = dm.getByRole('dialog', { name: 'Note window Prone' })
      await expect(prone.getByLabel('Prone Condition')).toContainText('A 5e condition.')
      await prone.getByRole('button', { name: 'Open in drawer' }).click()
      await expect(dm.getByRole('complementary', { name: 'Library' }).locator('tr[aria-current="true"]')).toContainText('Prone')
      await expect(prone).toHaveCount(0)
      await dm.getByRole('dialog', { name: 'Note window Goblin' }).getByRole('button', { name: 'Close' }).click()

      // An Embed shows the whole card, read-only; one no longer in the Library says so.
      const png = [...solidPng(700, 700, [60, 90, 60])]
      await dm.evaluate(
        async ({ bytes }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Marsh' })
          await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
          await api.dispatch({ type: 'addNotePin', path: 'Ambush.md', x: 350, y: 350 })
        },
        { bytes: png },
      )
      await dm.getByRole('button', { name: 'Note Pin Ambush' }).click()
      const win = dm.getByRole('dialog', { name: 'Note window Ambush' })
      const embeds = win.locator('.note-embed')
      await expect(embeds.nth(0)).toContainText('Armor Class')
      await expect(embeds.nth(1)).toContainText('Prone')
      await expect(embeds.nth(2)).toContainText('Not in Library: @Owlbear')

      // As a Handout: the Stat Block by name only, its AC and HP only after Show HP and AC and Send.
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      await expect(dm.getByRole('button', { name: 'Show HP and AC' })).toHaveCount(0)
      await win.getByRole('button', { name: 'Show to players' }).click()
      await expect(win).toHaveCount(0)
      await dm.getByRole('button', { name: /^Send/ }).click()
      const card = player.locator('#handouts .handout-card')
      await expect(card).toContainText('Goblins wait in the reeds.')
      await expect(card).toContainText('Goblin')
      await expect(card).toContainText('Prone')
      await expect(card).not.toContainText('Armor Class')
      await expect(card).not.toContainText('Owlbear')

      // On the shown card's outline, next to Hide.
      const stats = dm.getByRole('group', { name: 'Resize or hide Ambush' }).getByRole('button', { name: 'Show HP and AC' })
      await expect(stats).toHaveAttribute('aria-pressed', 'false')
      await stats.click()
      await expect(stats).toHaveAttribute('aria-pressed', 'true')
      await expect(unsent(dm)).toHaveText(/1 Unsent Change/)
      await expect(card).not.toContainText('Armor Class')
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(card).toContainText('Armor Class 15')
      await expect(card).toContainText('Hit Points 7')
      await expect(card).not.toContainText('2d6')
      await expect(card).not.toContainText('Scimitar')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
