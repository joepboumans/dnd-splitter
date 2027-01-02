import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import type { StatBlock } from '../src/core/library'
import { apart, bottom, box, inside, onTopAt, right, themeColour, windowBox } from './boxes'
import { closeOnThisMap, closeVault, dock, hotbar, onThisMap, openOnThisMap, openRow, openVault, panelButton, pickTool, selectedDetails, sendBox, toolButton, vaultFilters, vaultFiltersButton, vaultPlace, vaultRow, vaultSearch, vaultSection, vaultWindow, type VaultSectionName, openSettings, settingsPopup } from './dmPanels'
import { clickMap, mapFit, mapFollowed, mapPoint, openNarrowCombatTracker, resizeDm, startCombat, withApp } from './electronApp'
import { dispatch } from './pixels'
import { solidPng } from './pngFixture'

// The Vault (#396): what it lists and finds (#397), how it opens items and places them, and how it floats among the Item windows.

const shots = process.env.E2E_SHOTS
const SIZES = [[1280, 800], [1920, 1080]] as const
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/vault-${name}.png` })))

/** A 1200 x 800 Map with Squares of 50 px. */
async function openMap(dm: Page) {
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
  }, [...solidPng(1200, 800, [40, 60, 40])])
  await expect(dm.locator('.map-tabs')).toContainText('Arena')
  await mapFollowed(dm)
}

/** The names a section lists, in order. */
const listed = (list: Locator) => list.getByRole('button', { name: /^Open / }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!.slice(5)))

for (const size of SIZES)
  test(`the Vault lists every item of each kind in its section, in a narrow window clear of the fixed panels at ${size.join('x')} (#396)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, size[0], size[1])
      await openMap(dm)
      await dm.evaluate(async () => {
        const api = window.dndSplitter
        await api.library({ type: 'createLairActions', lairActions: { name: 'Cave', actions: [{ name: 'Rocks', text: 'They fall.' }, { name: 'Mud', text: 'Slow.' }] } })
        await api.library({ type: 'createSpell', spell: { name: 'Searing Fan', shape: 'cone', size: 10 } })
        await api.library({ type: 'addCustomCondition', entry: { name: 'Marked', description: 'The hunter knows where it is.' } })
      })
      await dm.keyboard.press('l')
      const vault = vaultWindow(dm)
      await expect(vault).toBeVisible()
      await expect(panelButton(dm, 'Vault')).toHaveAttribute('aria-pressed', 'true')

      // Narrow, inside the window, and over no fixed panel.
      const at = await box(vault)
      expect(at.width).toBeGreaterThanOrEqual(280)
      expect(at.width).toBeLessThanOrEqual(360)
      expect(at.height).toBeGreaterThan(400)
      expect(inside(at, await windowBox(dm))).toBe(true)
      for (const panel of [dock(dm), hotbar(dm), sendBox(dm), dm.locator('.map-tabs')]) expect(apart(at, await box(panel))).toBe(true)
      await expect(vault).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      await expect(vault).toHaveCSS('border-top-left-radius', '12px')

      // Its sections in one row, the one that shows in the accent.
      const NAMES = ['All', 'Notes', 'Stat Blocks', 'Spells', 'Lair Actions', 'Conditions'] as const
      const buttons = await Promise.all(NAMES.map((name) => box(vaultSection(dm, name))))
      buttons.forEach((b, i) => {
        expect(b.y).toBe(buttons[0].y)
        if (i) expect(b.x).toBeGreaterThanOrEqual(right(buttons[i - 1]))
        expect(inside(b, at)).toBe(true)
      })
      for (const name of NAMES) expect((await box(vaultSection(dm, name).locator('svg'))).width).toBeGreaterThanOrEqual(16)

      const library = await dm.evaluate(() => window.dndSplitter.loadLibrary().then((r) => (r.ok ? { statBlocks: r.library.statBlocks.map((s) => s.name) } : null)))
      const section = async (name: VaultSectionName) => {
        await vaultSection(dm, name).click()
        await expect(vaultSection(dm, name)).toHaveAttribute('aria-pressed', 'true')
        await dm.mouse.move(5, 5)
        await expect(vaultSection(dm, name)).toHaveCSS('background-color', await themeColour(dm, 'accent'))
        await shot(dm, `${name.toLowerCase().replace(' ', '-')}-${size[0]}`)
        return listed(vault)
      }
      const monsters = await section('Stat Blocks')
      expect(monsters).toEqual([...library!.statBlocks].sort((a, b) => a.localeCompare(b)))
      expect(monsters.length).toBeGreaterThan(5)
      await expect(vaultRow(dm, 'Goblin')).toContainText('Small · AC 15 · HP 7')

      // Every Spell there is, the built-in ones marked, their marks drawn whole.
      const spells = await section('Spells')
      expect(spells.length).toBeGreaterThan(50)
      expect(spells).toContain('Searing Fan')
      const marked = vaultRow(dm, 'Burning Hands').getByText('Built-in', { exact: true })
      await expect(marked).toBeVisible()
      expect(await marked.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await expect(vaultRow(dm, 'Searing Fan').getByText('Built-in')).toHaveCount(0)
      await expect(vault.getByText('Built-in', { exact: true })).toHaveCount(spells.length - 1)

      expect(await section('Lair Actions')).toEqual(['Cave'])
      await expect(vaultRow(dm, 'Cave')).toContainText('2 actions')
      const conditions = await section('Conditions')
      expect(conditions).toHaveLength(16)
      await expect(vaultRow(dm, 'Marked')).toContainText('The hunter knows where it is.')

      // All of them, each kind under its heading.
      const all = await section('All')
      expect(all).toEqual([...monsters, ...spells, 'Cave', ...conditions])
      await expect(vault.getByRole('heading', { level: 3 })).toHaveText(['Notes', `Stat Blocks ${monsters.length}`, `Spells ${spells.length}`, 'Lair Actions 1', 'Conditions 16'])

      // Rows as tall as their text, below each other, with nothing sticking out.
      const rows = await vault.getByRole('listitem').evaluateAll((all) => all.slice(0, 12).map((r) => ({ top: r.getBoundingClientRect().top, bottom: r.getBoundingClientRect().bottom, fits: r.scrollWidth <= r.clientWidth && r.scrollHeight <= r.clientHeight })))
      rows.forEach((r, i) => {
        expect(r.bottom - r.top).toBeGreaterThanOrEqual(24)
        expect(r.fits).toBe(true)
        if (i) expect(r.top).toBeGreaterThanOrEqual(rows[i - 1].bottom)
      })
      for (const name of ['Goblin', 'Marked']) {
        const title = vaultRow(dm, name).getByText(name, { exact: true })
        await title.scrollIntoViewIfNeeded()
        expect(await title.evaluate((el) => el.scrollWidth <= el.clientWidth), `${name} is whole`).toBe(true)
      }
    }))

const windows = (dm: Page) => dm.getByRole('dialog', { name: /^Item window / })
const win = (dm: Page, name: string) => dm.getByRole('dialog', { name: `Item window ${name}`, exact: true })
const kept = (host: Locator) => host.getByRole('button', { name: 'Keep open' })

/** Clicks a row, of a Vault that the last click may have folded in a small window (#400). */
async function clickRow(dm: Page, name: string, options?: Parameters<Locator['click']>[0]) {
  await openVault(dm)
  await openRow(dm, name).click(options)
}

/** Drags from a page point by (dx, dy). */
async function drag(dm: Page, from: { x: number; y: number }, dx: number, dy: number) {
  await dm.mouse.move(from.x, from.y)
  await dm.mouse.down()
  await dm.mouse.move(from.x + dx, from.y + dy, { steps: 6 })
  await dm.mouse.up()
}

test('dragging the corner of the Vault changes only its size: the arrow of the scrollbar under it isn’t pressed too, which would scroll the rows all the while', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    const vault = await openVault(dm, 'Spells')
    const rows = vault.locator('.vault-rows')
    expect(await rows.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(500)
    const at = await box(vault)
    await dm.mouse.move(right(at) - 4, bottom(at) - 4)
    await dm.mouse.down()
    // As slow as by hand: the scrolling began softly.
    await dm.mouse.move(right(at) - 4, bottom(at) - 104, { steps: 30 })
    await dm.mouse.up()
    await expect.poll(() => box(vault)).toEqual({ ...at, height: at.height - 100 })
    expect(await rows.evaluate((el) => el.scrollTop)).toBe(0)
  }))

