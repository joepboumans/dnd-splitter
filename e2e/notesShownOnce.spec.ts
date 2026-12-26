import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { closeNotes, notesDrawer, openNotes } from './dmPanels'
import { mapFollowed, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('Open in drawer and Show to players close the Note window; J opens and closes the Notes drawer, not while typing (#329)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-shown-once-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  const png = [...solidPng(600, 400, [60, 90, 60])]
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      // The Map is fitted beside the open Notes drawer, so its pins stay clear of the drawer when it opens again.
      await openNotes(dm)
      // Bob's pin is below the Note windows and its own window left of the drawer, also on a 1920x1080 screen.
      await dm.evaluate(
        async (png) => {
          await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Cave.md', x: 150, y: 100 })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Bob.md', x: 300, y: 360 })
        },
        png,
      )
      await mapFollowed(dm)
      await closeNotes(dm)
      const windows = dm.getByRole('dialog', { name: /^Note window / })
      const drawer = notesDrawer(dm)
      const drawerHeading = drawer.getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })

      // Open in drawer in the window's header.
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      await expect(windows).toHaveCount(2)
      await dm.getByRole('dialog', { name: 'Note window Cave' }).getByRole('button', { name: 'Open in drawer' }).click()
      await expect(drawerHeading).toHaveText('The Cave')
      await expect(windows).toHaveCount(1)
      await expect(dm.getByRole('dialog', { name: 'Note window Bob' })).toBeVisible()

      // J closes the drawer and opens it again.
      await dm.locator('body').press('j')
      await expect(drawer).toHaveCount(0)
      await dm.locator('body').press('j')
      await expect(drawerHeading).toHaveText('The Cave')

      // Not while typing in a Note editor: the j goes into the Note.
      const bobEditor = dm.getByRole('dialog', { name: 'Note window Bob' }).getByRole('textbox', { name: 'Note text' })
      await bobEditor.click()
      await bobEditor.press('Control+End')
      await bobEditor.press('j')
      await expect(drawer).toBeVisible()
      await expect(bobEditor).toContainText('Bobj')
      await bobEditor.press('Backspace')
      await bobEditor.press('Control+s')

      // Show to players in the window's header closes the window; the Handout outline stays.
      await dm.getByRole('dialog', { name: 'Note window Bob' }).getByRole('button', { name: 'Show to players' }).click()
      await expect(windows).toHaveCount(0)
      await expect(dm.getByRole('group', { name: 'Handout Bob' })).toBeVisible()

      // The pin's eye and its Open in drawer do the same while the window is open.
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await expect(windows).toHaveCount(1)
      await dm.getByRole('button', { name: 'Note Pin Cave' }).hover()
      await dm.getByRole('button', { name: 'Show Cave to players' }).click()
      await expect(windows).toHaveCount(0)
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      await expect(windows).toHaveCount(1)
      await dm.getByRole('button', { name: 'Note Pin Bob' }).hover()
      await dm.getByRole('button', { name: 'Open Bob in the Notes drawer' }).click()
      await expect(drawerHeading).toHaveText('Bob')
      await expect(windows).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
