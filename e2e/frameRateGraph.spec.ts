import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, cutOff, inside, right, themeColour, windowBox, type Box } from './boxes'
import { textureClock } from './clocks'
import { aboveHotbar, areasList, closeVault, combatColumn, dock, helpDialog, hotbar, openAreas, openFile, openHelp, openNote, openSettings, openVault, pickTool, readUnsent, selectedArea, selectedDetails, sendBox, sendWarning, tableZoom, vaultSearch } from './dmPanels'
import { fight, goblin, setTable } from './dragonFight'
import { barePoint, mapFit, panClear, pickTheme, resizeDm, settled, showTableViewWindow, tellStatus, unsent, windowFor, withApp } from './electronApp'
import { text, withNotesInApp } from './noteInWindow'
import { contrast, dispatch, rgba } from './pixels'
import { solidPng } from './pngFixture'

// The frame rate graph (GLOSSARY): F7 shows how smoothly the DM View drew the Map, right above the Send box (#495).

const shots = process.env.E2E_SHOTS
const SIZES = [[1280, 800], [1920, 1080]] as const
const AT_REST = 'The Map is at rest: move it to see its frame rate.'

const graph = (dm: Page) => dm.getByRole('region', { name: 'Frame rate' })
async function save(dm: Page, name: string) {
  if (!shots) return
  await settled(dm)
  await dm.screenshot({ path: `${shots}/${name}.png` })
}

/** Pans the Map a little there and back with the right button, so there are frames to show. */
async function pan(dm: Page) {
  const at = await barePoint(dm)
  await dm.mouse.move(at.x, at.y)
  await dm.mouse.down({ button: 'right' })
  await dm.mouse.move(at.x + 60, at.y + 40, { steps: 60 })
  await dm.mouse.move(at.x, at.y, { steps: 60 })
  await dm.mouse.up({ button: 'right' })
}

/** The graph stands right above the Send box, or the warnings above that, in line with its right edge, over no panel and whole. */
async function standsAboveSendBox(dm: Page, what: string) {
  const top = async () => (await box((await sendWarning(dm).isVisible()) ? sendWarning(dm) : sendBox(dm))).y
  await expect.poll(async () => (await top()) - bottom(await box(graph(dm))), `${what}: right above it`).toBeCloseTo(8, 0)
  const own = await box(graph(dm))
  expect(right(own), `${what}: in line with it`).toBeCloseTo(right(await box(sendBox(dm))), 0)
  expect(inside(own, await windowBox(dm)), `${what}: on screen`).toBe(true)
  for (const panel of [sendBox(dm), sendWarning(dm), hotbar(dm), aboveHotbar(dm), combatColumn(dm), dock(dm), dm.locator('.map-tabs')])
    if (await panel.isVisible()) expect(apart(own, await box(panel)), `${what}: clear of ${await panel.getAttribute('class')}`).toBe(true)
  expect(await cutOff(graph(dm)), `${what}: whole`).toEqual([])
}

/** Its size, and its colours from the Theme. */
async function looksRight(dm: Page, what: string) {
  const [own, bars] = [await box(graph(dm)), graph(dm).locator('svg')]
  expect(own.width, `${what}: width`).toBeCloseTo(318, 0)
  expect(own.height, `${what}: height`).toBeGreaterThan(120)
  expect(own.height, `${what}: height`).toBeLessThan(180)
  expect(await box(bars), `${what}: the bars`).toMatchObject({ width: 300, height: 80 })
  const colours = [
    [graph(dm), 'background-color', 'panel'], [graph(dm), 'border-top-color', 'line'], [graph(dm), 'color', 'text'],
    [bars, 'background-color', 'bg'], [bars.locator('.bars'), 'stroke', 'accent'], [bars.locator('.half'), 'stroke', 'muted'],
    [graph(dm).getByText('30 s ago'), 'color', 'muted'],
  ] as const
  for (const [part, property, role] of colours) await expect(part, `${what}: ${role}`).toHaveCSS(property, await themeColour(dm, role))
}

