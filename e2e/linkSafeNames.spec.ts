import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { withApp } from './electronApp'
import { drawingIn, phosphor } from './icons'
import { solidPng } from './pngFixture'

/** The width of the image icon in a tree row, checked to be that icon: 0 when it is squeezed out. */
async function imageIconWidth(row: Locator) {
  expect(await drawingIn(row)).toBe(await phosphor('image'))
  return row.locator('svg').evaluate((svg) => svg.getBoundingClientRect().width)
}

test('names that break links are fixed on Add file… and by Rename to fix links, and every image shows the image icon in the tree (#333)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  mkdirSync(join(folder, 'Places'))
  writeFileSync(join(folder, 'Places', 'Cave.md'), '# Cave\n\nPick here.')
  writeFileSync(join(folder, 'Places', 'Campfire.jpg'), solidPng(4, 4, [200, 120, 30]))
  writeFileSync(join(folder, 'Places', 'Church of Abbathor - Night [21x29].png'), solidPng(4, 4, [30, 30, 200]))
  writeFileSync(join(folder, 'Journal.md'), 'See [[Church of Abbathor - Night [21x29].png]].')
  writeFileSync(join(computer, 'Map [21x29].png'), solidPng(4, 4, [30, 200, 30]))
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })

      // A long name squeezes nothing: the image icon keeps its size.
      expect(await imageIconWidth(tree.getByRole('button', { name: 'Campfire.jpg' }))).toBe(14)
      expect(await imageIconWidth(tree.getByRole('button', { name: 'Church of Abbathor - Night [21x29].png' }))).toBe(14)

      // Image ▾ › Add file…: saved under a link-safe name, linked by it, and shown as an image.
      await app.evaluate(({ dialog }, filePaths) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog
      }, [join(computer, 'Map [21x29].png')])
      await tree.getByRole('button', { name: 'Cave' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor).toContainText('Pick here.')
      await editor.press('Control+End')
      await drawer.getByRole('button', { name: 'Image', exact: true }).click()
      await drawer.getByRole('menuitem', { name: 'Add file…' }).click()
      await expect(tree.getByRole('button', { name: 'Map (21x29).png' })).toBeVisible()
      expect(existsSync(join(folder, 'Places', 'Map [21x29].png'))).toBe(false)
      await editor.press('Control+Home')
      await expect(editor.locator('img.cm-lp-image')).toHaveCount(1)
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Places', 'Cave.md'), 'utf8')).toBe('# Cave\n\nPick here. ![[Map (21x29).png]]')
      expect(await imageIconWidth(tree.getByRole('button', { name: 'Map (21x29).png' }))).toBe(14)

      // Right-click › Rename to fix links: offered only for a name that breaks links; renames it and its links follow.
      await tree.getByRole('button', { name: 'Campfire.jpg' }).click({ button: 'right' })
      await expect(dm.getByRole('menuitem', { name: 'Rename to fix links' })).toHaveCount(0)
      await dm.keyboard.press('Escape')
      await tree.getByRole('button', { name: 'Church of Abbathor - Night [21x29].png' }).click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'Rename to fix links' }).click()
      await expect(tree.getByRole('button', { name: 'Church of Abbathor - Night (21x29).png' })).toBeVisible()
      expect(existsSync(join(folder, 'Places', 'Church of Abbathor - Night (21x29).png'))).toBe(true)
      expect(readFileSync(join(folder, 'Journal.md'), 'utf8')).toBe('See [[Church of Abbathor - Night (21x29).png]].')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(computer, { recursive: true, force: true })
  }
})
