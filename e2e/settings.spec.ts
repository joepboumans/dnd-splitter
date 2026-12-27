import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { IPC, type AppStatus } from '../src/shared/api'
import { apart, bottom, box, inside, onTopAt, right, themeColour, windowBox } from './boxes'
import {
  dock, fileDialog, folderSetting, helpDialog, hotbar, notesDrawer, onThisMap, openAppearance, openFile, openLibrary, openNotes, openSettings, openSettingsPage, openTableViewSettings, panelButton, pickTool,
  selectArea, sendBox, settingsPage, settingsPageButton, settingsPopup, toolButton, type SettingsPageName,
} from './dmPanels'
import { mapFollowed, resizeDm, settled, withApp } from './electronApp'
import { onScreen, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

// The pop-ups under the Dock (#380): Settings, with a page for each thing the DM sets once (#404), and File (#405).

const shots = process.env.E2E_SHOTS
const SIZES = [[1280, 800], [1910, 1070]] as const
const PAGES: SettingsPageName[] = ['Table View', 'Appearance', 'Folders', 'Updates', 'Guided tour']
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/${name}.png` })))

/** A Map with an Area on its left, clear of Settings, and one Effect Marker on it. */
async function openMap(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number]) {
  await resizeDm(app, dm, width, height)
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Demo' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 100, y: 300 }, to: { x: 400, y: 500 } }] })
    await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 250, y: 650 }, sizeFt: 10, label: 'Haze' } })
  }, [...solidPng(1200, 800, [60, 90, 60])])
  await expect(dm.locator('.map-tabs')).toContainText('Demo')
  await mapFollowed(dm)
}
const CRYPT = { x: 150, y: 450 }
const at = async (dm: Page, point: { x: number; y: number }) => (await onScreen(dm, [point]))[0]!
const question = (dm: Page) => dm.getByRole('alertdialog')

/** No control or text on the page ends outside it, and it never scrolls sideways. */
const fitsAcross = (page: Locator) =>
  page.evaluate((el) => {
    const edge = el.getBoundingClientRect()
    const out = [...el.querySelectorAll('button, select, input, label, span, p, summary')].filter((e) => {
      const r = e.getBoundingClientRect()
      return r.width > 0 && (r.right > edge.right + 0.5 || r.left < edge.left - 0.5)
    })
    return { out: out.map((e) => e.textContent || e.getAttribute('aria-label')), sideways: el.scrollWidth > el.clientWidth }
  })

for (const size of SIZES)
  test(`Settings opens under the Dock of a ${size.join('x')} window with every page whole, and leaves the Map as it is`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      const canvas = dm.locator('.map-host canvas').first()
      const seen = [CRYPT, { x: 20, y: 700 }, { x: 60, y: 560 }]
      const before = { map: await box(canvas), at: await onScreen(dm, seen), colours: await pixelsAt(dm, dm, await onScreen(dm, seen)) }

      const popup = await openSettings(dm)
      await expect(popup.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible()
      await expect(panelButton(dm, 'Settings')).toHaveAttribute('aria-pressed', 'true')
      for (const name of PAGES) {
        const page = await openSettingsPage(dm, name)
        if (name === 'Appearance') {
          // At its longest: a custom Theme with every colour unfolded.
          await page.getByRole('button', { name: 'Customise' }).click()
          for (const section of ['On the Map', 'All colours']) await page.locator('summary', { hasText: section }).click()
        }
        await settled(dm)
        const [card, bar, window, inPage, pages] = [await box(popup), await box(dock(dm)), await windowBox(dm), await box(page), await box(popup.getByRole('navigation'))]
        expect(card.y - bottom(bar), 'gap to the Dock').toBe(10)
        expect(window.width - right(card), 'gap to the right edge').toBe(10)
        // Clear of the tools and the Send box, and less than half of the Map covered.
        expect(apart(card, await box(hotbar(dm))) && apart(card, await box(sendBox(dm)))).toBe(true)
        expect(card.width).toBeLessThanOrEqual(window.width / 2)
        expect(card.width).toBeGreaterThanOrEqual(480)
        expect(inside(inPage, card) && inside(pages, card) && apart(pages, inPage), 'the page beside the list of pages').toBe(true)
        expect(await fitsAcross(page)).toEqual({ out: [], sideways: false })
        await expect(popup).toHaveCSS('background-color', await themeColour(dm, 'panel'))
        await expect(popup).toHaveCSS('border-top-left-radius', '12px')
        await expect(popup).toHaveCSS('box-shadow', /42px/)
        // Which page is open shows in the Theme's accent; the others don't.
        for (const other of PAGES) {
          await expect(settingsPageButton(dm, other)).toHaveAttribute('aria-pressed', String(other === name))
          if (other !== name) await expect(settingsPageButton(dm, other)).not.toHaveCSS('background-color', await themeColour(dm, 'accent'))
        }
        await expect(settingsPageButton(dm, name)).toHaveCSS('background-color', await themeColour(dm, 'accent'))
        await shot(dm, `settings-${name.replace(' ', '-').toLowerCase()}-${size[0]}`)
        // What is too long scrolls to its last control, with the title staying.
        const last = page.getByRole('button').last()
        await last.scrollIntoViewIfNeeded()
        await expect(last).toBeInViewport({ ratio: 0.95 })
        expect(bottom(await box(last))).toBeLessThanOrEqual(bottom(inPage) + 1)
        await expect(popup.getByRole('heading', { name: 'Settings', exact: true })).toBeInViewport({ ratio: 1 })
        await expect(settingsPageButton(dm, 'Table View')).toBeInViewport({ ratio: 1 })
      }

      // Nothing dims the Map, and it has neither moved nor changed size.
      expect({ map: await box(canvas), at: await onScreen(dm, seen), colours: await pixelsAt(dm, dm, await onScreen(dm, seen)) }).toEqual(before)
    }))

test('every control of the old Table View, Appearance and File dialogs is on one page of Settings or in File, once', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    const onTableView = (p: Locator) => [
      p.getByRole('button', { name: 'Show Table View', exact: true }), p.getByRole('combobox', { name: 'Table Display' }), p.getByRole('button', { name: 'Identify' }),
      p.getByLabel('Resolution width'), p.getByLabel('Resolution height'), p.getByRole('button', { name: 'Use detected' }), p.getByLabel('Diagonal', { exact: true }), p.getByRole('group', { name: 'Diagonal unit' }),
      p.getByText(/^≈ \d+ PPI/), p.getByRole('group', { name: 'Turn Order Strip edge' }), p.getByRole('button', { name: 'Flip text' }), p.getByRole('group', { name: 'Strip size' }),
      p.getByRole('slider', { name: 'Condition Icon size' }), p.getByRole('button', { name: 'Animations' }), p.getByRole('button', { name: 'Grid in the DM View' }), p.getByRole('button', { name: 'Grid in the Table View window' }),
      p.getByRole('button', { name: 'Fog Edge and Backdrop…' }),
    ]
    const onAppearance = (p: Locator) => [
      p.getByRole('radiogroup', { name: 'Theme' }), p.getByRole('button', { name: 'Customise' }), p.getByRole('button', { name: 'Export…' }), p.getByRole('button', { name: 'Import…' }),
      p.getByRole('textbox', { name: 'Theme name' }), p.getByRole('group', { name: 'Mode' }), p.getByLabel('Accent', { exact: true }), p.getByText('On the Map', { exact: true }), p.getByText('All colours', { exact: true }), p.getByRole('button', { name: 'Delete Theme' }),
    ]
    const onFolders = (p: Locator) => ['Library folder', 'Notes folder'].flatMap((folder) => ['Choose…', 'Open folder'].map((name) => p.getByRole('group', { name: folder }).getByRole('button', { name, exact: true })))
    const onUpdates = (p: Locator) => [p.getByRole('group', { name: 'Updates' }).getByRole('button', { name: 'Automatic' }), p.getByRole('group', { name: 'Updates' }).getByRole('button', { name: 'Manual' }), p.getByRole('button', { name: 'Check now' })]
    const onTour = (p: Locator) => [p.getByRole('button', { name: 'Take the tour again' })]
    const inFile = (p: Locator) => ['Import Map…', 'Add Map Piece…', 'New Project', 'Open…', 'Open sample', 'Save as…'].map((name) => p.getByRole('button', { name, exact: true }))
    const places = { 'Table View': onTableView, Appearance: onAppearance, Folders: onFolders, Updates: onUpdates, 'Guided tour': onTour, File: inFile }
    await (await openAppearance(dm)).getByRole('button', { name: 'Customise' }).click()
    for (const here of [...PAGES, 'File'] as const) {
      const place = here === 'File' ? await openFile(dm) : (await openSettingsPage(dm, here), settingsPopup(dm))
      for (const [where, controls] of Object.entries(places))
        for (const control of controls(place)) {
          await expect(control, `${where}, in ${here}`).toHaveCount(where === here ? 1 : 0)
          if (where === here) await expect(control).toBeVisible()
        }
      await dm.keyboard.press('Escape')
      await expect(place).toHaveCount(0)
    }
    await expect(dock(dm).getByRole('button', { name: /Table View/ })).toHaveCount(0)
  }))

test('Settings opens on Table View first, then on the page last used, until the app restarts', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await openSettings(dm)
    await expect(settingsPage(dm, 'Table View')).toBeVisible()
    await settingsPageButton(dm, 'Appearance').click()
    await expect(settingsPage(dm, 'Appearance')).toBeVisible()
    await expect(settingsPage(dm, 'Table View')).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await openSettings(dm)
    await expect(settingsPage(dm, 'Appearance')).toBeVisible()
    await dm.keyboard.press('Escape')

    // When the Table Display is gone, the DM has to pick one: Settings then opens on Table View by itself.
    const status = await dm.evaluate(
      () =>
        new Promise<AppStatus>((resolve) => {
          window.dndSplitter.onStatus(resolve)
          void window.dndSplitter.setAnimations(false)
        }),
    )
    await app.evaluate(({ BrowserWindow }, [channel, status]) => {
      BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('dm.html'))!.webContents.send(channel, status)
    }, [IPC.status, { ...status, needsDisplayPick: true }] as const)
    await expect(settingsPage(dm, 'Table View').getByRole('status')).toContainText('no longer connected')

    // A reload of the DM View starts it afresh, as a restart does.
    await openAppearance(dm)
    await dm.reload()
    await openSettings(dm)
    await expect(settingsPage(dm, 'Table View')).toBeVisible()
  }))

test('Esc, the Dock button, its ✕ or a click anywhere outside closes Settings and does nothing else', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    const popup = settingsPopup(dm)
    const selected = await selectArea(dm, 'Crypt')
    const closedAlone = async (how: string) => {
      await expect(popup, how).toHaveCount(0)
      await expect(selected, how).toBeVisible()
      await expect(panelButton(dm, 'Settings'), how).toHaveAttribute('aria-pressed', 'false')
    }
    await openSettings(dm)
    await dm.keyboard.press('Escape')
    await closedAlone('Esc')
    // From a field in it too.
    await (await openTableViewSettings(dm)).getByLabel('Diagonal', { exact: true }).focus()
    await dm.keyboard.press('Escape')
    await closedAlone('Esc in a field')
    await openSettings(dm)
    await panelButton(dm, 'Settings').click()
    await closedAlone('the Dock button')
    await openSettings(dm)
    await popup.getByRole('button', { name: 'Close' }).click()
    await closedAlone('its ✕')

    // Bare Map would deselect, and the marker would be selected or show its menu.
    const [bare, marker] = await onScreen(dm, [{ x: 60, y: 720 }, { x: 250, y: 650 }])
    for (const [how, point, button] of [['a click on bare Map', bare!, 'left'], ['a click on an Effect Marker', marker!, 'left'], ['a right-click', marker!, 'right']] as const) {
      await openSettings(dm)
      await dm.mouse.click(point.x, point.y, { button })
      await closedAlone(how)
      await expect(dm.getByRole('menu')).toHaveCount(0)
      await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toHaveCount(0)
    }
    // A drag outside pans nothing.
    const still = await at(dm, CRYPT)
    await openSettings(dm)
    await dm.mouse.move(bare!.x, bare!.y)
    await dm.mouse.down()
    await dm.mouse.move(bare!.x + 80, bare!.y - 60, { steps: 4 })
    await dm.mouse.up()
    await closedAlone('a drag')
    expect(await at(dm, CRYPT)).toEqual(still)
    // A tool in hand places nothing, and a button outside is not pressed.
    await pickTool(dm, 'Polygon')
    await openSettings(dm)
    await dm.mouse.click(bare!.x, bare!.y)
    await expect(popup).toHaveCount(0)
    await dm.keyboard.press('Backspace')
    await openSettings(dm)
    const rectangle = await box(toolButton(dm, 'Rectangle'))
    await dm.mouse.click(rectangle.x + 18, rectangle.y + 18)
    await expect(popup).toHaveCount(0)
    await expect(toolButton(dm, 'Polygon')).toHaveAttribute('aria-pressed', 'true')

    // A press that starts in it, such as a slider dragged too far, leaves it open.
    const slider = await box((await openTableViewSettings(dm)).getByRole('slider'))
    await dm.mouse.move(slider.x + slider.width / 2, slider.y + slider.height / 2)
    await dm.mouse.down()
    await dm.mouse.move(100, 400, { steps: 4 })
    await dm.mouse.up()
    await expect(popup).toBeVisible()
  }))

test('Settings lies above the panels and windows but leaves the Dock in reach, whose buttons open their own in its place', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await openLibrary(dm)
    const popup = await openSettings(dm)
    const middle = async (l: Locator) => ((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }))(await box(l))
    expect(await onTopAt(popup, await middle(popup))).toBe(true)
    await openNotes(dm)
    await expect(popup).toHaveCount(0)
    await notesDrawer(dm).getByRole('button', { name: 'Pop out' }).click()
    await openSettings(dm)
    const card = await box(popup)
    for (const point of [{ x: card.x + 20, y: card.y + 20 }, await middle(popup), { x: right(card) - 20, y: bottom(card) - 20 }]) expect(await onTopAt(popup, point)).toBe(true)
    expect(await onTopAt(dock(dm), await middle(panelButton(dm, 'File')))).toBe(true)
    await settled(dm)
    await shot(dm, 'settings-over-notes')

    await panelButton(dm, 'File').click()
    await expect(fileDialog(dm)).toBeVisible()
    await expect(popup).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await openSettings(dm)
    await panelButton(dm, 'Help').click()
    await expect(helpDialog(dm)).toBeVisible()
    await expect(popup).toHaveCount(0)
    await dm.keyboard.press('Escape')
    await openSettings(dm)
    await panelButton(dm, 'On this Map').click()
    await expect(onThisMap(dm)).toBeVisible()
    await expect(popup).toHaveCount(0)
  }))

test('a question lies above Settings, and answering it or not leaves Settings open', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    const page = await openAppearance(dm)
    await page.getByRole('button', { name: 'Customise' }).click()
    const remove = page.getByRole('button', { name: 'Delete Theme' })
    const mine = page.getByRole('radio', { name: 'Default (2)', exact: true })
    for (const leave of [() => dm.keyboard.press('Escape'), () => dm.mouse.click(60, 400), () => question(dm).getByRole('button', { name: 'Cancel' }).click()]) {
      await remove.click()
      await expect(question(dm)).toContainText('Delete the Theme “Default (2)”?')
      const [asked, card] = [await box(question(dm)), await box(settingsPopup(dm))]
      expect(await onTopAt(question(dm), { x: asked.x + asked.width / 2, y: asked.y + 12 })).toBe(true)
      expect(await onTopAt(settingsPopup(dm), { x: card.x + 20, y: card.y + 20 }), 'behind the question').toBe(false)
      await settled(dm)
      await shot(dm, 'settings-question')
      await leave()
      await expect(question(dm)).toHaveCount(0)
      await expect(mine).toBeChecked()
      await expect(page).toBeVisible()
    }
    await remove.click()
    await question(dm).getByRole('button', { name: 'Delete' }).click()
    await expect(mine).toHaveCount(0)
    await expect(page).toBeVisible()
  }))

test('with Settings open the DM sees the Map change: its Table Zoom from the keyboard, and its Grid', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    const page = await openTableViewSettings(dm)
    const zoom = sendBox(dm).locator('.table-zoom-now')
    const before = await zoom.textContent()
    await dm.keyboard.press('+')
    await expect(zoom).not.toHaveText(before!)
    await expect(page).toBeVisible()
    const line = await at(dm, { x: 100, y: 220 })
    const colour = async () => (await pixelsAt(dm, dm, [line]))[0]
    const drawn = await colour()
    await page.getByRole('button', { name: 'Grid in the DM View' }).click()
    await expect.poll(colour).not.toEqual(drawn)
    await expect(page).toBeVisible()
  }))

for (const size of SIZES)
  test(`File opens under the Dock of a ${size.join('x')} window with its text and buttons whole, and leaves the Map as it is`, () =>
    withApp(async (app, dm) => {
      await openMap(app, dm, size)
      const canvas = dm.locator('.map-host canvas').first()
      const seen = [CRYPT, { x: 20, y: 700 }, { x: 60, y: 560 }]
      const now = async () => ({ map: await box(canvas), at: await onScreen(dm, seen), colours: await pixelsAt(dm, dm, await onScreen(dm, seen)) })
      const before = await now()
      const popup = await openFile(dm)
      await settled(dm)
      await expect(panelButton(dm, 'File')).toHaveAttribute('aria-pressed', 'true')
      await expect(popup.getByRole('heading', { name: 'File', exact: true })).toBeVisible()
      const [card, bar, window] = [await box(popup), await box(dock(dm)), await windowBox(dm)]
      expect(card.y - bottom(bar), 'gap to the Dock').toBe(10)
      expect(window.width - right(card), 'gap to the right edge').toBe(10)
      expect(card.width).toBeGreaterThanOrEqual(300)
      expect(card.width).toBeLessThanOrEqual(420)
      expect(apart(card, await box(hotbar(dm))) && apart(card, await box(sendBox(dm)))).toBe(true)
      await expect(popup).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      await expect(popup).toHaveCSS('border-top-left-radius', '12px')
      await expect(popup).toHaveCSS('box-shadow', /42px/)
      expect(await fitsAcross(popup)).toEqual({ out: [], sideways: false })
      // The Project and how it is saved, then the buttons, none over another.
      const parts = [popup.getByText('Demo', { exact: true }), popup.getByText(/Not saved to a file yet/), ...(await popup.locator('.file-actions').getByRole('button').all())]
      expect(parts).toHaveLength(8)
      const boxes = await Promise.all(parts.map(box))
      for (const [i, one] of boxes.entries()) {
        expect(inside(one, card)).toBe(true)
        for (const other of boxes.slice(i + 1)) expect(apart(one, other)).toBe(true)
      }
      await shot(dm, `file-${size[0]}`)
      expect(await now(), 'the Map').toEqual(before)
    }))

test('Esc, the Dock button, its ✕ or a click outside closes File and does nothing else; a question over it leaves it open', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    const file = fileDialog(dm)
    const selected = await selectArea(dm, 'Crypt')
    const [bare] = await onScreen(dm, [{ x: 60, y: 720 }])
    for (const [how, close] of [
      ['Esc', () => dm.keyboard.press('Escape')],
      ['the Dock button', () => panelButton(dm, 'File').click()],
      ['its ✕', () => file.getByRole('button', { name: 'Close' }).click()],
      ['a click on bare Map', () => dm.mouse.click(bare!.x, bare!.y)],
    ] as const) {
      await openFile(dm)
      await close()
      await expect(file, how).toHaveCount(0)
      await expect(selected, how).toBeVisible()
      await expect(panelButton(dm, 'File'), how).toHaveAttribute('aria-pressed', 'false')
    }
    await (await openFile(dm)).getByRole('button', { name: 'New Project' }).click()
    await expect(question(dm)).toContainText('not saved to a file yet')
    const card = await box(file)
    expect(await onTopAt(file, { x: card.x + 20, y: card.y + 20 }), 'behind the question').toBe(false)
    await dm.keyboard.press('Escape')
    await expect(question(dm)).toHaveCount(0)
    await expect(file).toBeVisible()
  }))

test('only one pop-up is open: File, Settings and Help take each other’s place, and the Library opens instead of File', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    const popups = { File: fileDialog(dm), Settings: settingsPopup(dm), Help: helpDialog(dm) }
    const only = async (open: keyof typeof popups | null) => {
      for (const [name, popup] of Object.entries(popups)) await expect(popup, name).toHaveCount(name === open ? 1 : 0)
    }
    await panelButton(dm, 'File').click()
    await only('File')
    await panelButton(dm, 'Settings').click()
    await only('Settings')
    await panelButton(dm, 'File').click()
    await only('File')
    await panelButton(dm, 'Help').click()
    await only('Help')
    await dm.keyboard.press('Escape')
    await openFile(dm)
    await openLibrary(dm)
    await only(null)
  }))

test('Open folder shows the Library folder or the Project’s Notes folder in the file browser, and is off without one', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dnd-splitter-folders-e2e-'))
  const [notes, library, program] = [join(root, 'Notes'), join(root, 'Library'), join(root, 'program.exe')]
  for (const dir of [notes, library]) mkdirSync(dir)
  writeFileSync(program, '')
  try {
    await withApp(async (app, dm) => {
      await openMap(app, dm, [1280, 800])
      await app.evaluate(({ shell }) => {
        const opened: string[] = ((globalThis as { opened?: string[] }).opened = [])
        shell.openPath = async (path: string) => (opened.push(path), '')
      })
      const opened = () => app.evaluate(() => (globalThis as { opened?: string[] }).opened)
      const pick = (folder: string | null) =>
        app.evaluate(({ dialog }, folder) => {
          dialog.showOpenDialog = (async () => ({ canceled: !folder, filePaths: folder ? [folder] : [] })) as typeof dialog.showOpenDialog
        }, folder)
      const appLibrary = join(await app.evaluate(({ app }) => app.getPath('userData')), 'library')

      const page = await openSettingsPage(dm, 'Folders')
      const [ofLibrary, ofNotes] = [folderSetting(dm, 'Library folder'), folderSetting(dm, 'Notes folder')]
      const open = (setting: Locator) => setting.getByRole('button', { name: 'Open folder' })
      await expect(ofLibrary.getByText(appLibrary, { exact: true })).toBeVisible()
      await expect(ofNotes.getByText('None', { exact: true })).toBeVisible()
      await expect(open(ofNotes)).toBeDisabled()
      await open(ofLibrary).click()
      await expect.poll(opened).toEqual([appLibrary])

      // Choose… leaves Settings open, and what it picks is what opens.
      await pick(notes)
      await ofNotes.getByRole('button', { name: 'Choose…' }).click()
      await expect(ofNotes.getByText(notes, { exact: true })).toBeVisible()
      await open(ofNotes).click()
      await expect.poll(opened).toEqual([appLibrary, notes])
      await pick(library)
      await ofLibrary.getByRole('button', { name: 'Choose…' }).click()
      await expect(ofLibrary.getByText(library, { exact: true })).toBeVisible()
      expect(existsSync(join(library, 'library.json'))).toBe(true)
      await open(ofLibrary).click()
      await expect.poll(opened).toEqual([appLibrary, notes, library])
      await pick(null)
      await ofLibrary.getByRole('button', { name: 'Choose…' }).click()
      await expect(ofLibrary.getByText(library, { exact: true })).toBeVisible()
      await expect(page).toBeVisible()

      // Each path beside its two buttons, inside the page.
      for (const setting of [ofLibrary, ofNotes]) {
        const row = [await box(setting.locator('.folder-path')), await box(setting.getByRole('button', { name: 'Choose…' })), await box(open(setting))]
        const edge = await box(page)
        for (const part of row) expect(inside(part, edge)).toBe(true)
        expect(right(row[0]!)).toBeLessThan(row[1]!.x)
        expect(right(row[1]!)).toBeLessThan(row[2]!.x)
      }

      // A folder that is gone, or a file a Project names as its folder, is never handed to the system.
      for (const path of [join(root, 'Gone'), program]) {
        await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), path)
        await expect(ofNotes.getByText(path, { exact: true })).toBeVisible()
        await open(ofNotes).click()
        await expect(dm.getByRole('alert')).toContainText(`The folder ${path} is missing`)
      }
      // Main takes only the two names, never a path.
      const asked = await dm.evaluate((path) => window.dndSplitter.openFolder(path as 'notes'), root)
      expect(asked.ok).toBe(false)
      expect(await opened()).toEqual([appLibrary, notes, library])
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('another Library chosen in Settings shows in the open Library drawer, asking first about unsaved edits there', async () => {
  const library = mkdtempSync(join(tmpdir(), 'dnd-splitter-library-e2e-'))
  try {
    await withApp(async (app, dm) => {
      await openMap(app, dm, [1280, 800])
      await app.evaluate(({ dialog }, folder) => {
        dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [folder] })) as typeof dialog.showOpenDialog
      }, library)
      const drawer = await openLibrary(dm)
      await drawer.getByRole('button', { name: 'New Stat Block' }).click()
      const name = drawer.getByRole('textbox', { name: 'Name', exact: true })
      await name.fill('Half made')
      await openSettingsPage(dm, 'Folders')
      const choose = folderSetting(dm, 'Library folder').getByRole('button', { name: 'Choose…' })
      await choose.click()
      await expect(question(dm)).toContainText('The Library has edits you have not saved')
      await question(dm).getByRole('button', { name: 'Cancel' }).click()
      await expect(name).toHaveValue('Half made')
      await choose.click()
      await question(dm).getByRole('button', { name: 'Leave without saving' }).click()
      await expect(folderSetting(dm, 'Library folder').getByText(library, { exact: true })).toBeVisible()
      await expect(drawer.getByRole('heading', { name: 'Library (0)' })).toBeVisible()
    })
  } finally {
    rmSync(library, { recursive: true, force: true })
  }
})

test('Take the tour again on the Guided tour page closes Settings and starts the tour', () =>
  withApp(async (app, dm) => {
    await openMap(app, dm, [1280, 800])
    await (await openSettingsPage(dm, 'Guided tour')).getByRole('button', { name: 'Take the tour again' }).click()
    await expect(settingsPopup(dm)).toHaveCount(0)
    await expect(dm.getByRole('dialog', { name: 'Guided tour' })).toContainText('Start with a Map')
  }))
