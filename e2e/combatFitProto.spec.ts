// PROTOTYPE (#356): pictures of the Combat columns at 1280x800, and how much of the Map each leaves free.
// E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/combatFitProto.spec.ts
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
// @ts-expect-error plain JavaScript, prototype only
import { prepare } from '../scripts/protoData.mjs'
import { browserWindowShowing, withApp } from './electronApp'

const SIZES = process.env.E2E_WIDE ? [[1920, 1080]] : [[1280, 800]]
for (const [w, h] of SIZES)
  for (const name of ['As #354', 'A Fold', 'B Rail', 'C Tabs'])
    test(`${name} at ${w}×${h}`, async () => {
      test.skip(!process.env.E2E_SHOTS, 'needs E2E_SHOTS')
      test.setTimeout(150_000)
      const shots = process.env.E2E_SHOTS!
      mkdirSync(shots, { recursive: true })
      const data = mkdtempSync(join(tmpdir(), 'proto-combat-'))
      prepare(data)
      await withApp(async (app, dm) => {
        dm.setDefaultTimeout(15_000)
        const errors: string[] = []
        dm.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
        dm.on('pageerror', (e) => errors.push(String(e)))
        const win = await browserWindowShowing(app, 'dm.html')
        await expect.poll(() => win.evaluate((x) => x?.isMaximized() ?? false)).toBe(true)
        await win.evaluate((x, [w, h]) => (x!.unmaximize(), x!.setContentSize(w, h)), [w, h])
        const bar = dm.getByRole('group', { name: 'Layout prototype' })
        const status = bar.getByRole('status')
        await expect(status).toBeVisible({ timeout: 20_000 })
        await expect.poll(async () => (await status.allTextContents())[0] ?? 'built', { timeout: 60_000 }).not.toMatch(/^Building/)
        expect(await status.allTextContents()).toEqual([])
        await bar.getByRole('button', { name, exact: true }).click()
        // The hidden screen is exactly 1920x1080 and its window manager keeps a pixel of it.
        for (const [is, want] of (await dm.evaluate(() => [innerWidth, innerHeight])).map((n, i) => [n, [w, h][i]])) expect(Math.abs(is - want)).toBeLessThanOrEqual(1)
        const key = name === 'As #354' ? '0' : name[0]
        const shoot = async (what: string) => {
          await dm.waitForTimeout(1500)
          const facts = await dm.evaluate(() => {
            const seen = (sel: string) => [...document.querySelectorAll(sel)].filter((e) => {
              const r = e.getBoundingClientRect()
              const at = document.elementFromPoint(r.x + r.width / 2, r.bottom - 3)
              return r.width && (e === at || e.contains(at))
            }).length
            return { free: document.querySelector('.map-free')!.textContent, rows: `${seen('.tracker-row')}/${document.querySelectorAll('.tracker-row').length}`, lines: `${seen('.turn-line')}/${document.querySelectorAll('.turn-line').length}`, bars: seen('.turn-section h4') }
          })
          console.log(`${w} ${key} ${what}`, JSON.stringify(facts))
          await dm.screenshot({ path: join(shots, `${w}-${key}-${what}.png`) })
        }
        if (key === 'A') {
          // Every monster's saves show, and the column drags wider, but never over the hotbar.
          const saves = dm.locator('.tracker-row .saves-line')
          expect(await saves.count()).toBe(4)
          for (const s of await saves.all()) await expect(s).toBeVisible()
          const box = async (sel: string) => (await dm.locator(sel).boundingBox())!
          const drag = async (by: number) => {
            const c = await box('.combat-column')
            await dm.mouse.move(c.x + c.width - 3, c.y + 200)
            await dm.mouse.down()
            await dm.mouse.move(c.x + c.width - 3 + by, c.y + 200, { steps: 6 })
            await dm.mouse.up()
          }
          const before = (await box('.combat-column')).width
          await drag(160)
          const wide = await box('.combat-column')
          expect(wide.width).toBeGreaterThan(before + (w > 1800 ? 150 : 15))
          await shoot('0-wider')
          await drag(900)
          const most = await box('.combat-column')
          expect(most.x + most.width).toBeLessThanOrEqual((await box('.rail')).x)
          console.log(`${w} column ${before} → ${wide.width} → at most ${most.width}`)
          await dm.reload()
          await expect(dm.locator('.combat-column')).toBeVisible({ timeout: 15_000 })
          await expect.poll(async () => (await box('.combat-column')).width).toBe(most.width)
          await drag(before - most.width)
          await expect.poll(async () => Math.abs((await box('.combat-column')).width - before)).toBeLessThanOrEqual(1)
        }
        const next = dm.getByRole('button', { name: 'Next turn' })
        await shoot('1-dragon')
        if (key === 'C') await dm.getByRole('tab', { name: 'Turn order' }).click()
        await dm.locator('.tracker-row', { hasText: 'Goblin 1' }).first().click({ position: { x: 30, y: 8 } })
        await shoot('2-selected')
        await dm.locator('.app').press('Escape')
        const dock = dm.getByRole('navigation', { name: 'Windows and settings' })
        await dock.getByRole('button', { name: 'Vault' }).click()
        const vault = dm.locator('.vault')
        await vault.getByRole('navigation', { name: 'Vault sections' }).getByRole('button', { name: 'Stat Blocks', exact: true }).click()
        await vault.locator('.vault-row', { hasText: 'Ogre' }).first().click()
        await shoot('3-stat-block')
        await dm.getByRole('dialog', { name: 'Note window Ogre' }).getByRole('button', { name: 'Close' }).click()
        await dock.getByRole('button', { name: 'Vault' }).click()
        await dock.getByRole('button', { name: 'Combat Tracker' }).click()
        await shoot('4-tracker-closed')
        await dock.getByRole('button', { name: 'Combat Tracker' }).click()
        await next.click()
        await shoot('5-next-turn')
        if (key === 'C') { await dm.getByRole('tab', { name: 'Turn order' }).click(); await shoot('6-order') }
        if (key === 'B') {
          await dm.getByRole('button', { name: 'Put the turn away' }).click()
          await shoot('6-away')
          await dm.getByRole('button', { name: 'Full turn order' }).click()
          await shoot('7-wide')
        }
        expect(errors).toEqual([])
      }, data)
    })
