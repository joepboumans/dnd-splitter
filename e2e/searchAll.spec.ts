import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { panelButton } from './dmPanels'
import { withApp } from './electronApp'

const shots = process.env.SEARCH_SCREENSHOTS
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')

test('Search all (#332): a hint until something is typed, readable rows of name, where and kind, 50 at most, built-in Spells and Images', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-search-all-e2e-'))
  mkdirSync(join(folder, 'Camp'))
  writeFileSync(join(folder, 'Camp', 'Campfire.png'), PNG)
  writeFileSync(join(folder, 'Session 1.md'), '# Session 1\n\nThe wizard casts Fireball at the bridge.\n')
  for (let i = 1; i <= 60; i++) writeFileSync(join(folder, `Zorblax ${i}.md`), '')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await expect(panelButton(dm, 'Vault')).toBeVisible()
      await dm.keyboard.press('Control+Space')
      const box = dm.getByRole('dialog', { name: 'Search all', exact: true })
      const search = box.getByRole('combobox', { name: 'Search Notes and the Library' })
      const options = box.getByRole('option')

      // Empty: only the hint.
      await expect(box.getByText('Type to search Notes, Story Boards, Stat Blocks, Spells, Lair Actions and Conditions')).toBeVisible()
      await expect(options).toHaveCount(0)
      if (shots) await box.screenshot({ path: `${shots}/search-empty.png` })

      // Top to bottom: the title, the instructions, the search box with the switch inside its right end.
      const title = await box.getByRole('heading', { name: 'Search all' }).boundingBox()
      const hint = await box.getByText('Enter opens the Reading window · Shift+Enter keeps it open · Ctrl+Enter places · Tab switches Headings / All text').boundingBox()
      const field = await box.locator('.note-search-box').boundingBox()
      const input = await search.boundingBox()
      const toggle = await box.getByRole('group', { name: 'Search in' }).boundingBox()
      expect(title!.y + title!.height).toBeLessThanOrEqual(hint!.y)
      expect(hint!.y + hint!.height).toBeLessThanOrEqual(field!.y)
      expect(toggle!.x).toBeGreaterThan(input!.x + input!.width - 1)
      expect(toggle!.x + toggle!.width).toBeLessThanOrEqual(field!.x + field!.width)
      expect(toggle!.y).toBeGreaterThanOrEqual(field!.y)
      expect(toggle!.y + toggle!.height).toBeLessThanOrEqual(field!.y + field!.height)

      // At most 50 rows, full height and not overlapping, then how many more.
      await search.pressSequentially('zorblax')
      await expect(options).toHaveCount(50)
      await expect(box.getByText('and 10 more, keep typing')).toBeVisible()
      const rows = await options.evaluateAll((lis) =>
        lis.slice(0, 8).map((li) => ({ ...li.getBoundingClientRect().toJSON(), line: parseFloat(getComputedStyle(li).lineHeight) })),
      )
      for (const [i, r] of rows.entries()) {
        expect(r.height).toBeGreaterThanOrEqual(r.line)
        if (i > 0) expect(r.top).toBeGreaterThanOrEqual(rows[i - 1].bottom)
      }

      // Each row: the name first, its folder or matching line, the kind on the right.
      await search.fill('campfire')
      const image = options.first()
      await expect(image.locator('span')).toHaveText(['Campfire.png', 'Camp', 'Image'])

      // Fireball, with All text, finds the built-in Spell as well as the line, and opens it in an Item window.
      await search.press('Tab')
      await search.fill('Fireball')
      const spell = options.filter({ hasText: 'Spell' }).first()
      await expect(spell.locator('span')).toHaveText(['Fireball', 'Sphere · 20 ft radius · fire', 'Spell'])
      await expect(options.filter({ hasText: 'The wizard casts Fireball' })).toHaveCount(1)
      if (shots) await box.screenshot({ path: `${shots}/search-query.png` })
      await spell.click()
      await expect(dm.getByRole('dialog', { name: 'Item window Fireball' }).getByLabel('Fireball Spell')).toBeVisible()

      // An Image opens like a Note.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('campfire')
      // Search all lists the Notes folder afresh each time it opens: Enter before that list arrives has nothing to open.
      await expect(options.first()).toContainText('Campfire.png')
      await search.press('Enter')
      await expect(dm.locator('.item-window img')).toBeVisible()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
