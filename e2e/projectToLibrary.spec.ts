import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Session } from '../src/core'
import { bottom, box, cutOff, inside, right } from './boxes'
import { openVault, vaultRow } from './dmPanels'
import { resizeDm, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.RESOLVE_SCREENSHOTS

test('opening a Project adds its Stat Blocks to the Library, and a clash asks in Resolve duplicates (ADR-0036)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-project-library-e2e-'))
  const project = join(folder, 'crypt.dndsplit')
  try {
    await withApp(async (app, dm) => {
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      // A Project whose Tokens hold Zaso Bogheart (not in the sample Library), and a homebrew Goblin with a red Token
      // Image and a homebrew Orc (named like the Library's); the Library's Goblin gets a blue Token Image.
      await dm.evaluate(async (bytes) => {
        const api = window.dndSplitter
        const webp = async (colour: string) => {
          const canvas = new OffscreenCanvas(64, 64)
          const g = canvas.getContext('2d')!
          g.fillStyle = colour
          g.fillRect(0, 0, 64, 64)
          return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/webp' })).arrayBuffer())
        }
        await api.storeLibraryImage('goblin', await webp('#2050e0'))
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' })
        await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
        const zaso = { id: 'zaso', name: 'Zaso Bogheart', size: 'medium' as const, ac: 13, hp: 40, speed: '30 ft.', traits: [{ name: 'Bog Stink', text: 'Creatures within 10 ft. are poisoned.' }] }
        const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 17, hp: 30, speed: '30 ft.', text: 'A goblin chief.' } as const
        const orc = { id: 'orc', name: 'Orc', size: 'medium', ac: 16, hp: 50, speed: '30 ft.', text: 'An orc warlord.' } as const
        await api.dispatch({ type: 'addToken', statBlock: zaso, at: { x: 105, y: 105 } })
        await api.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: await webp('#e02020'), at: { x: 245, y: 105 } })
        await api.dispatch({ type: 'addToken', statBlock: orc, at: { x: 385, y: 105 } })
      }, [...solidPng(700, 700, [40, 60, 40])])
      await app.evaluate(({ dialog }, path) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
      }, project)
      await dm.evaluate(() => window.dndSplitter.saveProjectAs())
      // The Vault is open while the Project opens: it shows what was added without reopening. A Project brings back its own
      // windows (#401), so the Vault must be open in its file first, which autosaves a moment after the DM opens it.
      await openVault(dm, 'Stat Blocks')
      await expect(vaultRow(dm, 'Goblin')).toBeVisible()
      await expect(vaultRow(dm, 'Zaso Bogheart')).toHaveCount(0)
      await expect.poll(() => Session.load(new Uint8Array(readFileSync(project))).dmModel().windowArrangement.vault.open).toBe(true)

      await dm.evaluate(() => window.dndSplitter.openProject())
      const added = dm.getByRole('status').filter({ hasText: 'Added 1 Stat Block from Crypt to the Library' })
      await expect(added).toBeVisible()
      const resolve = dm.getByRole('dialog', { name: 'Resolve duplicates' })
      await expect(resolve).toBeVisible()
      await expect(resolve.getByText('Crypt has 2 items named like one in the Library but different.')).toBeVisible()
      await expect(vaultRow(dm, 'Zaso Bogheart')).toBeVisible()

      // Looks: the two versions side by side, not overlapping, inside the window, each with its Token Image; Keep both is picked and looks it.
      const library = resolve.getByRole('region', { name: 'In the Library' }).first()
      const mine = resolve.getByRole('region', { name: 'In Crypt' }).first()
      const centreColour = (img: ReturnType<typeof library.locator>) =>
        img.evaluate((e: HTMLImageElement) => {
          const c = document.createElement('canvas')
          c.width = c.height = 1
          const g = c.getContext('2d')!
          g.drawImage(e, e.naturalWidth / 2, e.naturalHeight / 2, 1, 1, 0, 0, 1, 1)
          return [...g.getImageData(0, 0, 1, 1).data.slice(0, 3)]
        })
      for (const [side, bluish] of [[library, true], [mine, false]] as const) {
        const img = side.locator('img.token-image')
        await expect(img).toBeVisible()
        await expect.poll(() => img.evaluate((e: HTMLImageElement) => e.naturalWidth)).toBeGreaterThan(0)
        const box = await img.boundingBox()
        expect(box!.width).toBeGreaterThan(20)
        const [r, , b] = await centreColour(img)
        expect(bluish ? b > r : r > b).toBe(true)
      }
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

      // Esc applies the picks made: Skip for the Orc, Keep both (untouched) for the Goblin.
      await resolve.getByRole('group', { name: 'What to do with Orc' }).getByRole('button', { name: 'Skip' }).click()
      await dm.keyboard.press('Escape')
      await expect(resolve).toHaveCount(0)
      await added.click()
      await expect(added).toHaveCount(0)
      await expect
        .poll(() => dm.evaluate(async () => {
          const r = await window.dndSplitter.loadLibrary()
          return r.ok ? r.library.statBlocks.filter((s) => /Goblin|Zaso|Orc/.test(s.name)).map((s) => [s.name, s.source ?? null]) : r.error
        }))
        .toEqual([
          ['Goblin', null],
          ['Orc', null],
          ['Zaso Bogheart', 'Project · Crypt'],
          ['Goblin (copy)', 'Project · Crypt'],
        ])
      await expect(vaultRow(dm, 'Goblin (copy)')).toBeVisible()

      // Search all finds the monster that was only in the Combat Tracker.
      await dm.keyboard.press('Control+Space')
      const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
      await search.getByRole('combobox').pressSequentially('Zaso')
      await expect(search.getByRole('option').filter({ hasText: 'Zaso Bogheart' })).toHaveCount(1)
      await dm.keyboard.press('Escape')

      // Opening the same Project again asks only about the skipped Orc. Replace asks first, in the app's own dialog.
      await dm.evaluate(() => window.dndSplitter.openProject())
      await expect(resolve.getByText('Crypt has 1 item named like one in the Library but different.')).toBeVisible()
      await expect(dm.getByRole('status').filter({ hasText: 'to the Library' })).toHaveCount(0)
      await resolve.getByRole('button', { name: 'Replace the Library’s' }).click()
      await resolve.getByRole('button', { name: 'Apply' }).click()
      const confirm = dm.getByRole('alertdialog', { name: 'Replace 1 Library item? This can’t be undone.' })
      await expect(confirm).toBeVisible()
      await confirm.getByRole('button', { name: 'Cancel' }).click()
      await expect(confirm).toHaveCount(0)
      await expect(resolve).toBeVisible()
      await resolve.getByRole('button', { name: 'Apply' }).click()
      await confirm.getByRole('button', { name: 'Replace' }).click()
      await expect(resolve).toHaveCount(0)
      await expect
        .poll(() => dm.evaluate(async () => {
          const r = await window.dndSplitter.loadLibrary()
          return r.ok ? r.library.statBlocks.filter((s) => s.name === 'Orc').map((s) => [s.id, s.hp]) : r.error
        }))
        .toEqual([['orc', 50]])

      // Then nothing is left to ask about.
      await dm.evaluate(() => window.dndSplitter.openProject())
      await dm.waitForTimeout(500)
      await expect(resolve).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

