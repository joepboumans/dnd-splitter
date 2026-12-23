import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { settled, withApp } from './electronApp'

const shots = process.env.E2E_SHOTS

const ROOT = 'Export-0b8f1c2e-1111-4222-8333-444455556666'
const A = 'a'.repeat(32)
const B = 'b'.repeat(32)
const C = 'c'.repeat(32)
const EXPORT = zipSync({
  [`${ROOT}-Part-1.zip`]: zipSync({
    [`${ROOT}/index.html`]: strToU8('<ul></ul>'),
    [`${ROOT}/Campaign ${A}.md`]: strToU8('# Campaign\n\nWelcome to the valley.'),
    [`${ROOT}/Campaign ${A}/Goblin ${B}.md`]: strToU8('# Goblin\n\nRude.'),
    [`${ROOT}/Campaign ${A}/Goblin ${C}.md`]: strToU8('# Goblin\n\nPolite.'),
  }),
})

/** What main's file dialog answers from now on: the picked file, or null for Cancel. */
const pickFile = (app: ElectronApplication, path: string | null) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: !path, filePaths: path ? [path] : [] })) as typeof dialog.showOpenDialog
  }, path)

test('the DM imports a Notion export from the Notes tree’s menu, and a wrong file or a second import writes nothing (#368)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  mkdirSync(join(folder, 'NPCs'))
  writeFileSync(join(folder, 'NPCs', 'Bob.md'), '# Bob')
  writeFileSync(join(computer, 'export.zip'), EXPORT)
  writeFileSync(join(computer, 'photo.zip'), 'not a zip')
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const theme = (name: string) =>
        dm.evaluate((name) => {
          const probe = document.body.appendChild(document.createElement('i'))
          probe.style.color = `var(${name})`
          const colour = getComputedStyle(probe).color
          probe.remove()
          return colour
        }, name)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const tree = drawer.getByRole('list', { name: 'Notes folder' })
      await expect(tree.getByRole('button', { name: 'Bob' })).toBeVisible()

      // In the menu, under Add files here…, on one line like its neighbours.
      const menu = dm.getByRole('menu', { name: 'Notes tree menu' })
      await tree.click({ button: 'right', position: { x: 40, y: 200 } })
      const item = menu.getByRole('menuitem', { name: 'Import from Notion…' })
      const above = menu.getByRole('menuitem', { name: 'Add files here…' })
      await expect(item).toBeVisible()
      const itemBox = (await item.boundingBox())!
      const aboveBox = (await above.boundingBox())!
      expect(itemBox.y).toBeGreaterThanOrEqual(aboveBox.y + aboveBox.height)
      expect(itemBox.height).toBe(aboveBox.height)
      expect(await item.evaluate((el) => getComputedStyle(el).color)).toBe(await above.evaluate((el) => getComputedStyle(el).color))
      if (shots) await dm.screenshot({ path: `${shots}/menu.png` })
      await item.click()

      // The box: how to export, numbered steps one under the other, in the theme's colours and inside the window.
      const box = dm.getByRole('dialog', { name: 'Import from Notion' })
      const steps = box.getByRole('listitem')
      await expect(steps).toHaveCount(3)
      await expect(steps.nth(0)).toContainText('•••')
      await expect(steps.nth(0)).toContainText('Export')
      await expect(steps.nth(1)).toContainText('Markdown & CSV')
      await expect(steps.nth(1)).toContainText('subpages')
      await expect(box.getByRole('checkbox')).toHaveCount(0)
      await settled(dm)
      await expect(box).toHaveCSS('background-color', await theme('--panel'))
      const looks = async () => {
        const outer = (await box.boundingBox())!
        const window = await dm.evaluate(() => ({ width: innerWidth, height: innerHeight }))
        expect(outer.width).toBeGreaterThan(300)
        expect(outer.width).toBeLessThanOrEqual(480)
        expect(Math.abs(outer.x + outer.width / 2 - window.width / 2)).toBeLessThan(2)
        expect(outer.y).toBeGreaterThan(0)
        expect(outer.y + outer.height).toBeLessThan(window.height)
        // Everything in the box sits inside it, one under the other.
        let bottom = outer.y
        for (const part of await box.locator('h2, li, .modal-body > p, .modal-body > .row').all()) {
          const b = (await part.boundingBox())!
          expect(b.y).toBeGreaterThanOrEqual(bottom)
          expect(b.height).toBeGreaterThan(12)
          expect(b.x).toBeGreaterThan(outer.x)
          expect(b.x + b.width).toBeLessThan(outer.x + outer.width)
          bottom = b.y + b.height
        }
        expect(bottom).toBeLessThan(outer.y + outer.height)
      }
      await looks()
      const pick = box.getByRole('button', { name: 'Pick the zip…' })
      await expect(pick).toHaveCSS('background-color', await theme('--primary'))
      if (shots) await box.screenshot({ path: `${shots}/box.png` })

      // Cancel in the file dialog changes nothing; a wrong file says why, in the error colour.
      await pickFile(app, null)
      await pick.click()
      await expect(pick).toBeEnabled()
      await expect(box.getByRole('alert')).toHaveCount(0)
      await pickFile(app, join(computer, 'photo.zip'))
      await pick.click()
      const alert = box.getByRole('alert')
      await expect(alert).toHaveText('This file is not a zip, or it is damaged, so nothing was imported.')
      await expect(alert).toHaveCSS('color', await theme('--danger-text'))
      await looks()
      if (shots) await box.screenshot({ path: `${shots}/wrong-file.png` })
      expect(readdirSync(folder)).toEqual(['NPCs'])

      // The export: a summary in place of the steps, and the Notes in the tree behind it.
      await pickFile(app, join(computer, 'export.zip'))
      await pick.click()
      await expect(box.getByRole('status')).toHaveText('3 new Notes in Campaign.')
      await expect(box.getByRole('alert')).toHaveCount(0)
      await expect(steps).toHaveCount(0)
      await expect(box.getByRole('status')).toHaveCSS('color', await theme('--text'))
      await looks()
      if (shots) await dm.screenshot({ path: `${shots}/summary.png` })
      await box.getByRole('button', { name: 'Close' }).click()
      await expect(box).toHaveCount(0)
      await expect(tree.getByRole('button', { name: 'Goblin (2)' })).toBeVisible()
      await tree.getByRole('button', { name: 'Goblin', exact: true }).click()
      await expect(drawer.getByRole('textbox', { name: 'Note text' })).toContainText('Rude.')
      if (shots) await dm.screenshot({ path: `${shots}/note.png` })
      const written = readFileSync(join(folder, 'Campaign', 'Campaign', 'Goblin (2).md'), 'utf8')
      expect(written).toContain(`notion-id: ${C}`)

      // Again: refused, and nothing changes.
      writeFileSync(join(folder, 'Campaign', 'Campaign', 'Goblin (2).md'), 'mine')
      await tree.getByRole('button', { name: 'Bob' }).click({ button: 'right' })
      await item.click()
      await pick.click()
      await expect(alert).toContainText('already has a folder “Campaign”')
      await looks()
      await dm.keyboard.press('Escape')
      await expect(box).toHaveCount(0)
      expect(readFileSync(join(folder, 'Campaign', 'Campaign', 'Goblin (2).md'), 'utf8')).toBe('mine')
      expect(readdirSync(folder).sort()).toEqual(['Campaign', 'NPCs'])
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(computer, { recursive: true, force: true })
  }
})
