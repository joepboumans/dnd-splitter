import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { DARK, MAP_ROLES, type Theme } from '../src/shared/theme'
import { openEffectMarkers, openFile, pickEffectMarkerTool, selectedDetails, openTableViewSettings, unfoldDetails } from './dmPanels'
import { followSends, mapFollowed, openNarrowCombatTracker, pickTheme, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { pickFile } from './notionExport'
import { coloursIn, hex, onScreen, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

// The spec's table (#364): what each is drawn in, in Default and in every other ready-made Theme.
const DEFAULT = { token: '#f38ba8', marker: '#fab387', turn: '#f9e2af', condition: '#1e1e2e', customCondition: '#574a78' }
const TODAY = { token: '#b33a3a', marker: '#ff7a1a', turn: '#ffc83d', condition: '#1c1f26', customCondition: '#4a3a6a' }

/** A place on each Condition Icon's ground, between its symbol or letters and its border. */
const iconGrounds = (page: Page) =>
  page.evaluate(() => {
    const { left, top } = document.querySelector('canvas')!.getBoundingClientRect()
    return window.__tokenLayer!.view.children.flatMap((token) =>
      (token.getChildByLabel('conditionIcons', true)?.children ?? []).map((icon) => {
        const { x, y } = icon.toGlobal({ x: -0.39 * icon.children[0].getLocalBounds().width, y: 0 })
        return { x: left + x, y: top + y }
      }),
    )
  })

test('the Theme colours the Map on both screens at once, without Send, an Unsent Change or an Undo step (#422)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await openNarrowCombatTracker(dm)
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const ogre = { id: 'ogre', name: 'Ogre', size: 'huge', ac: 11, hp: 59, speed: '40 ft.', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      const token = await api.dispatch({ type: 'addToken', statBlock: ogre, at: { x: 315, y: 315 } })
      await api.dispatch({ type: 'addToken', statBlock: { ...ogre, id: 'picked', size: 'medium', colour: '#5b8c3a' }, at: { x: 105, y: 595 } })
      await api.dispatch({ type: 'fitTableViewRectToMap' })
      await api.dispatch({ type: 'setGridOverlay', screen: 'player', visible: true })
      if (token.ok) await api.dispatch({ type: 'startCombat', tokenIds: [token.result.createdId!] })
    }, [...solidPng(700, 700, [60, 90, 60])])
    await showTableViewWindow(dm)
    let player = await windowFor(app, 'player.html')
    const sentArrived = await followSends(app, player)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(2)
    await sentArrived()
    await dm.evaluate(async () => {
      const api = window.dndSplitter
      const { combatantId, mapId } = await new Promise<{ combatantId: string; mapId: string }>((done) => {
        const stop = api.onDmModel((m) => (stop(), done({ combatantId: m.combat!.combatants[0].id, mapId: m.map!.id })))
        api.ready()
      })
      await api.dispatch({ type: 'setRuler', mapId, ruler: { a: { x: 350, y: 665 }, b: { x: 665, y: 665 } } })
      await api.dispatch({ type: 'addCondition', combatantId, condition: 'restrained' })
      await api.dispatch({ type: 'addCondition', combatantId, custom: { name: 'Hexed' } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 560, y: 560 }, sizeFt: 5 } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 560, y: 210 }, sizeFt: 5, colour: '#e8452c', damageType: 'fire' } })
    })
    await mapFollowed(dm)

    /** What a screen draws each thing in: a pixel of its own, or for a ring what a line down from the Token's centre crosses. */
    const drawnIn = async (page: Page) => {
      const [centre, below] = await onScreen(page, [{ x: 315, y: 315 }, { x: 315, y: 490 }])
      const line = Array.from({ length: Math.floor(below.y - centre.y) }, (_, i) => ({ x: centre.x, y: centre.y + i }))
      const own = await onScreen(page, [{ x: 315, y: 411 }, { x: 560, y: 560 }, { x: 105, y: 627 }, { x: 560, y: 210 }, { x: 420, y: 595 }, { x: 385, y: 665 }, { x: 455, y: 595 }])
      const pixels = (await pixelsAt(page, dm, [...own, ...(await iconGrounds(page)), ...line])).map(hex)
      const [token, marker, pickedToken, fire, gridLine, ruler, map, condition, customCondition, ...crossed] = pixels
      const turn = [DEFAULT.turn, TODAY.turn].filter((colour) => crossed.includes(colour)).join()
      return { themed: { token, marker, turn, condition, customCondition }, fixed: { pickedToken, fire, gridLine, ruler, map, health: crossed.includes('#3ccf5a') } }
    }
    const bothDraw = async (colours: typeof DEFAULT) => {
      for (const page of [dm, player]) await expect.poll(async () => (await drawnIn(page)).themed).toEqual(colours)
    }
    const shoot = async (name: string) => {
      if (!shots) return
      await dm.screenshot({ path: `${shots}/theme-map-${name}-dm.png` })
      await player.screenshot({ path: `${shots}/theme-map-${name}-table.png` })
    }

    await bothDraw(DEFAULT)
    await shoot('default')
    const fixed = [(await drawnIn(dm)).fixed, (await drawnIn(player)).fixed]
    for (const screen of fixed) expect(screen).toMatchObject({ pickedToken: '#5b8c3a', fire: '#e8452c', ruler: '#ffffff', map: '#3c5a3c' })
    for (const screen of fixed) expect(screen.gridLine).not.toBe('#3c5a3c')
    expect(fixed.map((f) => f.health)).toEqual([true, false])

    // Another Theme reaches both screens by itself; picked and meaning colours, the Grid and the Ruler stay.
    await expect(unsent(dm)).toHaveText('Players see everything')
    await pickTheme(dm, 'Dark')
    await bothDraw(TODAY)
    await shoot('dark')
    expect([(await drawnIn(dm)).fixed, (await drawnIn(player)).fixed]).toEqual(fixed)
    // The Combat Tracker and the Effect Markers list show the same colours beside the Map.
    await expect(dm.locator('.chip-face').first()).toHaveCSS('background-color', 'rgb(179, 58, 58)')
    const swatches = (await openEffectMarkers(dm)).locator('.swatch')
    await expect(swatches.first()).toHaveCSS('background-color', 'rgb(255, 122, 26)')
    await expect(swatches.last()).toHaveCSS('background-color', 'rgb(232, 69, 44)')
    await expect(unsent(dm)).toHaveText('Players see everything')

    // Undo takes back the Effect Marker placed before it, not the Theme.
    await dm.keyboard.press('Control+z')
    await expect.poll(() => player.evaluate(() => window.__playerModel?.effectMarkers.length)).toBe(1)
    await bothDraw(TODAY)

    // A Table View window opened later has the Theme at once.
    await (await openTableViewSettings(dm)).getByRole('button', { name: 'Hide Table View' }).click()
    await dm.keyboard.press('Escape')
    await pickTheme(dm, 'Default')
    await showTableViewWindow(dm)
    player = await windowFor(app, 'player.html')
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(2)
    await bothDraw(DEFAULT)

    // So does the colour field of a Token nobody coloured.
    await dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('listitem', { name: 'Ogre 1', exact: true }).locator('.row-name').click()
    await unfoldDetails(dm)
    const field = selectedDetails(dm).getByLabel('Colour', { exact: true })
    await expect(field).toHaveValue(DEFAULT.token)
    await pickTheme(dm, 'Dark')
    await expect(field).toHaveValue(TODAY.token)
  }))

