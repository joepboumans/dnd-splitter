// PROTOTYPE (#352): pictures of the Map looks on both screens. E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/mapLook.spec.ts
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { browserWindowShowing, settled, windowFor, withApp } from './electronApp'

for (const name of ['Today', 'A Recoloured', 'B Inked', 'C Forged'])
  test(`map look ${name}`, async () => {
    test.skip(!process.env.E2E_SHOTS, 'needs E2E_SHOTS')
    test.setTimeout(60_000)
    const shots = process.env.E2E_SHOTS!
    mkdirSync(shots, { recursive: true })
    await withApp(async (app, dm) => {
      const errors: string[] = []
      dm.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      const win = await browserWindowShowing(app, 'dm.html')
      await expect.poll(() => win.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
      const bar = dm.getByRole('group', { name: 'Map look prototype' })
      const status = bar.getByRole('status')
      await expect(status).toBeVisible({ timeout: 20_000 })
      await expect.poll(async () => ((await status.count()) ? await status.textContent() : 'built'), { timeout: 30_000 }).not.toMatch(/^Building/)
      expect(await status.allTextContents()).toEqual([])
      const player = await windowFor(app, 'player.html')
      player.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await bar.getByRole('button', { name, exact: true }).click()
      await bar.getByRole('button', { name: name === 'Today' ? 'Today’s colours' : 'New colours' }).click()
      await dm.getByRole('complementary', { name: 'Combat Tracker' }).getByRole('button', { name: /^(Close|Hide)/ }).first().click()
      const box = (await dm.locator('.map-host canvas').first().boundingBox())!
      const id = name[0].toLowerCase()
      for (const [zone, ground] of [[0, 'dark'], [2, 'light']] as const) {
        await bar.getByRole('button', { name: ground, exact: false }).click()
        await dm.waitForTimeout(900)
        // Fills the DM Map with this ground, then one wheel step so everything over it follows.
        await dm.evaluate(({ zone, w, h }) => {
          const world = window.__tokenLayer!.view.parent!
          const scale = Math.min(w / (16 * 70), h / (20 * 70))
          world.scale.set(scale)
          // Between the detail window on the left and the Turn box on the right.
          world.position.set(835 - (zone * 16 + 8) * 70 * scale, 40)
        }, { zone, w: box.width, h: box.height })
        await dm.mouse.move(box.x + box.width / 2, box.y + 60)
        await dm.mouse.wheel(0, -10)
        const ogre = await dm.evaluate((zone) => {
          const p = window.__tokenLayer!.view.toGlobal({ x: (zone * 16 + 4) * 70, y: 6 * 70 })
          return { x: p.x, y: p.y }
        }, zone)
        await dm.mouse.click(box.x + ogre.x, box.y + ogre.y)
        await dm.waitForTimeout(500)
        await dm.screenshot({ path: join(shots, `${id}-dm-${ground}.png`) })
        if (process.env.E2E_MORE) {
          // Silence's edge at its top, for the selected Effect Marker.
          await dm.keyboard.press('Escape')
          const edge = await dm.evaluate((zone) => {
            const p = window.__tokenLayer!.view.toGlobal({ x: (zone * 16 + 12) * 70, y: 6 * 70 })
            return { x: p.x, y: p.y }
          }, zone)
          await dm.mouse.click(box.x + edge.x, box.y + edge.y)
          await dm.waitForTimeout(400)
          await dm.screenshot({ path: join(shots, `${id}-marker-${ground}.png`) })
        }
        await dm.keyboard.press('Escape')
        await settled(player)
        await player.waitForTimeout(700)
        await player.screenshot({ path: join(shots, `${id}-player-${ground}.png`) })
      }
      expect(errors).toEqual([])
    })
  })