const ROOFTOPS = 'Rooftops of the Merchant Quarter'
/** Adds a second Map, which opens. */
const addMap = (dm: Page) =>
  dm.evaluate(([bytes, name]) => window.dndSplitter.dispatch({ type: 'addMap', bytes: new Uint8Array(bytes), name }), [[...solidPng(1200, 800, [60, 90, 60])], ROOFTOPS] as const)

/** Sends at ½×, goes back to 1× and opens another Map: both warnings of the Send box. */
async function bothWarnings(dm: Page) {
  await tableZoom(dm).out.click()
  await sendBox(dm).getByRole('button', { name: 'Send to table' }).click()
  await expect(unsent(dm)).toHaveText('Players see everything')
  await tableZoom(dm).now.click()
  await addMap(dm)
  await expect(sendWarning(dm)).toHaveText(`Send switches players to ${ROOFTOPS}.Players are still at ½×, not Table Scale.`)
}

for (const size of SIZES)
  test(`the frame rate graph stands right above the Send box and its warnings in a ${size.join('x')} window, over no other panel, in and out of Combat`, () =>
    withApp(async (app, dm) => {
      await setTable(app, dm, size, [], [])
      await dm.keyboard.press('F7')
      await pan(dm)
      await expect(graph(dm)).toContainText('p50')
      await standsAboveSendBox(dm, 'nothing Sent')
      await looksRight(dm, 'nothing Sent')
      await pickTool(dm, 'Table View')
      await standsAboveSendBox(dm, 'a tool’s options')
      await pickTool(dm, 'Select')
      await showTableViewWindow(dm)
      await sendBox(dm).getByRole('button', { name: 'Send to table' }).click()
      await expect(unsent(dm)).toHaveText('Players see everything')
      await standsAboveSendBox(dm, 'a pill')
      await save(dm, `${size[0]}-pill`)

      await fight(app, dm, size[0], size[1])
      await pan(dm)
      await standsAboveSendBox(dm, 'Combat')
      await looksRight(dm, 'Combat')
      await save(dm, `${size[0]}-combat`)
      await bothWarnings(dm)
      await standsAboveSendBox(dm, 'both warnings')
      await save(dm, `${size[0]}-warnings`)
      await pickTheme(dm, 'Light')
      await standsAboveSendBox(dm, 'Light')
      await looksRight(dm, 'Light')
      await save(dm, `${size[0]}-warnings-light`)
    }))

test('F7 shows and hides the frame rate of the last 30 seconds', () =>
  withApp(async (app, dm) => {
    await setTable(app, dm, [1280, 800], [], [])
    await dm.keyboard.press('F7')
    await expect(graph(dm)).toBeVisible()
    await pan(dm)
    for (const name of ['p50', 'p95', 'p99', 'slowest']) await expect(graph(dm)).toContainText(new RegExp(`${name}\\d+ fps\\d+\\.\\d ms`))
    await expect(graph(dm).locator('.bars')).toHaveAttribute('d', /V/)
    await dm.keyboard.press('F7')
    await expect(graph(dm)).toBeHidden()
  }, undefined, { maxFps: 0 }))

test('in a narrow window the graph stands on the Send box where that wraps above the Hotbar, and is no wider than the room beside the Combat column', () =>
  withApp(async (app, dm) => {
    await fight(app, dm, 1280, 800)
    // Something Sent and the window Hidden: Show Table View is Send's widest button. Show and Send just fits beside the column of a 700 px window on Linux.
    await dm.evaluate(async () => {
      await window.dndSplitter.showAndSend()
      await window.dndSplitter.hideTableViewWindow()
    })
    await expect(sendBox(dm).getByRole('button', { name: 'Show Table View' })).toBeVisible()
    await dm.keyboard.press('F7')
    await pan(dm)
    for (const width of [700, 560]) {
      await resizeDm(app, dm, width, 700)
      await expect.poll(async () => (await box(sendBox(dm))).height).toBeGreaterThan(60)
      await expect.poll(async () => bottom(await box(sendBox(dm))) <= (await box(hotbar(dm))).y).toBe(true)
      await standsAboveSendBox(dm, `${width} px`)
      await save(dm, `${width}-wide`)
    }
  }))

