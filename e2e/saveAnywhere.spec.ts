import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('Ctrl+S saves the Note last worked in from anywhere on the DM Screen: a Note window after a click on the Map, the drawer after a click in the tree (#325)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-save-anywhere-e2e-'))
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  writeFileSync(join(folder, 'Inn.md'), '# The Inn\n')
  mkdirSync(join(folder, 'NPCs'))
  const png = [...solidPng(600, 400, [60, 90, 60])]
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate(
        async ({ path, png }) => {
          await window.dndSplitter.dispatch({ type: 'setNotesFolder', path })
          await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Bob.md', x: 150, y: 100 })
        },
        { path: folder, png },
      )
      const read = (name: string) => () => readFileSync(join(folder, name), 'utf8')

      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      const bob = dm.getByRole('dialog', { name: 'Note window Bob' })
      const windowEditor = bob.getByRole('textbox', { name: 'Note text' })
      await windowEditor.click()
      await windowEditor.press('Control+End')
      await windowEditor.pressSequentially('Owes 5 gp.')
      // Away from the Note: a click on an empty spot of the Map.
      const map = (await dm.locator('.map-host canvas').boundingBox())!
      await dm.mouse.click(map.x + map.width - 40, map.y + map.height - 40)
      await expect(windowEditor).not.toBeFocused()
      await dm.keyboard.press('Control+s')
      await expect.poll(read('Bob.md')).toBe('# Bob\nOwes 5 gp.')
      await expect(bob.getByRole('button', { name: 'Save' })).toBeDisabled()

      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await tree.getByRole('button', { name: 'Inn' }).click()
      const drawerEditor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(drawerEditor.getByRole('heading', { level: 1 })).toHaveText('The Inn')
      await drawerEditor.click()
      await drawerEditor.press('Control+End')
      await drawerEditor.pressSequentially('Rooms 2 sp.')
      // Away from the Note: a click on a folder in the tree.
      await tree.getByRole('button', { name: 'NPCs' }).click()
      await expect(drawerEditor).not.toBeFocused()
      await dm.keyboard.press('Control+s')
      await expect.poll(read('Inn.md')).toBe('# The Inn\nRooms 2 sp.')
      // The Note window's Note was not the last one worked in, and has no edits: it stays as saved.
      expect(read('Bob.md')()).toBe('# Bob\nOwes 5 gp.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
