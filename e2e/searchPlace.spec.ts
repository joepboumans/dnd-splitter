import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { box, inside, right, windowBox, type Box } from './boxes'
import { closeLibrary, libraryDrawer, openLibrary, pickTool, selectedDetails, toolButton } from './dmPanels'
import { clickMap, openNarrowCombatTracker, resizeDm, settled, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

const LONG_NAME = 'The Exceedingly Long-Winded Conflagration of the Ninth Archmage of Candlekeep, Revised and Expanded Edition'

const searchBox = (dm: Page) => dm.getByRole('dialog', { name: 'Search all', exact: true })

/** Opens Search all and types `query`; returns its first row, once that names `first`. */
async function searchFor(dm: Page, query: string, first = query) {
  await dm.keyboard.press('Control+Space')
  await searchBox(dm).getByRole('combobox').fill(query)
  const row = searchBox(dm).getByRole('option').first()
  await expect(row).toContainText(first)
  await expect(row).toHaveAttribute('aria-selected', 'true')
  return row
}

interface Placed {
  tokens: string[]
  markers: string[]
  origins: { x: number; y: number }[]
  recent: readonly string[]
}

/** A 700 x 700 Map; `placed` reads what is on it, and the Recent Spells. */
async function arena(dm: Page) {
  await openNarrowCombatTracker(dm)
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    const seen = window as unknown as { placed: Placed }
    api.onDmModel((m) => (seen.placed = { tokens: m.tokens.map((t) => t.name), markers: m.effectMarkers.filter((e) => !e.placer).map((e) => e.label), origins: m.effectMarkers.map((e) => e.origin), recent: m.recentSpells }))
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  }, [...solidPng(700, 700, [40, 60, 40])])
  return { placed: () => dm.evaluate(() => (window as unknown as { placed: Placed }).placed) }
}

// The button and the key (#343) do the same: `place` is how the DM asks for it on the picked row.
const WAYS: [string, (dm: Page, name: string) => Promise<void>][] = [
  ['the Place button', (dm, name) => searchBox(dm).getByRole('button', { name: `Place ${name}`, exact: true }).click()],
  ['Ctrl+Enter', (dm) => dm.keyboard.press('Control+Enter')],
]

for (const [way, place] of WAYS) {
  test(`${way} in Search all places a Stat Block: the search closes, a click on the Map puts the Token there, Esc stops (#343)`, () =>
    withApp(async (_app, dm) => {
      const { placed } = await arena(dm)
      await searchFor(dm, 'Goblin')
      await place(dm, 'Goblin')
      await expect(searchBox(dm)).toHaveCount(0)
      // Neither its Note window nor the Library opens.
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
      await expect(dm.getByRole('dialog', { name: /^Note window/ })).toHaveCount(0)
      await expect(libraryDrawer(dm)).toHaveCount(0)

      await clickMap(dm, 245, 245)
      await expect.poll(placed).toMatchObject({ tokens: ['Goblin 1'] })
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await clickMap(dm, 455, 455)
      await expect.poll(placed).toMatchObject({ tokens: ['Goblin 1'] })
    }))
}

