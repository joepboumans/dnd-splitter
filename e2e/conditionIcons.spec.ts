import { copyFileSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { mapFollowed, openConditionsBox, openNarrowCombatTracker, tableViewSettings, putCondition, showTableViewWindow, startCombat, windowFor, withApp } from './electronApp'
import { onScreen, pictureRound, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** What a screen's Token layer draws: each Token's Condition Icons as `name:picture[:turns left]`, and every mark's label. */
const drawn = (page: Page) => page.evaluate(() => window.__tokenLayer!.inspect())

/** Makes the next file pick answer `path`, as if the DM chose it. */
const pickFile = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
  }, path)

test('Condition Icons: built-in and uploaded icons with a turns-left badge on both screens, and a replaced 5e icon', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 315, y: 315 } })
    }, png)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(1)
    await startCombat(dm)

    await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
    const panel = dm.getByRole('region', { name: 'Detail window' })

    // Restrained for 2 Rounds, then the Custom Condition Hexed with an uploaded picture.
    let box = await openConditionsBox(dm, 'Goblin 1')
    await box.getByRole('option', { name: 'Restrained', exact: true }).click()
    await box.getByRole('spinbutton', { name: 'Rounds' }).fill('2')
    await box.getByRole('button', { name: 'Put on Goblin 1' }).click()
    box = await openConditionsBox(dm, 'Goblin 1')
    await box.getByRole('combobox', { name: 'Find a Condition for Goblin 1' }).fill('Hexed')
    await box.getByRole('option', { name: '"Hexed" as a new Custom Condition' }).click()
    await box.getByRole('button', { name: 'Put on Goblin 1' }).click()
    for (const page of [dm, player]) await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:2', 'Hexed:letters']])

    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-icon-'))
    const upload = join(folder, 'hex.png')
    writeFileSync(upload, solidPng(300, 200, [160, 40, 200]))
    await pickFile(app, upload)
    // The Library's Conditions tab holds the icon uploads (ADR-0032).
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await library.getByRole('tab', { name: 'Conditions' }).click()
    const customs = library.getByRole('table', { name: 'Custom Conditions' })
    await customs.getByRole('button', { name: 'Icon for Hexed' }).click()

    for (const page of [dm, player]) {
      // Two icons, one with a "2" badge, and no Condition dots.
      await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:2', 'Hexed:upload']])
      expect((await drawn(page)).labels).not.toContain('conditions')
    }
    // The Turn Order Strip's line for Hexed shows the same upload, as it is (ADR-0032).
    const hexed = player.getByRole('list', { name: 'Turn Order Strip' }).locator('.line', { hasText: 'Hexed' })
    await expect(hexed).toHaveText('Hexed')
    await expect.poll(() => hexed.locator('img.icon').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(128)

    // The DM replaces Prone's built-in icon, and it shows on the Token; Back to built-in restores it.
    await library.getByRole('button', { name: 'Close Library' }).click()
    await putCondition(dm, 'Goblin 1', 'Prone')
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    await library.getByRole('tab', { name: 'Conditions' }).click()
    const fiveE = library.getByRole('table', { name: '5e conditions' })
    const backToBuiltIn = fiveE.getByRole('button', { name: 'Back to built-in for Prone' })
    await expect(backToBuiltIn).toBeDisabled()
    await pickFile(app, upload)
    await fiveE.getByRole('button', { name: 'Icon for Prone' }).click()
    for (const page of [dm, player]) await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:2', 'Hexed:upload', 'prone:upload']])

    await backToBuiltIn.click()
    for (const page of [dm, player]) await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:2', 'Hexed:upload', 'prone:built-in']])
    await expect(backToBuiltIn).toBeDisabled()

    // Delete takes Hexed off the Library's list after asking: its chip keeps the picture, and adding the name again
    // starts with letters.
    const drawsOnBoth = async (...icons: string[]) => {
      for (const page of [dm, player]) await expect.poll(async () => (await drawn(page)).icons).toEqual([icons])
    }
    await customs.getByRole('button', { name: 'Delete Hexed' }).click()
    const confirm = dm.getByRole('alertdialog')
    await expect(confirm).toHaveText(/Delete the Custom Condition "Hexed" from the Library\? Chips already on Combatants stay\./)
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(customs.getByRole('button', { name: 'Delete Hexed' })).toBeVisible()
    await customs.getByRole('button', { name: 'Delete Hexed' }).click()
    await confirm.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(customs.getByRole('button', { name: 'Delete Hexed' })).toHaveCount(0)
    await drawsOnBoth('restrained:built-in:2', 'Hexed:upload', 'prone:built-in')
    await library.getByRole('button', { name: 'Close Library' }).click()
    await panel.getByRole('button', { name: 'Remove Hexed from Goblin 1' }).click()
    box = await openConditionsBox(dm, 'Goblin 1')
    await box.getByRole('combobox', { name: 'Find a Condition for Goblin 1' }).fill('Hexed')
    await box.getByRole('option', { name: '"Hexed" as a new Custom Condition' }).click()
    await box.getByRole('button', { name: 'Put on Goblin 1' }).click()
    await drawsOnBoth('restrained:built-in:2', 'prone:built-in', 'Hexed:letters')

    // Another, empty Library: the old one's icons are gone from the open Project, and nothing is merged into it.
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    await fiveE.getByRole('button', { name: 'Icon for Prone' }).click()
    await drawsOnBoth('restrained:built-in:2', 'prone:upload', 'Hexed:letters')
    const project = join(folder, 'fight.dndsplit')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
    }, project)
    await dm.evaluate(() => window.dndSplitter.saveProjectAs())
    const copy = join(folder, 'copy.dndsplit') // the open Project autosaves over the first
    copyFileSync(project, copy)
    await pickFile(app, mkdtempSync(join(tmpdir(), 'dnd-splitter-library-')))
    const customConditions = await dm.evaluate(async () => {
      const r = await window.dndSplitter.chooseLibraryFolder()
      return r.ok ? r.library.customConditions : r.error
    })
    expect(customConditions).toEqual([])
    await drawsOnBoth('restrained:built-in:2', 'prone:built-in', 'Hexed:letters')

    // The Project's own replaced icon, which this Library lacks, can go back to the built-in one too.
    await pickFile(app, copy)
    await dm.evaluate(() => window.dndSplitter.openProject())
    await expect.poll(async () => (await drawn(dm)).icons).toEqual([['restrained:built-in:2', 'prone:upload', 'Hexed:letters']])
    if (!(await fiveE.isVisible())) {
      await dm.getByRole('button', { name: 'Library', exact: true }).click()
      await library.getByRole('tab', { name: 'Conditions' }).click()
    }
    await expect(fiveE.getByRole('row').filter({ hasText: 'Prone' }).locator('img.condition-icon-preview')).toBeVisible()
    await backToBuiltIn.click()
    await expect.poll(async () => (await drawn(dm)).icons).toEqual([['restrained:built-in:2', 'prone:built-in', 'Hexed:letters']])
    await expect(backToBuiltIn).toBeDisabled()
  }))

