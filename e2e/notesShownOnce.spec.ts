import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { mapFollowed, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('Show to players closes the Item window, kept open or not (#329)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-shown-once-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  const png = [...solidPng(600, 400, [60, 90, 60])]
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.evaluate(
        async (png) => {
          await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Cave.md', x: 60, y: 100 })
          await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Bob.md', x: 60, y: 300 })
        },
        png,
      )
      await mapFollowed(dm)
      const windows = dm.getByRole('dialog', { name: /^Item window / })

      await dm.getByRole('button', { name: 'Note Pin Bob' }).click({ modifiers: ['Control'] })
      await expect(windows).toHaveCount(1)

      // Show to players in the window's header closes the window; the Handout outline stays.
      await dm.getByRole('dialog', { name: 'Item window Bob' }).getByRole('button', { name: 'Show to players' }).click()
      await expect(windows).toHaveCount(0)
      await expect(dm.getByRole('group', { name: 'Handout Bob' })).toBeVisible()

      // The pin's eye does the same while the window is open.
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await expect(windows).toHaveCount(1)
      await dm.getByRole('button', { name: 'Note Pin Cave' }).hover()
      await dm.getByRole('button', { name: 'Show Cave to players' }).click()
      await expect(windows).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
