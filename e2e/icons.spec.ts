import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import { closeNotes, effectMarkersButton, effectMarkersMenu, hotbar, openEffectMarkers, openFile, openLibrary, openNotes, pickEffectMarkerTool, pickTool, selectArea, selectedArea, selectedDetails, openSettingsPage, openTableViewSettings, openAppearance, toolButton, toolOptions, dock } from './dmPanels'
import { openConditionsBox, panClear, putCondition, settled, showTableViewWindow, withApp } from './electronApp'
import { drawingIn, iconFaults, phosphor } from './icons'
import { pickFile } from './notionExport'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

test('the Hotbar, the Dock and the Send box wear the Phosphor icons the DM approved, with Select and Cone still Lucide in a matching line (#419)', () =>
  withApp(async (_app, dm) => {
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' }), png)
    const approved = {
      Undo: 'arrow-u-up-left',
      Redo: 'arrow-u-up-right',
      'Table View': 'corners-out',
      Path: 'footprints',
      Polygon: 'polygon',
      Rectangle: 'square',
      'Edit corners': 'bounding-box',
      Fog: 'cloud-fog',
      Ping: 'broadcast',
      Ruler: 'ruler',
      'On this Map': 'stack',
      'Combat Tracker': 'sword',
      Library: 'books',
      Notes: 'notebook',
      Settings: 'gear-six',
    }
    for (const [name, icon] of Object.entries(approved)) {
      const button = hotbar(dm).or(dock(dm)).getByRole('button', { name, exact: true })
      expect(await drawingIn(button), name).toBe(await phosphor(icon))
      expect((await button.locator('svg').boundingBox())!.width, name).toBe(20)
    }

    const select = toolButton(dm, 'Select').locator('svg')
    await expect(select).toHaveClass(/lucide-mouse-pointer-2/)
    await expect(select).toHaveAttribute('stroke-width', '1.5')

    // The Effect Markers menu, and its button showing the one picked.
    await effectMarkersButton(dm).click()
    const menu = effectMarkersMenu(dm)
    for (const [name, icon] of Object.entries({ Sphere: 'circle', Line: 'minus', Cube: 'cube' }))
      expect(await drawingIn(menu.getByRole('menuitemradio', { name, exact: true })), name).toBe(await phosphor(icon))
    if (shots) await dm.screenshot({ path: `${shots}/icons-hotbar.png` })
    await dm.keyboard.press('Escape')
    await pickEffectMarkerTool(dm, 'Cone')
    const cone = effectMarkersButton(dm).locator('svg')
    await expect(cone).toHaveClass(/lucide-cone/)
    await expect(cone).toHaveAttribute('stroke-width', '1.5')

    await showTableViewWindow(dm)
    const sendBox = dm.getByRole('region', { name: 'Send box' })
    expect(await drawingIn(sendBox.getByRole('button', { name: 'Send to table' }))).toBe(await phosphor('paper-plane-tilt'))
    expect(await iconFaults(dm)).toEqual([])
  }))

