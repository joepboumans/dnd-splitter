// PROTOTYPE (#354): pictures of the floating layouts. E2E_SHOTS=<folder> [E2E_ONLY=Corners] npm run test:e2e:hidden -- e2e/layoutProto.spec.ts
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { browserWindowShowing, withApp } from './electronApp'

const NAMES = ['Today', 'A Corners', 'B Hotbar', 'C Combat column', 'D Hotbar + column'].filter((n) => !process.env.E2E_ONLY || n.startsWith(process.env.E2E_ONLY))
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
            const els = [...document.querySelectorAll<HTMLElement>('.rail, .dock, .map-tabs, .combat-tracker:not(.combat-column *), .sidebar, .library-drawer, .notes-drawer, .detail-dock:not(.combat-column *), .turn-box:not(.combat-column *), .combat-column, .send-box, .map-box, .fog-edge-menu')].filter((e) => e.offsetParent && e.offsetWidth)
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
        if (name[0] !== 'D') continue
        await button('Notes').click()
        await shoot('8-notes')
        await button('Notes').click()
        await button('Effect Markers').click()
        await shoot('9-marker-menu')
        await dm.keyboard.press('Escape')
        for (const [i, setup] of ['Map Pieces…', 'Calibrate…'].entries()) {
          await button('Forest ruins menu').click()
          await dm.getByRole('menuitem', { name: setup }).click()
          await shoot(`${10 + i}-setup`)
        }
        await button('Select').click()
        await button('Table View').click()
        await button('Fog Edge and Backdrop…').click()
        await shoot('12-fog-edge')
        await dm.keyboard.press('Escape')
        await button('Next turn').click()
        await shoot('13-next-turn')
        await dm.keyboard.press('Enter')
        await shoot('14-sent')
        await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'endCombat' }))
        await shoot('15-no-combat')
      }
      expect(errors).toEqual([])
    })
  })
