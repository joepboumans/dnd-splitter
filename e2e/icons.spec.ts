import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { effectMarkersButton, pickEffectMarkerTool, putCondition, settled, showTableViewWindow, withApp } from './electronApp'
import { drawingIn, iconFaults, phosphor } from './icons'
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

test('every panel, drawer and dialog shows its Phosphor icons at full size and centred in their buttons (#419)', async () => {
  test.setTimeout(120_000)
  const notes = mkdtempSync(join(tmpdir(), 'dnd-splitter-icons-e2e-'))
  writeFileSync(join(notes, 'Crypt.md'), '# Crypt\n\n- [x] Light the torches\n- [ ] Open the tomb\n')
  writeFileSync(join(notes, 'Idol.png'), solidPng(4, 4, [200, 120, 30]))
  try {
    await withApp(async (_app, dm) => {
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
      await clean('effect-marker-box')
      await dm.keyboard.press('Escape')

      // Start combat, then Combat with the Turn box.
      await tracker.getByRole('button', { name: 'Start combat' }).click()
      const start = dm.getByRole('dialog', { name: 'Start combat' })
      await icon(start.getByRole('listitem', { name: 'Aria', exact: true }).locator('.chip-face, .face, .row-face').first(), 'user')
      await clean('start-combat')
      await start.getByRole('button', { name: /^Begin/ }).click()
      await expect(dm.getByRole('region', { name: 'Turn box' })).toBeVisible()
      await clean('combat')
      await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
      await putCondition(dm, 'Goblin 1', 'Poisoned')
      await clean('condition-chip')
      await tracker.getByLabel('Lair actions').first().click()
      await expect(tracker.getByRole('button', { name: 'Remove lair action Falling Rocks' })).toBeVisible()
      await clean('lair-actions')
      await tracker.getByLabel('Lair actions').first().click()

      // The Library's tabs and its Stat Block editor.
      await rail.getByRole('button', { name: 'Library', exact: true }).click()
      const library = dm.getByRole('complementary', { name: 'Library' })
      for (const tab of ['Spells', 'Lair Actions', 'Conditions', 'Stat Blocks']) {
        await library.getByRole('tab', { name: tab }).click()
        await clean(`library-${tab.toLowerCase().replace(' ', '-')}`)
      }
      await library.getByRole('button', { name: 'New Stat Block' }).click()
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
      await drawer.getByRole('button', { name: 'Fold the Notes tree' }).click()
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
