// PROTOTYPE (#354): pictures of the floating layouts. E2E_SHOTS=<folder> [E2E_ONLY=Corners] npm run test:e2e:hidden -- e2e/layoutProto.spec.ts
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { browserWindowShowing, withApp } from './electronApp'

const NAMES = ['Today', 'A Corners', 'B Hotbar', 'C Combat column']
for (const [w, h] of [[1280, 800], [1920, 1080]])
  test(`layouts at ${w}×${h}`, async () => {
    test.skip(!process.env.E2E_SHOTS, 'needs E2E_SHOTS')
    test.setTimeout(170_000)
    const shots = process.env.E2E_SHOTS!
    mkdirSync(shots, { recursive: true })
    await withApp(async (app, dm) => {
      dm.setDefaultTimeout(5000)
      const errors: string[] = []
      dm.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      dm.on('pageerror', (e) => errors.push(String(e)))
      const win = await browserWindowShowing(app, 'dm.html')
      await expect.poll(() => win.evaluate((x) => x?.isMaximized() ?? false)).toBe(true)
      await win.evaluate((x, [w, h]) => (x!.unmaximize(), x!.setContentSize(w, h)), [w, h])
      const bar = dm.getByRole('group', { name: 'Layout prototype' })
      const status = bar.getByRole('status')
      await expect(status).toBeVisible({ timeout: 20_000 })
      await expect.poll(async () => ((await status.count()) ? await status.textContent() : 'built'), { timeout: 40_000 }).not.toMatch(/^Building/)
      expect(await status.allTextContents()).toEqual([])
      const button = (name: string) => dm.getByRole('button', { name, exact: true }).first()
      for (const name of NAMES) {
        if (w !== 1280 && name === 'Today') continue
        await bar.getByRole('button', { name, exact: true }).click()
        const shoot = async (what: string) => {
          await dm.waitForTimeout(500)
          await dm.screenshot({ path: join(shots, `${w}-${name[0]}-${what}.png`) })
          if (name === 'Today') return
          // Nothing off screen, and nothing that floats over anything else.
          const bad = await dm.evaluate(() => {
            const els = [...document.querySelectorAll<HTMLElement>('.rail, .dock, .map-tabs, .combat-tracker, .sidebar, .library-drawer, .notes-drawer, .detail-dock, .turn-box, .send-box, .map-box, .fog-edge-menu')].filter((e) => e.offsetParent && e.offsetWidth)
            const r = els.map((e) => [e.className, e.getBoundingClientRect()] as const)
            const out: string[] = []
            r.forEach(([a, x], i) => {
              if (x.left < 0 || x.top < 0 || x.right > innerWidth + 0.5 || x.bottom > innerHeight + 0.5) out.push(`${a} off screen ${JSON.stringify(x)}`)
              for (const [b, y] of r.slice(i + 1)) if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) out.push(`${a} × ${b}`)
            })
            return out
          })
          if (bad.length) console.log(`${w} ${name} ${what}:`, bad)
        }
        await shoot('1-combat')
        await dm.locator('.tracker-row', { hasText: 'Goblin' }).first().locator('.row-name').click()
        await shoot('2-token')
        await dm.keyboard.press('Escape')
        await button('Library').click()
        await shoot('3-library')
        await button('Library').click()
        await button('Fog').click()
        await shoot('4-fog-tool')
        await button('Select').click()
        if (name !== 'Today') await button('On this Map').click()
        await shoot('5-areas')
        await dm.getByRole('region', { name: 'Effect Markers' }).getByText('Fireball').first().click()
        if (name !== 'Today') await button('On this Map').click()
        await shoot('6-effect-marker')
        await dm.keyboard.press('Escape')
        await button('Combat Tracker').click()
        await shoot('7-tracker-closed')
        await button('Combat Tracker').click()
      }
      expect(errors).toEqual([])
    })
  })
