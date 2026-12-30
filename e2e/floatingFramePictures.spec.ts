import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import {
  closeVault, dock, openItem, openNote, openOnThisMap, openTableViewSettings, panelButton, pickEffectMarkerTool, pickTool, readUnsent, selectArea,
  selectEffectMarker, selectedDetails, sendBox, tableZoom, toolButton, toolOptions, turnBox,
} from './dmPanels'
import { browserWindowShowing, mapFollowed, resizeDm, settled, showTableViewWindow, startCombat, unsent, withApp } from './electronApp'
import { drawArt, drawSheets, px, type Sheet, SIZES, slug, SQUARE } from './pictures'
import { dispatch } from './pixels'

/**
 * Not a test of behaviour: pictures of the floating frame (#388, ADR-0038), for the DM to judge by eye: every fixed place,
 * Combat with 8 Combatants, each tool's options, the Send box and an empty Project, at both sizes; then contact sheets:
 *
 *   E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/floatingFramePictures.spec.ts
 *
 * Look at `<folder>/sheets` first; the pictures themselves are in `<folder>/1280x800` and `<folder>/1920x1080`, named by the
 * size of the window, frame included. Without `E2E_SHOTS` it is skipped.
 */
const shots = process.env.E2E_SHOTS

const NOTE = '# The Ruined Hall\n\nThe party meets **Marla** at the gate. The bell in the tower rings by itself at night.\n\n## Read aloud\n\n> Rain drips through the broken roof onto a red rug.\n\n## Loot\n\n- 50 gp in a clay jar\n- *A silver key*, for the crypt\n'

async function setUp(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number], notes: string) {
  // The app maximises its window as it starts, which would undo a size set before that.
  const win = await browserWindowShowing(app, 'dm.html')
  await expect.poll(() => win.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
  await resizeDm(app, dm, width, height)
  const { map } = await drawArt(dm, 'light')
  writeFileSync(join(notes, 'The Ruined Hall.md'), NOTE)
  writeFileSync(join(notes, 'Marla.md'), '# Marla\n\nKeeper of the gate.\n')
  await dm.evaluate(async ({ map, notes }) => {
    const api = window.dndSplitter
    const bytes = new Uint8Array(map)
    await api.dispatch({ type: 'setNotesFolder', path: notes })
    await api.dispatch({ type: 'importImageMap', bytes, name: 'Cellar' })
    await api.dispatch({ type: 'addMap', bytes, name: 'Ruined hall' })
  }, { map, notes })
  await expect(dm.locator('.map-tab')).toHaveCount(2)
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
  for (const [name, x, y, w, h] of [['Great hall', 7, 2, 7, 5], ['Pool', 14.5, 4, 6, 4], ['Store room', 1, 7, 5, 4]] as const) {
    const id = await dispatch(dm, { type: 'addArea', name, shapes: [{ kind: 'rectangle', from: px(Math.floor(x), y), to: px(Math.floor(x) + w, y + h) }] })
    if (name === 'Great hall') await dispatch(dm, { type: 'setRevealed', areaIds: [id], revealed: true })
  }
  await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'cone', origin: px(12, 9), sizeFt: 20, rotation: 20, colour: '#ff7a1a', label: 'Burning Hands' } })
  await mapFollowed(dm)
}

/** Six monsters and two PCs. */
async function eightInCombat(dm: Page) {
  await dm.evaluate(async (square) => {
    const api = window.dndSplitter
    const library = await api.loadLibrary()
    if (!library.ok) throw new Error(library.error)
    const block = (id: string) => library.library.statBlocks.find((s) => s.id === id)!
    for (const [id, x, y] of [['goblin', 8.5, 3.5], ['goblin', 9.5, 5.5], ['goblin', 11.5, 3.5], ['goblin', 12.5, 5.5], ['ogre', 16, 9], ['ancient-red-dragon', 18, 3]] as const)
      await api.dispatch({ type: 'addToken', statBlock: block(id), at: { x: x * square, y: y * square } })
    for (const name of ['Aria', 'Bram']) await api.dispatch({ type: 'addPc', name })
  }, SQUARE)
  await startCombat(dm)
  await expect(turnBox(dm)).toBeVisible()
}