test('lines, the selection, the placer, a Ping and the Table View rectangle take the Theme’s colours (#422)', { tag: '@local' }, () =>
  withApp(
    async (app, dm) => {
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      await openNarrowCombatTracker(dm)
      await dm.evaluate(async (bytes) => {
        const api = window.dndSplitter
        const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', colour: '#5b8c3a', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
        await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
        await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
        await api.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
        for (const [name, x] of [['Hall', 70], ['Vault', 420]] as const) {
          const area = await api.dispatch({ type: 'addArea', name, shapes: [{ kind: 'rectangle', from: { x, y: 70 }, to: { x: x + 210, y: 210 } }] })
          if (area.ok && name === 'Hall') await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
        }
        const token = await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 385, y: 315 } })
        if (token.ok) await api.dispatch({ type: 'moveTokenAlongPath', tokenId: token.result.createdId!, waypoints: [{ x: 385, y: 525 }] })
      }, [...solidPng(700, 700, [60, 90, 60])])
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      const sentArrived = await followSends(app, player)
      await mapFollowed(dm)

      /** The colours drawn between two Map points. */
      const between = async (page: Page, from: { x: number; y: number }, to: { x: number; y: number }) => {
        const [a, b] = await onScreen(page, [from, to])
        return (await coloursIn(page, dm, { x: a.x, y: a.y, width: b.x - a.x, height: b.y - a.y })).map(hex)
      }
      const tableViewTop = () =>
        dm.evaluate(
          () =>
            new Promise<number>((done) => {
              const stop = window.dndSplitter.onDmModel((m) => (stop(), done(m.tableViewRect.mapRect.y)))
              window.dndSplitter.ready()
            }),
        )
      /** Where each is drawn with nothing else: a strip of Map across its line. */
      const across = async () => {
        const top = await tableViewTop()
        return {
          revealed: [{ x: 60, y: 120 }, { x: 80, y: 160 }],
          vault: [{ x: 410, y: 120 }, { x: 430, y: 160 }],
          path: [{ x: 375, y: 370 }, { x: 395, y: 470 }],
          tableView: [{ x: 300, y: top - 10 }, { x: 350, y: top + 10 }],
        }
      }
      const expectDrawn = async (colours: Partial<Record<keyof Awaited<ReturnType<typeof across>>, string>>) => {
        for (const [name, [from, to]] of Object.entries(await across())) {
          const colour = colours[name as keyof typeof colours]
          if (colour) await expect.poll(async () => (await between(dm, from, to)).includes(colour), { message: `${name} in ${colour}` }).toBe(true)
        }
      }
      const shoot = async (name: string) => {
        if (!shots) return
        await dm.screenshot({ path: `${shots}/theme-${name}-dm.png` })
        await player.screenshot({ path: `${shots}/theme-${name}-table.png` })
      }

      await shoot('lines-default')
      await expectDrawn({ revealed: '#a6e3a1', vault: '#f38ba8', path: '#89b4fa', tableView: '#94e2d5' })
      await pickTheme(dm, 'Dark')
      await expectDrawn({ revealed: '#55d68a', vault: '#e0605a', path: '#7fd4ff', tableView: '#5ee0ff' })

      // Selected, and with the Table View rectangle zoomed to the whole Map.
      const [vault] = await onScreen(dm, [{ x: 525, y: 140 }])
      await dm.mouse.click(vault.x, vault.y)
      await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'fitTableViewRectToMap' }))
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(700)
      await sentArrived()
      await expectDrawn({ vault: '#ffd34d', tableView: '#ffb347' })
      await shoot('lines-dark')
      await pickTheme(dm, 'Default')
      await expectDrawn({ vault: '#cba6f7', tableView: '#fab387' })

      for (const [theme, placer, redder] of [['Default', '#89b4fa', false], ['Dark', '#4070ff', true]] as const) {
        await pickTheme(dm, theme)
        // A placer's Origin dot and exact edge are solid, on both screens.
        await pickEffectMarkerTool(dm, 'Cone')
        const [from, to] = await onScreen(dm, [{ x: 140, y: 420 }, { x: 280, y: 420 }])
        await dm.mouse.move(from.x, from.y)
        await dm.mouse.down()
        await dm.mouse.move(to.x, to.y, { steps: 3 })
        for (const page of [dm, player]) await expect.poll(async () => (await between(page, { x: 130, y: 410 }, { x: 150, y: 430 })).includes(placer), { message: `placer in ${theme}` }).toBe(true)
        await shoot(`placer-${theme}`)
        await dm.keyboard.press('Escape')
        await dm.mouse.up()

        // A Ping fades from the start, so its colour shows in its share of blue: #ff9d1a has little, #fab387 half.
        for (const page of [dm, player]) {
          await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'ping', target: { point: { x: 175, y: 140 } } }))
          const reddest = async () => {
            const seen = (await between(page, { x: 110, y: 136 }, { x: 240, y: 144 })).map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)))
            return seen.sort((a, b) => b[0] - a[0])[0]
          }
          let ping: number[] = []
          await expect.poll(async () => (ping = await reddest())[0], { intervals: [0, 20, 50], timeout: 2000 }).toBeGreaterThan(150)
          expect(ping[2] < 60, `a Ping in ${theme}: ${ping}`).toBe(redder)
        }
        // Let it run out, so the next Theme's is the only one.
        await expect.poll(() => dm.evaluate(() => window.__dmPingsDrawn?.length ?? 0)).toBe(0)
      }
    },
    undefined,
    { scale: 2 },
  ))

