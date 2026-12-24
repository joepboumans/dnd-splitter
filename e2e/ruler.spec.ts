import { readFileSync } from 'node:fs'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { effectMarkersButton, mapFit, openNarrowCombatTracker, pickEffectMarkerTool, settledMapFit, showTableViewWindow, startCombat, windowFor, withApp } from './electronApp'
import { pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

type Rgb = [number, number, number]
interface Setup {
  colour?: Rgb
  /** An Area over the whole Map, revealed; without it the Table View window is all Fog. */
  revealed?: boolean
}

/** A Sent 700 x 700 Map with 70 px Squares, and helpers in Map points for both screens. */
async function arena(app: ElectronApplication, dm: Page, { colour = [40, 60, 40], revealed = true }: Setup = {}) {
  const png = [...solidPng(700, 700, colour)]
  await dm.evaluate(
    async ({ bytes, revealed }) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: false })
      if (!revealed) return
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
    },
    { bytes: png, revealed },
  )
  return screens(app, dm, 700, 700)
}

async function screens(app: ElectronApplication, dm: Page, width: number, height: number) {
  await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'fitTableViewRectToMap' }))
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  await dm.getByRole('button', { name: /^Send/ }).click()
  await expect.poll(() => player.evaluate(() => window.__playerModel?.map?.width)).toBe(width)
  let { onPage } = await mapFit(dm, width, height)
  /** Where a Map point is on the Table View window, which shows the whole Map unturned. */
  const onPlayer = async (x: number, y: number) => {
    const { mapRect, scale, zoom, display, size } = await player.evaluate(() => {
      const { tableViewRect, display } = window.__playerModel!
      return { mapRect: tableViewRect.mapRect, zoom: tableViewRect.zoom, scale: display.scale, display, size: { width: innerWidth, height: innerHeight } }
    })
    const k = scale * zoom * Math.min(size.width / display.widthPx, size.height / display.heightPx)
    return { x: size.width / 2 + (x - mapRect.x - mapRect.width / 2) * k, y: size.height / 2 + (y - mapRect.y - mapRect.height / 2) * k }
  }
  const moveTo = async (x: number, y: number) => dm.mouse.move(onPage(x, y).x, onPage(x, y).y, { steps: 3 })
  return {
    player,
    onPage: (x: number, y: number) => onPage(x, y),
    /** Measures the Map again, after the detail window opened or closed beside it. */
    fitAgain: async () => {
      ({ onPage } = await settledMapFit(dm, width, height))
    },
    onPlayer,
    moveTo,
    tool: (name: string) => dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name, exact: true }),
    remove: dm.getByRole('button', { name: 'Remove the Ruler' }),
    playersSee: () => player.evaluate(() => window.__playerModel?.ruler ?? null),
    /** The colours at Map points on the DM Screen, then on the Table View window. */
    both: async (points: [number, number][]) => [await pixelsAt(dm, dm, points.map(([x, y]) => onPage(x, y))), await pixelsAt(player, dm, await Promise.all(points.map(([x, y]) => onPlayer(x, y))))],
    drag: async (from: [number, number], to: [number, number]) => {
      await moveTo(...from)
      await dm.mouse.down()
      await moveTo(...to)
      await dm.mouse.up()
    },
    shot: async (name: string) => {
      if (!shots) return
      await dm.locator('.map-host').screenshot({ path: `${shots}/${name}-dm.png` })
      await player.screenshot({ path: `${shots}/${name}-player.png` })
    },
  }
}

const isWhite = (c: number[]) => Math.min(...c) > 225
const brightness = (c: number[]) => c[0] + c[1] + c[2]
const ruler = (ax: number, ay: number, bx: number, by: number, feet: number) => ({ a: { x: ax, y: ay }, b: { x: bx, y: by }, feet })

