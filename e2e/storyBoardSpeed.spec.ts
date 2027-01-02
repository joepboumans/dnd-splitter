import { loadavg } from 'node:os'
import { expect, test, type Page } from '@playwright/test'
import { bigBoard } from '../scripts/bigBoard.mjs'
import { box } from './boxes'
import { closeVault } from './dmPanels'
import { resizeDm, withApp } from './electronApp'
import { importMap, setFolder, withNotes } from './notesFolder'
import { openBoard, showAll, typedText, zoomOf } from './storyBoards'

/**
 * How smoothly a Story Board of 200 cards moves (#524), and the cards on it that are dragged (#525) or typed in (#526). It is no check of each change: run it
 * when what draws a board changes, and put the table it prints in the PR.
 *
 *   npm run test:e2e:hidden -- e2e/storyBoardSpeed.spec.ts
 *
 * With `CI=1` before it everything is drawn in software, as on a computer without a graphics card; that has no limit to keep.
 */

/** Smooth: 95 of 100 frames take two turns of a 60 Hz screen at most, so 30 a second. */
const SMOOTH = 34
const inSoftware = !!process.env.CI

/** The time between the frames the page draws while `move` runs. */
async function frames(dm: Page, move: () => Promise<void>) {
  await dm.evaluate(() => {
    // From the start of the move to its end: a wait before the first frame or after the last counts too.
    const times = [performance.now()]
    const tick = (now: number) => (times.push(now), (running = requestAnimationFrame(tick)))
    let running = requestAnimationFrame(tick)
    Object.assign(window, { stopFrames: () => (cancelAnimationFrame(running), times.push(performance.now()), times) })
  })
  await move()
  const times = await dm.evaluate(() => (window as unknown as { stopFrames: () => number[] }).stopFrames())
  const took = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b)
  const at = (part: number) => Math.round(took[Math.min(took.length - 1, Math.floor(took.length * part))] * 10) / 10
  return { frames: took.length, median: at(0.5), p95: at(0.95), worst: at(1) }
}