test('a click on a row opens the item in the Reading window, the next in its place; a double click or Ctrl+click keeps it open, also where the window opens over the row (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    await openVault(dm, 'Stat Blocks')
    await clickRow(dm, 'Goblin')
    await expect(win(dm, 'Goblin').getByRole('article', { name: 'Goblin Stat Block' })).toBeVisible()
    await expect(kept(win(dm, 'Goblin'))).toHaveAttribute('aria-pressed', 'false')
    const place = await box(win(dm, 'Goblin'))
    expect(apart(place, await box(vaultWindow(dm))), 'it opens clear of the Vault (#395)').toBe(true)
    await clickRow(dm, 'Ogre')
    await expect(windows(dm)).toHaveCount(1)
    expect(await box(win(dm, 'Ogre'))).toEqual(place)
    await shot(dm, 'reading-window-1280')

    // Every other kind opens too.
    for (const [section, name] of [['Spells', 'Fireball'], ['Conditions', 'Blinded']] as const) {
      await openVault(dm, section)
      await clickRow(dm, name)
      await expect(win(dm, name)).toBeVisible()
      await expect(windows(dm)).toHaveCount(1)
    }

    await openVault(dm, 'Stat Blocks')
    await clickRow(dm, 'Wolf', { modifiers: ['Control'] })
    await expect(kept(win(dm, 'Wolf'))).toHaveAttribute('aria-pressed', 'true')
    await expect(windows(dm)).toHaveCount(2)
    await win(dm, 'Wolf').getByRole('button', { name: 'Close', exact: true }).click()

    // The Vault over the Reading window, where the next item opens over it: the second click still keeps it.
    await openVault(dm)
    const bar = await box(vaultWindow(dm).getByText('Vault', { exact: true }))
    const to = place.x - (await box(vaultWindow(dm))).x + 60
    await drag(dm, { x: bar.x + 100, y: bar.y + 8 }, to, 0)
    const row = await box(openRow(dm, 'Orc'))
    await dm.mouse.dblclick(row.x + 40, row.y + 10)
    await expect(win(dm, 'Orc')).toBeVisible()
    await expect(kept(win(dm, 'Orc'))).toHaveAttribute('aria-pressed', 'true')
    await expect(windows(dm)).toHaveCount(1)
    expect(apart(await box(win(dm, 'Orc')), row), 'the window is over the row').toBe(false)
    // On top, with its buttons working again.
    await win(dm, 'Orc').getByRole('button', { name: 'Close', exact: true }).click()
    await expect(windows(dm)).toHaveCount(0)
  }))

test('L, the Dock and its ✕ open and close the Vault at the section and place last used; it moves by its header, resizes by its corner and stays in the window (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const vault = vaultWindow(dm)
    await dm.keyboard.press('l')
    await expect(vaultSection(dm, 'All')).toHaveAttribute('aria-pressed', 'true')
    await vaultSection(dm, 'Spells').click()
    await dm.keyboard.press('l')
    await expect(vault).toHaveCount(0)
    await expect(panelButton(dm, 'Vault')).toHaveAttribute('aria-pressed', 'false')
    await panelButton(dm, 'Vault').click()
    await expect(vaultSection(dm, 'Spells')).toHaveAttribute('aria-pressed', 'true')

    const first = await box(vault)
    await drag(dm, { x: first.x + 100, y: first.y + 15 }, -500, 40)
    expect(await box(vault)).toEqual({ ...first, x: first.x - 500, y: first.y + 40 })
    await drag(dm, { x: first.x - 500 + first.width - 4, y: first.y + 40 + first.height - 4 }, 60, -90)
    const left = await box(vault)
    expect(left).toEqual({ x: first.x - 500, y: first.y + 40, width: first.width + 60, height: first.height - 90 })
    await vault.getByRole('button', { name: 'Close Vault' }).click()
    await expect(vault).toHaveCount(0)
    await dm.keyboard.press('l')
    await expect(vault).toBeVisible()
    expect(await box(vault)).toEqual(left)

    // Never out of the window: dragged off it, or the window made smaller; where the DM left it comes back with the room.
    await drag(dm, { x: left.x + 100, y: left.y + 15 }, 560, 0)
    const edge = await box(vault)
    expect(right(edge)).toBe((await windowBox(dm)).width)
    await resizeDm(app, dm, 1000, 700)
    await expect.poll(async () => inside(await box(vault), await windowBox(dm))).toBe(true)
    await resizeDm(app, dm, 1280, 800)
    await expect.poll(() => box(vault)).toEqual(edge)
    await openOnThisMap(dm)
    await expect(vault).toBeVisible()
    await closeVault(dm)
    await expect(onThisMap(dm)).toBeVisible()
  }))

test('the Vault keeps clear of the Dock and of what opens under it, and an Item window’s title bar of the Dock; the corner stops at the edge of the window (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const vault = await openVault(dm, 'Stat Blocks')
    const first = await box(vault)
    // Its place first opened is where On this Map goes: that takes it, and the Vault stands beside it.
    const lists = await openOnThisMap(dm)
    await expect.poll(async () => apart(await box(vault), await box(lists))).toBe(true)
    await shot(dm, 'beside-on-this-map-1280')
    await vault.getByRole('button', { name: 'Close Vault' }).click()
    await dm.keyboard.press('Tab')
    await panelButton(dm, 'Vault').click()
    await expect.poll(async () => apart(await box(vault), await box(lists))).toBe(true)
    await closeOnThisMap(dm)
    // Back where the DM left it.
    await expect.poll(() => box(vault)).toEqual(first)

    // The corner dragged past the right and bottom edges: the size stops there, and the place stays.
    await drag(dm, { x: first.x + 100, y: first.y + 15 }, -150, 0)
    const moved = await box(vault)
    const page = await windowBox(dm)
    await dm.mouse.move(right(moved) - 4, bottom(moved) - 4)
    await dm.mouse.down()
    await dm.mouse.move(page.width - 20, page.height - 20, { steps: 10 })
    await dm.mouse.move(page.width + 80, page.height + 80, { steps: 10 })
    await dm.mouse.up()
    expect(await box(vault)).toEqual({ x: moved.x, y: moved.y, width: page.width - moved.x, height: page.height - moved.y })
    // Nor does it grow by itself once there is room: in a larger window, or moved away from the edge.
    await resizeDm(app, dm, 1500, 1000)
    await dm.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
    expect(await box(vault)).toEqual({ x: moved.x, y: moved.y, width: page.width - moved.x, height: page.height - moved.y })
    await resizeDm(app, dm, 1280, 800)
    await expect.poll(() => windowBox(dm)).toEqual(page)
    await drag(dm, { x: moved.x + 100, y: moved.y + 15 }, -200, 0)
    expect(await box(vault)).toEqual({ x: moved.x - 200, y: moved.y, width: page.width - moved.x, height: page.height - moved.y })
    await drag(dm, { x: page.width - 204, y: page.height - 4 }, 0, -300)

    // Dragged up under the Dock, or the window made low: the header stays below the Dock, its ✕ in reach.
    await clickRow(dm, 'Goblin')
    await openVault(dm)
    const goblin = win(dm, 'Goblin')
    const windows = [
      { it: goblin, title: goblin.locator('.item-window-title'), close: goblin.getByRole('button', { name: 'Close', exact: true }) },
      { it: vault, title: vault.getByText('Vault', { exact: true }), close: vault.getByRole('button', { name: 'Close Vault' }) },
    ]
    const reachable = async (name: string) => {
      for (const { it, close } of windows) {
        await expect.poll(async () => apart(await box(it), await box(dock(dm))), name).toBe(true)
        await expect.poll(async () => inside(await box(it), await windowBox(dm)), name).toBe(true)
        const x = await box(close)
        await it.focus()
        expect(await onTopAt(close, { x: x.x + x.width / 2, y: x.y + x.height / 2 }), name).toBe(true)
      }
    }
    for (const { it, title } of windows) {
      const [at, bar] = [await box(it), await box(title)]
      await drag(dm, { x: bar.x + 10, y: bar.y + 6 }, page.width - right(at), 20 - at.y)
    }
    await reachable('dragged')
    await shot(dm, 'under-the-dock-1280')
    for (const { it, title } of windows) {
      const bar = await box(title)
      await drag(dm, { x: bar.x + 10, y: bar.y + 6 }, 0, page.height - bottom(await box(it)))
    }
    await resizeDm(app, dm, 1280, 500)
    await reachable('window made low')
    await shot(dm, 'low-window')
    await resizeDm(app, dm, 1000, 700)
    await reachable('window made small')
    for (const { it, close } of windows) {
      await close.click()
      await expect(it).toHaveCount(0)
    }
  }))