test('Ruler: players watch it grow over Fog as the DM drags; let go, it is selected in Select, with its ✕ on the DM Screen only', () =>
  withApp(async (app, dm) => {
    const { player, moveTo, both, tool, playersSee, remove, onPage, shot } = await arena(app, dm, { revealed: false })
    await dm.keyboard.press('r')
    await expect(tool('Ruler')).toHaveAttribute('aria-pressed', 'true')
    await expect(tool('Ruler')).toHaveAttribute('title', /^Ruler \(R\)/)
    expect((await tool('Ruler').locator('svg').boundingBox())!.width).toBeGreaterThan(10)

    // A click measures nothing.
    await dm.mouse.click(onPage(100, 450).x, onPage(100, 450).y)
    expect(await playersSee()).toBeNull()

    await moveTo(90, 440)
    await dm.mouse.down()
    await moveTo(230, 460)
    await expect.poll(playersSee).toEqual(ruler(105, 455, 245, 455, 10))
    await moveTo(520, 470)
    await expect.poll(playersSee).toEqual(ruler(105, 455, 525, 455, 30))
    // Between the bars at 0, 15 and 30 ft, and beside the line there.
    const between: [number, number][] = [[210, 455], [420, 455]]
    for (const screen of await both(between)) for (const c of screen) expect(isWhite(c)).toBe(true)
    await shot('fog-mid-drag')
    await expect(remove).toBeHidden()
    // A screenshot sends the page a move from the hidden screen's own cursor, so put the mouse back.
    await moveTo(520, 470)
    await dm.mouse.up()

    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(remove).toBeVisible()
    await expect(player.getByRole('button')).toHaveCount(0)
    await expect.poll(playersSee).toEqual(ruler(105, 455, 525, 455, 30))
    // Bars across the line at both ends and at 15 ft, and nowhere else.
    for (const screen of await both([[105, 443], [315, 443], [525, 443], [210, 443], [420, 443]])) expect(screen.map(isWhite)).toEqual([true, true, true, false, false])
    // On the DM Screen a handle lies over each end.
    const [handles, noHandles] = await both([[105, 455], [525, 455]])
    for (const c of handles) expect(c).toEqual([0xff, 0xd3, 0x4d])
    for (const c of noHandles) expect(isWhite(c)).toBe(true)
    await shot('fog-selected')

    // The ✕ is a small round button beside the distance, clear of the line.
    const box = (await remove.boundingBox())!
    expect(box.width).toBe(24)
    expect(box.height).toBe(24)
    const theme = (name: string) =>
      dm.evaluate((name) => {
        const probe = document.body.appendChild(document.createElement('i'))
        probe.style.color = `var(${name})`
        const { color } = getComputedStyle(probe)
        probe.remove()
        return color
      }, name)
    await expect(remove).toHaveCSS('background-color', await theme('--panel-2'))
    await expect(remove).toHaveCSS('color', await theme('--text'))
    expect(box.x).toBeGreaterThan(onPage(325, 455).x)
    expect(box.x).toBeLessThan(onPage(420, 455).x)
    expect(box.y + box.height).toBeLessThan(onPage(420, 443).y)

    // The wheel over it zooms the Map about the pointer, as anywhere on the Map.
    const pointer = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    const end = onPage(525, 455)
    const zoom = Math.exp(-240 * 0.0015)
    const zoomed = { x: pointer.x + (end.x - pointer.x) * zoom, y: pointer.y + (end.y - pointer.y) * zoom }
    await dm.mouse.move(pointer.x, pointer.y)
    await dm.mouse.wheel(0, 240)
    await expect.poll(() => pixelsAt(dm, dm, [zoomed])).toEqual([[0xff, 0xd3, 0x4d]])
    await remove.click()
    await expect.poll(playersSee).toBeNull()
    await expect(remove).toBeHidden()
    for (const screen of await both(between)) for (const c of screen) expect(isWhite(c)).toBe(false)
  }))

test('Ruler: each end snaps to a corner, an edge midpoint or a centre, whichever is nearest, on both screens', () =>
  withApp(async (app, dm) => {
    const { drag, both, playersSee, remove, shot } = await arena(app, dm)
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: true }))
    for (const [name, from, to, a, b, feet] of [
      ['corner-to-centre', [145, 134], [390, 180], [140, 140], [385, 175], 20],
      ['centre-to-corner', [390, 180], [145, 134], [385, 175], [140, 140], 20],
      ['midpoint-to-midpoint', [134, 250], [390, 414], [140, 245], [385, 420], 25],
      ['centre-to-centre', [180, 170], [380, 390], [175, 175], [385, 385], 20],
      ['half-a-square', [276, 284], [320, 276], [280, 280], [315, 280], 5],
    ] as [string, [number, number], [number, number], [number, number], [number, number], number][]) {
      await dm.keyboard.press('r')
      await drag(from, to)
      await expect.poll(playersSee, name).toEqual(ruler(...a, ...b, feet))
      await expect(remove).toBeVisible()
      const [handles, players] = await both([a, b])
      for (const c of handles) expect(c, name).toEqual([0xff, 0xd3, 0x4d])
      for (const c of players) expect(isWhite(c), name).toBe(true)
      await shot(`snap-${name}`)
    }
  }))