test('the DM sets "Condition Icon size" and a Medium Token\'s icons grow on the Table View window, live', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const guard = { id: 'guard', name: 'Guard', size: 'medium', ac: 16, hp: 11, speed: '30 ft.', abilities: { str: 13, dex: 12, con: 12, int: 10, wis: 11, cha: 10 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: guard, at: { x: 315, y: 315 } })
    }, png)
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(1)
    await startCombat(dm)
    await tracker.getByRole('listitem', { name: 'Guard 1', exact: true }).locator('.row-name').click()
    for (const name of ['Prone', 'Poisoned', 'Blinded']) await putCondition(dm, 'Guard 1', name)
    await expect.poll(async () => (await drawn(player)).icons[0]).toHaveLength(3)

    // At the default 0.40 of a 70 px Square, not the Token's own 0.42 × 35.
    const diameter = async () => (await drawn(player)).iconDiameters[0]
    await expect.poll(diameter).toBeCloseTo(28)
    await expect.poll(async () => (await drawn(dm)).iconDiameters[0]).toBeCloseTo(28)

    const settings = await tableViewSettings(dm)
    const slider = settings.getByRole('slider', { name: 'Condition Icon size' })
    await expect(slider).toHaveValue('0.4')
    await slider.focus()
    await slider.press('End')
    await expect.poll(diameter).toBeCloseTo(42)
    await expect(settings).toContainText('0.60 Square')
    await slider.press('ArrowLeft')
    await expect.poll(diameter).toBeCloseTo(38.5)
    await expect(settings).toContainText('0.55 Square')
  }))

