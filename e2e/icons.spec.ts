import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import { effectMarkersButton, openConditionsBox, pickEffectMarkerTool, putCondition, settled, showTableViewWindow, tableViewSettings, withApp } from './electronApp'
import { drawingIn, iconFaults, phosphor } from './icons'
import { pickFile } from './notionExport'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

test('the Tool Rail and the Send box wear the Phosphor icons the DM approved, with Select and Cone still Lucide in a matching line (#419)', () =>
  withApp(async (_app, dm) => {
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' }), png)
    const rail = dm.getByRole('navigation', { name: 'Tools' })
    const approved = {
      'Table View': 'corners-out',
      Path: 'footprints',
      Polygon: 'polygon',
      Rectangle: 'square',
      'Edit corners': 'bounding-box',
      Fog: 'cloud-fog',
      Ping: 'broadcast',
      Ruler: 'ruler',
      'Combat Tracker': 'sword',
      Library: 'books',
      Notes: 'notebook',
      'Table View settings': 'sliders-horizontal',
    }
    for (const [name, icon] of Object.entries(approved)) {
      const button = rail.getByRole('button', { name, exact: true })
      expect(await drawingIn(button), name).toBe(await phosphor(icon))
      expect((await button.locator('svg').boundingBox())!.width, name).toBe(20)
    }

    const select = rail.getByRole('button', { name: 'Select', exact: true }).locator('svg')
    await expect(select).toHaveClass(/lucide-mouse-pointer-2/)
    await expect(select).toHaveAttribute('stroke-width', '1.5')

    // The Effect Markers menu, and the rail button showing the one picked.
    await effectMarkersButton(dm).click()
    const menu = dm.getByRole('menu', { name: 'Effect Markers' })
    for (const [name, icon] of Object.entries({ Sphere: 'circle', Line: 'minus', Cube: 'cube' }))
      expect(await drawingIn(menu.getByRole('menuitemradio', { name, exact: true })), name).toBe(await phosphor(icon))
    if (shots) await dm.screenshot({ path: `${shots}/icons-rail.png` })
    await dm.keyboard.press('Escape')
    await pickEffectMarkerTool(dm, 'Cone')
    const cone = effectMarkersButton(dm).locator('svg')
    await expect(cone).toHaveClass(/lucide-cone/)
    await expect(cone).toHaveAttribute('stroke-width', '1.5')

    await showTableViewWindow(dm)
    const sendBox = dm.getByRole('region', { name: 'Send box' })
    expect(await drawingIn(sendBox.getByRole('button', { name: 'Send to table' }))).toBe(await phosphor('paper-plane-tilt'))
    expect(await drawingIn(sendBox.getByRole('button', { name: 'Undo' }))).toBe(await phosphor('arrow-u-up-left'))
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
      const rail = dm.getByRole('navigation', { name: 'Tools' })

      // The Combat Tracker, the Detail window, and an Effect Marker's box with hide and delete.
      const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
      await expect(tracker).toBeVisible()
      await icon(tracker.getByRole('button', { name: 'Start combat' }), 'sword')
      await icon(tracker.getByLabel('Lair actions').first(), 'castle-turret')
      await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
      await expect(dm.getByRole('region', { name: 'Detail window' })).toBeVisible()
      await clean('detail-window')
      await dm.keyboard.press('Escape')
      const markers = dm.locator('.sidebar').getByRole('region', { name: 'Effect Markers' })
      const hide = markers.getByRole('button', { name: 'Hide Breath from players' })
      await icon(hide, 'eye')
      await hide.click()
      await icon(markers.getByRole('button', { name: 'Show Breath to players' }), 'eye-slash')
      await markers.getByText('Breath').click()
      await icon(dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('button', { name: /^Delete/ }), 'trash')
      await icon(dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('button', { name: 'Clear selection' }), 'x')
      await clean('effect-marker-box')
      await dm.keyboard.press('Escape')

      // The right panel: a selected Area, the Fog brush's steps, and turning a Map Piece.
      const sidebar = dm.locator('.sidebar')
      await sidebar.getByRole('region', { name: 'Areas' }).getByText('Tomb').click()
      await icon(sidebar.getByRole('region', { name: 'Selected Area' }).getByRole('button', { name: 'Clear selection' }), 'x')
      await clean('selected-area')
      await dm.keyboard.press('Escape')
      await rail.getByRole('button', { name: 'Fog', exact: true }).click()
      await icon(sidebar.getByRole('button', { name: 'Smaller brush' }), 'minus')
      await icon(sidebar.getByRole('button', { name: 'Larger brush' }), 'plus')
      await clean('fog-options')
      await dm.getByRole('button', { name: 'Arena menu' }).click()
      await dm.getByRole('menuitem', { name: 'Map Pieces…' }).click()
      const pieces = sidebar.getByRole('region', { name: 'Map Pieces options' })
      await pieces.getByText('Arena', { exact: true }).click()
      await icon(pieces.getByRole('button', { name: '↺ Turn' }), 'arrow-counter-clockwise')
      await icon(pieces.getByRole('button', { name: '↻ Turn' }), 'arrow-clockwise')
      await clean('map-pieces')
      await dm.keyboard.press('Escape')
      await dm.keyboard.press('Escape')
      await (await tableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click()
      const fogEdge = dm.getByRole('dialog', { name: 'Fog Edge and Backdrop' })
      await icon(fogEdge.getByRole('button', { name: 'Close' }), 'x')
      await clean('fog-edge-menu')
      await fogEdge.getByRole('button', { name: 'Close' }).click()

      // A PC's Character Sheet, and the menu that rests every PC.
      await tracker.getByRole('listitem', { name: 'Aria', exact: true }).locator('.row-name').click()
      await pickFile(app, pdf)
      await dm.getByRole('region', { name: 'Detail window' }).getByRole('button', { name: 'Import sheet…' }).click()
      await expect(dm.getByRole('article', { name: 'Character Sheet of Aria' })).toBeVisible()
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
      await rail.getByRole('button', { name: 'Library', exact: true }).click()
      const library = dm.getByRole('complementary', { name: 'Library' })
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
      await rail.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('button', { name: 'Crypt' }).click()
      const tick = drawer.getByRole('button', { name: 'Light the torches' })
      await icon(tick, 'check')
      await clean('notes-drawer')
      await icon(drawer.getByRole('button', { name: 'Fold the Notes tree' }), 'caret-double-left')
      await drawer.getByRole('button', { name: 'Fold the Notes tree' }).click()
      await icon(drawer.getByRole('button', { name: 'Show the Notes tree' }), 'caret-double-right')
      await clean('notes-tree-folded')
      await rail.getByRole('button', { name: 'Notes', exact: true }).click()

      // A Note window, and the two dialogs on the rail.
      await dm.getByRole('button', { name: 'Note Pin Crypt' }).click()
      const noteWindow = dm.getByRole('dialog', { name: 'Note window Crypt' })
      await icon(noteWindow.getByRole('button', { name: 'Light the torches' }), 'check')
      await clean('note-window')
      await noteWindow.getByRole('button', { name: 'Close' }).click()
      for (const dialog of ['Table View settings', 'File']) {
        await rail.getByRole('button', { name: dialog, exact: true }).click()
        await expect(dm.getByRole('dialog', { name: dialog })).toBeVisible()
        await clean(`dialog-${dialog.toLowerCase().replaceAll(' ', '-')}`)
        await dm.keyboard.press('Escape')
      }
    })
  } finally {
    rmSync(notes, { recursive: true, force: true })
  }
})
