import { expect, test, type Page } from '@playwright/test'
import { showTableViewWindow, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** How many times a second `page` draws its canvas, over one second. */
const drawsPerSecond = (page: Page) =>
  page.evaluate(async () => {
    const proto = WebGL2RenderingContext.prototype
    const clear = proto.clear
    const frames = new Set<number>()
    // Every draw of the canvas clears it first; all clears of one frame share the timeline's time.
    proto.clear = function (mask) {
      frames.add(document.timeline.currentTime as number)
      return clear.call(this, mask)
    }
    await new Promise((done) => setTimeout(done, 1000))
    proto.clear = clear
    return frames.size
  })

test('the Map is drawn at most as often as the tests ask, on both screens (#455)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    await dm.evaluate(async (bytes) => {
      await window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Frames' })
    }, [...solidPng(700, 700, [60, 90, 60])])
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await expect(player.locator('canvas').first()).toBeAttached()
    for (const page of [dm, player]) {
      const draws = await drawsPerSecond(page)
      expect(draws).toBeGreaterThan(0)
      expect(draws).toBeLessThanOrEqual(12)
    }
  }, undefined, { maxFps: 10 }))
