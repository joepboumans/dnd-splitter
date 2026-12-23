import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { browserWindowShowing, mapFit, openConditionsBox, pickEffectMarkerTool, playerScreenSettings, settled, showPlayerScreen, windowFor, withApp } from './electronApp'

/**
 * Not a test of behaviour: walks the app and saves a screenshot of every screen, menu, dialog and window, to judge its
 * style by eye. Runs only with a folder to save in: `E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/styleTour.spec.ts`.
 * `E2E_STYLE=<json>` (a Theme, CSS and fonts) previews another style over the app as it is.
 */
const shots = process.env.E2E_SHOTS
const DEMO_MAP = join(__dirname, '../prototypes/demo-map.png')

/** The parts are separate tests, so they can run side by side: add `--shard=<n>/6`, one hidden screen each. */
const part = (letter: string, title: string, body: (t: Tour) => Promise<void>, withProject = true) =>
  test(`style tour ${letter}: ${title}`, async () => {
    test.skip(!shots, 'needs E2E_SHOTS')
    test.setTimeout(170_000)
    mkdirSync(shots!, { recursive: true })
    const notes = mkdtempSync(join(tmpdir(), 'dnd-splitter-style-tour-'))
    const failed: string[] = []
    try {
      await withApp(
        async (app, dm) => {
          dm.setDefaultTimeout(4_000)
          const dmWindow = await browserWindowShowing(app, 'dm.html')
          await expect.poll(() => dmWindow.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
          if (process.env.E2E_STYLE) await previewStyle(dm, process.env.E2E_STYLE)
          const onPage = withProject ? await setUpProject(dm, notes) : (x: number, y: number) => ({ x, y })
          await body({ ...tourOf(app, dm, letter, failed), onPage })
        },
        undefined,
        { firstStart: !withProject },
      )
    } finally {
      rmSync(notes, { recursive: true, force: true })
    }
    expect(failed).toEqual([])
  })

/** `onPage` gives a Map point's place in the window. */
type Tour = ReturnType<typeof tourOf> & { onPage: (x: number, y: number) => { x: number; y: number } }

const stay = async () => {}

async function previewStyle(dm: Page, file: string) {
  const { theme, css, fonts } = JSON.parse(readFileSync(file, 'utf8'))
  await dm.addStyleTag({ content: css })
  await dm.evaluate(
    async ({ theme, fonts }) => {
      // From bytes: the page's Content-Security-Policy blocks font URLs.
      for (const f of fonts as { family: string; weight: string; data: string }[])
        document.fonts.add(await new FontFace(f.family, Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)), { weight: f.weight }).load())
      await window.dndSplitter.setAppearance({ themeName: theme.name, custom: [theme] })
    },
    { theme, fonts },
  )
}

