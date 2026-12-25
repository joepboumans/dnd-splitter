import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { mapFit, mapFollowed, openNarrowCombatTracker, pickTheme, resizeDm, showTableViewWindow, windowFor, withApp } from './electronApp'
import { onScreen, pixelsAt } from './pixels'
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

test("a Note Pin is a slip of paper with a folded corner in the Theme's gold and dark, at the same place and as large to click as before; its name keeps its box (#429)", async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-pin-looks-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  writeFileSync(join(folder, 'Letter.md'), '# Letter\n')
  const MAP: [number, number, number] = [70, 110, 190]
  const shots = process.env.E2E_SHOTS
  try {
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1500, 900)
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      await openNarrowCombatTracker(dm)
      const spots = { Cave: { x: 210, y: 140 }, Letter: { x: 420, y: 140 }, 'Not found': { x: 210, y: 300 } }
      await dm.evaluate(
        async ({ path, png, spots }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
          await api.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
          const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 600, y: 400 } }] })
          if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
          await api.dispatch({ type: 'addNotePin', path: 'Cave.md', ...spots.Cave })
          const letter = await api.dispatch({ type: 'addNotePin', path: 'Letter.md', ...spots.Letter })
          if (!letter.ok) throw new Error(letter.error)
          const pinId = letter.result.createdId!
          await api.dispatch({ type: 'showHandout', pinId, width: 60 })
          await api.dispatch({ type: 'moveHandout', pinId, x: 500, y: 330 })
          await api.dispatch({ type: 'addNotePin', path: 'Gone.md', ...spots['Not found'] })
        },
        { path: folder, png: [...solidPng(600, 400, MAP)], spots },
      )
      const pin = (name: string) => dm.getByRole('button', { name: `Note Pin ${name}` })
      await expect(pin('Not found')).toBeVisible()
      await dm.mouse.move(0, 0)
      await mapFollowed(dm)
      const slip = (name: string) => pin(name).locator('.pin-slip')
      const channels = (colour: string) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16))
      const is = (pixel: number[], colour: number[], by = 12) => colour.every((v, i) => Math.abs(v - pixel[i]) <= by)

      // The Theme's gold, and the dark that is written on it (in a light Theme, white).
      for (const [theme, ...colours] of [['Default', '#f9e2af', '#11111b'], ['Dark', '#ffd34d', '#062530'], ['Light', '#805a00', '#ffffff']] as const) {
        const [gold, ink] = colours.map(channels)
        await pickTheme(dm, theme)
        await dm.mouse.move(0, 0)
        for (const [name, spot] of Object.entries(spots)) {
          // Where it was: 28 px square round the pin's spot, over a name in a box.
          const [at] = await onScreen(dm, [spot])
          const box = (await slip(name).boundingBox())!
          expect([box.width, box.height], name).toEqual([28, 28])
          expect(Math.abs(box.x + 14 - at.x), name).toBeLessThan(1)
          expect(Math.abs(box.y + 14 - at.y), name).toBeLessThan(1)
          const whole = (await pin(name).boundingBox())!
          const label = (await pin(name).locator('.pin-label').boundingBox())!
          expect(label.y - (box.y + 28), name).toBeCloseTo(4, 1)
          expect(whole.height, name).toBeCloseTo(32 + label.height, 1)
          expect(whole.width, name).toBeCloseTo(Math.max(28, label.width), 1)
          await expect(pin(name).locator('.pin-label')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0.733)')
        }
        const at = async (name: string, points: [number, number][]) => {
          const box = (await slip(name).boundingBox())!
          return pixelsAt(dm, dm, points.map(([x, y]) => ({ x: box.x + x, y: box.y + y })))
        }
        // Paper at the left of its top and at its foot; the Map, in the slip's shadow, where the corner is folded away; the fold darker.
        const points: [number, number][] = [[7, 5], [7, 23], [27, 0], [18, 7]]
        const [top, foot, cut, fold] = await at('Cave', points)
        expect([is(top, gold), is(foot, gold), is(cut, MAP, 50)], `Cave in ${theme}: ${top} / ${foot} / ${cut}`).toEqual([true, true, true])
        expect(is(fold, gold), `the fold in ${theme}`).toBe(false)
        const icon = slip('Cave').locator('svg').last()
        await expect(icon).toHaveCSS('color', `rgb(${ink.join(', ')})`)
        expect((await icon.boundingBox())!.width).toBeGreaterThan(10)
        // Shown to players it is the other way round, so the DM can tell the two apart.
        const [shown, , shownCut] = await at('Letter', points)
        expect([is(shown, ink), is(shownCut, MAP, 50)], `Letter in ${theme}: ${shown} / ${shownCut}`).toEqual([true, true])
        if (shots) await dm.locator('.map-host').screenshot({ path: `${shots}/pins-${theme.toLowerCase()}.png` })
      }

      // A click at the very corner of its square, where the paper is folded away, still opens it.
      const box = (await slip('Cave').boundingBox())!
      await dm.mouse.click(box.x + 27, box.y + 1)
      await expect(dm.getByRole('dialog', { name: 'Note window Cave' })).toBeVisible()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
