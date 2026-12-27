import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { strToU8, zipSync } from 'fflate'
import type { Open5eDocument } from '../src/core/open5eWeb'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import { IPC } from '../src/shared/api'
import { areasList, closeLibrary, closeVault, closeOnThisMap, dock, effectMarkersButton, effectMarkersMenu, helpDialog, libraryDrawer, noteEntry, noteWindow, openFile, openAreas, openHelp, openLibrary, openNotes, pickEffectMarkerTool, pickTool, selectArea, selectFirstEffectMarker, selectedArea, selectedAreas, selectedDetails, openTableViewSettings, openVault, pinOnMap, vaultFold, vaultFilters, vaultFiltersButton, vaultPlace, vaultRow, vaultSearch, vaultSection, vaultWindow, toolOptions, panelButton, readUnsent, sendBox, turnBar, detailsTab, turnTab, filePopup, openAppearance, openSettingsPage, settingsPage } from './dmPanels'
import { browserWindowShowing, mapPoint, openConditionsBox, resizeDm, settled, showTableViewWindow, windowFor, withApp } from './electronApp'
import { pickFile } from './notionExport'

/**
 * Not a test of behaviour: walks the app and saves a picture of every screen, menu, dialog and window, for the DM to
 * judge its style by eye. It fails only when it can't reach one of them. How to run it: docs/agents/e2e.md.
 */
const shots = process.env.E2E_SHOTS
const DEMO_MAP = join(__dirname, '../prototypes/demo-map.png')
/** The smallest window the DM View is designed for, and the usual monitor. Each has its own folder of pictures. */
const SIZES = [
  [1280, 800],
  [1920, 1080],
] as const