test('Settings opens over the Vault: Esc or a click outside closes only Settings, and the Dock’s Vault button brings the Vault back into reach (#396, #380)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const vault = await openVault(dm, 'Stat Blocks')
    const first = await box(vault)
    const covered = async (popup: Locator) => {
      const [a, b] = [await box(popup), await box(vault)]
      const x = (Math.max(a.x, b.x) + Math.min(right(a), right(b))) / 2
      const y = (Math.max(a.y, b.y) + Math.min(bottom(a), bottom(b))) / 2
      return onTopAt(popup, { x, y })
    }
    expect(await covered(await openSettings(dm))).toBe(true)
    await shot(dm, 'under-settings-1280')
    await dm.keyboard.press('Escape')
    await expect(settingsPopup(dm)).toHaveCount(0)
    await expect(vault).toBeVisible()

    const settings = await box(await openSettings(dm))
    await dm.mouse.click(settings.x / 2, 400)
    await expect(settingsPopup(dm)).toHaveCount(0)
    await expect(vault).toBeVisible()

    await openSettings(dm)
    await panelButton(dm, 'Vault').click()
    await expect(settingsPopup(dm)).toHaveCount(0)
    await expect(vault).toBeVisible()
    expect(await box(vault)).toEqual(first)
  }))

// In the small window the Vault folds as an item opens, and is unfolded again (#400).
for (const [width, height] of [[1280, 800], [1700, 900]] as const)
  test(`the Vault lies under a window used after it, and over the windows used before it, at ${width}x${height} (#396)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      await openMap(dm)
      await openVault(dm, 'Stat Blocks')
      const vault = vaultWindow(dm)
      const at = await box(vault)
      await drag(dm, { x: at.x + 100, y: at.y + 15 }, -250, 0)
      await clickRow(dm, 'Goblin')
      const goblin = win(dm, 'Goblin')
      await expect(goblin).toBeVisible()
      // It opened clear of the Vault, where the DM moved that (#395); dragged over it, it is on top.
      expect(apart(await box(vault), await box(goblin))).toBe(true)
      await openVault(dm)
      const [moved, opened] = [await box(vault), await box(goblin)]
      const title = await box(goblin.locator('.item-window-title'))
      await drag(dm, { x: title.x + 5, y: title.y + 5 }, moved.x - 200 - opened.x, 60)
      const [a, b] = [await box(vault), await box(goblin)]
      const common = { x: (Math.max(a.x, b.x) + Math.min(right(a), right(b))) / 2, y: (Math.max(a.y, b.y) + Math.min(bottom(a), bottom(b))) / 2 }
      expect(apart(a, b), 'they overlap').toBe(false)
      expect(await onTopAt(goblin, common)).toBe(true)
      await shot(dm, `under-a-window-${width}`)
      // The Vault used: a press on its header.
      await dm.mouse.click(right(a) - 120, a.y + 15)
      expect(await onTopAt(vault, common)).toBe(true)
      await goblin.locator('.item-window-title').click({ position: { x: 5, y: 5 } })
      expect(await onTopAt(goblin, common)).toBe(true)
      // The next item takes its place from the Vault on top: it is over the Vault again.
      await dm.mouse.click(right(a) - 120, a.y + 15)
      await clickRow(dm, 'Cat')
      await expect(win(dm, 'Cat')).toBeVisible()
      // It takes clicks once the mouse has moved on.
      await dm.mouse.move(common.x, common.y)
      expect(await onTopAt(win(dm, 'Cat'), common)).toBe(true)
    }))

test('Esc on the Map and in the Vault closes the Reading window, then the Vault, never a window kept open (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    for (const from of ['the Map', 'the Vault'] as const) {
      await openOnThisMap(dm)
      await openVault(dm, 'Stat Blocks')
      await clickRow(dm, 'Wolf', { modifiers: ['Control'] })
      await clickRow(dm, 'Goblin')
      await expect(windows(dm)).toHaveCount(2)
      await openVault(dm)
      const focus = () => (from === 'the Map' ? dm.evaluate(() => (document.activeElement as HTMLElement).blur()) : vaultSection(dm, 'Stat Blocks').click())
      await focus()
      await dm.keyboard.press('Escape')
      await expect(win(dm, 'Goblin'), from).toHaveCount(0)
      await expect(vaultWindow(dm), from).toBeVisible()
      await expect(win(dm, 'Wolf'), from).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(vaultWindow(dm), from).toHaveCount(0)
      await expect(win(dm, 'Wolf'), from).toBeVisible()
      // Then what is under the Dock; the kept window stays.
      await expect(onThisMap(dm), from).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(onThisMap(dm), from).toHaveCount(0)
      await dm.keyboard.press('Escape')
      await expect(win(dm, 'Wolf'), from).toBeVisible()
      await win(dm, 'Wolf').getByRole('button', { name: 'Close', exact: true }).click()
    }
  }))

interface Placed {
  tokens: { name: string; x: number; y: number; image: boolean; inCombat: boolean }[]
  markers: { label: string; x: number; y: number }[]
  recent: readonly string[]
}

/** Reads what is on the Map, and the Recent Spells. */
async function followPlaced(dm: Page) {
  await dm.evaluate(() => {
    const seen = window as unknown as { placed: Placed }
    window.dndSplitter.onDmModel((m) => (seen.placed = {
      tokens: m.tokens.map((t) => ({ name: t.name, ...t.centre, image: !!t.imageId, inCombat: !!t.combatantId })),
      markers: m.effectMarkers.filter((e) => !e.placer).map((e) => ({ label: e.label, ...e.origin })),
      recent: m.recentSpells,
    }))
    window.dndSplitter.ready()
  })
  return () => dm.evaluate(() => (window as unknown as { placed: Placed }).placed)
}
const names = async (placed: () => Promise<Placed>) => (await placed()).tokens.map((t) => t.name)

const FADED = '0.25'

test('Place on a Stat Block row: windows fade and let the clicks through to the Map, each click places a Token, and Esc ends it (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const placed = await followPlaced(dm)
    await openVault(dm, 'Stat Blocks')
    await clickRow(dm, 'Wolf', { modifiers: ['Control'] })
    await clickRow(dm, 'Ogre')
    await openVault(dm)
    const both = [vaultWindow(dm), win(dm, 'Ogre')]
    for (const w of both) await expect(w).toHaveCSS('opacity', '1')
    const button = await box(vaultPlace(dm, 'Goblin'))
    expect(inside(button, await box(vaultRow(dm, 'Goblin')))).toBe(true)
    expect(button.width).toBeGreaterThanOrEqual(22)
    expect((await box(vaultPlace(dm, 'Goblin').locator('svg'))).width).toBeGreaterThanOrEqual(14)

    await vaultPlace(dm, 'Goblin').click()
    await expect(dm.getByRole('region', { name: 'Place Token options' })).toContainText('Goblin')
    for (const w of [...both, win(dm, 'Wolf')]) await expect(w).toHaveCSS('opacity', FADED)

    // Clicks inside the Item window and inside the Vault: they land on the Map under them.
    const fit = await mapFit(dm)
    const origin = fit.onPage(0, 0)
    const scale = fit.onPage(1, 0).x - origin.x
    const [vault, ogre] = [await box(both[0]), await box(both[1])]
    const through = [{ x: vault.x + 60, y: vault.y + 200 }, { x: ogre.x + ogre.width - 60, y: ogre.y + 15 }]
    for (const [i, at] of through.entries()) {
      await dm.mouse.click(at.x, at.y)
      await expect.poll(async () => (await placed()).tokens.length).toBe(i + 1)
      const token = (await placed()).tokens[i]
      const [x, y] = [(at.x - origin.x) / scale, (at.y - origin.y) / scale]
      expect(Math.hypot(token.x - x, token.y - y), 'on the Square under the click').toBeLessThanOrEqual(36)
    }
    expect(await names(placed)).toEqual(['Goblin 1', 'Goblin 2'])
    await shot(dm, 'placing-1280')

    // One Esc ends the placing and nothing else; the next ones close as always.
    await dm.keyboard.press('Escape')
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    for (const w of both) await expect(w).toHaveCSS('opacity', '1')
    await dm.keyboard.press('Escape')
    await expect(win(dm, 'Ogre')).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await expect(vaultWindow(dm)).toHaveCount(0)
    await expect(win(dm, 'Wolf')).toBeVisible()

    // Also straight from its button, with the focus still in the Vault.
    await dm.keyboard.press('l')
    await vaultPlace(dm, 'Goblin').click()
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
    await dm.keyboard.press('Escape')
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(vaultWindow(dm)).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(vaultWindow(dm)).toHaveCount(0)
    expect(await names(placed)).toHaveLength(2)

    // In a big window too.
    await resizeDm(app, dm, 1920, 1080)
    await openVault(dm)
    await vaultPlace(dm, 'Goblin').click()
    await expect(vaultWindow(dm)).toHaveCSS('opacity', FADED)
    const big = await box(vaultWindow(dm))
    await dm.mouse.click(big.x + 20, big.y + 300)
    await expect.poll(async () => (await placed()).tokens.length).toBe(3)
    await shot(dm, 'placing-1920')
  }))

test('Place on a Spell row places it from the caster, goes back to the tool before on Esc and makes it a Recent Spell; a Lair Actions or Condition row has no Place (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const placed = await followPlaced(dm)
    const mage = { id: 'mage', name: 'Mage', size: 'medium', ac: 12, hp: 40, speed: '30 ft.' } as const
    await dispatch(dm, { type: 'addToken', statBlock: mage, at: { x: 125, y: 625 } })
    // No caster: the cone starts at the mouse.
    await openVault(dm, 'Spells')
    await vaultPlace(dm, 'Burning Hands').click()
    await clickMap(dm, 625, 225)
    await expect.poll(async () => (await placed()).markers.length).toBe(1)
    await expect.poll(async () => (await placed()).recent).toEqual(['Burning Hands'])
    // The selected Token casts, and the tool before comes back.
    await pickTool(dm, 'Select')
    await clickMap(dm, 125, 625)
    await expect(selectedDetails(dm)).toContainText('Mage')
    await pickTool(dm, 'Ruler')
    await vaultPlace(dm, 'Burning Hands').click()
    await dm.keyboard.press('Escape')
    await expect(toolButton(dm, 'Ruler')).toHaveAttribute('aria-pressed', 'true')
    await vaultPlace(dm, 'Burning Hands').click()
    await clickMap(dm, 625, 625)
    await expect.poll(async () => (await placed()).markers.length).toBe(2)
    const cast = (await placed()).markers[1]
    expect(Math.hypot(cast.x - 125, cast.y - 625)).toBeLessThanOrEqual(51)
    for (const section of ['Lair Actions', 'Conditions'] as const) {
      await vaultSection(dm, section).click()
      await expect(vaultWindow(dm).getByRole('button', { name: /^Place / })).toHaveCount(0)
    }
  }))

test('placing from the Vault goes on after L closes it and on another Map, and ends when another tool is taken; Esc cancels a drag (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name: 'Cellar' }), [...solidPng(1200, 800, [60, 40, 40])])
    await dm.getByRole('tab', { name: 'Arena', exact: true }).click()
    await mapFollowed(dm)
    const placed = await followPlaced(dm)
    const vault = await openVault(dm, 'Stat Blocks')
    const placing = dm.getByRole('region', { name: 'Place Token options' })

    // Esc during a drag: nothing placed, the circle gone and the windows whole again; the Vault stays.
    await dragRow(dm, 'Ogre', await mapPoint(dm, 330, 420), async () => {
      await expect(dm.locator('.token-landing')).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(dm.locator('.token-landing')).toHaveCount(0)
    })
    await expect(vault).toHaveCSS('opacity', '1')
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')

    // Another tool ends the placing; a click then places nothing.
    await vaultPlace(dm, 'Goblin').click()
    await expect(vault).toHaveCSS('opacity', FADED)
    await pickTool(dm, 'Ping')
    await expect(vault).toHaveCSS('opacity', '1')
    await expect(placing).toHaveCount(0)
    await clickMap(dm, 330, 420)
    await pickTool(dm, 'Select')

    // L closes the Vault, and brings it back faded; the clicks go on placing.
    await vaultPlace(dm, 'Goblin').click()
    await expect(placing).toContainText('Goblin')
    await dm.keyboard.press('l')
    await expect(vault).toHaveCount(0)
    await clickMap(dm, 225, 225)
    await expect.poll(() => names(placed)).toEqual(['Goblin 1'])
    await dm.keyboard.press('l')
    await expect(vault).toHaveCSS('opacity', FADED)
    await dm.keyboard.press('l')

    // On another Map too.
    await dm.getByRole('tab', { name: 'Cellar', exact: true }).click()
    await mapFollowed(dm)
    await expect.poll(() => names(placed)).toEqual([])
    await expect(placing).toContainText('Goblin')
    await clickMap(dm, 425, 425)
    await expect.poll(async () => (await placed()).tokens.length).toBe(1)
    await dm.keyboard.press('Escape')
    await expect(placing).toHaveCount(0)
    await clickMap(dm, 625, 225)
    await dispatch(dm, { type: 'addToken', statBlock: { id: 'last', name: 'Last', size: 'medium', ac: 10, hp: 1, speed: '30 ft.' }, at: { x: 725, y: 625 } })
    await expect.poll(async () => (await placed()).tokens.length).toBe(2)
    expect((await names(placed))[1]).toMatch(/^Last/)
    // Nothing more on the first Map either: not from the drag, nor from the click with Ping in hand.
    await dm.getByRole('tab', { name: 'Arena', exact: true }).click()
    await expect.poll(() => names(placed)).toEqual(['Goblin 1'])
  }))

test('a Token placed or dragged from the Vault during Combat joins it (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    const placed = await followPlaced(dm)
    await openNarrowCombatTracker(dm)
    await openMap(dm)
    await dispatch(dm, { type: 'addToken', statBlock: { id: 'mage', name: 'Mage', size: 'medium', ac: 12, hp: 40, speed: '30 ft.' }, at: { x: 125, y: 625 } })
    await startCombat(dm)
    await openVault(dm, 'Stat Blocks')
    await vaultPlace(dm, 'Goblin').click()
    await clickMap(dm, 325, 325)
    await expect.poll(() => names(placed)).toEqual(['Mage 1', 'Goblin 1'])
    await dm.keyboard.press('Escape')
    await dragRow(dm, 'Wolf', await mapPoint(dm, 525, 325))
    await expect.poll(() => names(placed)).toEqual(['Mage 1', 'Goblin 1', 'Wolf 1'])
    expect((await placed()).tokens.map((t) => t.inCombat)).toEqual([true, true, true])
    await shot(dm, 'in-combat-1280')
  }))

/** Drags a row's name to a page point with the mouse; `before` the button is let go. */
async function dragRow(dm: Page, name: string, to: { x: number; y: number }, before?: () => Promise<void>) {
  const from = await box(openRow(dm, name))
  await dm.mouse.move(from.x + 30, from.y + 12)
  await dm.mouse.down()
  await dm.mouse.move(to.x - 40, to.y - 20, { steps: 8 })
  await dm.mouse.move(to.x, to.y, { steps: 4 })
  await before?.()
  await dm.mouse.up()
}

test('dragging a Stat Block row onto the Map with the mouse places one Token where it is dropped, showing where it lands; the windows fade meanwhile (#396)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const placed = await followPlaced(dm)
    await openVault(dm, 'Stat Blocks')
    const landing = dm.locator('.token-landing')

    const to = await mapPoint(dm, 330, 420)
    await dragRow(dm, 'Ogre', to, async () => {
      await expect(vaultWindow(dm)).toHaveCSS('opacity', FADED)
      // The ring is as big as an Ogre, two Squares, on the Grid.
      await expect(landing).toBeVisible()
      const ring = await box(landing)
      const [from, until] = [await mapPoint(dm, 300, 350), await mapPoint(dm, 400, 450)]
      const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1.5)
      near(ring.width, until.x - from.x)
      near(ring.height, until.y - from.y)
      expect(Math.abs(ring.x + ring.width / 2 - to.x)).toBeLessThanOrEqual(ring.width / 4 + 2)
      expect(await landing.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe(await themeColour(dm, 'map-token'))
      await shot(dm, 'dragging-1280')
    })
    await expect.poll(() => names(placed)).toEqual(['Ogre 1'])
    const ogre = (await placed()).tokens[0]
    expect(Math.hypot(ogre.x - 330, ogre.y - 420)).toBeLessThanOrEqual(36)
    expect([ogre.x % 50, ogre.y % 50]).toEqual([0, 0])
    // Only one, no tool changed, no item opened, and everything as before.
    await expect(vaultWindow(dm)).toHaveCSS('opacity', '1')
    await expect(landing).toHaveCount(0)
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(windows(dm)).toHaveCount(0)

    // Over the Vault's own place, on the Map under it; Shift held as it drops: Off-Grid.
    const vault = await box(vaultWindow(dm))
    const own = { x: vault.x + 47, y: vault.y + 303 }
    await dragRow(dm, 'Goblin', own, async () => {
      await dm.keyboard.down('Shift')
      await dm.mouse.move(own.x + 1, own.y)
      await dm.mouse.move(own.x, own.y)
    })
    await dm.keyboard.up('Shift')
    await expect.poll(() => names(placed)).toEqual(['Ogre 1', 'Goblin 1'])
    const fit = await mapFit(dm)
    const goblin = (await placed()).tokens[1]
    const centre = fit.onPage(goblin.x, goblin.y)
    expect(Math.hypot(centre.x - vault.x - 47, centre.y - vault.y - 303)).toBeLessThanOrEqual(1.5)

    // Dropped on a panel: nothing. A Spell's row does not drag.
    const bar = await box(hotbar(dm))
    await dragRow(dm, 'Cat', { x: bar.x + 100, y: bar.y + 20 })
    await vaultSection(dm, 'Spells').click()
    await dragRow(dm, 'Fireball', to)
    await expect(vaultWindow(dm)).toHaveCSS('opacity', '1')
    await dispatch(dm, { type: 'addToken', statBlock: { id: 'last', name: 'Last', size: 'medium', ac: 10, hp: 1, speed: '30 ft.' }, at: { x: 625, y: 625 } })
    await expect.poll(() => names(placed)).toEqual(['Ogre 1', 'Goblin 1', 'Last 1'])
    expect((await placed()).markers).toEqual([])

    // In a big window the circle grows with the Map.
    await resizeDm(app, dm, 1920, 1080)
    await vaultSection(dm, 'Stat Blocks').click()
    await dragRow(dm, 'Ogre', await mapPoint(dm, 330, 420), async () => {
      const wide = (await mapPoint(dm, 400, 450)).x - (await mapPoint(dm, 300, 450)).x
      await expect.poll(async () => Math.abs((await box(landing)).width - wide)).toBeLessThanOrEqual(1.5)
      await shot(dm, 'dragging-1920')
    })
    await expect.poll(async () => (await placed()).tokens.length).toBe(4)
  }))

test('a click on a row and then at once a drag of it places a Token, in a DM View wide enough that the Vault stays whole (#396, #400)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 900)
    await openMap(dm)
    const placed = await followPlaced(dm)
    await openVault(dm, 'Stat Blocks')
    const row = await box(openRow(dm, 'Ogre'))
    const to = await mapPoint(dm, 330, 420)
    await dm.mouse.click(row.x + 40, row.y + 10)
    // By the system's count a new click: Chromium starts no drag from the second press of a double click.
    await dm.mouse.down()
    await dm.mouse.move(to.x, to.y, { steps: 8 })
    await dm.mouse.up()
    await expect.poll(() => names(placed)).toEqual(['Ogre 1'])
    await expect(kept(win(dm, 'Ogre'))).toHaveAttribute('aria-pressed', 'false')
  }))

/** Starts the app with these items as its Library, and `files` beside library.json. */
async function withLibrary(items: { statBlocks: unknown[]; spells?: unknown[]; lairActions?: unknown[] }, files: Record<string, Uint8Array>, body: Parameters<typeof withApp>[0]) {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-vault-e2e-'))
  mkdirSync(join(userData, 'library'))
  writeFileSync(join(userData, 'library', 'library.json'), JSON.stringify({ schemaVersion: 1, ...items }))
  for (const [name, bytes] of Object.entries(files)) writeFileSync(join(userData, 'library', name), bytes)
  try {
    await withApp(body, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  }
}

test('a Token from the Vault has its Token Image, clicked or dragged (#396)', () =>
  withLibrary({ statBlocks: [{ id: 'boss', name: 'Boss', size: 'large', ac: 15, hp: 60, speed: '30 ft.', image: 'art.png' }] }, { 'art.png': solidPng(140, 140, [200, 40, 40]) }, async (_app, dm) => {
    await openMap(dm)
    const placed = await followPlaced(dm)
    await openVault(dm, 'Stat Blocks')
    // Shrunk into the Library's images/ as the Vault opens.
    await expect.poll(() => dm.evaluate(() => window.dndSplitter.loadLibrary().then((r) => r.ok && r.library.statBlocks[0].imageState))).toBe('ready')
    await vaultPlace(dm, 'Boss').click()
    await clickMap(dm, 200, 200)
    await expect.poll(() => names(placed)).toEqual(['Boss 1'])
    await dm.keyboard.press('Escape')
    await dragRow(dm, 'Boss', await mapPoint(dm, 500, 500))
    await expect.poll(() => names(placed)).toEqual(['Boss 1', 'Boss 2'])
    expect((await placed()).tokens.map((t) => t.image)).toEqual([true, true])
  }))

test('what cannot be read: a skipped entry is named under its kind, and with library.json unreadable the built-in Spells and Conditions stay, under the reason (#396)', () =>
  withLibrary({ statBlocks: [{ id: 'boss', name: 'Boss', size: 'large', ac: 15, hp: 60, speed: '30 ft.' }, { name: 'Half a Troll' }], spells: [{ name: 'Half a Spell' }], lairActions: [{ name: 'Half a Lair' }] }, {}, async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const vault = await openVault(dm, 'All')
    for (const [section, skipped, name] of [['Stat Blocks', '1 Stat Block skipped', 'Half a Troll'], ['Spells', '1 Spell skipped', 'Half a Spell'], ['Lair Actions', '1 Lair Actions skipped', 'Half a Lair']] as const) {
      const group = vault.getByRole('region', { name: section, exact: true })
      const line = group.getByText(skipped, { exact: true })
      await line.scrollIntoViewIfNeeded()
      await expect(line).toHaveCSS('color', await themeColour(dm, 'danger'))
      expect((await box(line)).y).toBeGreaterThanOrEqual(bottom(await box(group.getByRole('heading'))))
      await line.click()
      await expect(group.getByText(name)).toBeVisible()
      // Drawn whole: the name and the reason, above the rows.
      const why = group.locator('details')
      expect(await why.evaluate((el) => [el, ...el.querySelectorAll('li, li > *')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline'))).toBe(true)
      const lines = await why.locator('li').evaluateAll((all) => all.map((li) => ({ bottom: li.getBoundingClientRect().bottom, text: Math.max(...[...li.children].map((c) => c.getBoundingClientRect().bottom)) })))
      for (const l of lines) expect(l.text).toBeLessThanOrEqual(l.bottom + 1)
      await shot(dm, `skipped-${section.toLowerCase().replace(' ', '-')}`)
    }
    await expect(vault.getByRole('region', { name: 'Conditions', exact: true }).getByText('skipped')).toHaveCount(0)

    // A search hides none of them, also where it finds nothing of the kind, or nothing at all (#397).
    const list = await box(vault.locator('.vault-rows'))
    for (const [query, headings] of [['boss', [/^Stat Blocks 1 of 1$/, /^Spells 0 of \d+$/, /^Lair Actions 0 of 0$/]], ['xyzzy', [/^Stat Blocks 0 of 1$/, /^Spells 0 of \d+$/, /^Lair Actions 0 of 0$/]]] as const) {
      await vaultSearch(dm).fill(query)
      await expect(vault.getByRole('heading', { level: 3 })).toHaveText([...headings])
      let above = list.y
      const nothing = vault.getByText('Nothing in the Vault matches “xyzzy”.', { exact: true })
      await expect(nothing).toHaveCount(query === 'xyzzy' ? 1 : 0)
      if (query === 'xyzzy') above = bottom(await box(nothing))
      // Said once, not under each kind again.
      await expect(vault.getByText(/^No .* match/)).toHaveCount(0)
      for (const [section, skipped] of [['Stat Blocks', '1 Stat Block skipped'], ['Spells', '1 Spell skipped'], ['Lair Actions', '1 Lair Actions skipped']] as const) {
        const group = vault.getByRole('region', { name: section, exact: true })
        const line = group.getByText(skipped, { exact: true })
        await expect(line).toHaveCSS('color', await themeColour(dm, 'danger'))
        const [head, at] = [await box(group.getByRole('heading')), await box(line)]
        expect(head.y, `${section} below what is before it`).toBeGreaterThanOrEqual(above)
        expect(at.y).toBeGreaterThanOrEqual(bottom(head))
        expect(inside(at, list), `${skipped} in sight`).toBe(true)
        above = bottom(await box(group))
      }
      await shot(dm, `skipped-search-${query}`)
    }

    const folder = await dm.evaluate(() => window.dndSplitter.loadLibrary().then((r) => (r.ok ? r.library.folder : '')))
    writeFileSync(join(folder, 'library.json'), '{ "statBlocks": [')
    await closeVault(dm)
    await openVault(dm)
    const error = vault.getByText(/not valid JSON/)
    await expect(error).toBeVisible()
    await expect(error).toHaveCSS('color', await themeColour(dm, 'danger'))
    expect(inside(await box(error), await box(vault))).toBe(true)
    await expect(vaultRow(dm, 'Boss')).toHaveCount(0)
    // Its Library cannot be read, so it does not say there is nothing in it.
    await expect(vault.getByText(/None yet/)).toHaveCount(0)
    await expect(vaultRow(dm, 'Blinded')).toHaveCount(1)
    await vaultSection(dm, 'Spells').click()
    await expect(error).toBeVisible()
    // The rows follow the section's button a moment later.
    await expect(vault.getByRole('heading', { level: 3 })).toHaveCount(1)
    expect((await box(vaultRow(dm, 'Alarm'))).y).toBeGreaterThanOrEqual(bottom(await box(error)))
    await shot(dm, 'unreadable-1280')
    await clickRow(dm, 'Fireball')
    await expect(win(dm, 'Fireball')).toContainText('20 ft radius')
  }))

/** The items that can be placed, in the order a list has them. */
const placeable = (list: Locator) => list.getByRole('button', { name: /^Place / }).evaluateAll((all) => all.map((b) => b.getAttribute('aria-label')!.slice(6)))

test('the search of the Vault finds and orders Stat Blocks and Spells, and in All each result stands under its kind (#397)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      await api.library({ type: 'createLairActions', lairActions: { name: 'Cave', actions: [{ name: 'Rocks', text: 'Goblins throw them.' }] } })
      await api.library({ type: 'addCustomCondition', entry: { name: 'Marked', description: 'The goblin king knows where it is.' } })
    })
    const vault = await openVault(dm, 'Stat Blocks')
    const search = vaultSearch(dm)
    for (const [query, found] of [
      ['goblinoid', ['Goblin']],
      ['giant', ['Giant Rat', 'Hill Giant', 'Ogre']],
      ['DRAGON red', ['Ancient Red Dragon']],
      ['o', ['Ogre', 'Orc', 'Ancient Red Dragon', 'Goblin', 'Skeleton', 'Wolf', 'Zombie', 'Bandit', 'Hill Giant']],
    ] as const) {
      await search.fill(query)
      await expect.poll(() => placeable(vault), query).toEqual(found)
    }
    await expect(vault.getByRole('heading', { level: 3 })).toHaveText([/^Stat Blocks \d of 11$/])
    await vaultSection(dm, 'Spells').click()
    // One text for every section: it goes on with the DM.
    await expect(search).toHaveValue('o')
    for (const [query, found] of [
      ['fire cone', ['Burning Hands']],
      ['fireball', ['Fireball', 'Delayed Blast Fireball']],
      ['dbf', ['Delayed Blast Fireball']],
      ['srd 5', ['Alarm', 'Antilife Shell', 'Antimagic Field', 'Antipathy/Sympathy']],
    ] as const) {
      await search.fill(query)
      await expect.poll(async () => (await placeable(vault)).slice(0, 4), query).toEqual(found)
    }

    // Over everything in All: a kind without a hit goes, the others keep their heading in sight.
    await vaultSection(dm, 'All').click()
    await search.fill('goblin')
    await expect(vault.getByRole('heading', { level: 3 })).toHaveText(['Stat Blocks 1 of 11', 'Lair Actions 1 of 1', 'Conditions 1 of 16'])
    for (const [kind, name] of [['Stat Blocks', 'Goblin'], ['Lair Actions', 'Cave'], ['Conditions', 'Marked']] as const) {
      const group = vault.getByRole('region', { name: kind, exact: true })
      await expect(group.getByRole('button', { name: `Open ${name}`, exact: true })).toBeInViewport()
      const [head, row] = [await box(group.getByRole('heading')), await box(vaultRow(dm, name))]
      expect(row.y, 'under its heading').toBeGreaterThanOrEqual(bottom(head) - 1)
    }
    await shot(dm, 'search-all-1280')

    // Between the sections and the rows, as wide as the window but for Reload beside it, in the Theme's colours.
    const [at, field] = [await box(vault), await box(search)]
    expect(inside(field, at)).toBe(true)
    expect(field.width).toBeGreaterThan(at.width - 60)
    expect(field.height).toBeGreaterThanOrEqual(24)
    expect(field.y).toBeGreaterThanOrEqual(bottom(await box(vaultSection(dm, 'All'))))
    expect(bottom(field)).toBeLessThanOrEqual((await box(vault.locator('.vault-rows'))).y)
    await expect(search).toHaveCSS('background-color', await themeColour(dm, 'input-bg'))
    await expect(search).toHaveCSS('color', await themeColour(dm, 'text'))

    // The first Esc empties the search, the next closes the Vault; it comes back empty.
    await search.press('Escape')
    await expect(search).toHaveValue('')
    await expect(vault).toBeVisible()
    await search.fill('goblin')
    await search.press('Escape')
    await search.press('Escape')
    await expect(vault).toHaveCount(0)
    await openVault(dm)
    await expect(search).toHaveValue('')
    // A list scrolled down starts again at the best match.
    await vaultSection(dm, 'Spells').click()
    const rows = vault.locator('.vault-rows')
    await rows.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await search.fill('s')
    await expect.poll(() => rows.evaluate((el) => el.scrollTop)).toBe(0)
  }))

test('a search in All puts the best name first and shows a few of each kind, so a Spell is in sight below many Stat Blocks; the rest are one click away (#397)', () =>
  withLibrary({
    statBlocks: ['Bugbear', 'Dust Fire Goblin', 'Fire Goblin', 'Fire Goblin Boss', 'Hobfire', 'Magmin', 'Salamander', 'Fire Giant'].map((name) => ({ id: name, name, type: 'elemental (fire)', size: 'small', ac: 15, hp: 7, speed: '30 ft.' })),
  }, {}, async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const vault = await openVault(dm, 'All')
    await vaultSearch(dm).fill('fire')
    const statBlocks = vault.getByRole('region', { name: 'Stat Blocks', exact: true })
    const spells = vault.getByRole('region', { name: 'Spells', exact: true })
    await expect(statBlocks.getByRole('heading')).toHaveText('Stat Blocks 8 of 8')
    expect(await listed(statBlocks)).toEqual(['Fire Giant', 'Fire Goblin', 'Fire Goblin Boss', 'Dust Fire Goblin'])
    expect(await listed(spells)).toHaveLength(4)
    expect((await listed(spells))[0]).toMatch(/^Fire/)

    // Both kinds are in sight, each with its button right below its rows, in the Theme's colours.
    const list = await box(vault.locator('.vault-rows'))
    const more = statBlocks.getByRole('button', { name: 'Show 4 more', exact: true })
    for (const row of [vaultRow(dm, 'Fire Giant'), vaultRow(dm, 'Dust Fire Goblin'), more, vaultRow(dm, (await listed(spells))[3])]) expect(inside(await box(row), list)).toBe(true)
    const [last, button, next] = [await box(vaultRow(dm, 'Dust Fire Goblin')), await box(more), await box(spells.getByRole('heading'))]
    expect(button.y).toBeGreaterThanOrEqual(bottom(last))
    expect(button.height).toBeGreaterThanOrEqual(18)
    expect(next.y).toBeGreaterThanOrEqual(bottom(button))
    await expect(more).toHaveCSS('color', await themeColour(dm, 'text'))
    await expect(more).toHaveAttribute('aria-expanded', 'false')
    await shot(dm, 'search-all-short-1280')

    // The rest of one kind, and back; the other kind stays short.
    await more.click()
    expect(await listed(statBlocks)).toEqual(['Fire Giant', 'Fire Goblin', 'Fire Goblin Boss', 'Dust Fire Goblin', 'Hobfire', 'Bugbear', 'Magmin', 'Salamander'])
    expect(await listed(spells)).toHaveLength(4)
    await shot(dm, 'search-all-more-1280')
    await statBlocks.getByRole('button', { name: 'Show fewer', exact: true }).click()
    expect(await listed(statBlocks)).toHaveLength(4)

    // Another search starts short again; the section itself, and All without a search, list everything.
    await more.click()
    await vaultSearch(dm).fill('fir')
    await expect(statBlocks.getByRole('button', { name: 'Show 4 more', exact: true })).toBeVisible()
    await vaultSearch(dm).fill('')
    await expect(vault.getByRole('button', { name: /^Show / })).toHaveCount(0)
    await expect.poll(async () => (await listed(statBlocks)).length).toBe(8)
    await vaultSection(dm, 'Stat Blocks').click()
    await vaultSearch(dm).fill('fire')
    await expect(vault.getByRole('heading', { level: 3 })).toHaveText(['Stat Blocks 8 of 8'])
    expect(await listed(vault)).toHaveLength(8)
  }))

test('Enter in the Spell search of the Vault places the top result and Esc keeps the text; with the search empty the Recent Spells come first (#397)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const placed = await followPlaced(dm)
    const vault = await openVault(dm, 'Spells')
    const search = vault.getByRole('searchbox', { name: 'Spell search' })
    const placing = dm.getByRole('region', { name: 'Place Area options' })
    await expect(vault.getByText('recent', { exact: true })).toHaveCount(0)
    // Enter right after the last letter takes what was typed, not what the list still shows.
    await search.click()
    await dm.keyboard.type('fire cone')
    await dm.keyboard.press('Enter')
    await expect(vault).toHaveCSS('opacity', FADED)
    await expect(placing).toBeVisible()
    // Esc ends the placing alone; the text stays, and the next Esc closes the Vault.
    await dm.keyboard.press('Escape')
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(search).toHaveValue('fire cone')
    await search.press('Enter')
    await clickMap(dm, 625, 225)
    await expect.poll(async () => (await placed()).markers.map((m) => m.label)).toEqual(['Burning Hands'])
    await search.fill('web')
    await search.press('Enter')
    await clickMap(dm, 225, 225)
    await expect.poll(async () => (await placed()).recent).toEqual(['Web', 'Burning Hands'])
    await expect(vaultRow(dm, 'Web').getByText('recent', { exact: true })).toHaveCount(0)

    await search.fill('')
    await expect.poll(async () => (await listed(vault)).slice(0, 3)).toEqual(['Web', 'Burning Hands', 'Alarm'])
    for (const name of ['Web', 'Burning Hands']) {
      const [mark, title] = [vaultRow(dm, name).getByText('recent', { exact: true }), vaultRow(dm, name).getByText(name, { exact: true })]
      await expect(mark).toHaveCSS('color', await themeColour(dm, 'muted'))
      for (const text of [mark, title]) expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth), name).toBe(true)
      expect(apart(await box(mark), await box(title))).toBe(true)
      expect(inside(await box(mark), await box(vaultRow(dm, name)))).toBe(true)
    }
    await expect(vaultRow(dm, 'Alarm').getByText('recent', { exact: true })).toHaveCount(0)
    await shot(dm, 'recent-spells-1280')

    // Nothing found, nothing placed; and Enter places nothing in the other sections.
    await pickTool(dm, 'Select')
    await search.fill('xyzzy')
    await search.press('Enter')
    await vaultSection(dm, 'Stat Blocks').click()
    await vaultSearch(dm).fill('goblin')
    await vaultSearch(dm).press('Enter')
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(vault).toHaveCSS('opacity', '1')
  }))

const sources = ['Monster Manual', 'Tome of Beasts', 'Creature Codex', 'Flee, Mortals!', 'Volo’s Guide to Monsters', 'Mordenkainen’s Tome of Foes', 'Out of the Abyss', 'Curse of Strahd']
const types = ['beast', 'humanoid', 'undead', 'dragon', 'giant', 'fiend', 'fey', 'ooze', 'plant', 'celestial', 'construct', 'elemental', 'monstrosity', 'aberration']
/** A Library with every Creature Type and many Sources, so its filters are as long as they get. */
const varied = types.map((type, i) => ({ id: type, name: `The ${type}`, size: i % 2 ? 'medium' : 'huge', ac: 12, hp: 10, speed: '30 ft.', type, challenge: String(i), source: sources[i % sources.length] }))

for (const size of SIZES)
  test(`the filters of the Vault are all usable in its narrow window, show that they are on, and leave All whole at ${size.join('x')} (#397)`, () =>
    withLibrary({ statBlocks: varied }, {}, async (app, dm) => {
      await resizeDm(app, dm, size[0], size[1])
      await openMap(dm)
      const vault = await openVault(dm, 'All')
      // All has no filters; nor have Lair Actions and Conditions.
      for (const name of ['All', 'Lair Actions', 'Conditions'] as const) {
        await vaultSection(dm, name).click()
        await expect(vaultFiltersButton(dm)).toHaveCount(0)
      }
      for (const [section, one, first] of [['Stat Blocks', 'Beast 1', 'The beast'], ['Spells', /^Cone \d+$/, 'Burning Hands']] as const) {
        await vaultSection(dm, section).click()
        // The rows follow the section's button a moment later.
        await expect(vault.getByRole('heading', { level: 3 })).toHaveText([new RegExp(`^${section}`)])
        const total = (await listed(vault)).length
        const shut = await box(vault)
        /** The dot of the section's button, and where it is on the page; null without one. */
        const dot = () =>
          vaultSection(dm, section).evaluate((el) => {
            const { content, width, height, top, left, backgroundColor } = getComputedStyle(el, '::after')
            if (content === 'none') return null
            const at = el.getBoundingClientRect()
            return { colour: backgroundColor, at: { x: at.x + el.clientLeft + parseFloat(left), y: at.y + el.clientTop + parseFloat(top), width: parseFloat(width), height: parseFloat(height) } }
          })
        /** It is 6 px, in `role`'s colour, on the button at the top right corner of its icon. */
        const expectDot = async (role: string) => {
          const mark = (await dot())!
          const [button, icon] = [await box(vaultSection(dm, section)), await box(vaultSection(dm, section).locator('svg'))]
          expect(mark.colour).toBe(await themeColour(dm, role))
          expect(mark.at).toMatchObject({ width: 6, height: 6 })
          expect(inside(mark.at, button)).toBe(true)
          expect(Math.abs(mark.at.x - right(icon)), 'beside the icon').toBeLessThanOrEqual(2)
          expect(bottom(mark.at), 'at its top').toBeLessThanOrEqual(icon.y + icon.height / 2)
        }
        expect(await dot()).toBeNull()
        await vaultFiltersButton(dm).click()
        const panel = vaultFilters(dm)
        await expect(panel).toBeVisible()
        expect(await box(vault), 'the window keeps its size').toEqual(shut)
        // The rows keep room for a few, and nothing sticks out sideways.
        await expect.poll(async () => (await box(vault.locator('.vault-rows'))).height).toBeGreaterThanOrEqual(120)
        expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
        // Every control scrolls into sight whole, on top, with its text whole.
        const controls = panel.locator('button, select')
        const many = await controls.count()
        expect(many).toBeGreaterThan(section === 'Spells' ? 10 : 25)
        for (let i = 0; i < many; i++) {
          const control = controls.nth(i)
          await control.scrollIntoViewIfNeeded()
          const at = await box(control)
          const name = await control.evaluate((el) => el.getAttribute('aria-label') ?? el.textContent)
          // Scrolling stops at whole pixels, the rows of buttons don't.
          expect(inside({ ...at, y: at.y + 0.5, height: at.height - 1 }, await box(panel)), `${name} in the panel`).toBe(true)
          expect(await onTopAt(control, { x: at.x + at.width / 2, y: at.y + at.height / 2 }), `${name} on top`).toBe(true)
          expect(await control.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), `${name} whole`).toBe(true)
        }
        await panel.evaluate((el) => el.scrollTo(0, 0))
        await shot(dm, `filters-${section.toLowerCase().replace(' ', '-')}-${size[0]}`)

        await panel.getByRole('button', { name: one, pressed: false }).click()
        await expect.poll(async () => (await listed(vault)).length).toBeLessThan(total)
        await expect(vaultRow(dm, first)).toBeVisible()
        await expect(vaultFiltersButton(dm)).toHaveText('Filters (1)')
        await expect(vault.getByRole('heading', { level: 3 })).toContainText(`of ${total}`)
        // Folded away they are still on, and their section's button has a dot, also from another section.
        await vaultFiltersButton(dm).click()
        await expect(panel).toHaveCount(0)
        await expect(vaultSection(dm, section)).toHaveCSS('background-color', await themeColour(dm, 'accent'))
        await expectDot('accent-ink')
        await shot(dm, `filtered-${section.toLowerCase().replace(' ', '-')}-${size[0]}`)
        await vaultSection(dm, 'All').click()
        await expectDot('accent')
        await expect(vaultSection(dm, section)).toHaveAttribute('title', /1 filter on/)
        await expect(vault.getByRole('region', { name: section, exact: true }).getByRole('listitem')).toHaveCount(total)
      }
      await shot(dm, `filters-on-all-${size[0]}`)
      // CR is a filter of its own, and Clear takes them all off.
      await vaultSection(dm, 'Stat Blocks').click()
      await vaultFiltersButton(dm).click()
      await vaultFilters(dm).getByLabel('Highest CR').selectOption({ label: '2' })
      await vaultFilters(dm).getByRole('button', { name: 'Humanoid 1' }).click()
      await expect(vaultFiltersButton(dm)).toHaveText('Filters (2)')
      await expect.poll(() => listed(vault)).toEqual(['The beast', 'The humanoid'])
      await vault.getByRole('button', { name: 'Clear', exact: true }).click()
      await expect(vaultFiltersButton(dm)).toHaveText('Filters')
      await expect.poll(async () => (await listed(vault)).length).toBe(varied.length)
      // At its smallest the filters and the rows still share it.
      const at = await box(vault)
      await drag(dm, { x: right(at) - 4, y: bottom(at) - 4 }, -at.width, -at.height)
      expect((await box(vault)).height).toBe(220)
      const [panel, rows] = [await box(vaultFilters(dm)), await box(vault.locator('.vault-rows'))]
      for (const part of [panel, rows]) {
        // A line of either.
        expect(part.height).toBeGreaterThanOrEqual(24)
        expect(inside(part, await box(vault))).toBe(true)
      }
      expect(apart(panel, rows)).toBe(true)
    }))

