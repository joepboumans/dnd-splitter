import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { box, inside, right, windowBox, type Box } from './boxes'
import { closeVault, combatTabs, detailsTab, openNotes, openVault, openTableViewSettings, pickTool, selectedDetails, toolButton, turnBox, turnTab, vaultPlace, vaultRow, vaultWindow } from './dmPanels'
import { clickMap, mapPoint, openNarrowCombatTracker, resizeDm, settled, startCombat, withApp } from './electronApp'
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
  sizes: number[]
  origins: { x: number; y: number }[]
  recent: readonly string[]
  ruler: boolean
}

/** A 700 x 700 Map; `placed` reads what is on it, and the Recent Spells. */
async function arena(dm: Page) {
  await openNarrowCombatTracker(dm)
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    const seen = window as unknown as { placed: Placed }
    api.onDmModel((m) => (seen.placed = { tokens: m.tokens.map((t) => t.name), markers: m.effectMarkers.filter((e) => !e.placer).map((e) => e.label), sizes: m.effectMarkers.map((e) => e.sizeFt), origins: m.effectMarkers.map((e) => e.origin), recent: m.recentSpells, ruler: !!m.ruler }))
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  }, [...solidPng(700, 700, [40, 60, 40])])
  return { placed: () => dm.evaluate(() => (window as unknown as { placed: Placed }).placed) }
}

/** Puts a Mage on the Map, not selected. */
async function addMage(dm: Page, x: number, y: number) {
  await dm.evaluate((at) => window.dndSplitter.dispatch({ type: 'addToken', statBlock: { id: 'mage', name: 'Mage', size: 'medium', ac: 12, hp: 40, speed: '30 ft.' }, at }), { x, y })
}

/** Waits until every Command the DM View sent so far is done: the Token added here comes after them. */
async function afterEveryCommand(dm: Page, placed: () => Promise<Placed>) {
  await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'addToken', statBlock: { id: 'last', name: 'Last', size: 'medium', ac: 10, hp: 1, speed: '30 ft.' }, at: { x: 665, y: 665 } }))
  await expect.poll(async () => (await placed()).tokens).toContain('Last 1')
}

/** How far the last placed Effect Marker starts from a point of the Map, in Squares. */
async function squaresFrom(placed: () => Promise<Placed>, x: number, y: number) {
  const origin = (await placed()).origins.at(-1)!
  return Math.hypot(origin.x - x, origin.y - y) / 70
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
      // Neither its Item window nor the Vault opens.
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
      await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(0)
      await expect(vaultWindow(dm)).toHaveCount(0)

      await clickMap(dm, 245, 245)
      await expect.poll(placed).toMatchObject({ tokens: ['Goblin 1'] })
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      // The next click on the Map selects the Goblin, and nothing more is placed.
      await clickMap(dm, 245, 245)
      await expect(selectedDetails(dm)).toContainText('Goblin')
      await afterEveryCommand(dm, placed)
      expect((await placed()).tokens).toEqual(['Goblin 1', 'Last 1'])
    }))
}

for (const [way, place] of WAYS) {
  test(`${way} in Search all places a Spell as the Spell search does: from the caster, back to the tool before on Esc, and in the Recent Spells (#343)`, () =>
    withApp(async (_app, dm) => {
      const { placed } = await arena(dm)
      // A built-in Spell. The caster is the selected Token.
      await addMage(dm, 105, 385)
      await expect.poll(placed).toMatchObject({ tokens: ['Mage 1'] })
      await clickMap(dm, 105, 385)
      await expect(selectedDetails(dm)).toContainText('Mage')
      await pickTool(dm, 'Ruler')

      // Esc before placing: back to the Ruler, nothing placed.
      await searchFor(dm, 'Burning Hands')
      await place(dm, 'Burning Hands')
      await expect(searchBox(dm)).toHaveCount(0)
      await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'false')
      await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(0)
      await expect(vaultWindow(dm)).toHaveCount(0)
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'true')
      // The mouse measures again on the Map, and nothing is placed.
      const [from, to] = [await mapPoint(dm, 245, 175), await mapPoint(dm, 455, 175)]
      await dm.mouse.move(from.x, from.y)
      await dm.mouse.down()
      await dm.mouse.move(to.x, to.y, { steps: 4 })
      await dm.mouse.up()
      await expect.poll(async () => (await placed()).ruler).toBe(true)
      await afterEveryCommand(dm, placed)
      expect(await placed()).toMatchObject({ markers: [], recent: [] })
      // The Mage casts again.
      await pickTool(dm, 'Select')
      await clickMap(dm, 105, 385)
      await expect(selectedDetails(dm)).toContainText('Mage')
      await pickTool(dm, 'Ruler')

      await searchFor(dm, 'Burning Hands')
      await place(dm, 'Burning Hands')
      await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'false')
      await clickMap(dm, 455, 385)
      await expect.poll(placed).toMatchObject({ markers: ['Burning Hands'], recent: ['Burning Hands'] })
      // The cone starts at the Mage, not at the mouse.
      expect(await squaresFrom(placed, 105, 385)).toBeLessThanOrEqual(1.01)
    }))
}