/** One part of the tour, at each size. The parts are separate tests, so they can run side by side. */
const part = (letter: string, title: string, body: (t: Tour) => Promise<void>, withProject = true) => {
  for (const [width, height] of SIZES)
    test(`style tour ${letter} at ${width}x${height}: ${title}`, { tag: '@pictures' }, async () => {
      test.skip(!shots, 'needs E2E_SHOTS')
      test.setTimeout(170_000)
      const pictures = join(shots!, `${width}x${height}`)
      mkdirSync(pictures, { recursive: true })
      const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-style-tour-'))
      const failed: string[] = []
      try {
        await withApp(
          async (app, dm) => {
            dm.setDefaultTimeout(4_000)
            // The app maximises its window as it starts, which would undo a size set before that.
            const dmWindow = await browserWindowShowing(app, 'dm.html')
            await expect.poll(() => dmWindow.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
            await resizeDm(app, dm, width, height)
            if (withProject) await setUpProject(dm, folder)
            await body(tourOf(app, dm, folder, join(pictures, letter), failed))
          },
          undefined,
          { firstStart: !withProject },
        )
      } finally {
        rmSync(folder, { recursive: true, force: true })
      }
      expect(failed).toEqual([])
    })
}

type Tour = ReturnType<typeof tourOf>

const OPEN5E_DOCUMENTS: Open5eDocument[] = [
  { key: 'srd-2014', name: 'System Reference Document 5.1', publisher: 'Wizards of the Coast', licence: 'CC-BY-4.0', creatureCount: 325, spellCount: 319, source: 'SRD 5.1' },
  { key: 'tob', name: 'Tome of Beasts', publisher: 'Kobold Press', licence: 'OGL 1.0a', creatureCount: 400, spellCount: 0, source: 'Tome of Beasts' },
  { key: 'deepm', name: 'Deep Magic for 5th Edition', publisher: 'Kobold Press', licence: 'OGL 1.0a', creatureCount: 0, spellCount: 513, source: 'Deep Magic' },
]

/** Leaves things as they are, for a stop that needs no opening or closing. */
const stay = async () => {}

function tourOf(app: ElectronApplication, dm: Page, folder: string, pictures: string, failed: string[]) {
  let n = 0
  const save = async (name: string, page: Page = dm) => {
    await page.waitForTimeout(300)
    await page.screenshot({ path: `${pictures}${String(++n).padStart(2, '0')}-${name}.jpg`, type: 'jpeg', quality: 88 })
  }
  const step = async (what: string, run: () => Promise<unknown>) => {
    try {
      await run()
      return true
    } catch (e) {
      failed.push(`${what}: ${String(e).split('\n').slice(0, 4).join(' ')}`)
      return false
    }
  }
  /**
   * One stop of the tour: does `open`, saves the picture once `surface` shows, then `close`. A stop that fails is listed
   * at the end, and the tour goes on.
   */
  const stop = async (name: string, surface: Locator, open: () => Promise<unknown>, close: () => Promise<unknown> = () => dm.keyboard.press('Escape')) => {
    const reached = await step(name, async () => {
      await open()
      await expect(surface).toBeVisible()
    })
    await save(reached ? name : `FAILED-${name}`)
    await step(`closing ${name}`, close)
    await dm.waitForTimeout(100)
  }
  const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
  return {
    app,
    dm,
    /** The Notes folder, deleted after the tour. */
    folder,
    save,
    step,
    stop,
    tracker,
    /** A Map point's place in the window now. */
    onPage: (x: number, y: number) => mapPoint(dm, x, y),
    button: (name: string) => dm.getByRole('button', { name, exact: true }),
    dialog: (name: string) => dm.getByRole('dialog', { name, exact: true }),
    library: libraryDrawer(dm),
    detail: selectedDetails(dm),
    row: (name: string) => tracker.getByRole('listitem', { name, exact: true }).locator('.row-name'),
  }
}

/** Two Maps with Areas, Tokens, PCs, an Effect Marker and Note Pins, and a Notes folder. */
async function setUpProject(dm: Page, notes: string) {
  mkdirSync(join(notes, 'NPCs'))
  writeFileSync(
    join(notes, 'The Ruined Hall.md'),
    '# The Ruined Hall\n\nThe party meets **Bob** at the [[Bob|old inn]]. Beware [[@Goblin]].\n\n## Read aloud\n\n> Rain drips through the broken roof.\n\n> [!warning] Trap\n> DC 13 Dexterity save.\n\n## Loot\n\n- 50 gp\n- *Potion of healing*\n\n| Item | Worth |\n| --- | --- |\n| Ring | 25 gp |\n| Idol | 100 gp |\n',
  )
  writeFileSync(join(notes, 'NPCs', 'Bob.md'), '# Bob\n\nInnkeeper. Owes the party 5 gp.\n')
  copyFileSync(DEMO_MAP, join(notes, 'Forest.png'))
  await dm.evaluate(
    async ({ png, notes }) => {
      const api = window.dndSplitter
      const bytes = new Uint8Array(png)
      await api.dispatch({ type: 'setNotesFolder', path: notes })
      await api.dispatch({ type: 'importImageMap', bytes, name: 'Forest ruins' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 40, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addMap', bytes, name: 'Deep forest' })
    },
    { png: [...readFileSync(DEMO_MAP)], notes },
  )
  await dm.getByRole('tab', { name: 'Forest ruins', exact: true }).click()
  await dm.evaluate(async () => {
    const api = window.dndSplitter
    const hall = await api.dispatch({ type: 'addArea', name: 'Ruined hall', shapes: [{ kind: 'rectangle', from: { x: 480, y: 160 }, to: { x: 840, y: 480 } }] })
    if (hall.ok) await api.dispatch({ type: 'setRevealed', areaIds: [hall.result.createdId!], revealed: true })
    await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 120, y: 480 }, to: { x: 400, y: 720 } }] })
    const library = await api.loadLibrary()
    if (!library.ok) throw new Error(library.error)
    const block = (id: string) => library.library.statBlocks.find((s) => s.id === id)!
    await api.dispatch({ type: 'addToken', statBlock: block('goblin'), at: { x: 540, y: 220 } })
    await api.dispatch({ type: 'addToken', statBlock: block('goblin'), at: { x: 620, y: 300 } })
    await api.dispatch({ type: 'addToken', statBlock: block('ancient-red-dragon'), at: { x: 720, y: 400 } })
    for (const name of ['Aria', 'Bram']) await api.dispatch({ type: 'addPc', name })
    await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 300, y: 260 }, sizeFt: 20, colour: '#ff7a1a', label: 'Fireball' } })
    await api.dispatch({ type: 'addNotePin', path: 'The Ruined Hall.md', x: 920, y: 200 })
    await api.dispatch({ type: 'addNotePin', path: 'NPCs/Bob.md', x: 920, y: 520 })
  })
  await expect(dm.getByRole('complementary', { name: 'Combat Tracker' })).toBeVisible()
  // The Effect Marker grows into place on the canvas, which nothing on the page tells of.
  await dm.waitForTimeout(700)
}

