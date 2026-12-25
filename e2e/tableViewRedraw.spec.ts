import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { followSends, pickTheme, showTableViewWindow, openNarrowCombatTracker, tableViewBrowserWindow, windowFor, withApp } from './electronApp'
import { dispatch, hex, onScreen, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

// While an Effect Marker is dragged the Table View window leaves alone what did not change (#461), and still follows
// everything that did.

/** Two Goblins in Combat, the first Concentrating with a Condition and on its turn, on a Sent 700 x 700 Map with an Effect Marker. */
async function fight(app: ElectronApplication, dm: Page) {
  await openNarrowCombatTracker(dm)
  await dm.evaluate(async (bytes) => void (await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })), [...solidPng(700, 700, [60, 90, 60])])
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
  const area = await dispatch(dm, { type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
  await dispatch(dm, { type: 'setRevealed', areaIds: [area], revealed: true })
  const goblin = { id: 'goblin', name: 'Goblin', size: 'medium', ac: 15, hp: 8, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
  const tokens = [await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 245, y: 245 } }), await dispatch(dm, { type: 'addToken', statBlock: goblin, at: { x: 455, y: 245 } })]
  const markerId = await dispatch(dm, { type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 350, y: 595 }, sizeFt: 5 } })
  await showTableViewWindow(dm)
  const player = await windowFor(app, 'player.html')
  const sentArrived = await followSends(app, player)
  await dispatch(dm, { type: 'startCombat', tokenIds: tokens, initiatives: { [tokens[0]]: 20, [tokens[1]]: 10 } })
  const combatants = await dm.evaluate(
    (tokens) =>
      new Promise<string[]>((done) => {
        const stop = window.dndSplitter.onDmModel((m) => (stop(), done(tokens.map((id) => m.combat!.combatants.find((c) => c.tokenId === id)!.id))))
        window.dndSplitter.ready()
      }),
    tokens,
  )
  await dispatch(dm, { type: 'setConcentration', combatantId: combatants[0] })
  await dispatch(dm, { type: 'addCondition', combatantId: combatants[0], condition: 'prone' })
  await dispatch(dm, { type: 'fitTableViewRectToMap' })
  await dispatch(dm, { type: 'send' })
  await sentArrived()
  const icons = () => player.evaluate(() => window.__tokenLayer!.inspect().icons.map((i) => i.length))
  await expect.poll(icons).toEqual([1, 0])
  // In front, so its frames are not throttled behind the DM View.
  await player.bringToFront()

  /** Drags the Effect Marker to and fro, up to 60 times a second, until the wait it returns is called. */
  const dragMarker = async () => {
    const marker = () => player.evaluate(() => window.__playerModel!.effectMarkers[0].origin.x)
    const from = await marker()
    await dm.evaluate((markerId) => {
      const drag = { stop: false }
      const run = async () => {
        for (let n = 1; !drag.stop; n++) {
          await window.dndSplitter.dispatch({ type: 'showInProgressEffectMarker', inProgress: { markerId, changes: { origin: { x: 350 + 100 * Math.sin(n / 10), y: 595 } } } })
          await new Promise((next) => setTimeout(next, 16))
        }
      }
      Object.assign(window, { drag, dragging: run() })
    }, markerId)
    await expect.poll(marker).not.toBe(from)
    return () =>
      dm.evaluate(async () => {
        const { drag, dragging } = window as unknown as { drag: { stop: boolean }; dragging: Promise<void> }
        drag.stop = true
        await dragging
      })
  }
  return { player, tokens, combatants, sentArrived, icons, dragMarker }
}

/** How often the Tokens were drawn. */
const draws = (player: Page) => player.evaluate(() => window.__tokenLayer!.inspect().draws)
/** Waits until `n` more models have arrived, so what a moving marker does to a screen has been done. */
const modelsLater = (player: Page, n: number) =>
  player.evaluate(async (n) => {
    for (let last = window.__playerModel; n > 0; n--) {
      while (window.__playerModel === last) await new Promise((next) => setTimeout(next, 2))
      last = window.__playerModel
    }
  }, n)

test('dragging an Effect Marker draws neither the Tokens nor the Turn Order Strip again (#461)', () =>
  withApp(async (app, dm) => {
    const { player, dragMarker } = await fight(app, dm)
    const stop = await dragMarker()
    await modelsLater(player, 3)
    const drawn = await draws(player)
    const name = await player.getByRole('listitem', { name: 'G1', exact: true }).getByText('G1').elementHandle()
    await modelsLater(player, 20)
    expect(await draws(player)).toBe(drawn)
    expect(await name!.evaluate((el) => el.isConnected)).toBe(true)
    await stop()
  }))

