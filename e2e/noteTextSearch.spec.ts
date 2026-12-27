import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { panelButton, vaultWindow } from './dmPanels'
import { withApp } from './electronApp'

/** Waits until all of `line` shows between the edges of the window's text. */
async function inView(line: Locator, host: Locator) {
  await expect(line).toBeInViewport({ ratio: 1 })
  const [l, body] = [(await line.boundingBox())!, (await host.locator('.item-window-body').boundingBox())!]
  expect(l.height).toBeGreaterThan(10)
  expect(l.y).toBeGreaterThanOrEqual(body.y)
  expect(l.y + l.height).toBeLessThanOrEqual(body.y + body.height)
}

test('Tab switches the Notes search to All text; Enter and Shift+Enter open the Note in an Item window at the matching line (#328, #394)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-text-search-e2e-'))
  const filler = Array.from({ length: 150 }, (_, i) => `Filler line ${i + 1}.`)
  writeFileSync(join(folder, 'Session 1.md'), ['# Session 1', ...filler, 'The owlbear sleeps in the cellar.', ...filler, 'A gnoll howls.', ...filler].join('\n'))
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n\nSells ale.\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const session = dm.getByRole('dialog', { name: 'Item window Session 1' })
      const reader = session.getByRole('textbox', { name: 'Note text' })
      const keepOpen = session.getByRole('button', { name: 'Keep open' })
      await expect(panelButton(dm, 'Vault')).toBeVisible()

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
      await search.press('Enter')
      const owlbear = reader.getByText('The owlbear sleeps in the cellar.')
      await inView(owlbear, session)
      await expect(keepOpen).toHaveAttribute('aria-pressed', 'false')
      await expect(vaultWindow(dm)).toHaveCount(0)

      // Shift+Enter on another line: the same window goes to that line, and is kept open.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('gnoll')
      await expect(dm.getByRole('option', { selected: true })).toContainText('A gnoll howls.')
      await search.press('Shift+Enter')
      await inView(reader.getByText('A gnoll howls.'), session)
      await expect(owlbear).not.toBeInViewport()
      await expect(keepOpen).toHaveAttribute('aria-pressed', 'true')
      await expect(vaultWindow(dm)).toHaveCount(0)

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