for (const size of SIZES) {
  const at = size.join('x')
  const part = (title: string, body: (app: ElectronApplication, dm: Page, save: (name: string) => Promise<void>) => Promise<void>, empty = false) =>
    test(`floating frame pictures at ${at}: ${title}`, { tag: '@pictures' }, async () => {
      test.skip(!shots, 'needs E2E_SHOTS')
      const folder = join(shots!, at)
      mkdirSync(folder, { recursive: true })
      const notes = mkdtempSync(join(tmpdir(), 'dnd-splitter-frame-pictures-'))
      try {
        await withApp(async (app, dm) => {
          if (!empty) await setUp(app, dm, size, notes)
          else await resizeDm(app, dm, size[0], size[1])
          await body(app, dm, async (name) => {
            await settled(dm)
            await dm.waitForTimeout(400)
            await dm.screenshot({ path: join(folder, `${name}.png`) })
          })
        }, undefined, { firstStart: empty })
      } finally {
        rmSync(notes, { recursive: true, force: true })
      }
    })
  /** Everything the Dock opens beside the Map, each picture named `<name><after>`. */
  const underTheDock = async (dm: Page, save: (name: string) => Promise<void>, after = '') => {
    await openOnThisMap(dm)
    await save(`on-this-map${after}`)
    await selectArea(dm, 'Great hall')
    await save(`selected-area${after}`)
    await dm.keyboard.press('Escape')
    const ogre = await openItem(dm, 'Stat Blocks', 'Ogre')
    await save(`stat-blocks${after}`)
    await ogre.getByRole('button', { name: 'Close' }).click()
    const note = await openNote(dm, 'The Ruined Hall')
    await expect(note.getByText('Read aloud')).toBeVisible()
    await save(`notes${after}`)
    await note.getByRole('button', { name: 'Close' }).click()
    await closeVault(dm)
    await (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
    await expect(dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })).toBeVisible()
    await save(`fog-edge${after}`)
    await dm.keyboard.press('Escape')
  }

  part('an empty Project and the guided tour', async (_app, dm, save) => {
    const bubble = dm.locator('.tour-bubble')
    const steps = async (name: string) => {
      for (let i = 2; i <= 9; i++) {
        await expect(bubble).toContainText(`${i} / 9`)
        await save(`tour-${name}-${i}`)
        await bubble.getByRole('button', { name: i === 9 ? 'Done' : 'Next' }).click()
      }
    }
    await save('tour-empty-1')
    await bubble.getByRole('button', { name: 'Next' }).click()
    await steps('empty')
    await expect(bubble).toHaveCount(0)
    await save('empty-project')
    await dock(dm).getByRole('button', { name: 'Help' }).click()
    await dm.getByRole('button', { name: 'Take the tour again' }).click()
    await bubble.getByRole('button', { name: 'Start with the sample Map' }).click()
    await steps('sample')
  }, true)

  part('no Combat', async (_app, dm, save) => {
    await save('map')
    await underTheDock(dm, save)
    for (const name of ['Table View', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Ruler'] as const) {
      await pickTool(dm, name)
      await expect(toolOptions(dm, name)).toBeVisible()
      await save(`tool-${slug(name)}`)
    }
    await pickEffectMarkerTool(dm, 'Cone')
    await expect(toolOptions(dm, 'Cone')).toBeVisible()
    await save('tool-cone')
    for (const name of ['Map Pieces', 'Calibrate'] as const) {
      await dm.getByRole('button', { name: 'Ruined hall menu' }).click()
      await dm.getByRole('menuitem', { name: `${name}…` }).click()
      await expect(toolOptions(dm, name)).toBeVisible()
      await save(`tool-${slug(name)}`)
    }
    await toolButton(dm, 'Select').click()
    await selectEffectMarker(dm, 'Burning Hands')
    await save('map-box')
  })

  part('in Combat', async (_app, dm, save) => {
    await eightInCombat(dm)
    await save('combat')
    await pickTool(dm, 'Fog')
    await underTheDock(dm, save, '-combat')
    await pickTool(dm, 'Select')
    await dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem').filter({ hasText: 'Ancient Red Dragon' }).click()
    await expect(selectedDetails(dm)).toBeVisible()
    await save('details')
    await dm.keyboard.press('Escape')
    await panelButton(dm, 'Combat Tracker').click()
    await save('combat-without-tracker')
  })

  part('the Send box', async (_app, dm, save) => {
    const away = () => dm.mouse.move(5, 400)
    await readUnsent(dm)
    await save('send-hidden')
    await showTableViewWindow(dm)
    await sendBox(dm).getByRole('button', { name: 'Send to table' }).click()
    await expect(unsent(dm)).toHaveText('Players see everything')
    await away()
    await save('send-pill')
    await tableZoom(dm).out.click()
    await sendBox(dm).getByRole('button', { name: 'Send to table' }).click()
    await expect(unsent(dm)).toHaveText('Players see everything')
    await away()
    await save('send-pill-off-1x')
    await tableZoom(dm).in.click()
    await expect(tableZoom(dm).now).toHaveText('1×')
    await away()
    await save('send-players-off-1x')
    await dm.getByRole('tab', { name: 'Cellar', exact: true }).click()
    await expect(unsent(dm)).toHaveText(/Unsent Change/)
    await away()
    await save('send-other-map')
    await dm.getByRole('tab', { name: 'Ruined hall', exact: true }).click()
    // Everything that can be unsent at once.
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      for (let i = 1; i <= 100; i++) await api.dispatch({ type: 'addArea', name: `Niche ${i}`, shapes: [{ kind: 'rectangle', from: { x: 100, y: 1200 }, to: { x: 200, y: 1300 } }] })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 98, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
      await api.dispatch({ type: 'zoomTableViewRect', zoom: 1 })
    })
    await expect(unsent(dm)).toHaveText(/^1\d\d Unsent Changes$/)
    await expect(tableZoom(dm).now).toHaveText('1×')
    await readUnsent(dm)
    await save('send-longest')
    await away()
    await tableZoom(dm).out.click()
    await away()
    await save('send-off-1x')
  })
}