for (const [width, height] of [[1280, 800], [1920, 1080]] as const)
  test(`“Keep both for all” adds every one of a Project’s as a copy at once, whatever was picked, at ${width}x${height} (ADR-0036)`, async () => {
    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-keep-both-e2e-'))
    const project = join(folder, 'crypt.dndsplit')
    try {
      await withApp(async (app, dm) => {
        await resizeDm(app, dm, width, height)
        await expect(dm.locator('.map-host canvas')).toBeVisible()
        await dm.evaluate(async (bytes) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' })
          await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
          const rivals = [['goblin', 'Goblin', 'small', 'A goblin chief.'], ['orc', 'Orc', 'medium', 'An orc warlord.'], ['ogre', 'Ogre', 'large', 'An ogre king.']] as const
          for (const [i, [id, name, size, text]] of rivals.entries()) await api.dispatch({ type: 'addToken', statBlock: { id, name, size, ac: 17, hp: 30, speed: '30 ft.', text }, at: { x: 105 + 140 * i, y: 105 } })
        }, [...solidPng(700, 700, [40, 60, 40])])
        await app.evaluate(({ dialog }, path) => {
          dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog
          dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
        }, project)
        const inLibrary = () => dm.evaluate(() => window.dndSplitter.loadLibrary().then((r) => (r.ok ? r.library.statBlocks.filter((s) => /^(Goblin|Orc|Ogre)\b/.test(s.name)).map((s) => `${s.name}: ${s.hp}`).sort() : [r.error])))
        const before = await inLibrary()
        expect(before).toHaveLength(3)
        await dm.evaluate(() => window.dndSplitter.saveProjectAs())
        await dm.evaluate(() => window.dndSplitter.openProject())
        const resolve = dm.getByRole('dialog', { name: 'Resolve duplicates' })
        await expect(resolve.getByText('Crypt has 3 items named like one in the Library but different.')).toBeVisible()

        // Looks: a button at the left end of the line with Apply at its right end, both whole and in the window. The sheet's own control is not here.
        const [keepAll, applyButton] = [resolve.getByRole('button', { name: 'Keep both for all', exact: true }), resolve.getByRole('button', { name: 'Apply', exact: true })]
        await expect(keepAll).toHaveAttribute('title', 'Add every one as “Name (copy)”')
        expect(await keepAll.getAttribute('aria-pressed')).toBeNull()
        for (const other of ['Set all to', 'for all of them', 'Skip for all']) await expect(resolve.getByText(other)).toHaveCount(0)
        const [at, keep, apply, list] = [await box(resolve), await box(keepAll), await box(applyButton), await box(resolve.getByRole('list'))]
        for (const part of [keep, apply]) expect(inside(part, at)).toBe(true)
        expect(right(keep)).toBeLessThan(apply.x)
        expect(Math.abs(keep.x - list.x)).toBeLessThan(2)
        expect(Math.abs(right(apply) - right(list))).toBeLessThan(2)
        expect(Math.abs(keep.y - apply.y)).toBeLessThan(2)
        expect(bottom(list)).toBeLessThanOrEqual(keep.y)
        expect(await cutOff(resolve.locator('.resolve-buttons'))).toEqual([])
        if (shots) await dm.screenshot({ path: `${shots}/resolve-keep-all-${width}.png`, animations: 'disabled' })

        await resolve.getByRole('group', { name: 'What to do with Orc' }).getByRole('button', { name: 'Replace the Library’s' }).click()
        await resolve.getByRole('group', { name: 'What to do with Ogre' }).getByRole('button', { name: 'Skip' }).click()
        await keepAll.click()
        // Nothing to ask, as nothing is replaced.
        await expect(resolve).toHaveCount(0)
        await expect(dm.getByRole('alertdialog')).toHaveCount(0)
        await expect.poll(inLibrary).toEqual([...before, 'Goblin (copy): 30', 'Ogre (copy): 30', 'Orc (copy): 30'].sort())
      })
    } finally {
      rmSync(folder, { recursive: true, force: true })
    }
  })