test('with nothing drawn for 30 seconds the graph says that the Map is at rest, as wide as with numbers, until it moves', () =>
  withApp(async (app, dm) => {
    await setTable(app, dm, [1280, 800], [], [])
    await dm.keyboard.press('F7')
    await pan(dm)
    await expect(graph(dm).getByRole('definition').first()).toBeVisible()
    const now = await dm.evaluate(() => performance.now())
    await textureClock([dm], now + 31_000)
    await expect(graph(dm).getByText(AT_REST, { exact: true })).toBeVisible()
    await expect(graph(dm).getByRole('definition')).toHaveCount(0)
    await expect(graph(dm).locator('.bars')).toHaveAttribute('d', '')
    await standsAboveSendBox(dm, 'at rest')
    await looksRight(dm, 'at rest')
    await save(dm, '1280-at-rest')
    await textureClock([dm], null)
    await pan(dm)
    await expect(graph(dm)).toContainText('p95')
    await expect(graph(dm)).not.toContainText(AT_REST)
  }))

test('the graph reads well in every ready-made Theme', () =>
  withApp(async (app, dm) => {
    await setTable(app, dm, [1280, 800], [], [])
    await dm.keyboard.press('F7')
    for (const theme of ['Default', 'Dark', 'Light', 'Parchment', 'High contrast']) {
      await pickTheme(dm, theme)
      await pan(dm)
      await looksRight(dm, theme)
      const colour = async (role: string) => rgba(await themeColour(dm, role))
      expect(contrast(await colour('text'), await colour('panel')), `${theme}: the numbers`).toBeGreaterThan(4.5)
      expect(contrast(await colour('muted'), await colour('panel')), `${theme}: their names`).toBeGreaterThan(4.5)
      expect(contrast(await colour('accent'), await colour('bg')), `${theme}: the bars`).toBeGreaterThan(3)
      await save(dm, `1280-${theme.toLowerCase().replace(' ', '-')}`)
    }
  }))

test('every click and drag on the graph goes to what is under it: a Token, the Map and a row of On this Map', () =>
  withApp(async (app, dm) => {
    await setTable(app, dm, [1280, 800], [{ statBlock: goblin, at: { x: 625, y: 375 } }], [])
    await dm.keyboard.press('F7')
    const own = await box(graph(dm))
    const middle = { x: own.x + own.width / 2, y: own.y + own.height / 2 }
    await panClear(dm, 625, 375, middle)
    await dm.mouse.click(middle.x, middle.y)
    await expect(selectedDetails(dm)).toContainText('Goblin 1')

    const before = (await mapFit(dm)).onPage(0, 0)
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(middle.x - 50, middle.y - 30, { steps: 5 })
    await dm.mouse.up({ button: 'right' })
    const after = (await mapFit(dm)).onPage(0, 0)
    expect([after.x - before.x, after.y - before.y].map(Math.round)).toEqual([-50, -30])

    for (let i = 1; i <= 30; i++) await dispatch(dm, { type: 'addArea', name: `Room ${i}`, shapes: [{ kind: 'rectangle', from: { x: 10 * i, y: 100 }, to: { x: 10 * i + 50, y: 200 } }] })
    const rooms = (await openAreas(dm)).getByText(/^Room \d+$/)
    await expect(rooms).toHaveCount(30)
    const under = (await Promise.all((await rooms.all()).map(async (room) => ({ name: await room.textContent(), at: await box(room) })))).find((room) => inside(room.at, own))!
    await dm.mouse.click(under.at.x + under.at.width / 2, under.at.y + under.at.height / 2)
    await expect(selectedArea(dm)).toContainText(under.name!)
  }))