/** The colours of the Condition Icon `name` at places on it, in shares of its size from its centre. */
async function iconPixels(page: Page, decoder: Page, name: string, places: [number, number][]): Promise<string[]> {
  const points = await page.evaluate(
    ({ name, places }) => {
      const layer = window.__tokenLayer!
      const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
      const d = layer.inspect().iconDiameters[0]!
      const icon = layer.view.children[0].getChildByLabel('conditionIcons', true)!.children.find((c) => c.label.startsWith(`conditionIcon:${name}:`))!
      return places.map(([x, y]) => {
        const at = icon.toGlobal({ x: x * d, y: y * d })
        return { x: left + at.x, y: top + at.y }
      })
    },
    { name, places },
  )
  return (await pixelsAt(page, decoder, points)).map((rgb) => `#${rgb.map((v) => v.toString(16).padStart(2, '0')).join('')}`)
}

/** A Huge Ogre in Combat on a pale Map, on both screens; returns the Table View window. */
async function ogreInCombat(app: ElectronApplication, dm: Page): Promise<Page> {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  await dm.evaluate(
    async (png) => {
      const api = window.dndSplitter
      const ogre = { id: 'ogre', name: 'Ogre', size: 'huge', ac: 11, hp: 59, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 490, y: 490 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: ogre, at: { x: 245, y: 245 } })
      await api.dispatch({ type: 'fitTableViewRectToMap' })
    },
    [...solidPng(490, 490, [200, 180, 140])],
  )
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await startCombat(dm)
  return player
}

test('Condition Icons are rounded squares on both screens, with a white border, a dark edge and a turns-left number no other icon covers (#427)', () =>
  withApp(async (app, dm) => {
    const map = '#c8b48c'
    const player = await ogreInCombat(app, dm)
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      const combatantId = await new Promise<string>((done) => {
        const stop = api.onDmModel((m) => (stop(), done(m.combat!.combatants[0].id)))
        api.ready()
      })
      await api.dispatch({ type: 'addCondition', combatantId, condition: 'restrained', ends: { combatantId, at: 'end', rounds: 7 } })
      await api.dispatch({ type: 'addCondition', combatantId, condition: 'prone' })
      await api.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' }, ends: { combatantId, at: 'end', rounds: 3 } })
      await api.library({ type: 'addCustomCondition', entry: { name: 'Marked' } })
      await api.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Marked' } })
    })
    const upload = join(mkdtempSync(join(tmpdir(), 'dnd-splitter-icon-')), 'marked.png')
    writeFileSync(upload, solidPng(200, 200, [160, 40, 200]))
    await pickFile(app, upload)
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    const library = dm.getByRole('complementary', { name: 'Library' })
    await library.getByRole('tab', { name: 'Conditions' }).click()
    await library.getByRole('button', { name: 'Icon for Marked' }).click()
    await library.getByRole('button', { name: 'Close Library' }).click()
    await mapFollowed(dm)

    // Just inside each corner, where a disc would show the Map; the left corners, which no badge covers.
    const corners: [number, number][] = [[-0.36, -0.36], [-0.36, 0.36]]
    for (const page of [dm, player]) {
      await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:7', 'prone:built-in', 'Hexed:letters:3', 'Marked:upload']])
      if (shots) await page.screenshot({ path: `${shots}/square-condition-icons-${page === dm ? 'dm' : 'table'}.png` })
      expect(await iconPixels(page, dm, 'restrained', corners)).toEqual(['#1e1e2e', '#1e1e2e'])
      expect(await iconPixels(page, dm, 'Hexed', corners)).toEqual(['#574a78', '#574a78'])
      // White, then dark, then the Map; the corner itself is rounded off.
      expect(await iconPixels(page, dm, 'restrained', [[0, -0.46], [0, -0.52], [0, -0.6], [-0.53, -0.53]])).toEqual(['#ffffff', '#11111b', map, map])
      // An uploaded picture fills the square and keeps the border. WebP shifts its colour a little. The point of the turn ring behind it does not show (#426).
      const isPicture = (colour: string) => [160, 40, 200].every((v, i) => Math.abs(parseInt(colour.slice(1 + 2 * i, 3 + 2 * i), 16) - v) <= 6)
      await expect.poll(async () => (await iconPixels(page, dm, 'Marked', [[0, 0], ...corners])).map(isPicture)).toEqual([true, true, true])
      expect(await iconPixels(page, dm, 'Marked', [[0, -0.46], [0, -0.52]])).toEqual(['#ffffff', '#11111b'])
      // All round the number, its badge is whole: the next icon does not cover it.
      const round = Array.from({ length: 16 }, (_, i): [number, number] => [0.36 + 0.23 * Math.cos((i * Math.PI) / 8), 0.36 + 0.23 * Math.sin((i * Math.PI) / 8)])
      for (const name of ['restrained', 'Hexed']) expect(new Set(await iconPixels(page, dm, name, round)), `the badge of ${name}`).toEqual(new Set(['#f4f1ea']))
    }
  }))

