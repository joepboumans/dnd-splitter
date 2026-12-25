import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { mapFit, showTableViewWindow, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the DM pins Notes from the tree on the Map, moves and unpins one, and finds the pins again on reopening; players never see them (#317)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-pins-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  const png = [...solidPng(600, 400, [60, 90, 60])]
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate(
        async ({ path, png }) => {
          await window.dndSplitter.dispatch({ type: 'setNotesFolder', path })
          await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
        },
        { path: folder, png },
      )
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const tree = dm.getByRole('complementary', { name: 'Notes' }).getByRole('list', { name: 'Notes folder' })
      // The drawer pushes the Map aside.
      await expect(tree.getByRole('button', { name: 'Bob', exact: true })).toBeVisible()
      const fit = await mapFit(dm, 600, 400)
      const dragToMap = async (name: string, at: { x: number; y: number }) => {
        await tree.getByRole('button', { name, exact: true }).hover()
        await dm.mouse.down()
        const to = fit.onPage(at.x, at.y)
        await dm.mouse.move(to.x - 40, to.y - 20, { steps: 8 })
        await dm.mouse.move(to.x, to.y, { steps: 4 })
        await dm.mouse.up()
      }
      const pins = (page: Page) => page.getByRole('button', { name: /^Note Pin / })
      // A pin's text is its label; its hover split button adds Open.
      const labels = pins(dm).locator('.pin-label')
      const centre = async (name: string) => {
        const box = (await dm.getByRole('button', { name: `Note Pin ${name}` }).boundingBox())!
        return { x: box.x + box.width / 2, y: box.y + 14 }
      }

      await dragToMap('Cave', { x: 150, y: 100 })
      await dragToMap('Bob', { x: 450, y: 300 })
      await dragToMap('Cave', { x: 450, y: 100 })
      await expect(labels).toHaveText(['Cave', 'Bob', 'Cave'])

      // Drag Bob by 60 pixels to the left.
      const bob = await centre('Bob')
      await dm.mouse.move(bob.x, bob.y)
      await dm.mouse.down()
      await dm.mouse.move(bob.x - 60, bob.y, { steps: 6 })
      await dm.mouse.up()
      await expect.poll(async () => Math.round((await centre('Bob')).x - bob.x)).toBe(-60)

      // Right-click the second Cave pin to unpin it.
      await dm.getByRole('button', { name: 'Note Pin Cave' }).nth(1).click({ button: 'right' })
      await expect(labels).toHaveText(['Cave', 'Bob'])

      // The Table View window opens only now: its window could cover the Map, and a drag from the Notes tree goes to the
      // window under the pointer on screen.
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect.poll(() => player.evaluate(() => !!window.__playerModel)).toBe(true)
      expect(await player.evaluate(() => JSON.stringify(window.__playerModel))).not.toMatch(/Cave\.md|Bob\.md/)
      await expect(pins(player)).toHaveCount(0)

      const project = join(folder, 'pins.dndsplit')
      const copy = join(folder, 'copy.dndsplit') // the open Project autosaves over the first
      await app.evaluate(({ dialog }, { filePath, copy }) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [copy] })) as typeof dialog.showOpenDialog
      }, { filePath: project, copy })
      await dm.evaluate(() => window.dndSplitter.saveProjectAs())
      copyFileSync(project, copy)
      for (let n = await pins(dm).count(); n > 0; n--) await pins(dm).first().click({ button: 'right' })
      await expect(pins(dm)).toHaveCount(0)
      await dm.evaluate(() => window.dndSplitter.openProject())
      await expect(labels).toHaveText(['Cave', 'Bob'])
      expect(Math.round((await centre('Bob')).x - bob.x)).toBe(-60)

      // A Note deleted in another app reads Not found once the DM comes back to the window.
      rmSync(join(folder, 'Bob.md'))
      await dm.evaluate(() => window.dispatchEvent(new Event('focus')))
      await expect(labels).toHaveText(['Cave', 'Not found'])
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
