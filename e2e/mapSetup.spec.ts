import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import type { DmViewModel } from '../src/core/types'
import { mapFit, withApp } from './electronApp'
import { dmPixel } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** Keeps the DM View's latest model on the page and returns a reader for it. */
async function watchModel(dm: Page) {
  await dm.evaluate(() => {
    const w = window as unknown as { __model?: DmViewModel }
    window.dndSplitter.onDmModel((m) => (w.__model = m))
  })
  return {
    pieces: () => dm.evaluate(() => ((window as unknown as { __model?: DmViewModel }).__model?.map?.pieces ?? []).map(({ name, col, row, rotation }) => ({ name, col, row, rotation }))),
    markerRotations: () => dm.evaluate(() => ((window as unknown as { __model?: DmViewModel }).__model?.effectMarkers ?? []).map((m) => m.rotation)),
  }
}

test('Map Pieces and Calibrate are in each Map tab’s menu, open their Map and panel, and Esc or a rail tool leaves them (#345)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.evaluate(
      async ({ tavern, cave }) => {
        const api = window.dndSplitter
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(tavern), name: 'Tavern' })
        await api.dispatch({ type: 'addMap', bytes: new Uint8Array(cave), name: 'Cave' })
      },
      { tavern: [...solidPng(700, 700, [60, 90, 60])], cave: [...solidPng(420, 280, [90, 60, 60])] },
    )
    const tabs = dm.getByRole('tablist', { name: 'Maps' })
    const tab = (name: string) => tabs.getByRole('tab', { name, exact: true })
    const rail = dm.getByRole('navigation', { name: 'Tools' })
    const lit = rail.locator('button[aria-pressed="true"]:not([aria-label="Combat Tracker"])')
    const panel = (name: string) => dm.getByRole('region', { name: `${name} options` })
    const pick = async (map: string, item: string) => {
      await tabs.getByRole('button', { name: `${map} menu` }).click()
      await tabs.getByRole('menuitem', { name: item, exact: true }).click()
      await expect(tabs.getByRole('menu')).toHaveCount(0)
    }
    await expect(tab('Cave')).toHaveAttribute('aria-selected', 'true')
    await expect(rail.getByRole('button', { name: /Map Pieces|Calibrate/ })).toHaveCount(0)

    // The menu: every item whole, one under the other, inside the window and in the theme's colour.
    await tabs.getByRole('button', { name: 'Tavern menu' }).click()
    const menu = tabs.getByRole('menu', { name: 'Tavern menu' })
    const items = menu.getByRole('menuitem')
    await expect(items).toHaveText(['Rename', 'Map Pieces…', 'Calibrate…', 'Move left', 'Move right', 'Delete…'])
    const menuBox = (await menu.boundingBox())!
    expect(menuBox.width).toBeLessThanOrEqual(240)
    let bottom = menuBox.y
    for (const item of await items.all()) {
      const box = (await item.boundingBox())!
      expect(box.y).toBeGreaterThanOrEqual(bottom)
      bottom = box.y + box.height
      expect(box.x).toBeGreaterThanOrEqual(menuBox.x)
      expect(box.x + box.width).toBeLessThanOrEqual(menuBox.x + menuBox.width)
      expect(await item.evaluate((b) => b.scrollWidth <= b.clientWidth && b.scrollHeight <= b.clientHeight)).toBe(true)
    }
    expect(bottom).toBeLessThanOrEqual(menuBox.y + menuBox.height)
    expect(menuBox.y + menuBox.height).toBeLessThanOrEqual(await dm.evaluate(() => window.innerHeight))
    const themeColour = await dm.locator('.rail').evaluate((el) => getComputedStyle(el).backgroundColor)
    await expect(menu).toHaveCSS('background-color', themeColour)
    if (shots) await dm.screenshot({ path: `${shots}/map-tab-menu.png` })

    // On a Map that is not open: it opens first, then the panel shows; no rail button is lit.
    await items.filter({ hasText: 'Map Pieces…' }).click()
    await expect(tab('Tavern')).toHaveAttribute('aria-selected', 'true')
    await expect(panel('Map Pieces').getByRole('heading', { name: 'Map Pieces', exact: true })).toBeVisible()
    await expect(panel('Map Pieces').getByRole('list', { name: 'Map Pieces, front first' })).toContainText('Tavern')
    await expect(lit).toHaveCount(0)
    if (shots) await dm.screenshot({ path: `${shots}/map-pieces-panel.png` })
    await dm.keyboard.press('Escape')
    await expect(panel('Map Pieces')).toHaveCount(0)
    await expect(lit).toHaveAttribute('aria-label', 'Select')

    // Calibrate the same way; a corner clicked on one Map is not kept for another.
    await pick('Cave', 'Calibrate…')
    await expect(tab('Cave')).toHaveAttribute('aria-selected', 'true')
    await expect(panel('Calibrate').getByText(/^Cave is /)).toBeVisible()
    await dm.locator('.map-host canvas').click()
    await expect(panel('Calibrate').getByText('2. Now click a second Grid corner.')).toBeVisible()
    await pick('Tavern', 'Calibrate…')
    await expect(tab('Tavern')).toHaveAttribute('aria-selected', 'true')
    await expect(panel('Calibrate').getByText('1. Click a Grid corner on the Map.')).toBeVisible()
    await expect(panel('Calibrate').getByText(/^Tavern is /)).toBeVisible()
    if (shots) await dm.screenshot({ path: `${shots}/calibrate-panel.png` })
    await dm.keyboard.press('Escape')
    await expect(panel('Calibrate')).toHaveCount(0)
    await expect(lit).toHaveAttribute('aria-label', 'Select')

    // The Library is in the right panel's place, so it makes way for the options; a rail tool leaves them too.
    await rail.getByRole('button', { name: 'Library', exact: true }).click()
    await expect(dm.getByRole('complementary', { name: 'Library' })).toBeVisible()
    await pick('Tavern', 'Calibrate…')
    await expect(dm.getByRole('complementary', { name: 'Library' })).toBeHidden()
    await expect(panel('Calibrate')).toBeVisible()
    await rail.getByRole('button', { name: 'Polygon', exact: true }).click()
    await expect(panel('Calibrate')).toHaveCount(0)
    await expect(panel('Polygon')).toBeVisible()

    // Add Map Piece in the File dialog opens Map Pieces with the new piece selected, the Library making way again.
    const yard = join(await app.evaluate(({ app }) => app.getPath('userData')), 'Yard.png')
    writeFileSync(yard, solidPng(140, 140, [60, 60, 90]))
    await app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths })) as typeof dialog.showOpenDialog
    }, [yard])
    await rail.getByRole('button', { name: 'Library', exact: true }).click()
    await rail.getByRole('button', { name: 'File', exact: true }).click()
    await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: /^Add Map Piece/ }).click()
    await expect(panel('Map Pieces').getByRole('listitem').filter({ hasText: 'Yard' })).toHaveClass(/selected/)
    await expect(panel('Map Pieces').getByRole('button', { name: '↻ Turn' })).toBeVisible()
  }))