part('A', 'first start', async ({ dm, stop, dialog, button }) => {
  await stop('guided-tour', dialog('Guided tour'), stay)
  await stop('empty-project', button('Open a Project'), () => expect(dm.getByRole('dialog')).toHaveCount(0))
}, false)

part('B', 'tools, the Dock and what opens under it', async ({ onPage, dm, stop, dialog }) => {
  await stop('dm-view', dock(dm), stay)
  await stop('on-this-map', areasList(dm), () => openAreas(dm), () => closeOnThisMap(dm))

  // ---- The Hotbar, what is above it, and a selected Area
  await stop('menu-effect-markers', effectMarkersMenu(dm), () => effectMarkersButton(dm).click())
  const slug = (name: string) => name.toLowerCase().replaceAll(' ', '-')
  for (const name of ['Table View', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Ruler'] as const)
    await stop(`tool-${slug(name)}`, toolOptions(dm, name), () => pickTool(dm, name))
  await stop('tool-cone', toolOptions(dm, 'Cone'), () => pickEffectMarkerTool(dm, 'Cone'))
  for (const name of ['Map Pieces', 'Calibrate'] as const)
    await stop(`tool-${slug(name)}`, toolOptions(dm, name), async () => {
      await dm.getByRole('button', { name: 'Forest ruins menu' }).click()
      await dm.getByRole('menuitem', { name: `${name}…` }).click()
    })
  await stop('selected-area', selectedArea(dm), () => selectArea(dm, 'Ruined hall'))
  await stop('selected-areas', selectedAreas(dm), async () => {
    // A selected Area replaces the list, so the second one is Shift-clicked on the Map.
    const [hall, crypt] = [await onPage(700, 200), await onPage(380, 700)]
    await dm.mouse.click(hall.x, hall.y)
    await dm.keyboard.down('Shift')
    await dm.mouse.click(crypt.x, crypt.y)
    await dm.keyboard.up('Shift')
  })
  await stop('fog-edge-and-backdrop', dialog('Fog Edge and Backdrop'), async () => (await openTableViewSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click())
})

part('C', 'Map boxes, menus and the Details', async ({ onPage, dm, stop, detail, row }) => {
  await stop('map-box-effect-marker', dm.getByRole('region', { name: 'Selected Effect Marker' }), () => selectFirstEffectMarker(dm, 'Fireball'))
  await stop('menu-token', dm.getByRole('menu', { name: 'Ancient Red Dragon 1 menu' }), async () => {
    const p = await onPage(720, 400)
    await dm.mouse.click(p.x, p.y, { button: 'right' })
  })
  await stop('details-goblin', detail, () => row('Goblin 1').click(), stay)
  await stop('menu-move-to-map', dm.getByRole('menu', { name: 'Move to Map' }), () => detail.getByRole('button', { name: 'Move to Map…' }).click())
  await stop('details-dragon', detail.getByText('Ancient Red Dragon').first(), () => row('Ancient Red Dragon 1').click())
  await stop('stack-picker', dm.getByRole('listbox', { name: 'Stack picker' }), async () => {
    await dm.evaluate(async () => {
      const library = await window.dndSplitter.loadLibrary()
      const goblin = library.ok && library.library.statBlocks.find((b) => b.id === 'goblin')
      if (goblin) await window.dndSplitter.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 636, y: 300 }, offGrid: true })
    })
    await dm.keyboard.press('Escape')
    const p = await onPage(628, 300)
    await dm.mouse.click(p.x, p.y)
  })

  // ---- Map tabs
  const tab = dm.getByRole('tab', { name: 'Forest ruins', exact: true })
  await stop('menu-map-tab', dm.getByRole('menu', { name: 'Forest ruins menu' }), () => tab.click({ button: 'right' }))
  await stop('confirm-delete', dm.getByRole('alertdialog'), async () => {
    await tab.click({ button: 'right' })
    await dm.getByRole('menuitem', { name: 'Delete…' }).click()
  })
})