for (const [name, colour] of [['dark', [15, 15, 25]], ['light', [250, 250, 245]]] as [string, Rgb][])
  test(`Ruler: reads on a ${name} Map: a white line and distance with a dark edge, beside each other, at any angle`, () =>
    withApp(async (app, dm) => {
      // It reads many screenshots: 13 s alone, but over the usual 60 s on a busy computer.
      test.slow()
      const { drag, both, playersSee, shot } = await arena(app, dm, { colour })
      const angles: [string, [number, number], [number, number], number][] = [
        ['straight', [105, 245], [595, 245], 35],
        ['diagonal', [105, 105], [385, 385], 30],
        ['between', [105, 595], [595, 385], 40],
        ['upright', [315, 595], [315, 105], 35],
      ]
      for (const [angle, from, to, feet] of angles) {
        await dm.keyboard.press('r')
        await drag(from, to)
        await expect.poll(playersSee).toEqual(ruler(...from, ...to, feet))
        await expect(dm.getByRole('button', { name: 'Remove the Ruler' })).toBeVisible()
        const length = Math.hypot(to[0] - from[0], to[1] - from[1])
        const along = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
        /** `u` along the line, `off` Map pixels beside it. */
        const at = (u: number, off = 0): [number, number] => [from[0] + (to[0] - from[0]) * u + along[1] * off, from[1] + (to[1] - from[1]) * u - along[0] * off]
        // Clear of the bars at 15 and 30 ft: on the line, at its edge on both sides, and past the edge.
        const u = 7 / feet
        for (const [line, ...rest] of await both([at(u), at(u, 4), at(u, -4), at(u, 14)])) {
          const [near, far, map] = rest
          expect(isWhite(line)).toBe(true)
          for (const edge of [near, far]) expect(brightness(edge)).toBeLessThan(brightness(line) - 200)
          if (name === 'light') for (const edge of [near, far]) expect(brightness(edge)).toBeLessThan(brightness(map) - 200)
          expect(Math.abs(brightness(map) - (colour[0] + colour[1] + colour[2]))).toBeLessThan(30)
        }
        // The distance: white letters edged in black, big, and none of them on the line. Read in a block beside the middle.
        const [x0, y0] = at(0.5)
        const [dx, dy] = { straight: [0, -42], diagonal: [54, -54], between: [-18, -46], upright: [70, 0] }[angle]!
        const block = Array.from({ length: 60 * 30 }, (_, i): [number, number] => [x0 + dx - 30 + (i % 60), y0 + dy - 15 + Math.floor(i / 60)])
        for (const pixels of await both(block)) {
          expect(pixels.filter(isWhite).length).toBeGreaterThan(200)
          expect(pixels.filter((c) => Math.max(...c) < 12).length).toBeGreaterThan(200)
        }
        await shot(`${name}-${angle}`)
      }
    }))