test('200 cards, panned, zoomed and dragged @measure', async () => {
  // Sixteen moves, each measured twice.
  test.setTimeout(210_000)
  await withNotes(bigBoard(), async (folder) => {
    await withApp(async (app, dm) => {
      await resizeDm(app, dm, 1920, 1080)
      await setFolder(dm, folder)
      await importMap(dm)
      const clicked = performance.now()
      const win = await openBoard(dm, 'Big board.canvas')
      await expect(win.locator('.react-flow__node-card')).toHaveCount(200)
      // With its lines: without them it is far quicker.
      await expect(win.locator('.board-line')).toHaveCount(230)
      const opening = Math.round(performance.now() - clicked)
      await closeVault(dm)
      const at = await box(win.locator('.board-canvas'))
      const middle = { x: at.x + at.width / 2, y: at.y + at.height / 2 }
      /** In circles with the button down, for `ms`. */
      const pan = async (ms: number) => {
        // From an empty spot: a card would be dragged.
        const from = await dm.evaluate(({ x, y }) => {
          for (let off = 0; off < 300; off += 4) for (const [dx, dy] of [[off, 0], [0, off], [-off, 0], [0, -off]]) if (document.elementFromPoint(x + dx, y + dy)?.matches('.react-flow__pane')) return { x: x + dx, y: y + dy }
          throw new Error('No empty spot near the middle')
        }, middle)
        await dm.mouse.move(from.x, from.y)
        await dm.mouse.down()
        for (const end = performance.now() + ms; performance.now() < end; ) {
          const turn = ((end - performance.now()) / ms) * Math.PI * 4
          await dm.mouse.move(from.x + Math.sin(turn) * at.width * 0.45, from.y + (Math.cos(turn) - 1) * at.height * 0.22)
        }
        await dm.mouse.up()
      }
      /** In until `most`, out until `least`, and so on, for `ms`. */
      const zoom = async (least: number, most: number, ms: number) => {
        await dm.mouse.move(middle.x, middle.y)
        let by = -40
        for (const end = performance.now() + ms; performance.now() < end; ) {
          const now = await zoomOf(win)
          if (now >= most) by = 40
          if (now <= least) by = -40
          await dm.mouse.wheel(0, by)
        }
      }
      const zoomTo = async (to: number) => {
        await dm.mouse.move(middle.x, middle.y)
        for (let now = await zoomOf(win); Math.abs(now - to) > 0.03; now = await zoomOf(win)) await dm.mouse.wheel(0, now < to ? -20 : 20)
      }

      /** The middle of the card that is nearest to a spot. */
      const cardAt = (spot: { x: number; y: number }, cards = '.react-flow__node-card') =>
        win.locator(cards).evaluateAll((cards, { x, y }) => {
          const middles = cards.map((c) => c.getBoundingClientRect()).map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }))
          return middles.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]
        }, spot)
      /** The card nearest to the middle, and the others that are picked, in circles for `ms`. It is picked after it. */
      const drag = async (ms: number) => {
        const from = await cardAt(middle)
        await dm.mouse.move(from.x, from.y)
        await dm.mouse.down()
        for (const end = performance.now() + ms; performance.now() < end; ) {
          const turn = ((end - performance.now()) / ms) * Math.PI * 4
          await dm.mouse.move(from.x + Math.sin(turn) * 150, from.y + (Math.cos(turn) - 1) * 75)
        }
        await dm.mouse.up()
      }
      /** Picks the cards within 250 px of the middle. */
      const pickSeveral = async () => {
        await dm.keyboard.down('Shift')
        await dm.mouse.move(middle.x - 250, middle.y - 250)
        await dm.mouse.down()
        await dm.mouse.move(middle.x + 250, middle.y + 250, { steps: 5 })
        await dm.mouse.up()
        await dm.keyboard.up('Shift')
        const picked = await win.locator('.react-flow__node.selected').count()
        expect(picked).toBeGreaterThan(3)
        return picked
      }
      const letGo = async () => {
        await win.focus()
        await dm.keyboard.press('Escape')
        await expect(win.locator('.react-flow__node.selected')).toHaveCount(0)
      }

      const table: Record<string, Awaited<ReturnType<typeof frames>> & { zoom: string }> = {}
      /** Twice, and the better one counts: other work on this computer only makes frames take longer. */
      const measure = async (what: string, zoom: string, move: () => Promise<void>) => {
        const [better] = [await frames(dm, move), await frames(dm, move)].sort((a, b) => a.p95 - b.p95 || a.worst - b.worst)
        table[what] = { zoom, ...better }
      }
      await measure('at rest', 'all', () => dm.waitForTimeout(1000))
      await measure('pan, names only', (await zoomOf(win)).toFixed(2), () => pan(2500))
      await measure('drag, names only', (await zoomOf(win)).toFixed(2), () => drag(2500))
      await measure('zoom, names only, one picked', '0.15 to 0.45', () => zoom(0.15, 0.45, 2500))
      await letGo()
      await measure('zoom, names only', '0.15 to 0.45', () => zoom(0.15, 0.45, 2500))
      await zoomTo(0.55)
      await measure('drag, whole cards', '0.55', () => drag(2500))
      await measure('pan, whole cards, one picked', '0.55', () => pan(2500))
      const several = await pickSeveral()
      await measure(`drag ${several} cards`, '0.55', () => drag(2500))
      await letGo()
      await measure('pan, whole cards', '0.55', () => pan(2500))
      await measure('zoom, whole cards', '0.55 to 1.5', () => zoom(0.55, 1.5, 2500))
      await measure('zoom past 50%', '0.35 to 0.7', () => zoom(0.35, 0.7, 2500))
      await zoomTo(1)
      await measure('pan, whole cards at 100%', '1', () => pan(2500))
      await measure('drag, whole cards at 100%', '1', () => drag(2500))
      // Up and to the left, as the wheel over the text typed in would scroll that.
      const typedIn = await cardAt({ x: middle.x - 300, y: middle.y - 200 }, '.react-flow__node-card:has(.sheet .board-text)')
      // Low in it, clear of its links.
      await dm.mouse.dblclick(typedIn.x, typedIn.y + 100)
      await expect(typedText(win)).toBeFocused()
      await measure('typing', '1', async () => {
        for (const end = performance.now() + 2500; performance.now() < end; ) await dm.keyboard.type('and so on ')
      })
      await measure('zoom, whole cards, one typed in', '0.55 to 1.5', () => zoom(0.55, 1.5, 2500))
      await measure('zoom past 50%, one typed in', '0.35 to 0.7', () => zoom(0.35, 0.7, 2500))
      await expect(typedText(win)).toBeFocused()
      await showAll(win).click()

      const drawnBy = await dm.evaluate(() => {
        const gl = document.createElement('canvas').getContext('webgl')!
        return String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')!.UNMASKED_RENDERER_WEBGL))
      })
      const { gpu_compositing, rasterization } = (await app.evaluate(({ app }) => app.getGPUFeatureStatus())) as unknown as Record<string, string>
      console.log(`Window ${Math.round(at.width)}x${Math.round(at.height)}, open in ${opening} ms. Graphics: ${drawnBy}; compositing ${gpu_compositing}, drawing of the page ${rasterization}. Work waiting for the processor: ${loadavg()[0].toFixed(1)}`)
      console.table(table)
      if (!inSoftware) for (const [what, { p95 }] of Object.entries(table)) expect.soft(p95, what).toBeLessThan(SMOOTH)
    }, undefined, { maxFps: 60 })
  })
})