test('in Combat with nothing selected, a Spell from Search all starts at the Token whose turn it is (#343)', () =>
  withApp(async (_app, dm) => {
    const { placed } = await arena(dm)
    await addMage(dm, 105, 385)
    await expect.poll(placed).toMatchObject({ tokens: ['Mage 1'] })
    await startCombat(dm)
    await expect(selectedDetails(dm)).toHaveCount(0)
    await searchFor(dm, 'Burning Hands')
    await dm.keyboard.press('Control+Enter')
    await expect(searchBox(dm)).toHaveCount(0)
    await clickMap(dm, 455, 385)
    await expect.poll(placed).toMatchObject({ markers: ['Burning Hands'] })
    expect(await squaresFrom(placed, 105, 385)).toBeLessThanOrEqual(1.01)
  }))

test('in Combat, placing from Search all leaves the open tab and the selection alone; the area placed is selected, so the turn shows (#343, #391)', () =>
  withApp(async (_app, dm) => {
    const { placed } = await arena(dm)
    await addMage(dm, 105, 385)
    await addMage(dm, 105, 105)
    await expect.poll(async () => (await placed()).tokens).toEqual(['Mage 1', 'Mage 2'])
    await startCombat(dm)
    await clickMap(dm, 105, 385)
    await expect(detailsTab(dm)).toHaveText('Mage 1')
    const start = async (name: string) => {
      await searchFor(dm, name)
      await dm.keyboard.press('Control+Enter')
      await expect(searchBox(dm)).toHaveCount(0)
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
    }
    /** Mage 1 is selected, with this tab open and its content under it. */
    const onTab = async (tab: 'turn' | 'details') => {
      await expect(detailsTab(dm)).toHaveText('Mage 1')
      await expect(turnTab(dm)).toHaveAttribute('aria-selected', String(tab === 'turn'))
      await expect(detailsTab(dm)).toHaveAttribute('aria-selected', String(tab === 'details'))
      await expect(turnBox(dm)).toHaveCount(tab === 'turn' ? 1 : 0)
      await expect(selectedDetails(dm)).toHaveCount(tab === 'details' ? 1 : 0)
    }
    /** Nothing with Details is selected: only the turn, without tabs. */
    const onlyTheTurn = async () => {
      await expect(combatTabs(dm)).toHaveCount(0)
      await expect(turnBox(dm)).toBeVisible()
      await expect(selectedDetails(dm)).toHaveCount(0)
    }

    // A Spell, from either tab: one Esc ends the placing, the next the selection.
    for (const tab of ['details', 'turn'] as const) {
      await clickMap(dm, 105, 385)
      await onTab('details')
      if (tab === 'turn') await turnTab(dm).click()
      await start('Burning Hands')
      await onTab(tab)
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await onTab(tab)
      await dm.keyboard.press('Escape')
      await onlyTheTurn()
    }

    // Placed, its Effect Marker is selected in the caster's place.
    await clickMap(dm, 105, 385)
    await start('Burning Hands')
    await clickMap(dm, 455, 385)
    await expect.poll(placed).toMatchObject({ markers: ['Burning Hands'] })
    expect(await squaresFrom(placed, 105, 385)).toBeLessThanOrEqual(1.01)
    await onlyTheTurn()
    await dm.keyboard.press('Escape')

    // A Stat Block's Tokens join the fight without being selected; a click on one shows its Details.
    await clickMap(dm, 105, 385)
    await turnTab(dm).click()
    await start('Goblin')
    await onTab('turn')
    await clickMap(dm, 595, 105)
    await expect.poll(async () => (await placed()).tokens).toEqual(['Mage 1', 'Mage 2', 'Goblin 1'])
    await onTab('turn')
    // Esc leaves Place Token with nothing selected, as after the Library's Place.
    await dm.keyboard.press('Escape')
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await onlyTheTurn()
    await clickMap(dm, 595, 105)
    await expect(detailsTab(dm)).toHaveText('Goblin 1')
    await expect(detailsTab(dm)).toHaveAttribute('aria-selected', 'true')
  }))

