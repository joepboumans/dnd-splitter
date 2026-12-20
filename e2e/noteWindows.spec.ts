import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('a click on a Note Pin opens its Note in a Note window on the Map: several at once, edited and saved, links followed with Back; the split button opens the drawer (#318)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-windows-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n\nBob waits at [[Inn]].\n')
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  writeFileSync(join(folder, 'Inn.md'), '# The Inn\n')
  const png = [...solidPng(600, 400, [60, 90, 60])]
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate(
        async ({ path, png }) => {
          await window.dndSplitter.dispatch({ type: 'setNotesFolder', path })
          await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Cave.md', x: 150, y: 100 })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Bob.md', x: 450, y: 300 })
        },
        { path: folder, png },
      )
      const windows = dm.getByRole('dialog', { name: /^Note window / })
      const heading = (name: string) => dm.getByRole('dialog', { name: `Note window ${name}` }).getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })

      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      await expect(windows).toHaveCount(2)
      await expect(heading('Cave')).toHaveText('The Cave')
      await expect(heading('Bob')).toHaveText('Bob')
      // One window per Note: clicking the pin again does not open a second.
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      await expect(windows).toHaveCount(2)

      const bob = dm.getByRole('dialog', { name: 'Note window Bob' })
      const editor = bob.getByRole('textbox', { name: 'Note text' })
      await editor.click()
      await editor.press('Control+End')
      await editor.pressSequentially('Owes 5 gp.')
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nOwes 5 gp.')
      await bob.getByRole('button', { name: 'Close' }).click()
      await expect(windows).toHaveCount(1)

      const cave = dm.getByRole('dialog', { name: 'Note window Cave' })
      await cave.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Inn' }).click()
      await expect(heading('Inn')).toHaveText('The Inn')
      await expect(windows).toHaveCount(1)
      await dm.getByRole('dialog', { name: 'Note window Inn' }).getByRole('button', { name: 'Back' }).click()
      await expect(heading('Cave')).toHaveText('The Cave')

      // Ctrl+click opens the link in a new window.
      await cave.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Inn' }).click({ modifiers: ['Control'] })
      await expect(windows).toHaveCount(2)
      await expect(heading('Inn')).toHaveText('The Inn')
      await expect(heading('Cave')).toHaveText('The Cave')

      // The pin's split button: Open in drawer.
      await dm.getByRole('button', { name: 'Note Pin Bob' }).hover()
      await dm.getByRole('button', { name: 'Open Bob in the Notes drawer' }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await expect(drawer.getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })).toHaveText('Bob')
      await expect(windows).toHaveCount(2)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