test("while an Effect Marker is dragged, Conditions, health, the turn, a Token's place, the Theme, the Table Zoom and the window still change what players see (#461)", () =>
  withApp(async (app, dm) => {
    const { player, tokens, combatants, icons, dragMarker } = await fight(app, dm)
    const stop = await dragMarker()
    const card = (name: string) => player.getByRole('listitem', { name, exact: true })

    // A Condition, on the Token and on its card.
    await dispatch(dm, { type: 'addCondition', combatantId: combatants[1], condition: 'poisoned' })
    await expect.poll(icons).toEqual([1, 1])
    await expect(card('G2')).toContainText('Poisoned')

    // Damage: Wounds on the Token, and a flash on its card that goes on for its 1.4 s, and no longer, as the marker moves.
    await dispatch(dm, { type: 'setHp', tokenId: tokens[1], hp: { current: 3 } })
    await expect(card('G2')).toHaveClass(/flash-worse/)
    await modelsLater(player, 10)
    await expect(card('G2')).toHaveClass(/flash-worse/)
    await expect(card('G2')).toContainText('Bloodied')
    await expect.poll(() => player.evaluate((id) => window.__tokenWounds![id], tokens[1])).toBe('Bloodied')
    await expect(card('G2')).not.toHaveClass(/flash-worse/)

    // The turn.
    await expect(card('G1')).toHaveAttribute('aria-current', 'step')
    await dispatch(dm, { type: 'nextTurn' })
    await expect(card('G2')).toHaveAttribute('aria-current', 'step')
    await expect.poll(() => player.evaluate(() => window.__tokenLayer!.view.children.map((t) => !!t.getChildByLabel('turn')))).toEqual([false, true])

    // A Token moved without a Path jumps on Send, and so does its shape, which markers leave out.
    const places = () => player.evaluate(() => [window.__tokenLayer!.view, window.__tokenLayer!.shapes].map((layer) => [layer.children[1].x, layer.children[1].y]))
    await expect.poll(places).toEqual([[455, 245], [455, 245]])
    await dispatch(dm, { type: 'moveToken', tokenId: tokens[1], to: { x: 455, y: 385 } })
    await dispatch(dm, { type: 'send' })
    await expect.poll(places).toEqual([[455, 385], [455, 385]])

    // The Theme's colour in the second Token's band, below its middle.
    const band = async () => hex((await pixelsAt(player, dm, await onScreen(player, [{ x: 455, y: 385 + 32 }])))[0])
    await expect.poll(band).toBe('#f38ba8')
    await pickTheme(dm, 'Dark')
    await expect.poll(band).toBe('#b33a3a')

    // A smaller window: the Strip is as long as the edge it is on, and the Condition Icons stay at least 18 px.
    const smallestIcon = () =>
      player.evaluate(() => Math.min(...window.__tokenLayer!.inspect().iconDiameters.flatMap((d) => (d === null ? [] : [d * window.__tokenLayer!.view.parent!.scale.x]))))
    const strip = player.locator('.turn-order-strip')
    const long = (await strip.boundingBox())!.height
    await (await tableViewBrowserWindow(app)).evaluate((w) => w!.setContentSize(500, 300))
    await expect.poll(async () => (await strip.boundingBox())!.height).toBeLessThan(Math.min(long, 301))
    await expect.poll(smallestIcon).toBeGreaterThan(17.6)

    // Table Zoom, out as far as it goes: the icons are held at 18 px there too.
    await dispatch(dm, { type: 'zoomTableViewRect', zoom: 0.125 })
    await dispatch(dm, { type: 'send' })
    await expect.poll(() => player.evaluate(() => window.__playerSettled!() && window.__playerModel!.tableViewRect.zoom)).toBe(0.125)
    await expect.poll(smallestIcon).toBeCloseTo(18, 0)
    await stop()
  }))

test('a Token travels its Path while an Effect Marker is dragged, without being drawn again on the way (#461)', () =>
  withApp(async (app, dm) => {
    const { player, tokens, dragMarker } = await fight(app, dm)
    const stop = await dragMarker()
    await dispatch(dm, { type: 'moveTokenAlongPath', tokenId: tokens[1], waypoints: [{ x: 455, y: 455 }, { x: 665, y: 455 }] })
    const trace = player.evaluate(
      (id) =>
        new Promise<{ x: number; y: number; shown: number[]; draws: number }[]>((done) => {
          const seen: { x: number; y: number; shown: number[]; draws: number }[] = []
          const frame = () => {
            const { x, y } = window.__playerTokenCentres![id]
            const { view, shapes } = window.__tokenLayer!
            seen.push({ x, y, shown: [view, shapes].flatMap((layer) => [layer.children[1].x, layer.children[1].y]), draws: window.__tokenLayer!.inspect().draws })
            if (x === 665 || seen.length > 2000) done(seen)
            else requestAnimationFrame(frame)
          }
          requestAnimationFrame(frame)
        }),
      tokens[1],
    )
    await dispatch(dm, { type: 'send' })
    const seen = await trace
    await stop()
    expect(seen.at(-1)).toMatchObject({ x: 665, y: 455 })
    const underWay = seen.filter((p) => p.y > 245 && p.x < 665)
    // Down first, then right, never straight across or back.
    expect(underWay.filter((p) => p.y < 455).length).toBeGreaterThan(2)
    expect(underWay.filter((p) => p.x > 455).length).toBeGreaterThan(2)
    for (const p of underWay) expect(p.y === 455 || p.x === 455).toBe(true)
    underWay.slice(1).forEach((p, i) => expect(p.x + p.y).toBeGreaterThanOrEqual(underWay[i].x + underWay[i].y))
    // It is drawn where it is, and so is its shape, which markers leave out.
    for (const p of seen) expect(p.shown).toEqual([p.x, p.y, p.x, p.y])
    expect(new Set(underWay.map((p) => p.draws)).size).toBe(1)
  }))