function tourOf(app: ElectronApplication, dm: Page, letter: string, failed: string[]) {
  let n = 0
  const save = async (name: string, page: Page = dm) => {
    await page.waitForTimeout(300)
    await page.screenshot({ path: join(shots!, `${letter}${String(++n).padStart(2, '0')}-${name}.jpg`), type: 'jpeg', quality: 88 })
  }
  /** One stop of the tour: does `open`, saves the picture, then `close`. A stop that fails is listed at the end. */
  const stop = async (name: string, open: () => Promise<unknown>, close: () => Promise<unknown> = () => dm.keyboard.press('Escape')) => {
    try {
      await open()
      await save(name)
    } catch (e) {
      failed.push(`${name}: ${String(e).split('\n').slice(0, 4).join(' ')}`)
      await save(`FAILED-${name}`)
    }
    await close().catch((e) => failed.push(`closing ${name}: ${String(e).split('\n')[0]}`))
    await dm.waitForTimeout(100)
  }
  const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
  return {
    app,
    dm,
    save,
    stop,
    failed,
    tracker,
    button: (name: string | RegExp) => dm.getByRole('button', { name, exact: true }),
    library: dm.getByRole('complementary', { name: 'Library' }),
    drawer: dm.getByRole('complementary', { name: 'Notes' }),
    detail: dm.getByRole('region', { name: 'Detail window' }),
    tools: dm.getByRole('navigation', { name: 'Tools' }),
    sidebar: dm.locator('.sidebar'),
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
  await dm.waitForTimeout(400)
  // Measured before the Combat Tracker opens over the Map's left side; the Map stays where it is.
  const { onPage } = await mapFit(dm, 1200, 800)
  await dm.evaluate(async () => {
    const api = window.dndSplitter
    const hall = await api.dispatch({ type: 'addArea', name: 'Ruined hall', shapes: [{ kind: 'rectangle', from: { x: 480, y: 160 }, to: { x: 840, y: 480 } }] })
    if (hall.ok) await api.dispatch({ type: 'setRevealed', areaIds: [hall.result.createdId!], revealed: true })
    await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 120, y: 480 }, to: { x: 400, y: 720 } }] })
    const list = await api.loadLibrary()
    const block = (id: string) => (list as unknown as { library: { statBlocks: { id: string }[] } }).library.statBlocks.find((s) => s.id === id) as never
    await api.dispatch({ type: 'addToken', statBlock: block('goblin'), at: { x: 540, y: 220 } })
    await api.dispatch({ type: 'addToken', statBlock: block('goblin'), at: { x: 620, y: 300 } })
    await api.dispatch({ type: 'addToken', statBlock: block('ancient-red-dragon'), at: { x: 720, y: 400 } })
    for (const name of ['Aria', 'Bram']) await api.dispatch({ type: 'addPc', name })
    await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 300, y: 260 }, sizeFt: 20, colour: '#ff7a1a', label: 'Fireball' } })
    await api.dispatch({ type: 'addNotePin', path: 'The Ruined Hall.md', x: 920, y: 200 })
    await api.dispatch({ type: 'addNotePin', path: 'NPCs/Bob.md', x: 920, y: 520 })
  })
  await expect(dm.getByRole('complementary', { name: 'Combat Tracker' })).toBeVisible()
  return onPage
}

part('A', 'first start', async ({ dm, stop }) => {
  // ---- first start
  await stop('guided-tour', () => expect(dm.getByRole('dialog', { name: 'Guided tour' })).toBeVisible())
  await stop('empty-project', stay)
}, false)

