import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import { settled, withApp } from './electronApp'

const shots = process.env.E2E_SHOTS

const ROOT = 'Export-0b8f1c2e-1111-4222-8333-444455556666'
const [A, B, C, D, E] = ['a', 'b', 'c', 'd', 'e'].map((digit) => digit.repeat(32))

/** What main's file dialog answers from now on: the picked file, or null for Cancel. */
const pickFile = (app: ElectronApplication, path: string | null) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: !path, filePaths: path ? [path] : [] })) as typeof dialog.showOpenDialog
  }, path)

test('importing again lists only the Notes changed on both sides, and writes nothing until the DM chose (#371)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-e2e-'))
  const computer = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-e2e-'))
  const page = (name: string, id: string, text: string) => ({ [`${ROOT}/Campaign ${A}/${name} ${id}.md`]: strToU8(text) })
  const top = { [`${ROOT}/Campaign ${A}.md`]: strToU8('# Campaign') }
  writeFileSync(join(computer, 'first.zip'), zipSync({ ...top, ...page('Goblin', B, 'Rude.'), ...page('Orc', C, 'Big.'), ...page('Old mill', D, 'Burnt.') }))
  writeFileSync(join(computer, 'second.zip'), zipSync({ ...top, ...page('Goblin', B, 'Polite.'), ...page('Orc', C, 'Huge.'), ...page('Tavern', E, 'Loud.') }))
  const note = (name: string) => join(folder, 'Campaign', 'Campaign', `${name}.md`)
  const read = (name: string) => readFileSync(note(name), 'utf8')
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
      const tree = dm.getByRole('complementary', { name: 'Notes' }).getByRole('list', { name: 'Notes folder' })
      const box = dm.getByRole('dialog', { name: 'Import from Notion' })
      const importZip = async (name: string) => {
        await pickFile(app, join(computer, name))
        await tree.click({ button: 'right', position: { x: 40, y: 300 } })
        await dm.getByRole('menuitem', { name: 'Import from Notion…' }).click()
        await box.getByRole('button', { name: 'Pick the zip…' }).click()
      }
      await importZip('first.zip')
      await expect(box.getByRole('status')).toHaveText('Campaign: 4 new, 0 updated, 0 conflicts, 0 no longer in Notion.')
      await box.getByRole('button', { name: 'Close' }).click()
      writeFileSync(note('Goblin'), read('Goblin').replace('Rude.', 'Rude, says the DM.'))
      writeFileSync(note('Orc'), read('Orc').replace('Big.', 'Big, says the DM.'))
      const before = [read('Goblin'), read('Orc')]

      // The list: one row a Note with its three choices, Keep both to start with, and one row for all of them.
      await importZip('second.zip')
      const list = box.getByRole('list', { name: 'Changed on both sides' })
      const rows = list.getByRole('listitem')
      await expect(rows).toHaveCount(2)
      await expect(rows.nth(0)).toContainText('Goblin')
      await expect(rows.nth(1)).toContainText('Orc')
      const choice = (group: string, name: string) => box.getByRole('group', { name: group }).getByRole('button', { name })
      const goblin = 'What to do with Campaign/Campaign/Goblin.md'
      const orc = 'What to do with Campaign/Campaign/Orc.md'
      const all = 'What to do with all of them'
      await expect(choice(goblin, 'Keep both')).toHaveAttribute('aria-pressed', 'true')
      await expect(choice(orc, 'Keep both')).toHaveAttribute('aria-pressed', 'true')
      await expect(box.getByRole('checkbox')).toHaveCount(0)
      await settled(dm)
      const looks = async () => {
        await expect(box).toHaveCSS('background-color', await theme('--panel'))
        const outer = (await box.boundingBox())!
        expect(outer.width).toBeLessThanOrEqual(600)
        expect(outer.y).toBeGreaterThan(0)
        expect(outer.y + outer.height).toBeLessThan(await dm.evaluate(() => innerHeight))
        // The row for all, then each Note's: disjoint, inside the box, names left of the choices, each choice on one line.
        let bottom = outer.y
        for (const row of await box.locator('.notion-conflict').all()) {
          const r = (await row.boundingBox())!
          const name = (await row.locator(':scope > span').boundingBox())!
          const buttons = await Promise.all((await row.getByRole('button').all()).map((b) => b.boundingBox()))
          expect(buttons).toHaveLength(3)
          expect(r.y).toBeGreaterThanOrEqual(bottom)
          expect(r.x + r.width).toBeLessThan(outer.x + outer.width)
          expect(r.height).toBeGreaterThanOrEqual(name.height)
          expect(name.width).toBeGreaterThan(60)
          let right = name.x + name.width
          for (const b of buttons) {
            expect(b!.x).toBeGreaterThanOrEqual(right)
            expect(b!.y).toBe(buttons[0]!.y)
            expect(b!.height).toBeLessThan(40)
            right = b!.x + b!.width
          }
          expect(right).toBeLessThanOrEqual(r.x + r.width)
          bottom = r.y + r.height
        }
        expect((await box.getByRole('button', { name: 'Import' }).boundingBox())!.y).toBeGreaterThanOrEqual(bottom)
      }
      await looks()
      if (shots) await box.screenshot({ path: `${shots}/conflicts.png` })

      // Cancel: every Note is as it was, and the new page did not come in.
      await box.getByRole('button', { name: 'Cancel' }).click()
      await expect(box).toHaveCount(0)
      expect([read('Goblin'), read('Orc')]).toEqual(before)
      expect(readdirSync(join(folder, 'Campaign', 'Campaign')).sort()).toEqual(['Goblin.md', 'Old mill.md', 'Orc.md'])

      // One choice for all, then another for one Note; Notion's replaces the DM's text only after a question.
      await importZip('second.zip')
      await choice(all, 'Take Notion’s').click()
      await expect(choice(goblin, 'Take Notion’s')).toHaveAttribute('aria-pressed', 'true')
      await expect(choice(orc, 'Take Notion’s')).toHaveAttribute('aria-pressed', 'true')
      await choice(orc, 'Keep both').click()
      await expect(choice(all, 'Take Notion’s')).toHaveAttribute('aria-pressed', 'false')
      const confirm = dm.getByRole('alertdialog')
      await box.getByRole('button', { name: 'Import' }).click()
      await expect(confirm).toContainText('Replace your text in 1 Note with Notion’s?')
      if (shots) await dm.screenshot({ path: `${shots}/question.png` })
      await dm.keyboard.press('Escape')
      await expect(confirm).toHaveCount(0)
      await expect(rows).toHaveCount(2)
      expect(read('Goblin')).toBe(before[0])

      // Edited in another app while the list is open: it asks again, with that Note's choice taken back.
      writeFileSync(note('Goblin'), read('Goblin').replace('says the DM.', 'says the DM, twice.'))
      await box.getByRole('button', { name: 'Import' }).click()
      await confirm.getByRole('button', { name: 'Replace' }).click()
      const edited = rows.nth(0).getByText('Edited while this list was open. Choose again.')
      await expect(edited).toBeVisible()
      await expect(edited).toHaveCSS('color', await theme('--danger-text'))
      await expect(rows.nth(1)).not.toContainText('Edited')
      await expect(choice(goblin, 'Keep both')).toHaveAttribute('aria-pressed', 'true')
      expect(read('Goblin')).toContain('says the DM, twice.')
      await looks()
      if (shots) await box.screenshot({ path: `${shots}/edited.png` })

      await choice(goblin, 'Keep mine').click()
      await box.getByRole('button', { name: 'Import' }).click()
      await expect(box.getByRole('status')).toHaveText('Campaign: 1 new, 0 updated, 2 conflicts, 1 no longer in Notion.')
      const gone = box.getByRole('list', { name: 'No longer in Notion' })
      await expect(gone.getByRole('listitem')).toHaveText(['Campaign/Campaign/Old mill'])
      const goneBox = (await gone.boundingBox())!
      const outer = (await box.boundingBox())!
      expect(goneBox.height).toBeGreaterThan(12)
      expect(goneBox.y).toBeGreaterThan((await box.getByRole('status').boundingBox())!.y)
      expect(goneBox.x).toBeGreaterThan(outer.x)
      expect(goneBox.x + goneBox.width).toBeLessThan(outer.x + outer.width)
      if (shots) await box.screenshot({ path: `${shots}/again-summary.png` })
      await box.getByRole('button', { name: 'Close' }).click()
      await expect(tree.getByRole('button', { name: 'Orc (Notion)' })).toBeVisible()
      expect(read('Goblin')).toContain('says the DM, twice.')
      expect(read('Orc')).toContain('says the DM.')
      expect(read('Orc (Notion)')).toBe('Huge.')
      expect(read('Old mill')).toContain('Burnt.')

      // The choices stick.
      await importZip('second.zip')
      await expect(box.getByRole('status')).toHaveText('Campaign: 0 new, 0 updated, 0 conflicts, 1 no longer in Notion.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
    rmSync(computer, { recursive: true, force: true })
  }
})