for (const [way, place] of WAYS) {
  test(`${way} in Search all places a Spell as the Spell search does: from the caster, back to the tool before on Esc, and in the Recent Spells (#343)`, () =>
    withApp(async (_app, dm) => {
      const { placed } = await arena(dm)
      // A built-in Spell. The caster is the selected Token.
      await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addToken', statBlock: { id: 'mage', name: 'Mage', size: 'medium', ac: 12, hp: 40, speed: '30 ft.' }, at: { x: 105, y: 385 } }))
      await expect.poll(placed).toMatchObject({ tokens: ['Mage 1'] })
      await clickMap(dm, 105, 385)
      await expect(selectedDetails(dm)).toContainText('Mage')
      await pickTool(dm, 'Ruler')

      // Esc before placing: back to the Ruler, nothing placed.
      await searchFor(dm, 'Burning Hands')
      await place(dm, 'Burning Hands')
      await expect(searchBox(dm)).toHaveCount(0)
      await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'false')
      await expect(dm.getByRole('dialog', { name: /^Note window/ })).toHaveCount(0)
      await expect(libraryDrawer(dm)).toHaveCount(0)
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'true')
      expect(await placed()).toMatchObject({ markers: [], recent: [] })

      await searchFor(dm, 'Burning Hands')
      await place(dm, 'Burning Hands')
      await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'false')
      await clickMap(dm, 455, 385)
      await expect.poll(placed).toMatchObject({ markers: ['Burning Hands'], recent: ['Burning Hands'] })
      // The cone starts at the Mage, not at the mouse.
      const [origin] = (await placed()).origins
      expect(Math.hypot(origin.x - 105, origin.y - 385)).toBeLessThanOrEqual(71)
    }))
}