test('placing from Search all while placing starts over with the new item, and one Esc ends it (#343)', () =>
  withApp(async (_app, dm) => {
    const { placed } = await arena(dm)
    const start = async (name: string) => {
      await searchFor(dm, name)
      await dm.keyboard.press('Control+Enter')
      await expect(searchBox(dm)).toHaveCount(0)
    }
    const inHand = (tool: 'Select' | 'Ruler') => expect(toolButton(dm, tool)).toHaveAttribute('aria-pressed', 'true')
    /** What is being placed, as the options above the Hotbar say it. */
    const placing = (options: 'Place Token' | 'Place Area') => expect(dm.getByRole('region', { name: `${options} options` })).toBeVisible()

    // A Spell over a Stat Block: Esc goes to Select, not to placing Tokens with nothing to place.
    await start('Goblin')
    await placing('Place Token')
    await start('Fireball')
    await placing('Place Area')
    await dm.keyboard.press('Escape')
    await inHand('Select')
    await start('Goblin')
    await placing('Place Token')
    await start('Fireball')
    await placing('Place Area')
    await clickMap(dm, 245, 245)
    await expect.poll(placed).toMatchObject({ tokens: [], markers: ['Fireball'] })
    await dm.keyboard.press('Escape')
    await inHand('Select')

    // A Stat Block over a Spell.
    await start('Fireball')
    await placing('Place Area')
    await start('Goblin')
    await placing('Place Token')
    await clickMap(dm, 525, 525)
    await expect.poll(placed).toMatchObject({ tokens: ['Goblin 1'], markers: ['Fireball'] })
    await dm.keyboard.press('Escape')
    await inHand('Select')

    // A Spell over a Spell: Esc goes to the tool used before the first.
    await pickTool(dm, 'Ruler')
    await start('Fireball')
    await placing('Place Area')
    await start('Burning Hands')
    await dm.keyboard.press('Escape')
    await inHand('Ruler')
    await afterEveryCommand(dm, placed)
    expect(await placed()).toMatchObject({ tokens: ['Goblin 1', 'Last 1'], markers: ['Fireball'] })
  }))

for (const [name, open] of [['at Stat Blocks', (dm: Page) => openVault(dm, 'Stat Blocks')], ['at Notes', async (dm: Page) => (await openNotes(dm), vaultWindow(dm))]] as const) {
  test(`with the Vault open ${name}, placing from Search all leaves it open; Esc ends the placing first, then closes it (#343)`, () =>
    withApp(async (_app, dm) => {
      const { placed } = await arena(dm)
      const vault = await open(dm)
      await searchFor(dm, 'Goblin')
      await dm.keyboard.press('Control+Enter')
      await expect(searchBox(dm)).toHaveCount(0)
      await expect(vault).toBeVisible()
      await clickMap(dm, 105, 245)
      await expect.poll(placed).toMatchObject({ tokens: ['Goblin 1'] })
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await expect(vault).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(vault).toHaveCount(0)
    }))
}

