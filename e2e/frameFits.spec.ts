import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import type { StatBlock } from '../src/core/library'
import {
  aboveHotbar, clearSelection, combatColumn, onThisMap, openEffectMarkers, openOnThisMap, openTableViewSettings, panelButton, pickEffectMarkerTool, pickTool,
  selectArea, selectedArea, selectedDetails, sendBox, sendWarning, setDetailsWidth, tableZoom, toolOptions, turnBar, turnBox, underDock,
  closeVault,
  openNotes,
  pinOnMap,
} from './dmPanels'
import { turnTo } from './dragonFight'
import { mapFollowed, resizeDm, settled, showTableViewWindow, startCombat, unsent, withApp } from './electronApp'
import { dispatch } from './pixels'
import { solidPng } from './pngFixture'

// Every fixed panel of the DM View beside every other, with the longest texts: none lies over another, and nothing in them is
// cut off (#388, spec #377 story 15).

const shots = process.env.E2E_SHOTS
const SIZES = [[1280, 800], [1920, 1080]] as const
const LONG = 'Archmage Valindra Shadowmantle of the Hosttower Arcane'
const boss: StatBlock = {
  id: 'boss', name: LONG, size: 'gargantuan', ac: 25, hp: 1546, speed: '120 ft., burrow 100 ft., climb 100 ft., fly 120 ft. (hover), swim 100 ft.',
  actions: [{ name: 'Multiattack of the Everburning Hosttower', text: 'Valindra makes three attacks with her staff. '.repeat(8) }],
  traits: [{ name: 'Legendary Resistance (3/Day)', text: 'If Valindra fails a saving throw, she can choose to succeed instead. '.repeat(3) }],
}

/** Areas, Effect Markers, Maps and Tokens with long names, and everything unsent off Table Scale; with `sent`, since a first Send. */
async function openFullProject(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number], notes: string, sent = false) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate(async ({ png, notes, LONG, sent }) => {
    const api = window.dndSplitter
    const bytes = new Uint8Array(png)
    await api.dispatch({ type: 'setNotesFolder', path: notes })
    await api.dispatch({ type: 'importImageMap', bytes, name: 'The Sunken Cathedral of Dol Arrah' })
    for (const name of ['Cellar', 'Rooftops of the Merchant Quarter', 'Forest road', 'Demo']) await api.dispatch({ type: 'addMap', bytes, name })
    if (sent) {
      await api.showAndSend()
      await api.hideTableViewWindow()
    }
    for (let i = 0; i < 120; i++) await api.dispatch({ type: 'addArea', name: i ? `Room ${i}` : LONG, shapes: [{ kind: 'rectangle', from: { x: 5 * i, y: 100 }, to: { x: 5 * i + 50, y: 200 } }] })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 52, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'line', origin: { x: 600, y: 300 }, sizeFt: 100, widthFt: 5, colour: '#336699', label: LONG } })
    await api.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
    await api.dispatch({ type: 'zoomTableViewRect', zoom: 0.15 })
  }, { png: [...solidPng(1200, 800, [60, 90, 60])], notes, LONG, sent })
  await expect(dm.locator('.map-tab')).toHaveCount(5)
  await expect(tableZoom(dm).now).toHaveText('0.15×')
  await expect(unsent(dm)).toHaveText(/^1\d\d Unsent Changes$/)
  await mapFollowed(dm)
}

async function eightInCombat(dm: Page) {
  for (let i = 0; i < 6; i++) await dispatch(dm, { type: 'addToken', statBlock: boss, at: { x: 125 + 150 * i, y: 625 } })
  for (const name of [`Ser ${LONG}`, 'Bram']) await dispatch(dm, { type: 'addPc', name })
  await startCombat(dm)
  await expect(turnBox(dm)).toBeVisible()
}