test('a right-click turns a Map Piece, during a drag too as one undo step; a right-drag pans; I and C do nothing (#345)', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const { pieces, markerRotations } = await watchModel(dm)
    // 10 × 6 Squares, with a Cone on it.
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Hall' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 140, y: 140 }, sizeFt: 15, rotation: 0 } })
    }, [...solidPng(700, 420, [60, 90, 60])])
    await expect.poll(markerRotations).toEqual([0])
    const hall = (over = {}) => [{ name: 'Hall', col: 0, row: 0, rotation: 0, ...over }]
    const lit = dm.getByRole('navigation', { name: 'Tools' }).locator('button[aria-pressed="true"]')

    // The marker box's turn buttons no longer name a key, and R leaves the marker alone.
    await dm.getByRole('region', { name: 'Effect Markers' }).getByText('Cone · 15 ft').click()
    const box = dm.getByRole('region', { name: 'Selected Effect Marker' })
    await expect(box.getByRole('button', { name: 'Rotate 45° right', exact: true })).toBeVisible()
    for (const key of ['r', 'Shift+R', 'i', 'c', 's']) await dm.keyboard.press(key)
    await box.getByRole('button', { name: 'Rotate 45° right', exact: true }).click()
    await expect.poll(markerRotations).toEqual([45])
    await expect(lit).toHaveAttribute('aria-label', 'Select')
    await dm.keyboard.press('Escape')

    await dm.getByRole('button', { name: 'Hall menu' }).click()
    await dm.getByRole('menuitem', { name: 'Map Pieces…' }).click()
    const options = dm.getByRole('region', { name: 'Map Pieces options' })
    await expect(options).toBeVisible()
    await dm.waitForTimeout(300)
    const { onPage } = await mapFit(dm, 700, 420)
    const middle = onPage(350, 210)

    // A right-click turns it about its middle, to 6 × 10 Squares, and selects it; no context menu opens.
    await dm.mouse.click(middle.x, middle.y, { button: 'right' })
    await expect.poll(pieces).toEqual(hall({ col: 8, row: -2, rotation: 90 }))
    await expect(dm.getByRole('menu')).toHaveCount(0)
    await expect(options.getByRole('button', { name: '↻ Turn' })).toHaveAttribute('title', 'Turn 90° clockwise (right-click)')
    for (const key of ['i', 'c']) await dm.keyboard.press(key)
    await expect(options).toBeVisible()
    await options.getByRole('button', { name: '↺ Turn' }).click()
    await expect.poll(pieces).toEqual(hall())

    // During a drag: the preview turns at once, and one Undo takes back the move and the turn.
    const selection = [203, 166, 247] // Default's
    const isSelected = async (x: number, y: number) => {
      const at = onPage(x, y)
      return (await dmPixel(dm, at)).every((c, i) => Math.abs(c - selection[i]) < 40)
    }
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down()
    const to = onPage(350 + 140, 210)
    await dm.mouse.move(to.x, to.y, { steps: 4 })
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.up({ button: 'right' })
    // Turned about its middle and 2 Squares to the right, its left edge is at 280 (Map pixels) and its top at -140.
    await expect.poll(() => isSelected(280, 210)).toBe(true)
    // A screenshot (isSelected's too) sends the page a move from the hidden screen's own cursor, so put the mouse back.
    await dm.mouse.move(to.x, to.y)
    if (shots) await dm.screenshot({ path: `${shots}/turn-mid-drag.png` })
    expect(await pieces()).toEqual(hall())
    await dm.mouse.move(to.x, to.y)
    await dm.mouse.up()
    await expect.poll(pieces).toEqual(hall({ col: 10, row: -2, rotation: 90 }))
    await dm.keyboard.press('Control+z')
    await expect.poll(pieces).toEqual(hall())

    // Letting go of the left button first, with the right one still down, drops it there and then.
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down()
    await dm.mouse.move(to.x, to.y, { steps: 4 })
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.up()
    await expect.poll(pieces).toEqual(hall({ col: 10, row: -2, rotation: 90 }))
    await dm.mouse.up({ button: 'right' })
    await dm.keyboard.press('Control+z')
    await expect.poll(pieces).toEqual(hall())

    // A right-drag pans the view and turns nothing: the piece's corner moves with it.
    const corner = onPage(0, 0)
    const inside = { x: corner.x + 6, y: corner.y + 6 }
    // The Map's green shows darker through the Fog; the empty canvas around it is grey.
    const green = (c: number[]) => c[1] > c[0] + 10
    expect(green(await dmPixel(dm, inside))).toBe(true)
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.move(middle.x + 80, middle.y + 60, { steps: 4 })
    await dm.mouse.up({ button: 'right' })
    await expect.poll(async () => green(await dmPixel(dm, inside))).toBe(false)
    expect(green(await dmPixel(dm, { x: inside.x + 80, y: inside.y + 60 }))).toBe(true)
    expect(await pieces()).toEqual(hall())

    // Escape during a drag drops the move and the turn, and goes back to Select.
    await dm.mouse.move(middle.x, middle.y)
    await dm.mouse.down()
    await dm.mouse.move(middle.x + 150, middle.y, { steps: 4 })
    await dm.mouse.down({ button: 'right' })
    await dm.mouse.up({ button: 'right' })
    await dm.keyboard.press('Escape')
    await dm.mouse.up()
    await expect(lit).toHaveAttribute('aria-label', 'Select')
    expect(await pieces()).toEqual(hall())
  }))