part('D', 'Library', async ({ app, dm, folder, stop, step, dialog, library }) => {
  const open = (name: string) => () => library.getByRole('tab', { name }).click()
  const press = (name: string | RegExp) => () => library.getByRole('button', { name }).click()
  await stop('library-stat-blocks', library.getByRole('searchbox', { name: 'Search the Library' }), () => openLibrary(dm), stay)
  await stop('library-filters', library.getByRole('group', { name: 'Library filters' }), press(/^Filters/), press(/^Filters/))
  await stop('library-stat-block-open', library.getByRole('article', { name: 'Ancient Red Dragon Stat Block' }), () => library.getByText('Ancient Red Dragon', { exact: true }).click(), stay)
  await stop('library-new-stat-block', library.getByRole('form', { name: 'New Stat Block' }), press('New Stat Block'), stay)
  await stop('library-feature-picker', library.locator('.feature-picker'), () => library.getByRole('button', { name: /from Library/i }).first().click(), stay)
  await step('closing the Stat Block editor', () => library.getByRole('button', { name: 'Cancel' }).last().click())
  await stop('library-spells', library.getByRole('region', { name: 'Spells' }), open('Spells'), stay)
  await stop('library-spell-filters', library.getByRole('group', { name: 'Spells filters' }), press(/^Filters/), press(/^Filters/))
  await stop('library-spell-open', library.getByLabel('Fireball Spell'), () => library.getByRole('region', { name: 'Spells' }).getByText('Fireball', { exact: true }).click(), stay)
  await stop('library-new-spell', library.getByRole('form', { name: 'New Spell' }), press('New Spell'), press('Cancel'))
  await stop('library-lair-actions', library.getByRole('region', { name: 'Lair Actions' }), open('Lair Actions'), stay)
  await stop('library-new-lair-actions', library.getByRole('form', { name: 'New Lair Actions' }), press('New Lair Actions'), press('Cancel'))
  await stop('library-conditions', library.getByRole('tab', { name: 'Conditions', selected: true }), open('Conditions'), stay)
  await stop('library-textures', library.getByRole('table', { name: 'Marker Textures' }), open('Textures'), stay)
  await step('back to Stat Blocks', open('Stat Blocks'))
  await stop('library-new-feature-template', library.getByRole('form', { name: 'New Feature Template' }), press('New Feature Template'), press('Cancel'))
  await stop('library-import-open5e', dialog('Import from Open5e').getByRole('list', { name: 'Open5e documents' }), async () => {
    // A list of our own, so the picture is the same each time and needs no internet.
    await app.evaluate(({ ipcMain }, [channel, documents]) => {
      ipcMain.removeHandler(channel)
      ipcMain.handle(channel, () => ({ ok: true, documents }))
    }, [IPC.open5eDocuments, OPEN5E_DOCUMENTS] as const)
    const open5e = library.getByRole('button', { name: 'From Open5e…' })
    if (!(await open5e.isVisible())) await library.getByText(/^Import/).first().click()
    await open5e.click()
  })
  await step('closing the Library', press('Close Library'))

  // ---- a Project whose Goblin is not the Library's
  await stop('resolve-duplicates', dialog('Resolve duplicates'), async () => {
    const project = join(folder, 'crypt.dndsplit')
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog
    }, project)
    await pickFile(app, project)
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 17, hp: 30, speed: '30 ft.', text: 'A goblin chief.' }, at: { x: 420, y: 220 } })
      await api.saveProjectAs()
      await api.openProject()
    })
  })
})