const both = (name: string, caption: string): [string, string][] => SIZES.map((s) => [`${caption}, ${s.join('x')}`, `${s.join('x')}/${name}.png`])
const pairs = <T,>(all: T[], of: number) => Array.from({ length: Math.ceil(all.length / of) }, (_, i) => all.slice(i * of, i * of + of))
const sheet = (title: string, all: [string, string][]): Sheet => ({ title, width: 1200, rows: all.map(([name, caption]) => both(name, caption)) })
const TOOLS = ['Table View', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Ruler', 'Cone', 'Map Pieces', 'Calibrate']
const tools = (size: string): Sheet => ({ title: `Each tool's options, at ${size}`, width: 960, rows: pairs(TOOLS.map((t): [string, string] => [t, `${size}/tool-${slug(t)}.png`]), 3) })
const tour = (name: string, title: string): Sheet => ({ title: `The guided tour ${title}, at 1280x800`, width: 800, rows: pairs([1, 2, 3, 4, 5, 6, 7, 8, 9].map((i): [string, string] => [`Step ${i}`, `1280x800/tour-${i === 1 ? 'empty' : name}-${i}.png`]), 3) })

const SHEETS: Record<string, Sheet> = {
  '01-map': sheet('The Map, with nothing open', [['map', 'Map tabs, Dock, Hotbar and Send box']]),
  '02-combat': sheet('Combat with 8 Combatants', [['combat', 'The Combat Tracker with the Turn box'], ['details', 'The Details of the selected Combatant'], ['combat-without-tracker', 'The Combat Tracker closed']]),
  '03-under-the-dock': sheet('What opens from the Dock', [['on-this-map', 'On this Map'], ['selected-area', 'A selected Area'], ['stat-blocks', 'The Vault at Stat Blocks, with one open'], ['notes', 'The Vault at Notes, with a Note open'], ['fog-edge', 'Fog Edge and Backdrop']]),
  '04-under-the-dock-in-combat': sheet('The same in Combat, with the Fog tool in hand', [['on-this-map-combat', 'On this Map'], ['selected-area-combat', 'A selected Area'], ['stat-blocks-combat', 'The Vault at Stat Blocks, with one open'], ['notes-combat', 'The Vault at Notes, with a Note open'], ['fog-edge-combat', 'Fog Edge and Backdrop']]),
  '05-tools-1280x800': tools('1280x800'),
  '06-tools-1920x1080': tools('1920x1080'),
  '07-map-box': sheet('The Map box of a selected Effect Marker', [['map-box', 'Map box']]),
  '08-send-box': sheet('The Send box', [
    ['send-pill', 'A pill: players see everything'], ['send-pill-off-1x', 'A pill, off 1×'], ['send-players-off-1x', 'Back at 1×, but players are not yet'], ['send-other-map', 'Send switches players to another Map'],
    ['send-off-1x', 'Unsent Changes, off 1×'], ['send-longest', 'Its longest text, pointed at'],
    ['send-hidden', 'Why nothing can be Sent, pointed at'],
  ]),
  '09-empty-project': sheet('An empty Project', [['empty-project', 'Empty']]),
  '10-tour-empty': tour('empty', 'on an empty Project'),
  '11-tour-sample': tour('sample', 'with the sample Map'),
}

test('floating frame pictures: contact sheets', { tag: '@pictures' }, async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  await withApp(async (_app, dm) => expect(await drawSheets(dm, shots!, SHEETS)).toEqual([]))
})