for (const size of SIZES)
  test(`the Stat Block filters of the sample Library show whole in the Vault as it opens, with rows under them at ${size.join('x')} (#403)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, size[0], size[1])
      const vault = await openVault(dm, 'Stat Blocks')
      await vaultFiltersButton(dm).click()
      const panel = vaultFilters(dm)
      // Each box with its border, the last one's too: less than a pixel was cut off it, too little for a scroll bar.
      const boxes = panel.locator('fieldset')
      await expect(boxes).toHaveCount(4)
      for (const group of await boxes.all()) expect(inside(await box(group), await box(panel)), (await group.locator('legend').textContent())!).toBe(true)
      expect((await box(vault.locator('.vault-rows'))).height).toBeGreaterThanOrEqual(120)
    }))

test('the filters of the Vault outlive closing it, each section its own, and are off after a restart (#397)', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-vault-e2e-'))
  try {
    await withApp(async (_app, dm) => {
      await openMap(dm)
      const vault = await openVault(dm, 'Spells')
      await vaultFiltersButton(dm).click()
      await vaultFilters(dm).getByRole('button', { name: /^Cone / }).click()
      await vaultSection(dm, 'Stat Blocks').click()
      await vaultFiltersButton(dm).click()
      await vaultFilters(dm).getByRole('button', { name: /^Giant / }).click()
      await expect.poll(() => listed(vault)).toEqual(['Hill Giant', 'Ogre'])
      for (const how of ['L', 'the Dock'] as const) {
        if (how === 'L') await dm.keyboard.press('l')
        else await closeVault(dm)
        await expect(vault).toHaveCount(0)
        await openVault(dm)
        await expect(vaultFiltersButton(dm)).toHaveText('Filters (1)')
        await expect.poll(() => listed(vault)).toEqual(['Hill Giant', 'Ogre'])
      }
      await vaultSection(dm, 'Spells').click()
      await expect(vaultFiltersButton(dm)).toHaveText('Filters (1)')
    }, userData)
    await withApp(async (_app, dm) => {
      await openVault(dm, 'Stat Blocks')
      await expect(vaultFiltersButton(dm)).toHaveText('Filters')
      await expect(vaultRow(dm, 'Goblin')).toHaveCount(1)
    }, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  }
})

test('when nothing matches the Vault says so, and offers to clear the filters when they are on (#397)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1280, 800)
    await openMap(dm)
    const vault = await openVault(dm, 'Stat Blocks')
    const clear = vault.getByRole('button', { name: 'Clear filters', exact: true })
    await vaultSearch(dm).fill('xyzzy')
    await expect(vault.getByText('No Stat Block matches “xyzzy”.', { exact: true })).toBeVisible()
    await expect(clear).toHaveCount(0)

    await vaultFiltersButton(dm).click()
    await vaultFilters(dm).getByRole('button', { name: /^Giant / }).click()
    await vaultFiltersButton(dm).click()
    await vaultSearch(dm).fill('goblin')
    const text = vault.getByText('No Stat Block matches “goblin” with the filters that are on.', { exact: true })
    await expect(text).toBeVisible()
    await expect(text).toHaveCSS('color', await themeColour(dm, 'muted'))
    const [line, button, list] = [await box(text), await box(clear), await box(vault.locator('.vault-rows'))]
    for (const part of [line, button]) expect(inside(part, list)).toBe(true)
    expect(button.y).toBeGreaterThanOrEqual(bottom(line))
    expect(button.height).toBeGreaterThanOrEqual(20)
    expect(await text.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await shot(dm, 'no-match-1280')
    // It clears the filters, not the search.
    await clear.click()
    await expect.poll(() => listed(vault)).toEqual(['Goblin'])
    await expect(vaultFiltersButton(dm)).toHaveText('Filters')
    await expect(vaultSearch(dm)).toHaveValue('goblin')
    // The button that had the focus is gone; Esc still is the Vault's.
    await dm.keyboard.press('Escape')
    await expect(vault).toHaveCount(0)

    // Filters alone can leave nothing too.
    await openVault(dm, 'Spells')
    await vaultFiltersButton(dm).click()
    await vaultFilters(dm).getByRole('button', { name: /^Cone / }).click()
    await vaultFilters(dm).getByRole('button', { name: /^Force / }).click()
    await expect(vault.getByText('No Spell matches the filters that are on.', { exact: true })).toBeVisible()
    await clear.click()
    await expect(vaultRow(dm, 'Fireball')).toHaveCount(1)
    for (const [section, says] of [['All', 'Nothing in the Vault matches “xyzzy”.'], ['Lair Actions', 'None yet. Make a list with + to add it to the Lair of any Project.'], ['Conditions', 'No Condition matches “xyzzy”.']] as const) {
      await vaultSection(dm, section).click()
      await vaultSearch(dm).fill('xyzzy')
      await expect(vault.getByText(says, { exact: true })).toBeVisible()
      await expect(clear).toHaveCount(0)
    }
  }))

const MANY = 800
const many = Array.from({ length: MANY }, (_, i): StatBlock => ({ id: `m${i}`, name: `Monster ${String(i).padStart(3, '0')}`, size: 'medium', ac: 12, hp: 10 + i, speed: '30 ft.' }))

test('a list of hundreds of rows draws only those in sight, and its last row opens and places like the first (#396)', () =>
  withLibrary({ statBlocks: many }, {}, async (_app, dm) => {
    await openMap(dm)
    const vault = await openVault(dm, 'Stat Blocks')
    const rows = vault.getByRole('listitem')
    await expect(rows).toHaveCount(MANY)
    const drawn = () => rows.evaluateAll((all) => all.filter((r) => r.firstElementChild!.checkVisibility({ contentVisibilityAuto: true })).length)
    await expect.poll(drawn).toBeLessThan(80)
    expect(await drawn()).toBeGreaterThan(10)
    const list = vault.locator('.vault-rows')
    // Every row counts for the length of the list, so the scrollbar never jumps.
    const height = await list.evaluate((el) => el.scrollHeight)
    expect(height).toBeGreaterThan(MANY * 30)
    await list.hover()
    await list.evaluate((el) => el.scrollTo(0, el.scrollHeight))
    await expect(vaultRow(dm, `Monster ${MANY - 1}`)).toBeInViewport()
    expect(await list.evaluate((el) => el.scrollHeight)).toBe(height)
    await expect.poll(drawn).toBeLessThan(80)
    await clickRow(dm, `Monster ${MANY - 1}`)
    await expect(win(dm, `Monster ${MANY - 1}`)).toBeVisible()
    await openVault(dm)
    await vaultPlace(dm, `Monster ${MANY - 1}`).click()
    await expect(dm.getByRole('region', { name: 'Place Token options' })).toContainText(`Monster ${MANY - 1}`)
  }))

test('scrolling and moving the Vault with hundreds of rows keeps up with the screen (#396)', { tag: '@local' }, () =>
  withLibrary({ statBlocks: many }, {}, async (_app, dm) => {
    await openMap(dm)
    const vault = await openVault(dm, 'All')
    const measure = async (what: string, act: () => Promise<void>) => {
      await dm.evaluate(() => {
        const seen = window as unknown as { gaps: number[]; stop: boolean }
        seen.gaps = []
        seen.stop = false
        let last = performance.now()
        const tick = (now: number) => {
          seen.gaps.push(now - last)
          last = now
          if (!seen.stop) requestAnimationFrame(tick)
        }
        requestAnimationFrame(tick)
      })
      await act()
      const gaps = await dm.evaluate(() => {
        const seen = window as unknown as { gaps: number[]; stop: boolean }
        seen.stop = true
        return seen.gaps.slice(1).sort((a, b) => a - b)
      })
      const at = (part: number) => Math.round(gaps[Math.floor((gaps.length - 1) * part)])
      console.log(`${what}: ${gaps.length} frames, median ${at(0.5)} ms, 95% ${at(0.95)} ms, worst ${at(1)} ms`)
      expect(at(0.95), what).toBeLessThanOrEqual(50)
    }
    await vault.locator('.vault-rows').hover()
    await measure('scrolling', async () => {
      for (let i = 0; i < 60; i++) await dm.mouse.wheel(0, 400)
    })
    const at = await box(vault)
    await measure('moving', () => (async () => {
      await dm.mouse.move(at.x + 100, at.y + 15)
      await dm.mouse.down()
      await dm.mouse.move(at.x - 400, at.y + 60, { steps: 60 })
      await dm.mouse.up()
    })())
    await measure('changing section', async () => {
      for (const name of ['Stat Blocks', 'Spells', 'All', 'Conditions', 'All'] as const) await vaultSection(dm, name).click()
    })
    await vaultSearch(dm).click()
    await measure('searching', () => dm.keyboard.type('monster 1', { delay: 60 }))
  }))