/** Everything wrong with the panels that are fixed in their place, as drawn now; empty when all is well. */
const wrong = (dm: Page): Promise<string[]> =>
  dm.evaluate(() => {
    const wrong: string[] = []
    const panels = ['.combat-column-card', '.map-tabs', '.dock', '.under-dock', '.hotbar', '.above-hotbar', '.send-box-warning', '.send-box'].flatMap((at) => {
      const el = document.querySelector<HTMLElement>(at)
      const box = el?.getBoundingClientRect()
      return el && box && box.width && box.height ? [{ at, el, box }] : []
    })
    for (const [i, { at, el, box }] of panels.entries()) {
      if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) wrong.push(`${at} is partly off the window`)
      for (const { at: other, box: o } of panels.slice(i + 1))
        if (box.right > o.left && o.right > box.left && box.bottom > o.top && o.bottom > box.top)
          wrong.push(`${at} and ${other} lie over each other by ${Math.round(Math.min(box.right, o.right) - Math.max(box.left, o.left))} x ${Math.round(Math.min(box.bottom, o.bottom) - Math.max(box.top, o.top))}`)
      // Nothing else over it either.
      for (const x of [box.left + 14, box.left + box.width / 2, box.right - 14])
        for (const y of [box.top + 14, box.top + box.height / 2, box.bottom - 14]) {
          const top = document.elementFromPoint(x, y)
          if (!top || !(el.contains(top) || top.closest('.under-dock') === el)) wrong.push(`${at} is covered at ${Math.round(x)}, ${Math.round(y)} by ${top?.className || top?.tagName}`)
        }
      // What is in it ends within it sideways, and within every box in it that cuts off: only down can the DM scroll.
      for (const part of el.querySelectorAll<HTMLElement>('*')) {
        const r = part.getBoundingClientRect()
        if (!r.width || !r.height || part.closest('svg') !== null && part.tagName !== 'svg') continue
        const style = getComputedStyle(part)
        // For a screen reader only, or folded away.
        // Text too long for its line ends in "…", and what follows on that line goes with it.
        let up: HTMLElement | null = part
        while (up && up !== el && !(getComputedStyle(up).textOverflow === 'ellipsis' && !getComputedStyle(up).display.includes('flex'))) up = up.parentElement
        const dotted = up !== el && up !== null
        if (dotted && up !== part) continue
        if (style.visibility === 'hidden' || style.clipPath !== 'none' || part.closest('.visually-hidden, .sr-only, .panel-resizer, input[type=color]')) continue
        const what = `${at} ${part.tagName.toLowerCase()}.${part.className} "${(part.textContent || part.getAttribute('aria-label') || '').trim().slice(0, 30)}"`
        if (r.left < box.left - 1 || r.right > box.right + 1) wrong.push(`${what} sticks out sideways: ${Math.round(r.left)}-${Math.round(r.right)} of ${Math.round(box.left)}-${Math.round(box.right)}`)
        // Nor past a box in it that cuts it off, or scrolls sideways.
        for (let clip = part.parentElement; clip && clip !== el; clip = clip.parentElement) {
          if (getComputedStyle(clip).overflowX === 'visible') continue
          const c = clip.getBoundingClientRect()
          if (r.left < c.left - 1 || r.right > c.right + 1) wrong.push(`${what} is cut off sideways by ${clip.className}: ${Math.round(r.left)}-${Math.round(r.right)} of ${Math.round(c.left)}-${Math.round(c.right)}`)
          break
        }
        // Room to read what is in a text field.
        if (part.matches('input:not([type=color], [type=range], [type=number], [type=checkbox])') && !/HP/.test((part as HTMLInputElement).placeholder) && r.width < 80) wrong.push(`${what} is only ${Math.round(r.width)} px wide`)
        const own = [...part.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
        if (!own || part.matches('option, select')) continue
        const range = document.createRange()
        range.selectNodeContents(part)
        const t = range.getBoundingClientRect()
        if (!dotted && style.display !== 'inline' && (t.right > r.right + 1 || t.left < r.left - 1)) wrong.push(`${what}: its text is cut off sideways`)
        if (style.overflowY === 'hidden' && part.scrollHeight > part.clientHeight + 2) wrong.push(`${what}: its text is cut off below`)
      }
    }
    return [...new Set(wrong)]
  })

/** All is well once the Hotbar and its options are in place, which is a frame after the panels. */
const expectFits = (dm: Page, what: string) => expect.poll(() => wrong(dm), { message: what, timeout: 3_000 }).toEqual([])

