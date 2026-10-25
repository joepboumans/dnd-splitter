import { expect, test } from '@playwright/test'
import { playerScreenSettings, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

declare global {
  interface Window {
    /** Every shader source this page handed to WebGL, recorded by the init script below. */
    __shaderSources?: string[]
  }
}

// The Fog mist hashes noise coordinates into the tens of thousands. Compiled at mediump, GPUs with 16-bit fragment
// floats overflow that hash and the mist breaks into flat, axis-aligned squares, so it must be compiled at highp.
// Software renderers always run at full precision, so this checks the shader source WebGL actually receives.
test('the Player Screen compiles the Fog mist at full precision', () =>
  withApp(async (app, dm) => {
    await app.context().addInitScript(() => {
      window.__shaderSources = []
      const shaderSource = WebGL2RenderingContext.prototype.shaderSource
      WebGL2RenderingContext.prototype.shaderSource = function (shader, source) {
        window.__shaderSources!.push(source)
        return shaderSource.call(this, shader, source)
      }
    })

    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Mist' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 280, y: 210 } }] })
    }, png)
    await (await playerScreenSettings(dm)).getByRole('button', { name: 'Show Player Screen' }).click()
    await dm.getByRole('button', { name: 'Windowed' }).click()
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.areas[0]?.fogged ?? null)).toBe(true)

    const mistShader = () => player.evaluate(() => window.__shaderSources?.find((s) => s.includes('SHADER_NAME mist-filter-fragment')) ?? null)
    await expect.poll(mistShader).not.toBeNull()
    expect(await mistShader()).toMatch(/precision highp float;/)
  }))