test('while the DM drags a Map colour only the DM View follows; the table gets the colour the drag ends on (#423)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await openNarrowCombatTracker(dm)
    // An own Theme that does not dim the Map behind a dialog, so its colours can be read while the editor is open.
    await dm.evaluate((colours) => window.dndSplitter.setAppearance({ themeName: 'Mine', custom: [{ name: 'Mine', mode: 'dark', colours }] }), { ...DARK.colours, backdrop: 'rgba(0, 0, 0, 0)' })
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'medium', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1400, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 315 } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 140, y: 560 }, sizeFt: 5 } })
      await api.dispatch({ type: 'fitTableViewRectToMap' })
    }, [...solidPng(1400, 700, [60, 90, 60])])
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    const sentArrived = await followSends(app, player)
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(1)
    await sentArrived()
    await mapFollowed(dm)

    const places = { 'Default Token': { x: 105, y: 347 }, 'Default Effect Marker': { x: 140, y: 560 } }
    const drawn = async (page: Page, name: keyof typeof places) => hex((await pixelsAt(page, dm, await onScreen(page, [places[name]])))[0])
    // Every Theme the Table View window is told, so not even a flash between two screenshots goes unseen.
    await player.evaluate(() => {
      const told: Theme[] = []
      Object.assign(window, { told })
      window.dndSplitter.onTheme((theme) => told.push(theme))
    })
    const told = () => player.evaluate(() => (window as unknown as { told: Theme[] }).told)

    await (await openFile(dm)).getByRole('button', { name: 'Appearance…' }).click()
    const dialog = dm.getByRole('dialog', { name: 'Appearance' })
    await dialog.getByText('On the Map', { exact: true }).click()

    let changes = 0
    for (const [name, role, before] of [['Default Token', 'map-token', TODAY.token], ['Default Effect Marker', 'map-marker', TODAY.marker]] as const) {
      const field = dialog.getByLabel(name, { exact: true })
      await expect(field).toHaveValue(before)
      for (const page of [dm, player]) await expect.poll(() => drawn(page, name)).toBe(before)
      for (const colour of ['#2040c0', '#20c0c0', '#20c040']) {
        // As the browser's colour picker does while its thumb is dragged.
        await field.evaluate((input, colour) => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, colour)
          input.dispatchEvent(new Event('input', { bubbles: true }))
        }, colour)
        await expect.poll(() => drawn(dm, name), { message: `${name} dragged to ${colour} on the DM View` }).toBe(colour)
        expect(await drawn(player, name), `${name} on the table while it is dragged`).toBe(before)
      }
      if (shots) {
        await dm.screenshot({ path: `${shots}/theme-drag-${role}-dm.png` })
        await player.screenshot({ path: `${shots}/theme-drag-${role}-table.png` })
      }
      expect(await told()).toHaveLength(changes)
      await field.evaluate((input) => input.dispatchEvent(new Event('change', { bubbles: true })))
      await expect.poll(() => drawn(player, name)).toBe('#20c040')
      expect(await drawn(dm, name)).toBe('#20c040')
      expect((await told()).map((t) => t.colours[role])).toEqual([...Array(changes).fill(before), '#20c040'])
      changes++
    }

    // Each of the 13 has its own field, and its colour is what the table is told.
    const fields = {
      'map-table-view': 'Table View rectangle', 'map-table-view-zoomed': 'Table View rectangle, zoomed', 'map-selection': 'Selection and shapes being drawn',
      'map-area-revealed': 'Revealed Area outline', 'map-area-hidden': 'Hidden Area outline', 'map-path': 'Path', 'map-turn': 'Turn ring', 'map-ping': 'Ping',
      'map-placer': 'Placer', 'map-token': 'Default Token', 'map-marker': 'Default Effect Marker', 'map-condition': 'Condition Icon background',
      'map-custom-condition': 'Custom Condition background',
    }
    expect(Object.keys(fields)).toEqual([...MAP_ROLES])
    for (const [i, [role, name]] of Object.entries(fields).entries()) {
      const colour = `#1020${(16 + i).toString(16)}`
      await dialog.getByLabel(name, { exact: true }).fill(colour)
      await expect.poll(async () => (await told()).at(-1)!.colours[role as keyof Theme['colours']], { message: name }).toBe(colour)
    }
  }))

