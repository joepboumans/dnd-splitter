import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { showTableViewWindow, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** The hover card's width, background and whether it sits inside the window, measured on CodeMirror's tooltip box around it. */
const cardLook = (card: Locator) =>
  card.evaluate((section) => {
    const el = section.closest('.cm-tooltip')!
    const box = el.getBoundingClientRect()
    return {
      width: box.width,
      background: getComputedStyle(el).backgroundColor,
      inside: box.left >= 0 && box.top >= 0 && box.right <= innerWidth && box.bottom <= innerHeight,
    }
  })

async function hoverGoblin(dm: Page, editor: Locator): Promise<Locator> {
  await dm.mouse.move(0, 0)
  await editor.getByRole('link', { name: 'Goblin', exact: true }).hover()
  const card = dm.locator('.note-library-preview')
  await expect(card).toContainText('Armor Class')
  return card
}

test('the Library hover card looks the same in the docked Notes drawer as in a Note window: bounded, in the Theme’s colour and on screen (#334)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-polish-e2e-'))
  writeFileSync(join(folder, 'Plans.md'), '# Plans\n\nBeware [[@Goblin]].\n')
  try {
    await withApp(async (_app, dm) => {
      const png = [...solidPng(700, 700, [60, 90, 60])]
      await dm.evaluate(
        async ({ path, bytes }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Marsh' })
          await api.dispatch({ type: 'addNotePin', path: 'Plans.md', x: 350, y: 350 })
        },
        { path: folder, bytes: png },
      )
      const panel = 'rgb(24, 24, 37)'

      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await expect(drawer).toHaveClass(/docked/)
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Plans' }).click()
      const inDrawer = await cardLook(await hoverGoblin(dm, drawer.getByRole('textbox', { name: 'Note text' })))
      if (shots) await dm.screenshot({ path: join(shots, 'drawer-hover-card.png') })
      expect(inDrawer.width).toBeLessThanOrEqual(400)
      expect(inDrawer.background).toBe(panel)
      expect(inDrawer.inside).toBe(true)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()

      await dm.getByRole('button', { name: 'Note Pin Plans' }).click()
      const win = dm.getByRole('dialog', { name: 'Note window Plans' })
      const inWindow = await cardLook(await hoverGoblin(dm, win.getByRole('textbox', { name: 'Note text' })))
      expect(inWindow.width).toBeLessThanOrEqual(400)
      expect(inWindow.background).toBe(panel)
      expect(inWindow.inside).toBe(true)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

/** Clicks well below the last line of the Note in `pane`, near the bottom of its scrolling `body` (above its padding). */
async function clickBelow(dm: Page, pane: Locator, body: string): Promise<void> {
  const last = (await pane.locator('.cm-line').last().boundingBox())!
  const box = (await pane.locator(body).boundingBox())!
  expect(box.y + box.height - (last.y + last.height)).toBeGreaterThan(160)
  await dm.mouse.click(last.x + 40, box.y + box.height - 60)
}

test('a click below a Note\'s last line puts the cursor on an empty last line, adding one after text, in the drawer and a Note window (#334)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-polish-e2e-'))
  writeFileSync(join(folder, 'Short.md'), '# Short\n\nLast line.')
  writeFileSync(join(folder, 'Pinned.md'), '# Pinned\n\nText.')
  const read = (name: string) => readFileSync(join(folder, name), 'utf8')
  try {
    await withApp(async (_app, dm) => {
      const png = [...solidPng(700, 700, [60, 90, 60])]
      await dm.evaluate(
        async ({ path, bytes }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Marsh' })
          await api.dispatch({ type: 'addNotePin', path: 'Pinned.md', x: 350, y: 350 })
        },
        { path: folder, bytes: png },
      )
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Short' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('Short')
      await clickBelow(dm, drawer, '.notes-body')
      await dm.keyboard.type('New line.')
      await dm.keyboard.press('Control+s')
      await expect.poll(() => read('Short.md')).toBe('# Short\n\nLast line.\nNew line.')
      // Below an empty last line: the cursor goes there, no line added.
      await dm.keyboard.press('Enter')
      await editor.getByRole('heading', { level: 1 }).click()
      await clickBelow(dm, drawer, '.notes-body')
      await dm.keyboard.type('Then.')
      await dm.keyboard.press('Control+s')
      await expect.poll(() => read('Short.md')).toBe('# Short\n\nLast line.\nNew line.\nThen.')
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()

      await dm.getByRole('button', { name: 'Note Pin Pinned' }).click()
      const win = dm.getByRole('dialog', { name: 'Note window Pinned' })
      await expect(win.getByRole('textbox', { name: 'Note text' }).getByRole('heading', { level: 1 })).toHaveText('Pinned')
      await clickBelow(dm, win, '.note-window-body')
      await dm.keyboard.type('More.')
      await dm.keyboard.press('Control+s')
      await expect.poll(() => read('Pinned.md')).toBe('# Pinned\n\nText.\nMore.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('below a Note\'s last line a drag still selects and Shift+click extends; a click on an image on the last line adds no line (#334)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-polish-e2e-'))
  writeFileSync(join(folder, 'Short.md'), '# Short\n\nLast line.')
  writeFileSync(join(folder, 'cave.png'), solidPng(240, 160, [40, 90, 160]))
  writeFileSync(join(folder, 'Pic.md'), '# Pic\n\n![[cave.png]]')
  const read = (name: string) => readFileSync(join(folder, name), 'utf8')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      const list = drawer.getByRole('list', { name: 'Notes folder' })
      await list.getByRole('button', { name: 'Short' }).click()
      const editor = drawer.getByRole('textbox', { name: 'Note text' })
      await expect(editor.getByRole('heading', { level: 1 })).toHaveText('Short')

      // Drag from below the last line up to the start of it: selects that line, adds none.
      const last = (await drawer.locator('.cm-line').last().boundingBox())!
      const body = (await drawer.locator('.notes-body').boundingBox())!
      await dm.mouse.move(last.x + 40, body.y + body.height - 60)
      await dm.mouse.down()
      await dm.mouse.move(last.x + 20, last.y + last.height / 2, { steps: 5 })
      await dm.mouse.move(last.x + 1, last.y + last.height / 2, { steps: 5 })
      await dm.mouse.up()
      await dm.keyboard.type('X')
      await dm.keyboard.press('Control+s')
      await expect.poll(() => read('Short.md')).toBe('# Short\n\nX')

      // Shift+click below extends the selection from the cursor to the end.
      await dm.keyboard.press('Control+Home')
      await dm.keyboard.down('Shift')
      await clickBelow(dm, drawer, '.notes-body')
      await dm.keyboard.up('Shift')
      await dm.keyboard.type('Y')
      await dm.keyboard.press('Control+s')
      await expect.poll(() => read('Short.md')).toBe('Y')

      await list.getByRole('button', { name: 'Pic' }).click()
      const image = editor.locator('img.cm-lp-image')
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(240)
      const box = (await image.boundingBox())!
      expect(box.height).toBeGreaterThan(60)
      await expect(drawer.locator('.cm-line')).toHaveCount(3)
      await dm.mouse.click(box.x + box.width / 2, box.y + box.height - 10)
      await expect(drawer.locator('.cm-line')).toHaveCount(3)
      await dm.keyboard.press('Control+s')
      await expect.poll(() => read('Pic.md')).toBe('# Pic\n\n![[cave.png]]')
      if (shots) await drawer.screenshot({ path: join(shots, 'note-click-image-last-line.png') })
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('a Handout shows each embedded Note framed under its name, with its images, as the Note window does, one made since the Map listed the Notes folder too (#334)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-polish-e2e-'))
  writeFileSync(join(folder, 'Campfire.png'), solidPng(300, 200, [220, 120, 40]))
  writeFileSync(join(folder, 'Testing.md'), '# Hello\n\ntext\n')
  writeFileSync(join(folder, 'Aaa.md'), '![[Testing]]\n![[Images]]\nAAAA [site](https://example.com) [[Testing|t]]\n')
  try {
    await withApp(async (app, dm) => {
      const png = [...solidPng(700, 700, [60, 90, 60])]
      await dm.evaluate(
        async ({ path, bytes }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Camp' })
          await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
          await api.dispatch({ type: 'addNotePin', path: 'Aaa.md', x: 350, y: 350 })
        },
        { path: folder, bytes: png },
      )
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      await dm.getByRole('button', { name: 'Note Pin Aaa' }).click()
      const win = dm.getByRole('dialog', { name: 'Note window Aaa' })
      // Images is made from its Embed here, after the Map's pins listed the Notes folder.
      await win.locator('.note-embed').getByRole('button', { name: 'Create' }).click()
      await expect(dm.getByRole('dialog', { name: 'Note window Images' })).toBeVisible()
      writeFileSync(join(folder, 'Images.md'), '# Fire\n\n![[Campfire.png]]\n')
      await dm.getByRole('dialog', { name: 'Note window Images' }).getByRole('button', { name: 'Back' }).click()
      await expect(win.locator('.note-embed img')).toBeVisible()
      await expect(win.locator('.note-embed')).toHaveCount(2)
      await win.getByRole('button', { name: 'Show to players' }).click()
      await dm.getByRole('button', { name: /^Send/ }).click()

      const card = player.locator('#handouts .handout-card')
      const frames = card.locator('.note-embed')
      await expect(frames).toHaveCount(2)
      await expect(frames.nth(0).locator('.note-embed-title')).toHaveText('Testing')
      await expect(frames.nth(0).getByRole('heading', { name: 'Hello' })).toBeVisible()
      await expect(frames.nth(1).locator('.note-embed-title')).toHaveText('Images')
      await expect(frames.nth(1).getByRole('heading', { name: 'Fire' })).toBeVisible()
      await expect.poll(() => frames.nth(1).locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300)
      await expect(frames.nth(1).locator('img')).toBeInViewport()
      await expect(card).toContainText('AAAA')
      // Cut down to plain formatting: no attribute but an Embed's frame and title class and an image's, no empty paragraph.
      const left = await card.locator('.note').evaluate((note) =>
        [...note.querySelectorAll('*')].flatMap((el) => [
          ...[...el.attributes].filter((a) => !(a.name === 'class' && /^(note-embed|note-embed-title)$/.test(a.value)) && !(el.tagName === 'IMG' && ['data-image', 'alt', 'src'].includes(a.name))).map((a) => `${el.tagName} ${a.name}=${a.value}`),
          ...(el.tagName === 'P' && !el.childNodes.length ? ['empty P'] : []),
        ]),
      )
      expect(left).toEqual([])
      await expect(card).toContainText('AAAA site t')
      if (shots) await card.screenshot({ path: join(shots, 'player-handout-nested-image.png') })
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