test('a Note, Image, Lair Actions or Condition has no Place in Search all, and Ctrl+Enter leaves the search open; Esc cancels placing also when a Note had the cursor (#343)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-search-place-e2e-'))
  writeFileSync(join(folder, 'Zorblax.md'), '# Zorblax\n\nThe zorblax sleeps.\n')
  writeFileSync(join(folder, 'Zorblax.png'), solidPng(8, 8, [90, 40, 40]))
  try {
    await withApp(async (_app, dm) => {
      await arena(dm)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.evaluate(() => window.dndSplitter.library({ type: 'createLairActions', lairActions: { name: 'Zorblax Lair', actions: [{ name: 'Quake', text: 'The floor shakes.' }] } }))
      // The Library is read again when its drawer closes.
      await openLibrary(dm)
      await closeLibrary(dm)
      const search = searchBox(dm)
      const options = search.getByRole('option')
      const noteWindows = dm.getByRole('dialog', { name: /^Note window/ })

      await searchFor(dm, 'zorblax', 'Zorblax')
      await search.getByRole('button', { name: 'All text' }).click()
      // The Note, its heading and its line, the Image and the Lair Actions.
      await expect(options).toHaveCount(5)
      await expect(search.getByRole('button', { name: /^Place/ })).toHaveCount(0)
      for (let i = 0; i < 5; i++) {
        await expect(options.nth(i)).toHaveAttribute('aria-selected', 'true')
        await dm.keyboard.press('Control+Enter')
        await dm.keyboard.press('ArrowDown')
      }
      await search.getByRole('combobox').fill('poisoned')
      await expect(options.first()).toContainText('Condition')
      await expect(options.first().getByRole('button')).toHaveCount(0)
      await dm.keyboard.press('Control+Enter')
      await expect(search).toBeVisible()
      await expect(noteWindows).toHaveCount(0)
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')

      // The cursor was in a Note window: Esc still cancels the placing, and the window stays.
      await search.getByRole('combobox').fill('zorblax')
      await expect(options.first()).toContainText('Note')
      await dm.keyboard.press('Enter')
      const note = noteWindows.getByRole('textbox', { name: 'Note text' })
      await note.click()
      await expect(note).toBeFocused()
      await searchFor(dm, 'Fireball')
      await dm.keyboard.press('Control+Enter')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await expect(noteWindows).toHaveCount(1)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('Place in Search all looks like the Library’s, first in its row, with every name lined up, long ones cut short, at 1280x800 (#343)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-search-place-e2e-'))
  writeFileSync(join(folder, 'Goblin plans.md'), '# Ambush\n')
  try {
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      await arena(dm)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.evaluate((name) => window.dndSplitter.library({ type: 'createSpell', spell: { name, shape: 'cone', size: 15 } }), LONG_NAME)
      const library = await openLibrary(dm)
      const look = (l: Locator) =>
        l.evaluate((el) => {
          const { backgroundColor, color, borderRadius, width, height } = getComputedStyle(el)
          return { backgroundColor, color, borderRadius, width, height }
        })
      const inLibrary = await look(library.getByRole('button', { name: 'Place Goblin', exact: true }))
      await closeLibrary(dm)

      const search = searchBox(dm)
      const options = search.getByRole('option')
      await dm.keyboard.press('Control+Space')
      // The hint is on one line, whole, in the box.
      const hint = search.getByText('Enter opens in a floating window · Shift+Enter in the panel · Ctrl+Enter places · Tab switches Headings / All text', { exact: true })
      await settled(dm)
      const lines = await hint.evaluate((el) => {
        const text = document.createRange()
        text.selectNodeContents(el)
        return { rects: text.getClientRects().length, cut: el.scrollWidth > el.clientWidth }
      })
      expect(lines).toEqual({ rects: 1, cut: false })
      expect(inside(await box(hint), await box(search))).toBe(true)

      const checkRows = async () => {
        const list = await box(search.getByRole('listbox', { name: 'Found' }))
        const rows = await options.all()
        const seen: { row: Box; name: Box; place: boolean }[] = []
        for (const option of rows) {
          const row = await box(option)
          const name = await box(option.locator('.note-search-name'))
          const kind = await box(option.locator('.note-search-kind'))
          const place = option.getByRole('button', { name: /^Place / })
          const placeable = (await place.count()) > 0
          expect(inside(name, row) && inside(kind, row)).toBe(true)
          expect(right(row)).toBeLessThanOrEqual(right(list) + 0.5)
          expect(right(name)).toBeLessThanOrEqual(kind.x)
          if (placeable) {
            const at = await box(place)
            expect(inside(at, row)).toBe(true)
            expect(right(at)).toBeLessThanOrEqual(name.x)
          }
          seen.push({ row, name, place: placeable })
        }
        for (const [i, { row, name }] of seen.entries()) {
          // Every name starts at the same place, with a Place before it or not, and every row is as tall.
          expect(name.x).toBeCloseTo(seen[0].name.x, 0)
          expect(row.height).toBeCloseTo(seen[0].row.height, 0)
          if (i > 0) expect(row.y).toBeGreaterThanOrEqual(seen[i - 1].row.y + seen[i - 1].row.height - 0.5)
        }
        return seen
      }

      await search.getByRole('combobox').fill('gobl')
      await expect(options.filter({ hasText: 'Goblin plans' })).toHaveCount(1)
      const mixed = await checkRows()
      expect(new Set(mixed.map((r) => r.place))).toEqual(new Set([true, false]))
      const place = search.getByRole('button', { name: 'Place Goblin', exact: true })
      expect(await look(place)).toEqual(inLibrary)
      expect((await box(place)).width).toBeGreaterThan(20)
      expect((await box(place.locator('svg'))).width).toBeCloseTo(14, 0)
      expect(inside(await box(search), await windowBox(dm))).toBe(true)
      if (shots) await dm.screenshot({ path: `${shots}/search-place-rows.png` })

      // A long name ends in "…", so its kind and its Place stay whole.
      await search.getByRole('combobox').fill('of the')
      await expect(options.first()).toContainText('Exceedingly')
      await checkRows()
      const name = options.first().locator('.note-search-name')
      expect(await name.evaluate((el) => ({ cut: el.scrollWidth > el.clientWidth, end: getComputedStyle(el).textOverflow }))).toEqual({ cut: true, end: 'ellipsis' })
      if (shots) await search.screenshot({ path: `${shots}/search-place-long-name.png` })

      // Place works on a row that is not the picked one too.
      await search.getByRole('combobox').fill('gobl')
      await expect(options.first()).toContainText('Goblin plans')
      await place.click()
      await expect(search).toHaveCount(0)
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
      await settled(dm)
      if (shots) await dm.screenshot({ path: `${shots}/search-placing.png` })
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