const fogEdgeMenu = (dm: Page) => dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
/** Everything that opens under the Dock. */
const UNDER: [string, (dm: Page) => Locator, (dm: Page) => Promise<unknown>][] = [
  ['nothing', underDock, async () => {}],
  ['On this Map', onThisMap, openOnThisMap],
  ['a selected Area', selectedArea, (dm) => selectArea(dm, LONG)],
  ['Fog Edge', fogEdgeMenu, async (dm) => (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()],
]
const TOOLS = [
  ...(['Table View', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Ruler'] as const).map((name) => ({ name, take: (dm: Page) => pickTool(dm, name) })),
  { name: 'Cone' as const, take: (dm: Page) => pickEffectMarkerTool(dm, 'Cone') },
  ...(['Map Pieces', 'Calibrate'] as const).map((name) => ({
    name,
    take: async (dm: Page) => {
      await dm.getByRole('button', { name: 'Demo menu' }).click()
      await dm.getByRole('menuitem', { name: `${name}…` }).click()
    },
  })),
  // From the Vault, which floats over the panels and fades meanwhile. Last, as it closes the Fog Edge menu.
  {
    name: 'Pin on Map' as const,
    take: async (dm: Page) => {
      await openNotes(dm)
      await pinOnMap(dm, LONG).click()
      await closeVault(dm)
    },
  },
]
const slug = (s: string) => s.replaceAll(' ', '-').toLowerCase()

async function save(dm: Page, name: string) {
  if (!shots) return
  await settled(dm)
  await dm.screenshot({ path: `${shots}/${name}.png` })
}

/** Everything there is above the Hotbar beside what is open under the Dock now. */
async function everyTool(dm: Page, what: string, picture: string) {
  await pickTool(dm, 'Select')
  await expectFits(dm, what)
  for (const { name, take } of TOOLS) {
    await take(dm)
    await expect(toolOptions(dm, name)).toBeVisible()
    await expectFits(dm, `${what}, with ${name}`)
    if (name === 'Fog') await save(dm, `fits-${picture}`)
  }
}

async function withNotes(run: (folder: string) => Promise<void>) {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-frame-'))
  writeFileSync(join(folder, `${LONG}.md`), `# ${LONG}\n\nThe party meets her at the gate.\n`)
  try {
    await run(folder)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

for (const size of SIZES)
  for (const combat of [false, true])
    for (const [under, place, open] of UNDER)
      test(`no fixed panel of a ${size.join('x')} window covers another, and nothing is cut off: ${under} under the Dock${combat ? ', in Combat with 8 Combatants' : ''}`, () =>
        withNotes((notes) =>
          withApp(async (app, dm) => {
            // All of the Send box's long lines: Show and Send or Show Table View with the Table View window hidden, and ready to Send.
            await openFullProject(app, dm, size, notes, under !== 'nothing')
            if (combat) await eightInCombat(dm)
            await expect(sendBox(dm).getByRole('button', { name: under === 'nothing' ? 'Show and Send' : 'Show Table View' })).toBeVisible()
            await open(dm)
            if (under !== 'nothing') await expect(place(dm)).toBeVisible()
            await expectFits(dm, 'hidden Table View window')
            if (under === 'nothing') await showTableViewWindow(dm)
            await everyTool(dm, under, `${slug(under)}${combat ? '-combat' : ''}-${size[0]}`)
            if (under === 'Fog Edge') {
              // Placing something closes that menu, or the first Esc would close it and not end the placing.
              await expect(place(dm)).toHaveCount(0)
              await open(dm)
            }
            if (under !== 'nothing') await expect(place(dm)).toBeVisible()
            await pickTool(dm, 'Select')

            if (combat) {
              await dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem').filter({ hasText: `${LONG} 1` }).first().click()
              await expect(selectedDetails(dm)).toBeVisible()
              await pickTool(dm, 'Table View')
              await expectFits(dm, `${under}, with the Details`)
              // With the Combat Tracker closed the Turn bar has the turn, over the Details and alone.
              await turnTo(dm, `Ser ${LONG}`)
              await panelButton(dm, 'Combat Tracker').click()
              await expect(turnBar(dm)).toContainText(`Ser ${LONG}`)
              await expect(selectedDetails(dm)).toBeVisible()
              await expectFits(dm, `${under}, with the Turn bar and the Details`)
              await pickTool(dm, 'Select')
              await clearSelection(dm).click()
              await expect(selectedDetails(dm)).toHaveCount(0)
              await expectFits(dm, `${under}, with the Turn bar`)
              await pickTool(dm, 'Fog')
              await expectFits(dm, `${under}, with the Turn bar and Fog`)
              await save(dm, `fits-turn-bar-${slug(under)}-${size[0]}`)
              await pickTool(dm, 'Select')
              await panelButton(dm, 'Combat Tracker').click()
              await expect(turnBox(dm)).toBeVisible()
            }
            if (under === 'a selected Area') return
            // An Effect Marker's Map box: selected in its list, then what was open opens again.
            await (await openEffectMarkers(dm)).getByText(LONG).click()
            await expect(aboveHotbar(dm).getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
            if (under === 'nothing') await dm.getByRole('navigation', { name: 'Dock' }).getByRole('button', { name: 'On this Map' }).click()
            else await open(dm)
            await expect(aboveHotbar(dm).getByRole('region', { name: 'Selected Effect Marker' })).toBeVisible()
            await expectFits(dm, `${under}, with a Map box`)
            await save(dm, `fits-map-box-${slug(under)}${combat ? '-combat' : ''}-${size[0]}`)
          }),
        ))

for (const size of SIZES)
  test(`with every warning above the Send box, no fixed panel of a ${size.join('x')} window covers another in Combat, and nothing is cut off`, () =>
    withNotes((notes) =>
      withApp(async (app, dm) => {
        await openFullProject(app, dm, size, notes)
        await eightInCombat(dm)
        // Players see this Map off Table Scale, and the DM opens one with a long name at Table Scale.
        await showTableViewWindow(dm)
        await sendBox(dm).getByRole('button', { name: 'Send to table' }).click()
        await dm.getByRole('tab', { name: 'Rooftops of the Merchant Quarter', exact: true }).click()
        await expect(sendWarning(dm)).toContainText('Send switches players to Rooftops of the Merchant Quarter.')
        await expect(sendWarning(dm)).toContainText('Players are still at 0.15×, not Table Scale.')
        await dispatch(dm, { type: 'addArea', name: LONG, shapes: [{ kind: 'rectangle', from: { x: 5, y: 100 }, to: { x: 50, y: 200 } }] })
        for (const [under, place, open] of UNDER) {
          await pickTool(dm, 'Select')
          await open(dm)
          if (under !== 'nothing') await expect(place(dm)).toBeVisible()
          await expectFits(dm, under)
          await pickTool(dm, 'Fog')
          await expectFits(dm, `${under}, with Fog`)
          await save(dm, `fits-warnings-${slug(under)}-${size[0]}`)
        }
      }),
    ))

test('at 1280x800 the panels keep clear of each other however wide the DM drags them', () =>
  withNotes((notes) =>
    withApp(async (app, dm) => {
      await openFullProject(app, dm, [1280, 800], notes)
      await eightInCombat(dm)
      await openOnThisMap(dm)
      await pickTool(dm, 'Fog')
      for (const column of [280, 340, 700]) {
        await setDetailsWidth(dm, column)
        await pickTool(dm, 'Fog')
        for (const list of [280, 1600]) {
          await dm.evaluate((w) => window.dndSplitter.setPanelWidth('rightPanel', w), list)
          await expectFits(dm, `a ${column} px column and ${list} px On this Map`)
        }
      }
      // Dragged as far as they go, both stop where the other panels need the room.
      const drag = async (name: string, dx: number) => {
        const b = (await dm.getByRole('separator', { name }).boundingBox())!
        await dm.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
        await dm.mouse.down()
        await dm.mouse.move(b.x + b.width / 2 + dx, b.y + b.height / 2, { steps: 6 })
        await dm.mouse.up()
      }
      await drag('Resize what is under the Dock', -500)
      await expectFits(dm, 'On this Map dragged wide')
      await drag('Resize the Combat column', 500)
      await expectFits(dm, 'the Combat column dragged wide')
      // What the edge says is what is drawn, so the next drag starts there.
      for (const [name, panel] of [['Resize what is under the Dock', onThisMap(dm)], ['Resize the Combat column', combatColumn(dm)]] as const) {
        const width = Number(await dm.getByRole('separator', { name }).getAttribute('aria-valuenow'))
        expect(Math.abs((await panel.boundingBox())!.width - width), name).toBeLessThanOrEqual(3)
      }
      await save(dm, 'fits-dragged')
    }),
  ))