test('a see-through Map colour of an imported Theme is as solid beside the Map as on it (#364)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const file = join(mkdtempSync(join(tmpdir(), 'dnd-splitter-theme-')), 'faint.theme.json')
    writeFileSync(
      file,
      JSON.stringify({ format: 'dnd-splitter-theme', version: 1, name: 'Faint', mode: 'dark', colours: { 'map-token': 'rgba(32, 80, 224, 0.2)', 'map-marker': '#20a04033', backdrop: 'rgba(0, 0, 0, 0.5)' } }),
    )
    await pickFile(app, file)
    await dm.evaluate(async () => {
      const r = await window.dndSplitter.importTheme()
      if (!r.ok || !r.theme) throw new Error('No Theme')
      await window.dndSplitter.setAppearance({ themeName: r.theme.name, custom: [r.theme] })
    })
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'large', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      for (const x of [520, 540]) await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 350 }, offGrid: true })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 520, y: 350 }, sizeFt: 20 } })
    }, [...solidPng(700, 700, [60, 90, 60])])
    const tracker = await openNarrowCombatTracker(dm)
    await mapFollowed(dm)
    const [token, marker] = ['rgb(32, 80, 224)', 'rgb(32, 160, 64)']

    // The Combat Tracker, the Effect Markers list and the Stack picker.
    await expect(tracker.locator('.chip-face').first()).toHaveCSS('background-color', token)
    await expect((await openEffectMarkers(dm)).locator('.swatch')).toHaveCSS('background-color', marker)
    const [at] = await onScreen(dm, [{ x: 530, y: 350 }])
    await dm.mouse.click(at.x, at.y)
    const picker = dm.getByRole('listbox', { name: 'Stack picker' })
    await expect(picker.locator('span.stack-icon').first()).toHaveCSS('background-color', token)
    await expect(picker.locator('svg.stack-icon')).toHaveCSS('fill', marker)
    if (shots) await dm.screenshot({ path: `${shots}/review-solid-theme-colours.png` })
    await dm.keyboard.press('Escape')
    await tracker.getByRole('button', { name: 'Start combat' }).click()
    await expect(dm.getByRole('dialog', { name: 'Start combat' }).locator('.chip-face').first()).toHaveCSS('background-color', token)
    // Colours that are not for the Map may still be see-through.
    expect(await dm.evaluate(() => document.documentElement.style.getPropertyValue('--backdrop'))).toBe('rgba(0, 0, 0, 0.5)')
  }))