part('E', 'Notes', async ({ dm, stop, step, button, dialog }) => {
  const note = noteWindow(dm, 'The Ruined Hall')
  const text = note.getByRole('textbox', { name: 'Note text' })
  await stop('vault-notes', noteEntry(dm, 'The Ruined Hall'), () => openNotes(dm), stay)
  await stop('vault-notes-pin-on-map', toolOptions(dm, 'Pin on Map'), async () => {
    await noteEntry(dm, 'The Ruined Hall').hover()
    await pinOnMap(dm, 'The Ruined Hall').click()
  })
  // Before a Note is open: at 1280x800 opening one folds the Vault.
  await stop('vault-notes-menu', dm.getByRole('menu', { name: 'Notes tree menu' }), () => noteEntry(dm, 'The Ruined Hall').click({ button: 'right' }), stay)
  await stop('vault-notes-move-to', dialog('Move The Ruined Hall to…'), () => dm.getByRole('menuitem', { name: 'Move to…' }).click())
  await stop('notes-note-open', text, () => noteEntry(dm, 'The Ruined Hall').click(), stay)
  await stop('notes-hover-card', dm.locator('.note-library-preview').getByText('Armor Class'), () => text.getByRole('link', { name: 'Goblin', exact: true }).hover(), () => dm.mouse.move(0, 0))
  await stop('notes-menu-heading', dm.getByRole('menu', { name: 'Heading' }), () => note.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Heading', exact: true }).click())
  await step('closing the Note', () => note.getByRole('button', { name: 'Close' }).click())
  await step('closing the Vault', () => closeVault(dm))
  const [hall, bob] = [dialog('Item window The Ruined Hall'), dialog('Item window Bob')]
  await stop('item-window', hall, () => button('Note Pin The Ruined Hall').click(), stay)
  // From its link: at 1280x800 the first window covers Bob's Note Pin.
  await stop('item-window-two', bob, () => hall.getByRole('link', { name: 'old inn', exact: true }).click({ modifiers: ['Control'] }), stay)
  for (const win of [bob, hall]) await step('closing an Item window', () => win.getByRole('button', { name: 'Close' }).click())
  const search = dm.getByRole('combobox', { name: 'Search Notes and the Library' })
  await stop('search-all', dm.getByRole('listbox', { name: 'Found' }).getByRole('option').first(), async () => {
    await dm.keyboard.press('Control+Space')
    await search.pressSequentially('goblin')
  }, stay)
  await stop('library-window', dialog('Item window Goblin'), () => search.press('Enter'), stay)
  await stop('item-window-kept', dialog('Item window Goblin').getByRole('button', { name: 'Keep open', pressed: true }), () => dialog('Item window Goblin').getByRole('button', { name: 'Keep open' }).click())
})

part('F', 'dialogs, Combat and the Table View window', async ({ detail, row, app, dm, save, stop, step, tracker, button, dialog }) => {
  // ---- dialogs
  await stop('file', filePopup(dm), () => openFile(dm))
  await stop('settings-appearance', settingsPage(dm, 'Appearance'), () => openAppearance(dm))
  await stop('settings-table-view', settingsPage(dm, 'Table View'), () => openTableViewSettings(dm))
  for (const page of ['Folders', 'Updates', 'Guided tour'] as const) await stop(`settings-${page.replace(' ', '-').toLowerCase()}`, settingsPage(dm, page), () => openSettingsPage(dm, page))
  await stop('dialog-help', helpDialog(dm), () => openHelp(dm))

  // ---- Combat
  for (const [name, menu, field] of [['menu-add-pc', 'Add PC', 'New PC name'], ['menu-lair-actions', 'Lair actions', 'New lair action name']]) {
    const toggle = () => tracker.getByLabel(menu).first().click()
    await stop(name, tracker.getByLabel(field), toggle, toggle)
  }
  await stop('dialog-start-combat', dialog('Start combat'), () => tracker.getByRole('button', { name: 'Start combat' }).click(), () => dialog('Start combat').getByRole('button', { name: 'Begin' }).click())
  const turnBox = dm.getByRole('region', { name: 'Turn box' })
  await stop('combat', turnBox, stay, stay)
  await stop('turn-box-full-text', turnBox.getByRole('dialog'), () => turnBox.locator('.turn-line-text').first().click())
  await stop('turn-bar', turnBar(dm), () => panelButton(dm, 'Combat Tracker').click(), () => panelButton(dm, 'Combat Tracker').click())
  await stop('combat-tab-details', detail, () => row('Goblin 1').click(), stay)
  await stop('combat-tab-turn', turnBox, () => turnTab(dm).click(), () => detailsTab(dm).click())
  await stop('conditions-box', dialog('Add a Condition to Goblin 1'), async () => {
    if (!(await detail.isVisible())) await row('Goblin 1').click()
    await openConditionsBox(dm, 'Goblin 1')
  })
  await stop('map-box-duration', dialog('Duration'), async () => {
    await selectFirstEffectMarker(dm, 'Fireball')
    await dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('button', { name: 'Until deleted' }).click()
  }, async () => {
    // The first Esc closes the Duration box, the second the Map box.
    await dm.keyboard.press('Escape')
    await dm.keyboard.press('Escape')
  })

  // ---- the Table View window
  await stop('send-box-unsent', button('Send to table'), () => showTableViewWindow(dm), stay)
  await stop('send-box-unsent-text', sendBox(dm).getByRole('tooltip'), () => readUnsent(dm), () => dm.mouse.move(5, 400))
  await stop('send-box-all-sent', dm.locator('.send-box-calm'), () => button('Send to table').click(), stay)
  await step('table-view-window', async () => {
    const table = await windowFor(app, 'player.html')
    await settled(table)
    await table.waitForTimeout(1500)
    await save('table-view-window', table)
  })

  // ---- last, as it changes the Theme in use: to a copy, in the same colours
  await stop('settings-appearance-customise', settingsPage(dm, 'Appearance').getByRole('region', { name: 'Edit Theme' }), async () => {
    await (await openAppearance(dm)).getByRole('button', { name: 'Customise' }).click()
  })
})

part('G', 'the Character Sheet and the Notion import', async ({ app, dm, folder, stop, step, dialog, detail, row, tracker }) => {
  // ---- Character Sheet
  await stop('details-pc', detail.getByRole('button', { name: 'Import sheet…' }), () => row('Aria').click(), stay)
  const sheet = detail.getByRole('article', { name: 'Character Sheet of Aria' })
  await stop('combat-options', detail.getByRole('region', { name: 'Combat options of Aria' }), async () => {
    const pdf = join(folder, 'aria.pdf')
    writeFileSync(pdf, await characterSheetPdf())
    await pickFile(app, pdf)
    await detail.getByRole('button', { name: 'Import sheet…' }).click()
  }, stay)
  await sheet.getByRole('button', { name: /^Spells/ }).click()
  for (const [name, part] of [
    ['character-sheet', sheet.getByRole('heading', { name: 'Brannor Vale' })],
    ['character-sheet-spells', sheet.getByRole('region', { name: 'Spells' })],
  ] as const)
    await stop(name, part, () => part.evaluate((e) => e.scrollIntoView({ block: 'start' })), stay)
  const sheetWindow = dm.getByRole('dialog', { name: 'Item window Aria', exact: true })
  await stop('character-sheet-window', sheetWindow, () => detail.getByRole('button', { name: 'Open sheet' }).click(), () => sheetWindow.getByRole('button', { name: 'Close' }).click())
  const rest = () => tracker.getByLabel('Rest all PCs').first().click()
  await stop('menu-rest', tracker.getByRole('button', { name: 'Long rest' }), rest, rest)
  await dm.keyboard.press('Escape')

  // ---- Notion import: the same export twice, with a Note changed on both sides in between
  const box = dialog('Import from Notion')
  const pick = box.getByRole('button', { name: 'Pick the zip…' })
  const openBox = async () => {
    await noteEntry(dm, 'The Ruined Hall').click({ button: 'right' })
    await dm.getByRole('menuitem', { name: 'Import from Notion…' }).click()
  }
  await step('opening the Notes', () => openNotes(dm))
  await stop('notion-import', pick, openBox, stay)
  await stop('notion-import-error', box.getByRole('alert'), async () => {
    await pickFile(app, join(folder, 'Forest.png'))
    await pick.click()
  }, stay)
  // The file dialog stays open meanwhile, so the box keeps showing how far main says it is.
  await stop('notion-import-progress', box.getByRole('progressbar'), async () => {
    await app.evaluate(({ dialog }) => {
      const answer = new Promise((resolve) => Object.assign(globalThis, { cancelPicking: () => resolve({ canceled: true, filePaths: [] }) }))
      dialog.showOpenDialog = (() => answer) as typeof dialog.showOpenDialog
    })
    await pick.click()
    await (await browserWindowShowing(app, 'dm.html')).evaluate((w, channel) => w!.webContents.send(channel, 0.4), IPC.notionProgress)
  }, async () => {
    await app.evaluate(() => (globalThis as unknown as { cancelPicking: () => void }).cancelPicking())
    await expect(pick).toBeEnabled()
  })
  const [first, second] = ['first.zip', 'second.zip'].map((name) => join(folder, name))
  writeFileSync(first, notionExport({ Goblin: 'Rude.', Orc: 'Big.', 'Old mill': 'Burnt.' }))
  writeFileSync(second, notionExport({ Goblin: 'Polite.', Orc: 'Huge.', Tavern: 'Loud.' }))
  await stop('notion-import-summary', box.getByRole('status'), async () => {
    await pickFile(app, first)
    await pick.click()
  }, () => box.getByRole('button', { name: 'Close' }).click())
  await stop('notion-import-conflicts', box.getByRole('list', { name: 'Changed on both sides' }), async () => {
    for (const name of ['Goblin', 'Orc']) {
      const note = join(folder, 'Campaign', 'Campaign', `${name}.md`)
      writeFileSync(note, `${readFileSync(note, 'utf8')}\nThe DM's own line.\n`)
    }
    await openBox()
    await pickFile(app, second)
    await pick.click()
  }, stay)
  await stop('notion-import-again-summary', box.getByRole('list', { name: 'No longer in Notion' }), () => box.getByRole('button', { name: 'Import' }).click(), () => box.getByRole('button', { name: 'Close' }).click())
})

part('H', 'the Vault', async ({ dm, stop, step, dialog, onPage }) => {
  const vault = vaultWindow(dm)
  await stop('vault', vaultRow(dm, 'Goblin'), () => openVault(dm, 'All'), stay)
  for (const section of ['Stat Blocks', 'Spells', 'Lair Actions', 'Conditions'] as const)
    await stop(`vault-${section.toLowerCase().replace(' ', '-')}`, vault.getByRole('region', { name: section, exact: true }), () => vaultSection(dm, section).click(), stay)
  await stop('vault-search', vault.getByRole('heading', { name: /^Stat Blocks 1 of/ }), async () => {
    await vaultSection(dm, 'All').click()
    await vaultSearch(dm).fill('goblin')
  }, () => vaultSearch(dm).fill(''))
  for (const section of ['Stat Blocks', 'Spells'] as const)
    await stop(`vault-${section.toLowerCase().replace(' ', '-')}-filters`, vaultFilters(dm), async () => {
      await vaultSection(dm, section).click()
      await vaultFiltersButton(dm).click()
    }, stay)
  await stop('vault-no-match', vault.getByRole('button', { name: 'Clear filters' }), async () => {
    await vaultFilters(dm).getByRole('button', { name: /^Cone / }).click()
    await vaultFiltersButton(dm).click()
    await vaultSearch(dm).fill('goblin')
  }, async () => {
    await vault.getByRole('button', { name: 'Clear filters' }).click()
    await vaultSearch(dm).fill('')
  })
  await step('back to Conditions', () => vaultSection(dm, 'Conditions').click())
  await stop('vault-reading-window', dialog('Item window Blinded'), () => vaultRow(dm, 'Blinded').getByRole('button', { name: 'Open Blinded' }).click(), stay)
  await step('back to Stat Blocks', () => openVault(dm, 'Stat Blocks'))
  await stop('vault-folded', dm.getByRole('button', { name: 'Unfold the Vault' }), () => vaultFold(dm).click(), () => openVault(dm))
  await stop('vault-placing', toolOptions(dm, 'Place Token'), async () => {
    await vaultPlace(dm, 'Goblin').click()
    const p = await onPage(300, 600)
    await dm.mouse.move(p.x, p.y)
  })
  await step('closing the Item window', async () => {
    await dm.keyboard.press('Escape')
    await expect(dialog('Item window Blinded')).toBeHidden()
  })
  await stop('vault-beside-library', libraryDrawer(dm), () => openLibrary(dm), stay)
  await step('closing the Library', () => closeLibrary(dm))
  await stop('vault-unreadable', vault.getByText(/not valid JSON/), async () => {
    const library = await dm.evaluate(() => window.dndSplitter.loadLibrary().then((r) => (r.ok ? r.library.folder : '')))
    writeFileSync(join(library, 'library.json'), '{')
    await closeVault(dm)
    await openVault(dm)
  })
})

/** A Notion export of the page Campaign with `pages` under it, by name. */
function notionExport(pages: Record<string, string>): Uint8Array {
  const root = 'Export-0b8f1c2e-1111-4222-8333-444455556666'
  const id = (name: string) => Buffer.from(name.padEnd(16, '-')).toString('hex')
  const campaign = `Campaign ${id('Campaign')}`
  return zipSync({
    [`${root}/${campaign}.md`]: strToU8('# Campaign'),
    ...Object.fromEntries(Object.entries(pages).map(([name, text]) => [`${root}/${campaign}/${name} ${id(name)}.md`, strToU8(text)])),
  })
}
