// PROTOTYPE (throwaway): screenshots of the Effect Marker panel variants, not a test.
import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

const OUT = process.env.SHOTS!

test('marker panel variants', () =>
  withApp(async (_app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const sb = { id: 'ah', name: 'Animal Handler', size: 'medium', ac: 12, hp: 30, speed: '30 ft.', abilities: { str: 10, dex: 12, con: 10, int: 10, wis: 12, cha: 10 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addToken', statBlock: sb, at: { x: 105, y: 105 } })
      const t2 = await api.dispatch({ type: 'addToken', statBlock: sb, at: { x: 245, y: 105 } })
      await api.dispatch({ type: 'startCombat' })
      if (t2.ok) await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 385, y: 385 }, sizeFt: 20, label: 'Black Tentacles', duration: { rounds: 10, tokenId: t2.result.createdId! } } })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 500, y: 200 }, sizeFt: 10, label: 'Fog Cloud' } })
    }, png)
    for (const v of ['B2']) {
      await dm.evaluate((v) => { location.search = `?variant=${v}` }, v)
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      await dm.waitForTimeout(400)
      await dm.locator('.sidebar').getByText(/Black Tentacles/).first().click()
      await dm.waitForTimeout(300)
      await dm.screenshot({ path: `${OUT}/${v}-1.png` })
      const open = v === 'A' ? dm.getByRole('button', { name: 'Change', exact: true }) : v === 'B' ? dm.locator('.proto-bar-duration button') : v === 'B2' ? dm.locator('.proto-b2 .proto-bar-group button') : v === 'C' ? dm.getByRole('button', { name: 'Custom…', exact: true }) : null
      if (open) {
        await open.click()
        await dm.waitForTimeout(200)
        await dm.screenshot({ path: `${OUT}/${v}-2.png` })
      }
      if (v === 'B2') {
        await dm.keyboard.press('Escape')
        await dm.addStyleTag({ content: '.map-area { flex: 0 0 560px !important; }' })
        await dm.locator('.sidebar').getByText(/Black Tentacles/).first().click()
        await dm.waitForTimeout(300)
        await dm.locator('.proto-b2 .proto-bar-group button').click()
        await dm.waitForTimeout(200)
        await dm.screenshot({ path: `${OUT}/${v}-narrow.png` })
      }
    }
  }))