test('a turns-left number of two digits is as tall as one, on a wider, pill-shaped badge, on both screens (#364)', () =>
  withApp(async (app, dm) => {
    const player = await ogreInCombat(app, dm)
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      const combatantId = await new Promise<string>((done) => {
        const stop = api.onDmModel((m) => (stop(), done(m.combat!.combatants[0].id)))
        api.ready()
      })
      // At the top, then right and left of it in turn.
      for (const [condition, rounds] of [['restrained', 17], ['prone', 7], ['blinded', 12], ['poisoned', 48], ['charmed', 7]] as const)
        await api.dispatch({ type: 'addCondition', combatantId, condition, ends: { combatantId, at: 'end', rounds } })
    })
    await mapFollowed(dm)
    /** Where a Condition Icon's badge is on a page, `middle` icon sizes right of the icon's own, and how many page pixels the icon is across. */
    const badgeOf = async (page: Page, name: string, middle: number) => {
      const icon = await page.evaluate((name) => {
        const layer = window.__tokenLayer!
        const at = layer.view.children[0].getChildByLabel('conditionIcons', true)!.children.find((c) => c.label.startsWith(`conditionIcon:${name}:`))!
        const { x, y } = layer.view.toLocal({ x: 0, y: 0 }, at)
        return { x, y, d: layer.inspect().iconDiameters[0]! }
      }, name)
      const y = icon.y + 0.36 * icon.d
      const [at, side] = await onScreen(page, [{ x: icon.x + middle * icon.d, y }, { x: icon.x + (middle + 1) * icon.d, y }])
      return { at, d: side.x - at.x }
    }
    /** How many page pixels tall the figures are in a badge with this middle and this much of it straight, between its round ends. */
    const figures = async (page: Page, name: string, middle: number, straight: number) => {
      const { at, d } = await badgeOf(page, name, middle)
      const picture = await pictureRound(page, dm, at, d * 0.5)
      const inside = (x: number, y: number) => Math.hypot(Math.max(0, Math.abs(x + 0.5 - at.x) - (straight / 2) * d), y + 0.5 - at.y) < 0.21 * d
      const ink = picture.where((rgb, x, y) => inside(x, y) && Math.max(...rgb) < 110).map((p) => p.y)
      return Math.max(...ink) - Math.min(...ink) + 1
    }
    for (const page of [dm, player]) {
      const screen = page === dm ? 'dm' : 'table'
      await expect.poll(async () => (await drawn(page)).icons[0]).toEqual(['restrained:built-in:17', 'prone:built-in:7', 'blinded:built-in:12', 'poisoned:built-in:48', 'charmed:built-in:7'])
      if (shots) {
        const { at, d } = await badgeOf(page, 'restrained', 0)
        await page.evaluate(() => window.__mapDrawn?.())
        await page.screenshot({ path: `${shots}/review-two-digits-${screen}.png`, clip: { x: at.x - 3.5 * d, y: at.y - 1.5 * d, width: 7 * d, height: 4 * d } })
      }
      const one = await figures(page, 'prone', 0.36, 0)
      expect(one).toBeGreaterThan(12)
      expect(Math.abs((await figures(page, 'restrained', 0.2925, 0.135)) - one), `17 against 7 on the ${screen}`).toBeLessThanOrEqual(1)
      // The badge reaches further left over its own icon, and no further right, where the next icon is.
      const badge = '#f4f1ea'
      expect(await iconPixels(page, dm, 'restrained', [[0.01, 0.36], [0.6, 0.36]]), screen).toEqual([badge, badge])
      expect(await iconPixels(page, dm, 'restrained', [[0.68, 0.36]]), screen).not.toEqual([badge])
      expect(await iconPixels(page, dm, 'prone', [[0.01, 0.36]]), screen).not.toEqual([badge])
    }
  }))
