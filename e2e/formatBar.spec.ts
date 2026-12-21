import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

test('the formatting bar, / menu and shortcuts write Markdown, and ticks keep their style (#309)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-format-bar-e2e-'))
  writeFileSync(join(folder, 'Plans.md'), 'Plans\n- [x] Buy rope\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Plans' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      const bar = drawer.getByRole('toolbar', { name: 'Formatting' })
      await expect(bar).toBeVisible()

      // The bar never covers the Note's first line.
      const barBox = (await bar.boundingBox())!
      const firstLine = (await editor.locator('.cm-line').first().boundingBox())!
      expect(firstLine.y).toBeGreaterThanOrEqual(barBox.y + barBox.height)

      // The v1.2 tick: a text-sized rounded box, the done task struck through.
      const tick = editor.getByRole('button', { name: 'Buy rope' })
      await expect(tick).toHaveAttribute('aria-pressed', 'true')
      const look = await tick.evaluate((b) => {
        const s = getComputedStyle(b)
        const line = getComputedStyle(b.closest('.cm-line')!.querySelector('.cm-lp-done')!)
        return { w: b.getBoundingClientRect().width, font: parseFloat(getComputedStyle(b.closest('.cm-line')!).fontSize), radius: s.borderRadius, strike: line.textDecorationLine }
      })
      expect(Math.abs(look.w - look.font)).toBeLessThan(2)
      expect(look.radius).toBe('4px')
      expect(look.strike).toBe('line-through')

      // Heading 2 from the bar's Heading menu, on the first line.
      await editor.click()
      await editor.press('Control+Home')
      await bar.getByRole('button', { name: 'Heading' }).click()
      await dm.getByRole('menuitem', { name: /Heading 2/ }).click()
      await expect(editor.getByRole('heading', { level: 2 })).toHaveText(/Plans$/)

      // A table from the / menu, on the empty last line.
      const menu = dm.locator('.cm-tooltip-autocomplete')
      await editor.press('Control+End')
      await editor.pressSequentially('/')
      await expect(menu).toBeVisible()
      await editor.pressSequentially('table', { delay: 40 })
      await expect(menu.getByRole('option', { selected: true })).toContainText('Table')
      await editor.press('Enter')
      await expect(menu).toHaveCount(0)
      await dm.keyboard.type('Loot')

      // Bold from the bar keeps the editor focused and the word selected, so Ctrl+I adds italic to it; then a Task.
      await editor.press('Control+Home')
      await editor.press('End')
      await editor.press('Enter')
      await editor.pressSequentially('Goblins')
      await editor.press('Shift+Home')
      await bar.getByRole('button', { name: 'Bold' }).click()
      await editor.press('Control+i')
      await editor.press('End')
      await editor.press('Enter')
      await editor.pressSequentially('Scout the cave')
      await bar.getByRole('button', { name: 'Task' }).click()

      await editor.press('Control+s')
      await expect
        .poll(() => readFileSync(join(folder, 'Plans.md'), 'utf8'))
        .toBe('## Plans\n***Goblins***\n- [ ] Scout the cave\n- [x] Buy rope\n\n| Loot | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
