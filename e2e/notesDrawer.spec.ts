import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the DM opens a Note as one live view, follows a wikilink, types a heading, ticks a task and saves only what changed (#298)', async () => {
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
      // One view: rendered and editable at once, with no Edit button.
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
      // A tick is named by its task; aria-pressed says whether it is done.
      await expect(editor.getByRole('button', { name: 'Meet Bob' })).toHaveAttribute('aria-pressed', 'true')
      await expect(editor.getByRole('button', { name: 'Pay Bob' })).toHaveAttribute('aria-pressed', 'false')
      await editor.getByRole('button', { name: 'Pay Bob' }).click()
      await expect(editor.getByRole('button', { name: 'Pay Bob' })).toHaveAttribute('aria-pressed', 'true')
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
      // Docked: the Notes take the right panel's place.
      await expect(drawer).toHaveClass(/docked/)

      // Picking a Note keeps the tree (#308); it folds to a thin bar and opens again from there.
      await tree.getByRole('button', { name: 'Session 1' }).click()
      await expect(tree).toBeVisible()
      await drawer.getByRole('button', { name: 'Fold the Notes tree' }).click()
      await expect(tree).toHaveCount(0)
      await drawer.getByRole('button', { name: 'Show the Notes tree' }).click()
      await expect(tree).toBeVisible()

      await drawer.getByRole('button', { name: 'Pop out' }).click()
      await expect(drawer).toHaveClass(/floating/)
      const before = (await drawer.boundingBox())!

      // Drag it by its header bar.
      const bar = drawer.locator('.notes-header strong')
      const grip = async () => {
        const b = (await bar.boundingBox())!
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

test('the DM drags the docked header out to pop the drawer out and back to the edge to dock it; mouse Back/Forward and Alt+arrows go through the Notes; the Send box never covers the drawer (#313)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  writeFileSync(join(folder, 'A.md'), '# Alpha\n\nSee [[B]].\n')
  writeFileSync(join(folder, 'B.md'), '# Bravo\n')
  const map = [...solidPng(300, 300, [60, 90, 60])]
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate(
        async ({ path, map }) => {
          await window.dndSplitter.dispatch({ type: 'setNotesFolder', path })
          await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(map), name: 'Tavern' })
        },
        { path: folder, map },
      )
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await expect(drawer).toHaveClass(/docked/)

      // Dragged a little, the docked drawer stays docked; pulled out over the Map, it pops out mid-drag.
      const bar = drawer.locator('.notes-header strong')
      const start = (await bar.boundingBox())!
      const left = (await drawer.boundingBox())!.x
      await dm.mouse.move(start.x + 5, start.y + 5)
      await dm.mouse.down()
      await dm.mouse.move(left - 20, start.y + 5, { steps: 3 })
      await expect(drawer).toHaveClass(/docked/)
      await dm.mouse.move(left - 300, start.y + 100, { steps: 5 })
      await expect(drawer).toHaveClass(/floating/)
      await dm.mouse.up()
      await expect(drawer).toHaveClass(/floating/)
      await expect(drawer.getByRole('button', { name: 'Dock' })).toBeVisible()

      // Dragged to the right edge by the header bar, it docks.
      const width = await dm.evaluate(() => window.innerWidth)
      const at = (await bar.boundingBox())!
      await dm.mouse.move(at.x + 5, at.y + 5)
      await dm.mouse.down()
      await dm.mouse.move(width - 4, at.y + 5, { steps: 5 })
      await dm.mouse.up()
      await expect(drawer).toHaveClass(/docked/)
      await expect(drawer.getByRole('button', { name: 'Pop out' })).toBeVisible()

      // Mouse Back/Forward over the drawer, and Alt+arrows, go through the Notes opened.
      const reader = drawer.getByRole('textbox', { name: 'Note text' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'A' }).click()
      await reader.getByRole('link', { name: 'B' }).click()
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Bravo')
      const mouseButton = (button: number) =>
        drawer.locator('.notes-body').evaluate((el, button) => {
          el.dispatchEvent(new MouseEvent('mousedown', { button, bubbles: true }))
          el.dispatchEvent(new MouseEvent('mouseup', { button, bubbles: true }))
        }, button)
      await mouseButton(3)
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Alpha')
      await mouseButton(4)
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Bravo')
      await reader.click()
      await dm.keyboard.press('Alt+ArrowLeft')
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Alpha')
      await dm.keyboard.press('Alt+ArrowRight')
      await expect(reader.getByRole('heading', { level: 1 })).toHaveText('Bravo')

      // A picker or hint reaching out of the docked drawer over the Map paints above the Send box.
      const sendBox = dm.locator('.send-box')
      await expect(sendBox).toBeVisible()
      const onTop = await drawer.evaluate((el, b) => {
        const hint = document.createElement('div')
        Object.assign(hint.style, { position: 'fixed', left: `${b.x}px`, top: `${b.y}px`, width: `${b.width}px`, height: `${b.height}px` })
        el.querySelector('.notes-body')!.append(hint)
        const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
        hint.remove()
        return top === hint
      }, (await sendBox.boundingBox())!)
      expect(onTop).toBe(true)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('editing a CRLF Note keeps its CRLF line endings; Ctrl+S with no edits writes nothing', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const file = join(folder, 'Inn.md')
  writeFileSync(file, '# The Inn\r\n\r\nAle is cheap.\r\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Inn' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('The Inn')

      const written = statSync(file).mtimeMs
      await editor.click()
      await editor.press('Control+s')
      await dm.waitForTimeout(300)
      expect(statSync(file).mtimeMs).toBe(written)

      await editor.press('Control+End')
      await editor.pressSequentially('Rooms: 2 sp.')
      await editor.press('Enter')
      await editor.pressSequentially('Stables.')
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(file, 'utf8')).toBe('# The Inn\r\n\r\nAle is cheap.\r\nRooms: 2 sp.\r\nStables.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('unsaved edits survive a move, and keeping them leaves the tree and the Note as they were', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  writeFileSync(join(folder, 'NPCs', 'Bob.md'), '# Bob\n\nSee [[Lila]].\n')
  writeFileSync(join(folder, 'Lila.md'), '# Lila\n')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await tree.getByRole('button', { name: 'Bob' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('Bob')

      // Ctrl+Enter follows the link holding the cursor.
      await editor.click()
      await editor.press('Control+End')
      await editor.press('ArrowUp')
      await editor.press('End')
      await editor.press('ArrowLeft')
      await editor.press('ArrowLeft')
      await editor.press('ArrowLeft')
      await editor.press('Control+Enter')
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('Lila')
      await drawer.getByRole('button', { name: 'Back' }).click()
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('Bob')

      // Unsaved edits, then the tree: keeping the edits leaves the tree open and Bob showing.
      await editor.click()
      await editor.press('Control+End')
      await editor.pressSequentially('Owes 5 gp.')
      await tree.getByRole('button', { name: 'Lila' }).click()
      const question = dm.getByRole('alertdialog')
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(tree).toBeVisible()
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('Bob')

      // Moving the folder holding Bob saves his edits first rather than dropping them.
      await tree.getByRole('button', { name: 'NPCs' }).click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'Rename' }).click()
      await drawer.getByRole('textbox', { name: 'New name' }).fill('People')
      await drawer.getByRole('textbox', { name: 'New name' }).press('Enter')
      await expect.poll(() => readFileSync(join(folder, 'People', 'Bob.md'), 'utf8')).toBe('# Bob\n\nSee [[Lila]].\nOwes 5 gp.')
      await expect(editor).toContainText('Owes 5 gp.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('the DM manages Notes in the tree: New Note here named in place, drag into a folder, Move to…, Delete to .trash, and Undo (#308)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  mkdirSync(join(folder, 'Places'))
  writeFileSync(join(folder, 'Inbox.md'), '# Inbox\n')
  writeFileSync(join(folder, 'Session 1.md'), 'See [the inbox](Inbox.md).\n')
  const at = (path: string) => join(folder, path)
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })

      // Right-click a folder, New Note here, and type its name in place.
      await tree.getByRole('button', { name: 'NPCs' }).click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'New Note here' }).click()
      await drawer.getByRole('textbox', { name: 'New Note name' }).fill('Bob')
      await drawer.getByRole('textbox', { name: 'New Note name' }).press('Enter')
      await expect.poll(() => existsSync(at('NPCs/Bob.md'))).toBe(true)
      await expect(drawer.getByRole('region', { name: 'Note NPCs/Bob.md' })).toBeVisible()

      // Drag a Note onto a folder.
      await tree.getByRole('button', { name: 'Inbox' }).dragTo(tree.getByRole('button', { name: 'Places' }))
      await expect.poll(() => existsSync(at('Places/Inbox.md'))).toBe(true)
      expect(existsSync(at('Inbox.md'))).toBe(false)
      await expect.poll(() => readFileSync(at('Session 1.md'), 'utf8')).toBe('See [the inbox](Places/Inbox.md).\n')

      // Move to… picks a folder by typing.
      await tree.getByRole('button', { name: 'Bob' }).click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'Move to…' }).click()
      await dm.getByRole('textbox', { name: 'Search folders' }).fill('plac')
      await dm.getByRole('textbox', { name: 'Search folders' }).press('Enter')
      await expect.poll(() => existsSync(at('Places/Bob.md'))).toBe(true)
      expect(existsSync(at('NPCs/Bob.md'))).toBe(false)

      // Del deletes into .trash after the app's own question; Ctrl+Z in the tree brings it back.
      await tree.getByRole('button', { name: 'Session 1' }).focus()
      await dm.keyboard.press('Delete')
      await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await expect.poll(() => existsSync(at('.trash/Session 1.md'))).toBe(true)
      expect(existsSync(at('Session 1.md'))).toBe(false)
      await expect(tree.getByRole('button', { name: 'Session 1' })).toHaveCount(0)
      await tree.getByRole('button', { name: 'Places' }).focus()
      await dm.keyboard.press('Control+z')
      await expect.poll(() => existsSync(at('Session 1.md'))).toBe(true)
      expect(existsSync(at('.trash/Session 1.md'))).toBe(false)

      // Undo again takes back the Move to…, then the drag.
      await dm.keyboard.press('Control+z')
      await expect.poll(() => existsSync(at('NPCs/Bob.md'))).toBe(true)
      await dm.keyboard.press('Control+z')
      await expect.poll(() => existsSync(at('Inbox.md'))).toBe(true)
      await expect.poll(() => readFileSync(at('Session 1.md'), 'utf8')).toBe('See [the inbox](Inbox.md).\n')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('Undo of a New Note never loses text, and the tree forgets its Undo when the Notes folder changes', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const other = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  writeFileSync(join(folder, 'Inbox.md'), '# Inbox\n')
  writeFileSync(join(other, 'Gone.md'), '')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      const newNote = async (name: string) => {
        await tree.getByRole('button', { name: 'Inbox' }).click({ button: 'right' })
        await dm.getByRole('menuitem', { name: 'New Note here' }).click()
        await drawer.getByRole('textbox', { name: 'New Note name' }).fill(name)
        await drawer.getByRole('textbox', { name: 'New Note name' }).press('Enter')
        await expect(drawer.getByRole('region', { name: `Note ${name}.md` })).toBeVisible()
      }
      const undoInTree = async () => {
        await tree.getByRole('button', { name: 'Inbox' }).focus()
        await dm.keyboard.press('Control+z')
      }

      // Still empty: Undo takes the new Note back without asking.
      await newNote('Empty')
      await undoInTree()
      await expect.poll(() => existsSync(join(folder, '.trash', 'Empty.md'))).toBe(true)
      expect(existsSync(join(folder, 'Empty.md'))).toBe(false)

      // Written in, even unsaved: Undo asks as Delete does, and Cancel keeps the text.
      await newNote('Lila')
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await editor.click()
      await editor.pressSequentially('Owes 5 gp.')
      await undoInTree()
      await dm.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
      await expect.poll(() => readFileSync(join(folder, 'Lila.md'), 'utf8')).toBe('Owes 5 gp.')

      // A Note made before the folder changed: Undo in the new folder touches nothing there.
      await newNote('Gone')
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), other)
      await expect(tree.getByRole('button', { name: 'Inbox' })).toHaveCount(0)
      await tree.getByRole('button', { name: 'Gone' }).focus()
      await dm.keyboard.press('Control+z')
      await dm.waitForTimeout(500)
      expect(existsSync(join(other, 'Gone.md'))).toBe(true)
      expect(existsSync(join(other, '.trash'))).toBe(false)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(other, { recursive: true, force: true })
  }
})
