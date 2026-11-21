// PROTOTYPE screenshots (prototype/strip-look only).
import { test } from '@playwright/test'
import { showPlayerScreen, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('strip look shots', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(1400, 800, [96, 78, 52])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Cave' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1400, y: 800 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'setDisplay', stripEdge: 'bottom', diagonalCm: 80 })
    }, png)
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await player.setViewportSize({ width: 1600, height: 900 })
    await player.waitForTimeout(800)
    await player.evaluate(() => { localStorage.setItem('slp-variant', 'A'); localStorage.setItem('slp-size', '1') })
    for (const v of ['A', 'B', 'C']) {
      for (const size of [1, 2]) {
        await player.evaluate(({ v, size }) => { localStorage.setItem('slp-variant', v); localStorage.setItem('slp-size', String(size)) }, { v, size })
        await player.reload()
        await player.waitForTimeout(1200)
        await player.screenshot({ path: `.claude/scratch/shots/strip-${v}-${size}.png` })
      }
    }
  }))