test('Ruler: dragging an end or the line changes it for players live; Delete, Esc and Shift', () =>
  withApp(async (app, dm) => {
    const { moveTo, drag, tool, playersSee, onPage, remove, shot } = await arena(app, dm)
    const click = (x: number, y: number) => dm.mouse.click(onPage(x, y).x, onPage(x, y).y)
    await dm.keyboard.press('r')
    await drag([105, 105], [245, 105])
    await expect(remove).toBeVisible()

    // Its end.
    await moveTo(245, 105)
    await dm.mouse.down()
    await moveTo(385, 385)
    await expect.poll(playersSee).toEqual(ruler(105, 105, 385, 385, 30))
    // Esc mid-drag puts it back, and the release that follows changes nothing.
    await dm.keyboard.press('Escape')
    await expect.poll(playersSee).toEqual(ruler(105, 105, 245, 105, 10))
    await moveTo(455, 455)
    await dm.mouse.up()
    await dm.waitForTimeout(200)
    expect(await playersSee()).toEqual(ruler(105, 105, 245, 105, 10))

    // Esc cleared the selection, as for an Effect Marker; a click on the line selects it again.
    await expect(remove).toBeHidden()
    await click(175, 105)
    await expect(remove).toBeVisible()
    await drag([245, 105], [525, 105])
    await expect.poll(playersSee).toEqual(ruler(105, 105, 525, 105, 30))

    // Its line.
    await moveTo(210, 105)
    await dm.mouse.down()
    await moveTo(285, 250)
    await expect.poll(playersSee).toEqual(ruler(175, 245, 595, 245, 30))
    await dm.mouse.up()
    await expect(remove).toBeVisible()
    // Arrow keys do not move it.
    await dm.keyboard.press('ArrowRight')
    await dm.keyboard.press('ArrowLeft')
    expect(await playersSee()).toEqual(ruler(175, 245, 595, 245, 30))

    // An Off-Grid end with Shift.
    await dm.keyboard.down('Shift')
    await drag([595, 245], [500, 400])
    await dm.keyboard.up('Shift')
    await expect.poll(async () => (await playersSee())!.b.offGrid).toBe(true)
    const offGrid = (await playersSee())!
    expect(Math.abs(offGrid.b.x - 500)).toBeLessThan(3)
    expect(Math.abs(offGrid.b.y - 400)).toBeLessThan(3)
    // The straight line to 0.1 ft: about 25.7, where the Squares give 30.
    expect(offGrid.feet).toBe(Math.round((Math.hypot(offGrid.b.x - offGrid.a.x, offGrid.b.y - offGrid.a.y) / 70) * 50) / 10)
    expect(Math.abs(offGrid.feet - 25.7)).toBeLessThan(0.4)
    await shot('off-grid-end')

    // Delete mid-drag removes it for good: the moves still to come do not bring it back.
    await moveTo(500, 400)
    await dm.mouse.down()
    await moveTo(455, 455)
    await dm.keyboard.press('Delete')
    await moveTo(315, 455)
    await dm.mouse.up()
    await dm.waitForTimeout(300)
    expect(await playersSee()).toBeNull()
    expect(await dm.evaluate(() => document.querySelector('.ruler-remove')!.hasAttribute('hidden'))).toBe(true)

    // Esc with it selected.
    await dm.keyboard.press('r')
    await drag([105, 105], [245, 105])
    await expect(remove).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect.poll(playersSee).toBeNull()

    // Esc with nothing else to do, once it has let go of the tool.
    await dm.keyboard.press('r')
    await drag([105, 105], [245, 105])
    await expect(remove).toBeVisible()
    await dm.keyboard.press('r')
    await dm.keyboard.press('Escape')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    expect(await playersSee()).not.toBeNull()
    await dm.keyboard.press('Escape')
    await expect.poll(playersSee).toBeNull()
  }))

test('Ruler: Esc while aiming a Spell or an Effect Marker keeps it, and it stays while the DM moves a Token', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await openNarrowCombatTracker(dm)
    const { drag, moveTo, tool, playersSee, onPage, remove, both, fitAgain } = await arena(app, dm)
    await dm.evaluate(async () => {
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.' } as const
      await window.dndSplitter.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
    })
    const measured = ruler(105, 105, 385, 105, 20)
    await dm.keyboard.press('r')
    await drag([105, 105], [385, 105])
    await expect(remove).toBeVisible()

    // A Spell from the Library, with the Ruler selected.
    await dm.keyboard.press('l')
    const library = dm.getByRole('complementary', { name: 'Library' })
    await library.getByRole('tab', { name: 'Spells' }).click()
    const search = library.getByRole('searchbox', { name: 'Spell search' })
    await search.fill('Fireball')
    await library.getByRole('list', { name: 'Spells' }).getByRole('listitem').first().getByRole('button', { name: /^Place/ }).click()
    await moveTo(300, 300)
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'false')
    await dm.keyboard.press('Escape')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    await dm.keyboard.press('l')
    await dm.waitForTimeout(200)
    expect(await playersSee()).toEqual(measured)

    await pickEffectMarkerTool(dm, 'Cone')
    await dm.keyboard.press('Escape')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    expect(await playersSee()).toEqual(measured)

    // A click where the Token and the Ruler overlap picks the Token, and the Ruler stays put as the Token moves away.
    await dm.mouse.click(onPage(105, 105).x, onPage(105, 105).y)
    await expect(dm.getByRole('region', { name: 'Detail window' })).toBeVisible()
    await expect(remove).toBeHidden()
    await fitAgain()
    await drag([105, 105], [245, 385])
    // Its red, faded until Sent, left of its Label.
    const tokenAt = async () => (await both([[222, 385]]))[0][0]
    await expect.poll(async () => (([r, g]) => r - g)(await tokenAt())).toBeGreaterThan(50)
    expect(await playersSee()).toEqual(measured)
  }))