/** The middle of what two boxes share. */
const shared = (a: Box, b: Box) => ({
  x: (Math.max(a.x, b.x) + Math.min(right(a), right(b))) / 2,
  y: (Math.max(a.y, b.y) + Math.min(bottom(a), bottom(b))) / 2,
})
/** Whether the graph is drawn over `other`, where the two meet. It lets clicks through, as do a tooltip and all under a dialog, so they take them for this look only. */
async function liesOver(dm: Page, other: Locator) {
  const [own, its] = [await box(graph(dm)), await box(other)]
  expect(apart(own, its), 'they meet').toBe(false)
  const [under] = await other.elementHandles()
  return graph(dm).evaluate((el, { at: { x, y }, under }) => {
    const root = document.getElementById('root')!
    const { inert } = root
    const both = [el, under as HTMLElement]
    root.inert = false
    for (const e of both) e.style.pointerEvents = 'auto'
    const top = document.elementFromPoint(x, y)
    for (const e of both) e.style.pointerEvents = ''
    root.inert = inert
    if (!both.some((e) => e.contains(top))) throw new Error(`Something else is on top: ${top?.className}`)
    return el.contains(top)
  }, { at: shared(own, its), under })
}

test('the graph lies over the Map, On this Map and the Vault, and under what is unsent, messages, Settings, File and dialogs', () =>
  withApp(async (app, dm) => {
    // So low that the pop-ups under the Dock reach it, File too, which is the shortest.
    await setTable(app, dm, [1000, 520], [], [])
    for (let i = 1; i <= 30; i++) await dispatch(dm, { type: 'addArea', name: `Room ${i}`, shapes: [{ kind: 'rectangle', from: { x: 10 * i, y: 100 }, to: { x: 10 * i + 50, y: 200 } }] })
    await dm.keyboard.press('F7')
    expect(await liesOver(dm, dm.locator('.map-host canvas')), 'over the Map').toBe(true)
    expect(await liesOver(dm, await openVault(dm)), 'over the Vault').toBe(true)
    await save(dm, 'over-the-vault')
    await closeVault(dm)
    await openAreas(dm)
    expect(await liesOver(dm, areasList(dm)), 'over On this Map').toBe(true)
    await save(dm, 'over-on-this-map')
    expect(await liesOver(dm, await readUnsent(dm)), 'under what is unsent').toBe(false)
    await save(dm, 'under-what-is-unsent')
    for (const open of [openSettings, openFile, openHelp]) {
      const opened = await open(dm)
      expect(await liesOver(dm, opened), `under ${await opened.getAttribute('aria-label')}`).toBe(false)
      await save(dm, `under-${(await opened.getAttribute('aria-label'))!.toLowerCase()}`)
      await dm.keyboard.press('Escape')
      await expect(opened).toBeHidden()
    }
    await tellStatus(app, dm, { lastError: 'The Project could not be saved: the disk is full. '.repeat(20) })
    const message = dm.getByRole('alert')
    await expect(message).toBeVisible()
    expect(await liesOver(dm, message), 'under a message').toBe(false)
    await save(dm, 'under-a-message')
  }))

test('the graph does not count for the Free area: the Map is fitted as without it', () =>
  withApp(async (app, dm) => {
    // The Send box stands above the Hotbar here, where it does count.
    await setTable(app, dm, [800, 700], [], [])
    expect(bottom(await box(sendBox(dm)))).toBeLessThanOrEqual((await box(hotbar(dm))).y)
    const corners = async () => {
      const fit = await mapFit(dm)
      return [fit.onPage(0, 0), fit.onPage(1200, 800)]
    }
    const without = await corners()
    await dm.keyboard.press('F7')
    await expect(graph(dm)).toBeVisible()
    await resizeDm(app, dm, 900, 700)
    await expect.poll(async () => (await corners())[1].x).not.toBeCloseTo(without[1].x, 0)
    await resizeDm(app, dm, 800, 700)
    await expect.poll(corners).toEqual(without)
  }))

