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

      // Picking a Note folded the tree away; its toggle brings it back.
      await drawer.getByRole('button', { name: 'Notes tree' }).click()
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

test('the Notes drawer pops out over the Map, moves, docks again when dropped on the right edge, and keeps its place (#299)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  writeFileSync(join(folder, 'Session 1.md'), '# Session 1\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const notesButton = dm.getByRole('button', { name: 'Notes', exact: true })
      await notesButton.click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      const treeToggle = drawer.getByRole('button', { name: 'Notes tree' })
      // Docked: the Notes take the right panel's place.
      await expect(drawer).toHaveClass(/docked/)
      await expect(treeToggle).toHaveAttribute('aria-pressed', 'true')

      // Picking a Note folds the tree away; clicking into the Note does not bring it back, its toggle does.
      await tree.getByRole('button', { name: 'Session 1' }).click()
      await expect(tree).toHaveCount(0)
      await drawer.getByRole('textbox', { name: 'Note text' }).click()
      await expect(tree).toHaveCount(0)
      await treeToggle.click()
      await expect(tree).toBeVisible()

      await drawer.getByRole('button', { name: 'Pop out' }).click()
      await expect(drawer).toHaveClass(/floating/)
      const before = (await drawer.boundingBox())!

      // Drag it by its toolbar.
      const crumb = drawer.locator('.notes-crumb')
      const grip = async () => {
        const b = (await crumb.boundingBox())!
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
      }
      let at = await grip()
      await dm.mouse.move(at.x, at.y)
      await dm.mouse.down()
      await dm.mouse.move(at.x - 200, at.y + 60, { steps: 5 })
      await dm.mouse.up()
      const moved = (await drawer.boundingBox())!
      expect(Math.round(moved.x)).toBe(Math.round(before.x - 200))
      expect(Math.round(moved.y)).toBe(Math.round(before.y + 60))

      // Closing and opening the drawer keeps it floating where it was.
      await drawer.getByRole('button', { name: 'Close Notes' }).click()
      await expect(drawer).toHaveCount(0)
      await notesButton.click()
      await expect(drawer).toHaveClass(/floating/)
      expect(await drawer.boundingBox()).toEqual(moved)

      // Dropping it on the right edge docks it; a drop zone shows while it is over the edge.
      const width = await dm.evaluate(() => window.innerWidth)
      at = await grip()
      await dm.mouse.move(at.x, at.y)
      await dm.mouse.down()
      await dm.mouse.move(width - 4, at.y, { steps: 5 })
      await expect(dm.getByText('Drop to dock')).toBeVisible()
      await dm.mouse.up()
      await expect(drawer).toHaveClass(/docked/)
      await expect(dm.getByText('Drop to dock')).toHaveCount(0)

      await drawer.getByRole('button', { name: 'Close Notes' }).click()
      await notesButton.click()
      await expect(drawer).toHaveClass(/docked/)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
