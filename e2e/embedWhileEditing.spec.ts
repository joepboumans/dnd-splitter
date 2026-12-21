import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** `below` starts under `line` (no overlap) and is drawn wide enough to read. */
async function expectUnder(below: Locator, line: Locator): Promise<void> {
  const l = (await line.boundingBox())!
  const b = (await below.boundingBox())!
  expect(b.y).toBeGreaterThanOrEqual(l.y + l.height - 1)
  expect(b.y - (l.y + l.height)).toBeLessThan(40)
  expect(b.width).toBeGreaterThan(100)
  expect(b.height).toBeGreaterThan(40)
}

test('an Embed being edited shows its raw text with the image, Note or Library card still under it (#336)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-embed-editing-e2e-'))
  writeFileSync(join(folder, 'Campfire.png'), solidPng(300, 200, [220, 120, 40]))
  writeFileSync(join(folder, 'Lore.md'), 'Old stories by the fire.\n')
  writeFileSync(join(folder, 'Camp.md'), '# Camp\n\n![[Campfire.png]]\n\nBeware [[@Goblin]].\n\n![[Lore]]\n\n![[@Goblin]]')
  const read = () => readFileSync(join(folder, 'Camp.md'), 'utf8')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Camp', exact: true }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      const image = editor.getByRole('img', { name: 'Campfire.png' })
      const card = editor.locator('.note-library-embed')
      const note = editor.locator('.note-embed', { hasText: 'Old stories' })
      const raw = (text: string) => editor.locator('.cm-line', { hasText: text })
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300)
      await expect(card).toHaveCount(1)
      await expect(raw('![[')).toHaveCount(0)

      // The image line: its text to edit, the image under it.
      await editor.getByRole('heading', { level: 1 }).click()
      await dm.keyboard.press('Control+Home')
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('ArrowDown')
      await expect(raw('![[Campfire.png]]')).toBeVisible()
      await expect(image).toHaveCount(1)
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300)
      await expectUnder(image, raw('![[Campfire.png]]'))

      // A plain link being edited adds nothing under it.
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('End')
      await dm.keyboard.press('ArrowLeft')
      await expect(raw('[[@Goblin]].')).toBeVisible()
      await expect(raw('![[Campfire.png]]')).toHaveCount(0)
      await expect(card).toHaveCount(1)

      // ArrowDown lands on the embedded Note's line (not past it): its text shows; ArrowUp from below lands there too.
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('ArrowDown')
      await expect(raw('![[Lore]]')).toBeVisible()
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('ArrowDown')
      await expect(raw('![[@Goblin]]')).toBeVisible()
      await expect(raw('![[Lore]]')).toHaveCount(0)
      await dm.keyboard.press('ArrowUp')
      await dm.keyboard.press('ArrowUp')
      await expect(raw('![[Lore]]')).toBeVisible()
      await dm.keyboard.press('ArrowUp')
      await dm.keyboard.press('ArrowUp')
      await dm.keyboard.press('End')
      await dm.keyboard.press('ArrowLeft')
      await expect(raw('[[@Goblin]].')).toBeVisible()
      await expect(raw('![[Lore]]')).toHaveCount(0)

      // An embedded Note, by a click on its frame.
      await note.getByText('Old stories').click()
      await expect(raw('![[Lore]]')).toBeVisible()
      await expect(note).toHaveCount(1)
      await expectUnder(note, raw('![[Lore]]'))

      // The Library card on the last line; it follows the typing, "not found" while the name is wrong.
      await dm.keyboard.press('Control+End')
      await expect(raw('![[@Goblin]]')).toBeVisible()
      await expect(raw('![[Lore]]')).toHaveCount(0)
      await expect(card).toHaveCount(1)
      await expectUnder(card, raw('![[@Goblin]]'))
      if (shots) await drawer.screenshot({ path: join(shots, 'embed-while-editing.png') })
      await dm.keyboard.press('ArrowLeft')
      await dm.keyboard.press('ArrowLeft')
      await dm.keyboard.type('x')
      await expect(editor.locator('.note-embed-missing')).toContainText('Not in Library: @Goblinx')
      await dm.keyboard.press('Backspace')
      await expect(card).toHaveCount(1)
      await expect(card).toContainText('Goblin')

      // A click on the card adds no line; one below it types on a new last line, and the card shows alone again.
      const lines = await editor.locator('.cm-line').count()
      const box = (await card.boundingBox())!
      await dm.mouse.click(box.x + box.width / 2, box.y + box.height - 10)
      await expect(editor.locator('.cm-line')).toHaveCount(lines)
      // On a smaller screen the Note is longer than the drawer: scroll to its end, where room is kept under the card.
      await drawer.locator('.notes-body').evaluate((el) => el.scrollTo(0, el.scrollHeight))
      const under = (await card.boundingBox())!
      const body = (await drawer.locator('.notes-body').boundingBox())!
      expect(body.y + body.height - (under.y + under.height)).toBeGreaterThan(120)
      await dm.mouse.click(under.x + 40, body.y + body.height - 60)
      await expect(raw('![[@Goblin]]')).toHaveCount(0)
      await expect(card).toHaveCount(1)
      await dm.keyboard.type('After.')
      await dm.keyboard.press('Control+s')
      await expect.poll(read).toBe('# Camp\n\n![[Campfire.png]]\n\nBeware [[@Goblin]].\n\n![[Lore]]\n\n![[@Goblin]]\nAfter.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