/** The next file the DM picks in the app. */
const pickFile = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
  }, path)

/** A Map called Hall, and what the tests below press. */
async function hall(dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  const { pieces } = await watchModel(dm)
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Hall' }), [...solidPng(700, 420, [60, 90, 60])])
  const rail = dm.getByRole('navigation', { name: 'Tools' })
  return {
    rail,
    pieceNames: async () => (await pieces()).map((p) => p.name),
    select: rail.getByRole('button', { name: 'Select', exact: true }),
    library: dm.getByRole('complementary', { name: 'Library' }),
    panel: (name: string) => dm.getByRole('region', { name: `${name} options` }),
    question: dm.getByRole('alertdialog'),
    setUp: async (item: string) => {
      await dm.getByRole('button', { name: 'Hall menu' }).click()
      await dm.getByRole('menuitem', { name: item, exact: true }).click()
    },
    addMapPiece: async () => {
      await rail.getByRole('button', { name: 'File', exact: true }).click()
      await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: /^Add Map Piece/ }).click()
    },
  }
}

test('Map Pieces…, Calibrate… and Add Map Piece ask before the Library closes on an unsaved edit; Cancel changes nothing (#345)', () =>
  withApp(async (app, dm) => {
    const { rail, pieceNames, select, library, panel, question, setUp, addMapPiece } = await hall(dm)
    const sheet = join(await app.evaluate(({ app }) => app.getPath('userData')), 'Yard.png')
    writeFileSync(sheet, solidPng(140, 140, [60, 60, 90]))
    await pickFile(app, sheet)
    const tab = (name: string) => library.getByRole('tab', { name }).click()
    const keeps = async (item: string) => {
      await setUp(item)
      await expect(question).toContainText('not saved')
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(question).toHaveCount(0)
      await expect(select).toHaveAttribute('aria-pressed', 'true')
    }
    await rail.getByRole('button', { name: 'Library', exact: true }).click()

    for (const [on, open, form, field] of [
      ['Stat Blocks', 'New Feature Template', 'New Feature Template', 'Template name'],
      ['Spells', 'New Spell', 'New Spell', 'Name'],
      ['Lair Actions', 'New Lair Actions', 'New Lair Actions', 'Name'],
    ]) {
      await tab(on)
      await library.getByRole('button', { name: open }).click()
      const editor = library.getByRole('form', { name: form })
      const name = editor.getByRole('textbox', { name: field, exact: true })
      await name.fill('Half done')
      await keeps('Calibrate…')
      await expect(name).toHaveValue('Half done')
      await editor.getByRole('button', { name: 'Cancel' }).click()
    }
    await tab('Textures')
    await library.getByRole('button', { name: 'Upload the texture for Thunder' }).click()
    const picked = library.getByRole('group', { name: 'New texture for Thunder' })
    await expect(picked).toBeVisible()
    await keeps('Calibrate…')
    await picked.getByRole('button', { name: 'Cancel' }).click()

    await tab('Stat Blocks')
    await library.getByRole('button', { name: 'New Stat Block' }).click()
    const name = library.getByRole('form', { name: 'New Stat Block' }).getByRole('textbox', { name: 'Name', exact: true })
    await name.fill('Half an ogre')
    await keeps('Map Pieces…')
    await expect(name).toHaveValue('Half an ogre')

    // Add Map Piece asks before it adds anything, on top of the File dialog.
    await addMapPiece()
    await expect(question).toContainText('not saved')
    if (shots) await dm.screenshot({ path: `${shots}/library-unsaved.png` })
    const over = (await question.boundingBox())!
    expect(await dm.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest('[role="alertdialog"]'), { x: over.x + over.width / 2, y: over.y + 5 })).toBe(true)
    await question.getByRole('button', { name: 'Cancel' }).click()
    await expect(name).toHaveValue('Half an ogre')
    await expect(select).toHaveAttribute('aria-pressed', 'true')
    expect(await pieceNames()).toEqual(['Hall'])

    await addMapPiece()
    await question.getByRole('button', { name: 'Leave without saving' }).click()
    await expect(panel('Map Pieces').getByRole('listitem').filter({ hasText: 'Yard' })).toHaveClass(/selected/)
    await expect(library).toHaveCount(0)

    // An editor left as it was asks nothing.
    await rail.getByRole('button', { name: 'Library', exact: true }).click()
    await library.getByRole('button', { name: 'New Stat Block' }).click()
    await setUp('Calibrate…')
    await expect(panel('Calibrate')).toBeVisible()
    await expect(library).toHaveCount(0)
  }))