test('F7 does nothing with Ctrl, Alt, Shift or Meta or while a dialog other than Help is open, and once while it is held', () =>
  withApp(async (app, dm) => {
    await setTable(app, dm, [1280, 800], [{ statBlock: goblin, at: { x: 625, y: 375 } }], [])
    for (const key of ['Control', 'Alt', 'Shift', 'Meta']) {
      await dm.keyboard.press(`${key}+F7`)
      await expect(graph(dm), key).toHaveCount(0)
    }
    await dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('button', { name: 'Start combat' }).click()
    const start = dm.getByRole('dialog', { name: 'Start combat' })
    await expect(start).toBeVisible()
    await dm.keyboard.press('F7')
    await expect(graph(dm), 'Start combat').toHaveCount(0)
    await dm.keyboard.press('Escape')
    await expect(start).toBeHidden()

    // A second key down without an up is what a held key sends.
    await dm.keyboard.down('F7')
    await dm.keyboard.down('F7')
    await dm.keyboard.up('F7')
    await expect(graph(dm)).toBeVisible()
    for (const key of ['Control', 'Alt', 'Shift', 'Meta']) {
      await dm.keyboard.press(`${key}+F7`)
      await expect(graph(dm), key).toBeVisible()
    }
    // Only one of two Maps can be deleted.
    await addMap(dm)
    await dm.getByRole('tab', { name: 'Lair', exact: true }).click({ button: 'right' })
    await dm.getByRole('menuitem', { name: 'Delete…' }).click()
    const question = dm.getByRole('alertdialog')
    await expect(question).toBeVisible()
    await dm.keyboard.press('F7')
    await expect(graph(dm), 'a question').toBeVisible()
    await question.getByRole('button', { name: 'Cancel' }).click()

    await openHelp(dm)
    await dm.keyboard.press('F7')
    await expect(graph(dm), 'Help').toHaveCount(0)
    await dm.keyboard.press('F7')
    await expect(graph(dm), 'Help').toBeVisible()
    await expect(helpDialog(dm)).toBeVisible()
  }))

test('F7 works while the DM types in a field or a Note, and leaves the text and the cursor alone', () =>
  withNotesInApp({ 'Cave.md': 'A dark cave.\n' }, async (dm) => {
    await openVault(dm, 'Stat Blocks')
    const search = vaultSearch(dm)
    await search.fill('gob')
    await dm.keyboard.press('F7')
    await expect(graph(dm)).toBeVisible()
    await dm.keyboard.type('lin')
    await expect(search).toHaveValue('goblin')
    await search.fill('')

    const note = text(await openNote(dm, 'Cave'))
    await note.getByText('A dark cave.').click()
    await dm.keyboard.press('End')
    await dm.keyboard.press('F7')
    await expect(graph(dm)).toHaveCount(0)
    await dm.keyboard.type(' Bats!')
    await expect(note).toContainText('A dark cave. Bats!')
    await dm.keyboard.press('F7')
    await expect(graph(dm)).toBeVisible()
  }))

test('the graph is hidden after a start, also when it was left open, and never on the Table View window', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-frame-rate-'))
  writeFileSync(join(userData, 'settings.json'), JSON.stringify({ tourSeen: true }))
  try {
    await withApp(async (app, dm) => {
      await setTable(app, dm, [1280, 800], [], [])
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      await dm.keyboard.press('F7')
      await expect(graph(dm)).toBeVisible()
      await player.keyboard.press('F7')
      await expect(player.locator('canvas')).toBeVisible()
      await expect(graph(player)).toHaveCount(0)
      await expect(graph(dm)).toBeVisible()
    }, userData)
    await withApp(async (_app, dm) => {
      await expect(sendBox(dm)).toBeVisible()
      await expect(graph(dm)).toHaveCount(0)
      await dm.keyboard.press('F7')
      await expect(graph(dm)).toBeVisible()
    }, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  }
})

test('Help says what F7 does and what the numbers of the graph mean', () =>
  withApp(async (_app, dm) => {
    const row = (await openHelp(dm)).getByRole('row', { name: /^F7 / })
    await expect(row).toContainText('frame rate graph')
    await expect(row).toContainText('above the Send box')
    await expect(row).toContainText('last 30 seconds')
    await expect(row).toContainText(/fps, frames a second \(the more, the smoother\), and in ms, how long one frame took/)
    await expect(row).toContainText(/half of the frames were at least as fast as p50, 95% as p95 and 99% as p99, and slowest is the one that took longest/)
    await expect(row).toContainText(/players never see it/)
    await row.scrollIntoViewIfNeeded()
    expect(await cutOff(row)).toEqual([])
    await save(dm, 'help')
  }))
