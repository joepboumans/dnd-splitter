import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { closeLibrary, libraryDrawer, openLibrary, openNotes, panelButton } from './dmPanels'
import { withApp } from './electronApp'

const shots = process.env.LIBRARY_WINDOW_SCREENSHOTS

test('Library items open in an Item window (#337): Enter in Search all or a reference click shows the card, Edit and Save change the Library; Shift+Enter keeps it open; the joined Headings | All text switch', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-library-windows-e2e-'))
  writeFileSync(join(folder, 'Plans.md'), '# Plans\n\nBeware [[@Goblin]].\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.evaluate(() => window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Searing Fan', shape: 'cone', size: 15 } }))
      // The Library is read again when its drawer closes.
      await openLibrary(dm)
      await closeLibrary(dm)
      await expect(panelButton(dm, 'Notes')).toBeVisible()
      const search = dm.getByRole('combobox', { name: 'Search Notes and the Library' })
      const box = dm.getByRole('dialog', { name: 'Search all', exact: true })

      // The hint, and the switch: one pill whose halves touch, the active half filled with the accent.
      await dm.keyboard.press('Control+Space')
      await expect(box.getByText('Enter opens the Reading window · Shift+Enter keeps it open · Ctrl+Enter places · Tab switches Headings / All text', { exact: true })).toBeVisible()
      const headings = box.getByRole('button', { name: 'Headings', exact: true })
      const allText = box.getByRole('button', { name: 'All text', exact: true })
      await expect(headings).toHaveAttribute('aria-pressed', 'true')
      const [left, right] = [(await headings.boundingBox())!, (await allText.boundingBox())!]
      expect(Math.abs(left.x + left.width - right.x)).toBeLessThanOrEqual(1)
      expect(left.y).toBe(right.y)
      expect(left.height).toBe(right.height)
      const look = await box.getByRole('group', { name: 'Search in' }).evaluate((g) => {
        const accent = document.createElement('span')
        accent.style.color = getComputedStyle(document.documentElement).getPropertyValue('--accent')
        document.body.append(accent)
        const want = getComputedStyle(accent).color
        accent.remove()
        const [on, off] = [...g.querySelectorAll('button')].map((b) => getComputedStyle(b).backgroundColor)
        return { want, on, off, radius: getComputedStyle(g).borderRadius }
      })
      expect(look.on).toBe(look.want)
      expect(look.off).not.toBe(look.want)
      expect(parseFloat(look.radius)).toBeGreaterThan(6)
      if (shots) await box.screenshot({ path: `${shots}/search-switch.png` })

      // Enter on a Spell opens it in an Item window in the middle of the Map, its card showing.
      await search.pressSequentially('searing')
      await expect(dm.getByRole('option', { selected: true })).toContainText('Spell')
      await search.press('Enter')
      const spellWin = dm.getByRole('dialog', { name: 'Item window Searing Fan' })
      await expect(spellWin.getByLabel('Searing Fan Spell')).toContainText('Cone')
      const host = (await dm.locator('.map-gap').boundingBox())!
      const win = (await spellWin.boundingBox())!
      expect(Math.abs(win.x + win.width / 2 - (host.x + host.width / 2))).toBeLessThan(40)
      await expect(libraryDrawer(dm)).toHaveCount(0)

      // Edit swaps in the Library's Spell editor; Esc goes back to the card, asking first when something changed.
      await spellWin.getByRole('button', { name: 'Edit Searing Fan' }).click()
      const form = spellWin.getByRole('form', { name: 'Edit Searing Fan' })
      await form.getByLabel('Duration').fill('1 minute')
      await spellWin.getByRole('button', { name: 'Close' }).click()
      const question = dm.getByRole('alertdialog')
      await expect(question).toContainText('not saved')
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(form).toBeVisible()
      await form.getByLabel('Source').fill('Homebrew')
      await form.getByRole('button', { name: 'Save' }).click()
      await expect(spellWin.getByLabel('Searing Fan Spell')).toContainText('1 minute')
      await expect(spellWin.getByLabel('Searing Fan Spell')).toContainText('Homebrew')

      // Shift+Enter keeps its window open; the Library drawer shows the saved change.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('searing')
      await search.press('Shift+Enter')
      await expect(spellWin.getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')
      await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(1)
      const library = await openLibrary(dm)
      await library.getByRole('tab', { name: 'Spells' }).click()
      await library.getByRole('list', { name: 'Spells' }).getByText('Searing Fan').click()
      await expect(library.getByLabel('Searing Fan Spell')).toContainText('1 minute')
      await closeLibrary(dm)
      await spellWin.getByRole('button', { name: 'Close' }).click()

      // A Library reference in a Note opens its item in an Item window; one window per item.
      const drawer = await openNotes(dm)
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Plans' }).click()
      const link = drawer.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Goblin', exact: true })
      await link.click()
      const goblin = dm.getByRole('dialog', { name: 'Item window Goblin' })
      await expect(goblin.getByRole('article', { name: 'Goblin Stat Block' })).toContainText('Armor Class')
      await link.click()
      await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(1)
      await expect(libraryDrawer(dm)).toHaveCount(0)
      if (shots) await goblin.screenshot({ path: `${shots}/stat-block-window.png` })

      // Another window opened in the middle of the Map comes down and to the right of the Goblin's, not on top of it.
      await dm.keyboard.press('Control+Space')
      await search.pressSequentially('searing')
      await expect(dm.getByRole('option', { selected: true })).toContainText('Searing Fan')
      await search.press('Enter')
      await expect(spellWin.getByLabel('Searing Fan Spell')).toBeVisible()
      const [g, f] = [(await goblin.boundingBox())!, (await spellWin.boundingBox())!]
      expect(Math.round(f.x - g.x)).toBe(30)
      expect(Math.round(f.y - g.y)).toBe(30)
      await spellWin.getByRole('button', { name: 'Close' }).click()

      // A Stat Block edits in the Library's Stat Block editor; Cancel goes back to the card.
      await goblin.getByRole('button', { name: 'Edit Goblin' }).click()
      await expect(goblin.getByRole('form', { name: 'Edit Goblin' })).toBeVisible()
      if (shots) await goblin.screenshot({ path: `${shots}/stat-block-window-edit.png` })
      await goblin.getByRole('button', { name: 'Cancel' }).click()
      await expect(goblin.getByRole('article', { name: 'Goblin Stat Block' })).toBeVisible()

      // An edit made only with a button (Add a Feature) is unsaved too: Close asks.
      await goblin.getByRole('button', { name: 'Edit Goblin' }).click()
      await goblin.getByRole('form', { name: 'Edit Goblin' }).getByRole('button', { name: 'Add', exact: true }).first().click()
      await expect(goblin.locator('.item-window-title')).toContainText('•')
      await goblin.getByRole('button', { name: 'Close' }).click()
      await expect(question).toContainText('Stat Block has edits you have not saved')
      await question.getByRole('button', { name: 'Cancel' }).click()
      await goblin.getByRole('button', { name: 'Close' }).click()
      await expect(question).toContainText('not saved')
      await question.getByRole('button', { name: 'Leave without saving' }).click()
      await expect(goblin).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
