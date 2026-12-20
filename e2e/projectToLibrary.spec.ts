import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.RESOLVE_SCREENSHOTS

test('opening a Project adds its Stat Blocks to the Library, and a clash asks in Resolve duplicates (ADR-0036)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-project-library-e2e-'))
  const project = join(folder, 'crypt.dndsplit')
  try {
    await withApp(async (app, dm) => {
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      // A Project whose Tokens hold Zaso Bogheart (not in the sample Library) and a homebrew Goblin (named like the Library's).
      await dm.evaluate(async (bytes) => {
        const api = window.dndSplitter
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' })
        await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
        const zaso = { id: 'zaso', name: 'Zaso Bogheart', size: 'medium' as const, ac: 13, hp: 40, speed: '30 ft.', traits: [{ name: 'Bog Stink', text: 'Creatures within 10 ft. are poisoned.' }] }
        const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 17, hp: 30, speed: '30 ft.', text: 'A goblin chief.' } as const
        await api.dispatch({ type: 'addToken', statBlock: zaso, at: { x: 105, y: 105 } })
        await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 245, y: 105 } })
      }, [...solidPng(700, 700, [40, 60, 40])])
      await app.evaluate(({ dialog }, path) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
      }, project)
      await dm.evaluate(() => window.dndSplitter.saveProjectAs())

      await dm.evaluate(() => window.dndSplitter.openProject())
      const added = dm.getByRole('status').filter({ hasText: 'Added 1 Stat Block from Crypt to the Library' })
      await expect(added).toBeVisible()
      const resolve = dm.getByRole('dialog', { name: 'Resolve duplicates' })
      await expect(resolve).toBeVisible()
      await expect(resolve.getByText('Crypt has 1 item named like one in the Library but different.')).toBeVisible()

      // Looks: the two versions side by side, not overlapping, inside the window; Keep both is picked and looks it.
      const library = resolve.getByRole('region', { name: 'In the Library' })
      const mine = resolve.getByRole('region', { name: 'In Crypt' })
      await expect(library.getByRole('heading', { name: 'Goblin' })).toBeVisible()
      await expect(mine.getByText('A goblin chief.')).toBeVisible()
      await expect(mine.getByText('Project · Crypt')).toBeVisible()
      const [left, right, box, viewport] = [await library.boundingBox(), await mine.boundingBox(), await resolve.boundingBox(), await dm.evaluate(() => ({ width: innerWidth, height: innerHeight }))]
      expect(Math.abs(left!.y - right!.y)).toBeLessThan(2)
      expect(left!.x + left!.width).toBeLessThanOrEqual(right!.x)
      expect(left!.width).toBeGreaterThan(250)
      expect(Math.abs(left!.width - right!.width)).toBeLessThan(2)
      expect(box!.x).toBeGreaterThanOrEqual(0)
      expect(box!.y).toBeGreaterThanOrEqual(0)
      expect(box!.x + box!.width).toBeLessThanOrEqual(viewport!.width)
      expect(box!.y + box!.height).toBeLessThanOrEqual(viewport!.height)
      const choices = resolve.getByRole('group', { name: 'What to do with Goblin' })
      const keepBoth = choices.getByRole('button', { name: 'Keep both' })
      const skip = choices.getByRole('button', { name: 'Skip' })
      await expect(keepBoth).toHaveAttribute('aria-pressed', 'true')
      await expect(skip).toHaveAttribute('aria-pressed', 'false')
      const background = (b: typeof skip) => b.evaluate((e) => getComputedStyle(e).backgroundColor)
      expect(await background(keepBoth)).not.toBe(await background(skip))
      if (shots) await dm.screenshot({ path: `${shots}/resolve-duplicates.png` })

      await resolve.getByRole('button', { name: 'Apply' }).click()
      await expect(resolve).toHaveCount(0)
      await added.click()
      await expect(added).toHaveCount(0)
      await expect
        .poll(() => dm.evaluate(async () => {
          const r = await window.dndSplitter.loadLibrary()
          return r.ok ? r.library.statBlocks.filter((s) => /Goblin|Zaso/.test(s.name)).map((s) => [s.name, s.source ?? null]) : r.error
        }))
        .toEqual([
          ['Goblin', null],
          ['Zaso Bogheart', 'Project · Crypt'],
          ['Goblin (copy)', 'Project · Crypt'],
        ])

      // Search all finds the monster that was only in the Combat Tracker.
      await dm.keyboard.press('Control+Space')
      const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
      await search.getByRole('combobox').pressSequentially('Zaso')
      await expect(search.getByRole('option').filter({ hasText: 'Zaso Bogheart' })).toHaveCount(1)
      await dm.keyboard.press('Escape')

      // Opening the same Project again adds nothing and asks nothing.
      await dm.evaluate(() => window.dndSplitter.openProject())
      await dm.waitForTimeout(500)
      await expect(resolve).toHaveCount(0)
      await expect(dm.getByRole('status').filter({ hasText: 'to the Library' })).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