test('Add Map Piece asks about an unsaved Note first; Cancel adds nothing and keeps the Notes drawer and the tool (#345)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-map-setup-e2e-'))
  writeFileSync(join(folder, 'Inn.md'), '# Inn\n\nWarm.\n')
  writeFileSync(join(folder, 'Yard.png'), solidPng(140, 140, [60, 60, 90]))
  try {
    await withApp(async (app, dm) => {
      const { rail, pieceNames, select, panel, question, addMapPiece } = await hall(dm)
      await pickFile(app, join(folder, 'Yard.png'))
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      await rail.getByRole('button', { name: 'Notes', exact: true }).click()
      const drawer = dm.getByRole('complementary', { name: 'Notes' })
      await drawer.getByRole('list', { name: 'Notes folder' }).getByRole('button', { name: 'Inn' }).click()
      const text = drawer.getByRole('textbox', { name: 'Note text' })
      await text.locator('.cm-line').last().click()
      await text.pressSequentially('And loud.')
      await addMapPiece()
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(question).toHaveCount(0)
      await expect(text).toContainText('And loud.')
      await expect(select).toHaveAttribute('aria-pressed', 'true')
      expect(await pieceNames()).toEqual(['Hall'])

      await addMapPiece()
      await question.getByRole('button', { name: 'Leave without saving' }).click()
      await expect(panel('Map Pieces').getByRole('listitem').filter({ hasText: 'Yard' })).toHaveClass(/selected/)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('opening the Library or the docked Notes drawer leaves Map Pieces and Calibrate for Select; floating Notes do not (#345)', () =>
  withApp(async (_app, dm) => {
    const { rail, select, library, panel, setUp } = await hall(dm)
    const notes = dm.getByRole('complementary', { name: 'Notes' })
    const openers: [string, () => Promise<void>][] = [
      ['l', () => dm.keyboard.press('l')],
      ['j', () => dm.keyboard.press('j')],
      ['Library', () => rail.getByRole('button', { name: 'Library', exact: true }).click()],
      ['Notes', () => rail.getByRole('button', { name: 'Notes', exact: true }).click()],
    ]
    for (const tool of ['Map Pieces', 'Calibrate'])
      for (const [how, open] of openers) {
        await setUp(`${tool}…`)
        await expect(panel(tool), how).toBeVisible()
        await expect(select, how).toHaveAttribute('aria-pressed', 'false')
        await open()
        await expect(library.or(notes), how).toBeVisible()
        await expect(select, how).toHaveAttribute('aria-pressed', 'true')
      }

    // Popped out they cover no panel; docked again they do.
    await notes.getByRole('button', { name: 'Pop out' }).click()
    await setUp('Calibrate…')
    await expect(notes).toBeVisible()
    await expect(panel('Calibrate')).toBeVisible()
    await notes.getByRole('button', { name: 'Dock' }).click()
    await expect(notes).toHaveClass(/docked/)
    await expect(select).toHaveAttribute('aria-pressed', 'true')
  }))