part('B', 'tools and the right panel', async ({ onPage, dm, stop, tools, sidebar }) => {
  await stop('dm-screen', stay)

  // ---- Tool Rail and the right panel
  await stop('menu-effect-markers', () => tools.getByRole('button', { name: 'Effect Markers', exact: true }).click())
  for (const tool of ['Player Viewport', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Map Pieces', 'Calibrate'])
    await stop(`tool-${tool.toLowerCase().replace(' ', '-')}`, () => tools.getByRole('button', { name: tool, exact: true }).click())
  await stop('tool-cone', () => pickEffectMarkerTool(dm, 'Cone'))
  await tools.getByRole('button', { name: 'Select', exact: true }).click()
  const areas = sidebar.getByRole('region', { name: 'Areas' })
  await stop('selected-area', () => areas.getByText('Ruined hall', { exact: true }).click())
  await stop('selected-areas', async () => {
    // A selected Area replaces the list, so the second one is Shift-clicked on the Map.
    const [hall, crypt] = [onPage(700, 200), onPage(380, 700)]
    await dm.mouse.click(hall.x, hall.y)
    await dm.keyboard.down('Shift')
    await dm.mouse.click(crypt.x, crypt.y)
    await dm.keyboard.up('Shift')
    await expect(sidebar.getByRole('region', { name: 'Selected Areas' })).toBeVisible()
  })
  await stop('fog-edge-and-backdrop', async () => (await playerScreenSettings(dm)).getByRole('button', { name: 'Fog Edge and Backdrop…' }).click())
})

part('C', 'Map boxes, menus and the Detail window', async ({ onPage, dm, stop, detail, sidebar, row }) => {
  // ---- Map boxes, Token menu, Detail window
  const markers = sidebar.getByRole('region', { name: 'Effect Markers' })
  await stop('map-box-effect-marker', () => markers.getByText('Fireball').first().click(), stay)
  await dm.keyboard.press('Escape')
  await stop('menu-token', async () => {
    const p = onPage(540, 220)
    await dm.mouse.click(p.x, p.y, { button: 'right' })
    await expect(dm.locator('.token-menu')).toBeVisible()
  })
  await stop('detail-window-goblin', () => row('Goblin 1').click(), stay)
  await stop('menu-move-to-map', () => detail.getByRole('button', { name: 'Move to Map…' }).click())
  await stop('detail-window-dragon', () => row('Ancient Red Dragon 1').click())
  await stop('stack-picker', async () => {
    await dm.evaluate(async () => {
      const library = await window.dndSplitter.loadLibrary()
      const goblin = library.ok && library.library.statBlocks.find((b) => b.id === 'goblin')
      if (goblin) await window.dndSplitter.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 636, y: 300 }, offGrid: true })
    })
    await dm.keyboard.press('Escape')
    await dm.waitForTimeout(400)
    const p = onPage(628, 300)
    await dm.mouse.click(p.x, p.y)
    await expect(dm.getByRole('listbox', { name: 'Stack picker' })).toBeVisible()
  })

  // ---- Map tabs
  await stop('menu-map-tab', () => dm.getByRole('tab', { name: 'Forest ruins', exact: true }).click({ button: 'right' }))
  await stop('confirm-delete', async () => {
    await dm.getByRole('tab', { name: 'Forest ruins', exact: true }).click({ button: 'right' })
    await dm.getByRole('menuitem', { name: 'Delete…' }).click()
    await expect(dm.getByRole('alertdialog')).toBeVisible()
  })
})

part('D', 'Library', async ({ dm, stop, failed, button, library }) => {
  // ---- Library
  await stop('library-stat-blocks', () => button('Library').click(), stay)
  await stop('library-filters', () => library.getByRole('button', { name: /^Filters/ }).click(), () => library.getByRole('button', { name: /^Filters/ }).click())
  await stop('library-stat-block-open', () => library.getByText('Ancient Red Dragon', { exact: true }).click(), stay)
  await stop('library-new-stat-block', () => library.getByRole('button', { name: 'New Stat Block' }).click(), stay)
  await stop(
    'library-feature-picker',
    async () => {
      await library.getByRole('button', { name: /from Library/i }).first().click()
      await expect(library.locator('.feature-picker')).toBeVisible()
    },
    stay,
  )
  await library.getByRole('button', { name: 'Cancel' }).last().click().catch(() => failed.push('closing the Stat Block editor'))
  await stop('library-spells', () => library.getByRole('tab', { name: 'Spells' }).click(), stay)
  await stop('library-spell-open', () => library.getByRole('region', { name: 'Spells' }).getByText('Fireball', { exact: true }).click(), stay)
  await stop('library-new-spell', () => library.getByRole('button', { name: 'New Spell' }).click(), () => library.getByRole('button', { name: 'Cancel' }).click())
  await stop('library-lair-actions', () => library.getByRole('tab', { name: 'Lair Actions' }).click(), stay)
  await stop('library-new-lair-actions', () => library.getByRole('button', { name: 'New Lair Actions' }).click(), () => library.getByRole('button', { name: 'Cancel' }).click())
  await stop('library-conditions', () => library.getByRole('tab', { name: 'Conditions' }).click(), stay)
  await library.getByRole('tab', { name: 'Stat Blocks' }).click()
  await stop('library-import-open5e', async () => {
    const open5e = library.getByRole('button', { name: 'From Open5e…' })
    if (!(await open5e.isVisible())) await library.getByText(/^Import/).first().click()
    await open5e.click()
    await expect(dm.getByRole('dialog', { name: 'Import from Open5e' })).toBeVisible()
  })
  await library.getByRole('button', { name: 'Close Library' }).click()
})