for (const [kind, item] of [['Stat Block', 'Goblin'], ['Spell', 'Fireball']]) {
  test(`placing a ${kind} from Search all closes the Fog Edge and Backdrop menu, so one Esc ends the placing (#343)`, () =>
    withApp(async (_app, dm) => {
      await arena(dm)
      await (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
      const menu = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
      await expect(menu).toBeVisible()
      await searchFor(dm, item)
      await dm.keyboard.press('Control+Enter')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
      await expect(menu).toHaveCount(0)
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    }))
}

test('two Spells with one name show their source in Search all, as in the Vault, and Place says which (#343)', () =>
  withApp(async (_app, dm) => {
    const { placed } = await arena(dm)
    await dm.evaluate(async () => {
      await window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Zorb Burst', shape: 'sphere', size: 20, source: 'XPHB' } })
      await window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Zorb Burst', shape: 'sphere', size: 10, source: 'Homebrew' } })
    })
    // The Library is read again when the Vault opens.
    await openVault(dm, 'Spells')
    for (const source of ['XPHB', 'Homebrew']) await expect(vaultRow(dm, `Zorb Burst · ${source}`)).toHaveCount(1)
    await closeVault(dm)
    await searchFor(dm, 'zorb burst', 'Zorb Burst')
    const search = searchBox(dm)
    const options = search.getByRole('option')
    await expect(options).toHaveCount(2)
    for (const title of ['Zorb Burst · XPHB', 'Zorb Burst · Homebrew']) {
      const row = options.filter({ hasText: title })
      const name = row.getByText(title, { exact: true })
      await expect(name).toBeVisible()
      expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await expect(row.getByRole('button', { name: `Place ${title}`, exact: true })).toBeVisible()
    }
    await settled(dm)
    if (shots) await search.screenshot({ path: `${shots}/search-place-same-name.png` })
    await search.getByRole('button', { name: 'Place Zorb Burst · Homebrew', exact: true }).click()
    await clickMap(dm, 245, 245)
    await expect.poll(placed).toMatchObject({ markers: ['Zorb Burst'], sizes: [10], recent: ['Zorb Burst'] })
  }))

test('a Note, Image, Lair Actions or Condition has no Place in Search all, and Ctrl+Enter leaves the search open; Esc cancels placing also when a Note had the cursor (#343)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-search-place-e2e-'))
  writeFileSync(join(folder, 'Zorblax.md'), '# Zorblax\n\nThe zorblax sleeps.\n')
  writeFileSync(join(folder, 'Zorblax.png'), solidPng(8, 8, [90, 40, 40]))
  try {
    await withApp(async (_app, dm) => {
      await arena(dm)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.evaluate(() => window.dndSplitter.library({ type: 'createLairActions', lairActions: { name: 'Zorblax Lair', actions: [{ name: 'Quake', text: 'The floor shakes.' }] } }))
      // The Library is read again when the Vault opens.
      await openVault(dm, 'Lair Actions')
      await expect(vaultRow(dm, 'Zorblax Lair')).toBeVisible()
      await closeVault(dm)
      const search = searchBox(dm)
      const options = search.getByRole('option')
      const itemWindows = dm.getByRole('dialog', { name: /^Item window / })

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
      await expect(itemWindows).toHaveCount(0)
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')

      // The cursor was in the Reading window: Esc still cancels the placing, and the window stays.
      await search.getByRole('combobox').fill('zorblax')
      await expect(options.first()).toContainText('Note')
      await dm.keyboard.press('Enter')
      const note = itemWindows.getByRole('textbox', { name: 'Note text' })
      await note.click()
      await expect(note).toBeFocused()
      await searchFor(dm, 'Fireball')
      await dm.keyboard.press('Control+Enter')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await expect(itemWindows).toHaveCount(1)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('one Esc ends only a placing from Search all, also with the focus in an Item window, which stays; the next closes it (#343, #394)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-search-place-e2e-'))
  writeFileSync(join(folder, 'Zorblax.md'), '# Zorblax\n\nThe zorblax sleeps.\n')
  try {
    await withApp(async (_app, dm) => {
      const { placed } = await arena(dm)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const windows = dm.getByRole('dialog', { name: /^Item window / })
      const focused = dm.locator('.item-window:focus-within')
      const text = windows.getByRole('textbox', { name: 'Note text' })
      const inHand = (tool: 'Select' | 'Ruler') => expect(toolButton(dm, tool)).toHaveAttribute('aria-pressed', 'true')

      for (const [item, options] of [['Goblin', 'Place Token'], ['Fireball', 'Place Area']]) {
        for (const kept of [false, true]) {
          const placing = dm.getByRole('region', { name: `${options} options` })
          // The window is open first: the DM places, and the focus goes in its text (the mouse goes through it, #396).
          await searchFor(dm, 'Zorblax')
          await dm.keyboard.press(kept ? 'Shift+Enter' : 'Enter')
          await expect(text).toBeVisible()
          await searchFor(dm, item)
          await dm.keyboard.press('Control+Enter')
          await expect(placing).toBeVisible()
          await text.focus()
          await expect(text).toBeFocused()
          await dm.keyboard.press('Escape')
          await inHand('Select')
          await expect(placing).toHaveCount(0)
          await expect(windows).toHaveCount(1)
          await dm.keyboard.press('Escape')
          await expect(windows).toHaveCount(0)

          // The window opens while placing, and takes the focus.
          await searchFor(dm, item)
          await dm.keyboard.press('Control+Enter')
          await expect(placing).toBeVisible()
          await searchFor(dm, 'Zorblax')
          await dm.keyboard.press(kept ? 'Shift+Enter' : 'Enter')
          await expect(focused).toHaveCount(1)
          await expect(placing).toBeVisible()
          await dm.keyboard.press('Escape')
          await inHand('Select')
          await expect(windows).toHaveCount(1)
          await dm.keyboard.press('Escape')
          await expect(windows).toHaveCount(0)
        }
      }

      // From the Map: the placing, then the Reading window. A Spell goes back to the tool used before.
      await searchFor(dm, 'Zorblax')
      await dm.keyboard.press('Enter')
      await expect(windows).toHaveCount(1)
      await pickTool(dm, 'Ruler')
      await searchFor(dm, 'Fireball')
      await dm.keyboard.press('Control+Enter')
      await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'false')
      await expect(focused).toHaveCount(0)
      await dm.keyboard.press('Escape')
      await inHand('Ruler')
      await expect(windows).toHaveCount(1)
      await dm.keyboard.press('Escape')
      await inHand('Select')
      await expect(windows).toHaveCount(1)
      await dm.keyboard.press('Escape')
      await expect(windows).toHaveCount(0)
      expect(await placed()).toMatchObject({ tokens: [], markers: [] })
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('on a Stat Block or Spell in Search all, Ctrl+click opens it in a window that is kept open, Ctrl+Enter and a Ctrl+click on Place place it (#343, #394)', () =>
  withApp(async (_app, dm) => {
    await arena(dm)
    const windows = dm.getByRole('dialog', { name: /^Item window / })
    for (const [count, item] of [[1, 'Goblin'], [2, 'Fireball']] as const) {
      const row = await searchFor(dm, item)
      await row.locator('.note-search-name').click({ modifiers: ['Control'] })
      await expect(searchBox(dm)).toHaveCount(0)
      const opened = dm.getByRole('dialog', { name: `Item window ${item}`, exact: true })
      await expect(opened.getByRole('button', { name: 'Keep open' })).toHaveAttribute('aria-pressed', 'true')
      await expect(windows).toHaveCount(count)
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')

      for (const place of [
        () => dm.keyboard.press('Control+Enter'),
        () => searchBox(dm).getByRole('button', { name: `Place ${item}`, exact: true }).click({ modifiers: ['Control'] }),
      ]) {
        await searchFor(dm, item)
        await place()
        await expect(searchBox(dm)).toHaveCount(0)
        await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
        await expect(windows).toHaveCount(count)
        await dm.keyboard.press('Escape')
        await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
        await expect(windows).toHaveCount(count)
      }
    }
  }))

test('Place in Search all looks like the Vault’s, last in its row, with every name and kind lined up, long names cut short, at 1280x800 (#343)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-search-place-e2e-'))
  writeFileSync(join(folder, 'Goblin plans.md'), '# Ambush\n')
  try {
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1280, 800)
      await arena(dm)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await dm.evaluate((name) => window.dndSplitter.library({ type: 'createSpell', spell: { name, shape: 'cone', size: 15 } }), LONG_NAME)
      await openVault(dm, 'Stat Blocks')
      const look = (l: Locator) =>
        l.evaluate((el) => {
          const { backgroundColor, color, borderRadius, width, height } = getComputedStyle(el)
          return { backgroundColor, color, borderRadius, width, height }
        })
      const inVault = await look(vaultPlace(dm, 'Goblin'))
      await closeVault(dm)

      const search = searchBox(dm)
      const options = search.getByRole('option')
      await dm.keyboard.press('Control+Space')
      // The hint is on one line, whole, in the box.
      const hint = search.getByText('Enter opens the Reading window · Shift+Enter keeps it open · Ctrl+Enter places · Tab switches Headings / All text', { exact: true })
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
        const seen: { row: Box; name: Box; kind: Box; place: boolean }[] = []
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
            expect(right(kind)).toBeLessThanOrEqual(at.x)
            expect(right(row) - right(at)).toBeLessThan(10)
          }
          // The name is first, flush left.
          expect(name.x - row.x).toBeLessThan(10)
          seen.push({ row, name, kind, place: placeable })
        }
        for (const [i, { row, name, kind }] of seen.entries()) {
          // Every name starts and every kind ends at the same place, with a Place after it or not, and every row is as tall.
          expect(Math.abs(right(kind) - right(seen[0].kind))).toBeLessThan(0.5)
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
      expect(await look(place)).toEqual(inVault)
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