test('Ruler: over the demo Map and its Tokens, at each angle', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await openNarrowCombatTracker(dm)
    const png = [...readFileSync('prototypes/demo-map.png')]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Clearing' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 40, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'West', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 800, y: 800 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.' } as const
      for (const [x, y] of [[260, 300], [620, 260], [500, 580], [380, 300]]) await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y } })
    }, png)
    const { drag, playersSee, remove, shot, both } = await screens(app, dm, 1200, 800)
    for (const [name, from, to, feet] of [
      ['tokens-between', [260, 300], [620, 260], 45],
      ['tokens-diagonal', [260, 300], [500, 580], 50],
      ['into-the-fog', [620, 260], [1020, 700], 80],
      ['one-square', [260, 420], [300, 420], 5],
    ] as [string, [number, number], [number, number], number][]) {
      await dm.keyboard.press('r')
      await drag(from, to)
      await expect.poll(async () => (await playersSee())?.feet).toBe(feet)
      await expect(remove).toBeVisible()
      // Above Tokens and Fog: white where it meets the far end, which a DM handle covers.
      const { b } = (await playersSee())!
      expect(isWhite((await both([[b.x, b.y]]))[1][0])).toBe(true)
      await shot(name)
    }
  }))

test('Ruler: Esc closes an open menu or pop-over and nothing else, so the Ruler stays until the next Esc', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    const { drag, playersSee, onPage, remove } = await arena(app, dm)
    await dm.evaluate(async () => {
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.', actions: [{ name: 'Scimitar', text: 'Hit: 5 slashing damage.' }] } as const
      await window.dndSplitter.dispatch({ type: 'addToken', statBlock: { ...goblin, actions: [...goblin.actions] }, at: { x: 105, y: 595 } })
    })
    await startCombat(dm)
    await dm.keyboard.press('r')
    await drag([105, 105], [385, 105])
    // A click beside the Map selects nothing, so an Esc that gets through would remove the Ruler.
    await expect(remove).toBeVisible()
    await dm.mouse.click(onPage(-10, 385).x, onPage(-10, 385).y)
    await expect(remove).toBeHidden()

    const menu = (name: string) => dm.getByRole('menu', { name })
    const search = dm.getByRole('dialog', { name: 'Search all' })
    const steps: [string, () => Promise<void>, Locator][] = [
      ['the Map tab menu', () => dm.getByRole('button', { name: 'Arena menu' }).click(), menu('Arena menu')],
      ['the Effect Markers menu', () => effectMarkersButton(dm).click(), menu('Effect Markers')],
      ['Add PC', () => tracker.locator('summary[aria-label="Add PC"]').click(), tracker.getByRole('textbox', { name: 'New PC name' })],
      ['Lair actions', () => tracker.locator('summary[aria-label="Lair actions"]').click(), tracker.locator('.tracker-menu[open]')],
      ["the Turn box's full text", () => dm.getByRole('region', { name: 'Turn box' }).getByRole('button', { name: /^Scimitar/ }).click(), dm.getByRole('dialog', { name: 'Scimitar' })],
      ['Search all, its box without the cursor', async () => {
        await dm.keyboard.press('Control+Space')
        await search.getByRole('heading', { name: 'Search all' }).click()
      }, search],
    ]
    for (const [what, open, opened] of steps) {
      await open()
      await expect(opened, what).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(opened, what).toBeHidden()
      await dm.waitForTimeout(100)
      expect(await playersSee(), what).not.toBeNull()
    }
    await dm.keyboard.press('Escape')
    await expect.poll(playersSee).toBeNull()
  }))