part('E', 'Notes', async ({ dm, stop, failed, button, drawer }) => {
  // ---- Notes
  await stop('notes-drawer', () => button('Notes').click(), stay)
  await stop('notes-note-open', () => drawer.getByRole('button', { name: 'The Ruined Hall' }).click(), stay)
  await stop('notes-hover-card', async () => {
    await drawer.getByRole('textbox', { name: 'Note text' }).getByRole('link', { name: 'Goblin', exact: true }).hover()
    await expect(dm.locator('.note-library-preview')).toContainText('Armor Class')
  }, () => dm.mouse.move(0, 0))
  await stop('notes-menu-heading', () => drawer.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name: 'Heading', exact: true }).click())
  await stop('notes-menu-tree', () => drawer.getByRole('button', { name: 'The Ruined Hall' }).click({ button: 'right' }), stay)
  await stop('notes-move-to', () => dm.getByRole('menuitem', { name: 'Move to…' }).click())
  await button('Notes').click()
  await stop('note-window', () => button('Note Pin The Ruined Hall').click(), stay)
  await stop('note-window-two', () => button('Note Pin Bob').click(), stay)
  for (const name of ['Bob', 'The Ruined Hall']) await dm.getByRole('dialog', { name: `Note window ${name}` }).getByRole('button', { name: 'Close' }).click().catch(() => failed.push(`closing Note window ${name}`))
  await stop('search-all', async () => {
    await dm.keyboard.press('Control+Space')
    await dm.getByRole('combobox', { name: 'Search Notes and the Library' }).pressSequentially('go')
  })
})

part('F', 'dialogs, Combat and the Player Screen', async ({ detail, row, sidebar, app, dm, save, stop, failed, tracker, button }) => {
  // ---- dialogs
  await stop('dialog-file', () => button('File').click(), stay)
  await stop('dialog-appearance', () => dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: 'Appearance…' }).click())
  await dm.keyboard.press('Escape')
  await stop('dialog-player-screen', () => button('Player Screen').click())
  await stop('dialog-help', () => button('Help').click())

  // ---- Combat
  await stop('menu-add-pc', () => tracker.getByLabel('Add PC').first().click(), () => tracker.getByLabel('Add PC').first().click())
  await stop('menu-lair-actions', () => tracker.getByLabel('Lair actions').first().click(), () => tracker.getByLabel('Lair actions').first().click())
  await stop('dialog-start-combat', () => tracker.getByRole('button', { name: 'Start combat' }).click(), () => dm.getByRole('dialog', { name: 'Start combat' }).getByRole('button', { name: /^Begin/ }).click())
  await stop('combat', () => expect(dm.getByRole('region', { name: 'Turn box' })).toBeVisible(), stay)
  await stop('conditions-box', async () => {
    if (!(await detail.isVisible())) await row('Goblin 1').click()
    await openConditionsBox(dm, 'Goblin 1')
  })
  await stop('map-box-duration', async () => {
    await sidebar.getByRole('region', { name: 'Effect Markers' }).getByText('Fireball').first().click()
    await dm.getByRole('region', { name: 'Selected Effect Marker' }).getByRole('button', { name: 'Until deleted' }).click()
  })
  await dm.keyboard.press('Escape')

  // ---- Player Screen
  await showPlayerScreen(dm).catch((e) => failed.push(`Player Screen: ${String(e).split('\n')[0]}`))
  await dm.getByRole('button', { name: /^Send/ }).first().click().catch(() => failed.push('Send'))
  await stop('dm-screen-all-sent', stay, stay)
  const player = await windowFor(app, 'player.html')
  await settled(player)
  await player.waitForTimeout(1500)
  await save('player-screen', player)

  // ---- the smallest window it is designed for
  const dmWindow = await browserWindowShowing(app, 'dm.html')
  await dmWindow.evaluate((w) => {
    w!.unmaximize()
    w!.setSize(1280, 800)
  })
  await dm.waitForTimeout(500)
  await save('dm-screen-1280x800')
})