test('panels, menus, drawers and dialogs show Phosphor icons at full size and centred in their buttons, never a text character (#419)', async () => {
  test.setTimeout(120_000)
  const notes = mkdtempSync(join(tmpdir(), 'dnd-splitter-icons-e2e-'))
  writeFileSync(join(notes, 'Crypt.md'), '# Crypt\n\n- [x] Light the torches\n- [ ] Open the tomb\n')
  writeFileSync(join(notes, 'Idol.png'), solidPng(4, 4, [200, 120, 30]))
  const pdf = join(notes, 'aria.pdf')
  writeFileSync(pdf, await characterSheetPdf())
  try {
    await withApp(async (app, dm) => {
      const clean = async (surface: string) => {
        await settled(dm)
        if (shots) await dm.screenshot({ path: `${shots}/icons-${surface}.png` })
        expect.soft(await iconFaults(dm), surface).toEqual([])
      }
      const icon = async (host: Locator, name: string) => expect(await drawingIn(host), name).toBe(await phosphor(name))
      const png = [...solidPng(700, 700, [60, 90, 60])]
      await dm.evaluate(
        async ({ png, notes }) => {
          const api = window.dndSplitter
          const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
          await api.dispatch({ type: 'setNotesFolder', path: notes })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Arena' })
          await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
          for (const x of [105, 245]) await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 105 } })
          await api.dispatch({ type: 'addPc', name: 'Aria' })
          await api.dispatch({ type: 'addLairAction', name: 'Falling Rocks', text: 'Rocks fall.' })
          await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 300, y: 260 }, sizeFt: 20, colour: '#ff7a1a', label: 'Breath' } })
          await api.dispatch({ type: 'addNotePin', path: 'Crypt.md', x: 500, y: 500 })
          await api.dispatch({ type: 'addArea', name: 'Tomb', shapes: [{ kind: 'rectangle', from: { x: 70, y: 420 }, to: { x: 210, y: 560 } }] })
        },
        { png, notes },
      )
      // The Combat Tracker, the Details, and an Effect Marker's box with hide and delete.
      const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
      await expect(tracker).toBeVisible()
      await icon(tracker.getByRole('button', { name: 'Start combat' }), 'sword')
      await icon(tracker.getByLabel('Lair actions').first(), 'castle-turret')
      await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
      await expect(selectedDetails(dm)).toBeVisible()
      await clean('detail-window')
      await dm.keyboard.press('Escape')
      const markers = await openEffectMarkers(dm)
      const hide = markers.getByRole('button', { name: 'Hide Breath from players' })
      await icon(hide, 'eye')
      await hide.click()
      await icon(markers.getByRole('button', { name: 'Show Breath to players' }), 'eye-slash')
      await markers.getByText('Breath').click()
      await icon(dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('button', { name: /^Delete/ }), 'trash')
      await icon(dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('button', { name: 'Clear selection' }), 'x')
      await clean('effect-marker-box')
      await dm.keyboard.press('Escape')

      // Under the Dock and above the Hotbar: a selected Area, the Fog brush's steps, and turning a Map Piece.
      await selectArea(dm, 'Tomb')
      await icon(selectedArea(dm).getByRole('button', { name: 'Clear selection' }), 'x')
      await clean('selected-area')
      await dm.keyboard.press('Escape')
      await pickTool(dm, 'Fog')
      await icon(toolOptions(dm, 'Fog').getByRole('button', { name: 'Smaller brush' }), 'minus')
      await icon(toolOptions(dm, 'Fog').getByRole('button', { name: 'Larger brush' }), 'plus')
      await clean('fog-options')
      await dm.getByRole('button', { name: 'Arena menu' }).click()
      await dm.getByRole('menuitem', { name: 'Map Pieces…' }).click()
      const pieces = toolOptions(dm, 'Map Pieces')
      await pieces.getByText('Arena', { exact: true }).click()
      await icon(pieces.getByRole('button', { name: '↺ Turn' }), 'arrow-counter-clockwise')
      await icon(pieces.getByRole('button', { name: '↻ Turn' }), 'arrow-clockwise')
      await clean('map-pieces')
      await dm.keyboard.press('Escape')
      await dm.keyboard.press('Escape')
      await (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
      const fogEdge = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
      await icon(fogEdge.getByRole('button', { name: 'Close' }), 'x')
      await clean('fog-edge-menu')
      await fogEdge.getByRole('button', { name: 'Close' }).click()

      // A PC's Character Sheet, and the menu that rests every PC.
      await tracker.getByRole('listitem', { name: 'Aria', exact: true }).locator('.row-name').click()
      await pickFile(app, pdf)
      await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
      await expect(selectedDetails(dm).getByRole('article', { name: 'Character Sheet of Aria' })).toBeVisible()
      await clean('character-sheet')
      await tracker.getByLabel('Rest all PCs').first().click()
      await icon(tracker.getByRole('button', { name: 'Long rest' }), 'moon')
      await clean('rest-menu')
      await tracker.getByLabel('Rest all PCs').first().click()

      // Start combat, then Combat with the Turn box.
      await tracker.getByRole('button', { name: 'Start combat' }).click()
      const start = dm.getByRole('dialog', { name: 'Start combat' })
      await icon(start.getByRole('listitem', { name: 'Aria', exact: true }).locator('.chip-face, .face, .row-face').first(), 'user')
      await clean('start-combat')
      await icon(start.getByRole('button', { name: 'Group (G)' }), 'link-simple')
      await start.getByRole('button', { name: /^Begin/ }).click()
      // Aria is still selected, which keeps its Details in the Turn box's place.
      await expect(start).toHaveCount(0)
      await expect(selectedDetails(dm)).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(dm.getByRole('region', { name: 'Turn box' })).toBeVisible()
      await icon(tracker.getByRole('button', { name: 'Group', exact: true }), 'link-simple')
      await clean('combat')
      await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
      await putCondition(dm, 'Goblin 1', 'Poisoned')
      await clean('condition-chip')
      await icon(tracker.getByRole('button', { name: 'Drag Goblin 1', exact: true }), 'dots-six-vertical')
      const conditions = await openConditionsBox(dm, 'Goblin 1')
      await icon(conditions.getByRole('button', { name: 'Close' }), 'x')
      expect(await conditions.getByRole('option', { name: 'Poisoned' }).locator('svg path').last().getAttribute('d')).toBe(await phosphor('check'))
      await clean('conditions-box')
      await conditions.getByRole('button', { name: 'Close' }).click()
      await tracker.getByLabel('Lair actions').first().click()
      await expect(tracker.getByRole('button', { name: 'Remove lair action Falling Rocks' })).toBeVisible()
      await clean('lair-actions')
      await tracker.getByLabel('Lair actions').first().click()

      // The Library's tabs and its Stat Block editor.
      const library = await openLibrary(dm)
      for (const tab of ['Spells', 'Lair Actions', 'Conditions', 'Textures', 'Stat Blocks']) {
        await library.getByRole('tab', { name: tab }).click()
        await clean(`library-${tab.toLowerCase().replace(' ', '-')}`)
      }
      await library.getByRole('button', { name: 'New Stat Block' }).click()
      await icon(library.getByTitle('Pick an image file'), 'user-square')
      await clean('stat-block-editor')
      await library.getByRole('button', { name: 'Cancel' }).last().click()
      await library.getByRole('button', { name: 'Close Library' }).click()

      // The Notes drawer with a Note open: formatting bar, task ticks, the tree and its folded bar.
      const drawer = await openNotes(dm)
      await drawer.getByRole('button', { name: 'Crypt' }).click()
      const tick = drawer.getByRole('button', { name: 'Light the torches' })
      await icon(tick, 'check')
      await clean('notes-drawer')
      await icon(drawer.getByRole('button', { name: 'Fold the Notes tree' }), 'caret-double-left')
      await drawer.getByRole('button', { name: 'Fold the Notes tree' }).click()
      await icon(drawer.getByRole('button', { name: 'Show the Notes tree' }), 'caret-double-right')
      await clean('notes-tree-folded')
      await closeNotes(dm)

      // An Item window, and Settings and File from the Dock.
      await panClear(dm, 500, 500)
      await dm.getByRole('button', { name: 'Note Pin Crypt' }).click()
      const itemWindow = dm.getByRole('dialog', { name: 'Item window Crypt' })
      await icon(itemWindow.getByRole('button', { name: 'Light the torches' }), 'check')
      await clean('item-window')
      await itemWindow.getByRole('button', { name: 'Close' }).click()
      for (const [dialog, open] of [['Table View settings', openTableViewSettings], ['Appearance', openAppearance], ['Folders', (dm: Page) => openSettingsPage(dm, 'Folders')], ['File', openFile]] as const) {
        await expect(await open(dm)).toBeVisible()
        await clean(`dialog-${dialog.toLowerCase().replaceAll(' ', '-')}`)
        await dm.keyboard.press('Escape')
      }
    })
  } finally {
    rmSync(notes, { recursive: true, force: true })
  }
})
