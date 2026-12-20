import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

type Dropped = { name: string; type: string; bytes: number[] }

/** Drops files from "the computer" on `target` at its right edge, middle height, as a synthetic drag and drop. */
async function dropFiles(target: Locator, files: Dropped[]) {
  await target.evaluate((el, files) => {
    const data = new DataTransfer()
    for (const f of files) data.items.add(new File([new Uint8Array(f.bytes)], f.name, { type: f.type }))
    const box = el.getBoundingClientRect()
    const at = { clientX: box.right - 2, clientY: box.top + box.height / 2, bubbles: true, cancelable: true, dataTransfer: data }
    el.dispatchEvent(new DragEvent('dragenter', at))
    el.dispatchEvent(new DragEvent('dragover', at))
    el.dispatchEvent(new DragEvent('drop', at))
  }, files)
}

test('the DM drops an image and a PDF onto a Note, pastes a screenshot, drops a file on a tree folder and opens the PDF from its link (#326)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  mkdirSync(join(folder, 'Places'))
  mkdirSync(join(folder, 'Handouts'))
  writeFileSync(join(folder, 'Places', 'Cave.md'), '# Cave\n\nDrop here.')
  writeFileSync(join(folder, 'Places', 'map.png'), 'taken')
  const png = [...solidPng(4, 4, [200, 30, 30])]
  const pdf = [...Buffer.from('%PDF-1.4 handout')]
  try {
    await withApp(async (app, dm) => {
      await app.evaluate(({ shell }) => {
        ;(globalThis as { opened?: string[] }).opened = []
        shell.openPath = async (path: string) => ((globalThis as { opened?: string[] }).opened!.push(path), '')
      })
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await tree.getByRole('button', { name: 'Cave' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor).toContainText('Drop here.')

      // Copied next to the Note, a taken name numbered, and one link each where they were dropped.
      await dropFiles(editor.getByText('Drop here.'), [
        { name: 'map.png', type: 'image/png', bytes: png },
        { name: 'Handout.pdf', type: 'application/pdf', bytes: pdf },
      ])
      await expect.poll(() => existsSync(join(folder, 'Places', 'Handout.pdf'))).toBe(true)
      // The tree's Undo can take them back, as files dropped on the tree.
      await expect(drawer.getByText('Added Handout.pdf')).toBeVisible()
      expect(readFileSync(join(folder, 'Places', 'map.png'), 'utf8')).toBe('taken')
      expect([...readFileSync(join(folder, 'Places', 'map 1.png'))]).toEqual(png)
      await expect(editor.locator('img.cm-lp-image')).toHaveCount(1)

      // A pasted screenshot is saved as Pasted image … next to the Note and embedded at the cursor.
      await editor.press('Control+End')
      await editor.evaluate((el, bytes) => {
        const data = new DataTransfer()
        data.items.add(new File([new Uint8Array(bytes)], 'image.png', { type: 'image/png' }))
        el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
      }, png)
      // The cursor's line shows its Markdown, so step off it to see the image.
      await editor.press('Control+Home')
      await expect(editor.locator('img.cm-lp-image')).toHaveCount(2)
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Places', 'Cave.md'), 'utf8')).toMatch(/^# Cave\n\nDrop here\. !\[\[map 1\.png\]\] \[\[Handout\.pdf\]\] !\[\[Pasted image \d{14}\.png\]\]$/)

      // A link to a file that is neither a Note nor an image opens in the computer's default app.
      await editor.getByRole('link', { name: 'Handout.pdf' }).click()
      await expect.poll(() => app.evaluate(() => (globalThis as { opened?: string[] }).opened)).toEqual([join(folder, 'Places', 'Handout.pdf')])

      // Dropped on a tree folder: copied there, and Undo in the tree offers to take it back.
      await dropFiles(tree.getByRole('button', { name: 'Handouts' }), [{ name: 'Letter.pdf', type: 'application/pdf', bytes: pdf }])
      await expect.poll(() => existsSync(join(folder, 'Handouts', 'Letter.pdf'))).toBe(true)
      await expect(tree.getByRole('button', { name: 'Letter.pdf' })).toBeVisible()
      await expect(drawer.getByText('Added Letter.pdf')).toBeVisible()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('the DM adds files with Add file… in a Note and Add files here… on a tree folder, picked in a stubbed file dialog (#331)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  mkdirSync(join(folder, 'Places'))
  mkdirSync(join(folder, 'Handouts'))
  writeFileSync(join(folder, 'Places', 'Cave.md'), '# Cave\n\nPick here.')
  writeFileSync(join(folder, 'Places', 'map.png'), 'taken')
  writeFileSync(join(computer, 'map.png'), solidPng(4, 4, [30, 200, 30]))
  writeFileSync(join(computer, 'Handout.pdf'), '%PDF-1.4 handout')
  try {
    await withApp(async (app, dm) => {
      const stubDialog = (filePaths: string[]) =>
        app.evaluate(({ dialog }, filePaths) => {
          dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog
        }, filePaths)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await tree.getByRole('button', { name: 'Cave' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor).toContainText('Pick here.')

      // Image ▾ › Add file…: copied next to the Note, a taken name numbered, linked at the cursor.
      await stubDialog([join(computer, 'map.png'), join(computer, 'Handout.pdf')])
      await editor.press('Control+End')
      await drawer.getByRole('button', { name: 'Image', exact: true }).click()
      await drawer.getByRole('menuitem', { name: 'Add file…' }).click()
      await expect(drawer.getByText('Added Handout.pdf')).toBeVisible()
      expect(readFileSync(join(folder, 'Places', 'map.png'), 'utf8')).toBe('taken')
      expect(readFileSync(join(folder, 'Places', 'map 1.png'))).toEqual(readFileSync(join(computer, 'map.png')))
      await editor.press('Control+s')
      await expect.poll(() => readFileSync(join(folder, 'Places', 'Cave.md'), 'utf8')).toBe('# Cave\n\nPick here. ![[map 1.png]] [[Handout.pdf]]')

      // Right-click a tree folder › Add files here…: copied into it, and Undo in the tree takes it back (asking first, as for a drop).
      await stubDialog([join(computer, 'Handout.pdf')])
      await tree.getByRole('button', { name: 'Handouts' }).click({ button: 'right' })
      await dm.getByRole('menuitem', { name: 'Add files here…' }).click()
      // Places has its own Handout.pdf from Add file… above, so the tree now lists two.
      await expect(tree.getByRole('button', { name: 'Handout.pdf' })).toHaveCount(2)
      expect(readFileSync(join(folder, 'Handouts', 'Handout.pdf'), 'utf8')).toBe('%PDF-1.4 handout')
      await drawer.getByRole('button', { name: 'Undo' }).click()
      await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await expect.poll(() => existsSync(join(folder, 'Handouts', 'Handout.pdf'))).toBe(false)
      await expect(tree.getByRole('button', { name: 'Handout.pdf' })).toHaveCount(1)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(computer, { recursive: true, force: true })
  }
})
