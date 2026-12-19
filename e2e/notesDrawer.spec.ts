import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the DM opens a Note as one live page, follows a wikilink, types a heading, ticks a task and saves only what changed (#298)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  writeFileSync(join(folder, 'Session 1.md'), '# Session 1\n\nThe party meets [[Bob the Barkeep|Bob]] at the inn.\n')
  writeFileSync(join(folder, 'NPCs', 'Bob the Barkeep.md'), '# Bob\n\nSells  ale.\n\n- [ ] Pay Bob\n- [x] Meet Bob\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await expect(tree.getByRole('button')).toHaveText(['NPCs', 'Bob the Barkeep', 'Session 1'])

      await tree.getByRole('button', { name: 'Session 1' }).click()
      // One page: rendered and editable at once, with no Edit button.
      const reader = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Session 1')
      await expect(drawer.getByRole('button', { name: 'Edit' })).toHaveCount(0)

      await reader.getByRole('link', { name: 'Bob' }).click()
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Bob')
      await drawer.getByRole('button', { name: 'Back' }).click()
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Session 1')
      await drawer.getByRole('button', { name: 'Forward' }).click()
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Bob')

      const editor = reader
      await expect(editor.getByRole('button', { name: 'Done, untick' })).toHaveAttribute('aria-pressed', 'true')
      await editor.getByRole('button', { name: 'Not done, tick' }).click()
      await expect(editor.getByRole('button', { name: 'Done, untick' })).toHaveCount(2)
      await editor.click()
      await editor.press('Control+End')
      // `## ` makes a heading at once, on the line being typed.
      await editor.pressSequentially('## Debts')
      await expect(editor.getByRole('heading', { level: 2 })).toContainText('Debts')
      await editor.press('Enter')
      await editor.pressSequentially('Owes Lila 5 gp.')
      // L types into the Note rather than opening the Library.
      await expect(dm.getByRole('complementary', { name: 'Library' })).toHaveCount(0)
      await editor.press('Control+s')
      // The file stays plain Markdown, changed only where the DM edited: the double space and the list stay as written.
      await expect.poll(() => readFileSync(join(folder, 'NPCs', 'Bob the Barkeep.md'), 'utf8')).toBe('# Bob\n\nSells  ale.\n\n- [x] Pay Bob\n- [x] Meet Bob\n## Debts\nOwes Lila 5 gp.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('a Note pinned to a Map opens in the Notes drawer when the DM switches to that Map (#295)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  writeFileSync(join(folder, 'Inn.md'), '# The Inn\n')
  const tavern = [...solidPng(300, 300, [60, 90, 60])]
  const cave = [...solidPng(200, 200, [90, 60, 60])]
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate(
        async ({ path, tavern, cave }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(tavern), name: 'Tavern' })
          await api.dispatch({ type: 'addMap', bytes: new Uint8Array(cave), name: 'Cave' })
        },
        { path: folder, tavern, cave },
      )
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Cave' }).click()
      const pin = drawer.getByRole('button', { name: 'Pin to Cave' })
      await expect(pin).toHaveAttribute('aria-pressed', 'false')
      await pin.click()
      await expect(pin).toHaveAttribute('aria-pressed', 'true')

      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Inn' }).click()
      await drawer.getByRole('button', { name: 'Close Notes' }).click()
      const tabs = dm.getByRole('tablist', { name: 'Maps' })
      await tabs.getByRole('tab', { name: 'Tavern', exact: true }).click()
      await expect(drawer).toHaveCount(0)
      await tabs.getByRole('tab', { name: 'Cave', exact: true }).click()
      await expect(drawer.getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })).toHaveText('The Cave')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
