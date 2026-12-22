import { expect, test, type Page } from '@playwright/test'
import { mapFit, mapFollowed, openNarrowCombatTracker, showPlayerScreen, unsent, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** A 700 x 700 Map with 70 px Squares, a revealed Area over all of it and a Goblin Token centred at (245, 245). */
async function mapWithGoblin(dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  const png = [...solidPng(700, 700, [60, 90, 60])]
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    const all = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
    if (all.ok) await api.dispatch({ type: 'setRevealed', areaIds: [all.result.createdId!], revealed: true })
    await api.dispatch({ type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }, at: { x: 245, y: 245 } })
  }, png)
  await showPlayerScreen(dm)
  return mapFit(dm)
}

test('a Path planned for a Goblin shows its feet, and on Send players see the Goblin travel it', () =>
  withApp(async (app, dm) => {
    const { onPage } = await mapWithGoblin(dm)
    const player = await windowFor(app, 'player.html')
    const send = dm.getByRole('button', { name: /^Send/ })
    await send.click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens[0]?.centre ?? null)).toEqual({ x: 245, y: 245 })

    // Select the Goblin, then the Path tool.
    const click = (x: number, y: number) => dm.mouse.click(onPage(x, y).x, onPage(x, y).y)
    await click(245, 245)
    await expect(dm.getByRole('region', { name: 'Detail window' })).toContainText('Goblin 1')
    await mapFollowed(dm)
    await dm.keyboard.press('w')
    await expect(dm.getByRole('button', { name: 'Path' })).toHaveAttribute('aria-pressed', 'true')

    // Three waypoints: two Squares right (10 ft), one diagonal (the first: 5 ft), two Squares down (10 ft).
    await click(385, 245)
    await click(455, 315)
    await click(455, 455)
    const readout = dm.getByRole('status', { name: 'Movement' })
    await expect(readout).toContainText('Walk 30')
    await expect(readout).toContainText('25 ft')
    await dm.keyboard.press('Enter')

    // The Goblin is at the end and keeps its Path until Send.
    await expect(unsent(dm)).toHaveText('1 Unsent Change')
    await expect(readout).toContainText('25 ft')
    expect(await player.evaluate(() => window.__playerModel?.tokens[0]?.centre)).toEqual({ x: 245, y: 245 })

    // Record where players see the Goblin drawn, frame by frame, across the Send. The Player Screen goes in front, so
    // its frames are not throttled behind the DM Screen.
    await player.bringToFront()
    const trace = player.evaluate(
      () =>
        new Promise<{ x: number; y: number }[]>((resolve) => {
          const seen: { x: number; y: number }[] = []
          const started = performance.now()
          const frame = () => {
            const centre = Object.values(window.__playerTokenCentres ?? {})[0]
            if (centre) seen.push({ ...centre })
            const arrived = centre?.x === 455 && centre.y === 455
            if (!arrived && performance.now() - started < 20_000) requestAnimationFrame(frame)
            else resolve(seen)
          }
          requestAnimationFrame(frame)
        }),
    )
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'send' }))
    const seen = await trace

    // It arrives, having gone along the first legs and then down the last one, past the middle waypoint (455, 315).
    expect(seen.at(-1)).toEqual({ x: 455, y: 455 })
    const onEarlierLegs = seen.findIndex((p) => p.y < 315 && (p.x > 245 || p.y > 245))
    const onLastLeg = seen.findIndex((p) => Math.abs(p.x - 455) < 1e-6 && p.y > 315 && p.y < 455)
    expect(onEarlierLegs).toBeGreaterThan(-1)
    expect(onLastLeg).toBeGreaterThan(onEarlierLegs)
    // It went round by the waypoints, never straight across.
    expect(seen.every((p) => p.y <= 245 + 1e-6 || p.x >= 385 - 1e-6)).toBe(true)
    await expect(unsent(dm)).toHaveText('Players see everything')
  }))
