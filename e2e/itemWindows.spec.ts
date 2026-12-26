import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { closeNotes, notesDrawer, openNotes } from './dmPanels'
import { mapFollowed, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('a click on a Note Pin opens its Note in an Item window on the Map: several at once, edited and saved, links followed with Back; the split button opens the drawer (#318)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-item-windows-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n\nBob waits at [[Inn]].\n')
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  writeFileSync(join(folder, 'Inn.md'), '# The Inn\n\nSee [[Long#Exits]].\n')
  writeFileSync(join(folder, 'Long.md'), `# Long\n\n${'Filler line.\n\n'.repeat(80)}## Exits\n\nNorth.\n`)
  const png = [...solidPng(600, 400, [60, 90, 60])]
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      // The Map is fitted beside the open Notes drawer, so its pins stay clear of the drawer when it opens again.
      await openNotes(dm)
      // Bob's pin is below the Item windows and its own window left of the drawer, also on a 1920x1080 screen.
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
      const windows = dm.getByRole('dialog', { name: /^Item window / })
      const heading = (name: string) => dm.getByRole('dialog', { name: `Item window ${name}` }).getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })

      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      await expect(windows).toHaveCount(2)
      await expect(heading('Cave')).toHaveText('The Cave')
      await expect(heading('Bob')).toHaveText('Bob')
      // One window per Note: clicking the pin again does not open a second.
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      await expect(windows).toHaveCount(2)

      const bob = dm.getByRole('dialog', { name: 'Item window Bob' })
      const editor = bob.getByRole('textbox', { name: 'Note text' })
      await editor.click()
      await editor.press('Control+End')
      await editor.pressSequentially('Owes 5 gp.')
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nOwes 5 gp.')
      await bob.getByRole('button', { name: 'Close' }).click()
      await expect(windows).toHaveCount(1)

      const cave = dm.getByRole('dialog', { name: 'Item window Cave' })
      await cave.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Inn' }).click()
      await expect(heading('Inn')).toHaveText('The Inn')
      await expect(windows).toHaveCount(1)
      await dm.getByRole('dialog', { name: 'Item window Inn' }).getByRole('button', { name: 'Back' }).click()
      await expect(heading('Cave')).toHaveText('The Cave')

      // Ctrl+click opens the link in a new window.
      await cave.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Inn' }).click({ modifiers: ['Control'] })
      await expect(windows).toHaveCount(2)
      await expect(heading('Inn')).toHaveText('The Inn')
      await expect(heading('Cave')).toHaveText('The Cave')

      // The pin's split button: Open in drawer.
      await dm.getByRole('button', { name: 'Note Pin Bob' }).hover()
      await dm.getByRole('button', { name: 'Open Bob in the Notes drawer' }).click()
      const drawer = notesDrawer(dm)
      await expect(drawer.getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })).toHaveText('Bob')
      await expect(windows).toHaveCount(2)

      // Bob open in the drawer and a window: a save over the other copy's saved edits asks first, so neither is lost.
      const drawerEditor = drawer.getByRole('textbox', { name: 'Note text' })
      await drawerEditor.click()
      await drawerEditor.press('Control+End')
      await drawerEditor.pressSequentially(' Drawer.')
      await dm.getByRole('button', { name: 'Note Pin Bob' }).click()
      const bobEditor = dm.getByRole('dialog', { name: 'Item window Bob' }).getByRole('textbox', { name: 'Note text' })
      // On its text: a click below the last line would start a new line (#334).
      await bobEditor.locator('.cm-line').last().click()
      await bobEditor.press('Control+End')
      await bobEditor.pressSequentially(' Window.')
      await bobEditor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nOwes 5 gp. Window.')
      await drawerEditor.press('Control+s')
      const conflict = dm.getByRole('alertdialog')
      await expect(conflict).toContainText('changed')
      await conflict.getByRole('button', { name: 'Cancel' }).click()
      expect(readFileSync(join(folder, 'Bob.md'), 'utf8')).toBe('# Bob\nOwes 5 gp. Window.')
      await expect(drawerEditor).toContainText('Drawer.')

      // Ctrl+click a link with a heading: the new window opens at that heading.
      const inn = dm.getByRole('dialog', { name: 'Item window Inn' })
      await expect(inn.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Long › Exits' })).toBeVisible()
      await inn.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Long › Exits' }).click({ modifiers: ['Control'] })
      const long = dm.getByRole('dialog', { name: 'Item window Long' })
      await expect(long.getByText('North.')).toBeInViewport()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
