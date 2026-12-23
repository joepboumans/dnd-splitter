// PROTOTYPE (#355): pictures of the three ways the windows float. E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/windowsProto.spec.ts
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
// @ts-expect-error plain JavaScript, prototype only
import { prepare } from '../scripts/protoData.mjs'
import { browserWindowShowing, withApp } from './electronApp'

for (const [w, h] of [[1280, 800], [1920, 1080]])
  for (const name of ['A Browser', 'B Shelf', 'C Tabs', 'D Both'])
    test(`${name} at ${w}×${h}`, async () => {
      test.skip(!process.env.E2E_SHOTS, 'needs E2E_SHOTS')
      test.setTimeout(120_000)
      const shots = process.env.E2E_SHOTS!
      mkdirSync(shots, { recursive: true })
      const data = mkdtempSync(join(tmpdir(), 'proto-windows-'))
      prepare(data)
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
        await expect.poll(async () => ((await status.count()) ? await status.textContent() : 'built'), { timeout: 60_000 }).not.toMatch(/^Building/)
        expect(await status.allTextContents()).toEqual([])
        await bar.getByRole('button', { name, exact: true }).click()
        const shoot = async (what: string) => {
          await dm.waitForTimeout(500)
          await dm.screenshot({ path: join(shots, `${w}-${name[0]}-${what}.png`) })
        }
        const dock = dm.getByRole('navigation', { name: 'Windows and settings' })
        const vault = dm.locator('.vault')
        const section = (s: string) => vault.getByRole('navigation', { name: 'Vault sections' }).getByRole('button', { name: s, exact: true })
        const popOut = async () => {
          await vault.getByRole('button', { name: 'Pop out' }).click()
          await dock.getByRole('button', { name: 'Vault' }).click()
        }
        const open = (item: string) => vault.locator('.vault-row', { hasText: item }).first().click()
        await dock.getByRole('button', { name: 'Vault' }).click()
        await shoot('1-vault')
        if (name[0] === 'D') {
          const windows = dm.locator('.note-window')
          const overlaps = () => dm.evaluate(() => {
            const els = [...document.querySelectorAll('.note-window, .vault, .combat-column, .rail, .dock, .map-tabs, .send-box')]
            const r = els.map((e) => [e.getAttribute('aria-label') ?? e.className, e.getBoundingClientRect()] as const)
            return r.flatMap(([a, x], i) => r.slice(i + 1).filter(([, y]) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 1).map(([b]) => `${a} × ${b}`))
          })
          await section('Stat Blocks').click()
          await open('Goblin')
          await expect(windows).toHaveCount(1)
          await shoot('2-first-item')
          // The next item takes its place, at the same spot.
          const at = await windows.boundingBox()
          await open('Ogre')
          await expect(windows).toHaveCount(1)
          await expect(dm.getByRole('dialog', { name: 'Note window Ogre' })).toBeVisible()
          expect(await windows.boundingBox()).toEqual(at)
          await shoot('3-replaced')
          // Pinned, it stays, and the next one opens beside it.
          await windows.getByRole('button', { name: 'Keep open' }).click()
          await section('Notes').click()
          await vault.locator('.notes-entry', { hasText: 'The Ruined Hall' }).click()
          await expect(windows).toHaveCount(2)
          await shoot('4-pinned')
          expect(await overlaps()).toEqual([])
          await vault.locator('.notes-entry', { hasText: 'Cellar' }).click()
          await expect(windows).toHaveCount(2)
          await expect(dm.getByRole('dialog', { name: 'Note window Cellar' })).toBeVisible()
          await section('Spells').click()
          await vault.locator('.vault-row', { hasText: 'Fireball' }).first().click({ modifiers: ['Control'] })
          await expect(windows).toHaveCount(3)
          await shoot('5-third')
          console.log(`${w} D third window overlaps:`, await overlaps())
          await dm.getByRole('dialog', { name: /Fireball/ }).getByRole('button', { name: 'Close' }).click()
          // The Vault moves.
          const head = (await vault.locator('header').boundingBox())!
          await dm.mouse.move(head.x + 120, head.y + 15)
          await dm.mouse.down()
          await dm.mouse.move(head.x - 200, head.y + 95, { steps: 5 })
          await dm.mouse.up()
          expect((await vault.boundingBox())!.x).toBeLessThan(head.x - 200)
          await shoot('6-vault-moved')
          await section('Stat Blocks').click()
          await vault.getByRole('button', { name: 'Place Ogre' }).click()
          await dm.mouse.move(430, 330)
          await shoot('7-placing')
          const rows = await dm.locator('.tracker-row').count()
          await dm.mouse.click(430, 330)
          await expect.poll(() => dm.locator('.tracker-row').count()).toBe(rows + 1)
          await dm.keyboard.press('Escape')
          await dock.getByRole('button', { name: 'Settings' }).click()
          await shoot('8-settings')
          await dm.keyboard.press('Escape')
          await dm.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
          const left: string[] = []
          for (let i = 0; i < 4; i++) {
            left.push(`vault ${await vault.count()}, windows ${await windows.count()}`)
            await dm.keyboard.press('Escape')
            await dm.waitForTimeout(150)
          }
          console.log(`${w} ${name} Esc:`, left.join(' → '))
          expect(errors).toEqual([])
          return
        }
        await section('Stat Blocks').click()
        await open('Goblin')
        await shoot('2-stat-block')
        if (name[0] === 'A') await popOut()
        if (name[0] === 'C') await vault.getByRole('tab', { name: 'Vault' }).click()
        await section('Notes').click()
        await vault.locator('.notes-entry', { hasText: 'The Ruined Hall' }).click()
        await shoot('3-note')
        if (name[0] === 'A') await popOut()
        if (name[0] === 'C') await vault.getByRole('tab', { name: 'Vault' }).click()
        await section('Spells').click()
        await open('Fireball')
        if (name[0] === 'A') await vault.getByRole('button', { name: 'Pop out' }).click()
        await shoot('4-several')
        if (name[0] === 'A') await dock.getByRole('button', { name: 'Vault' }).click()
        if (name[0] === 'C') await vault.getByRole('tab', { name: 'Vault' }).click()
        await section('Stat Blocks').click()
        await vault.getByRole('button', { name: 'Place Ogre' }).click()
        await dm.mouse.move(430, 330)
        await shoot('5-placing')
        const tokens = () => dm.locator('.tracker-row').count()
        const before = await tokens()
        await dm.mouse.click(430, 330)
        await expect.poll(tokens).toBe(before + 1)
        await dm.keyboard.press('Escape')
        await expect(vault).toBeVisible()
        // One Token by dragging its row onto the Map.
        await vault.locator('li', { hasText: 'Skeleton' }).locator('.vault-row').dragTo(dm.locator('.map-host'), { targetPosition: { x: 400, y: 420 }, force: true })
        await expect.poll(tokens).toBe(before + 2)
        await dock.getByRole('button', { name: 'Settings' }).click()
        await shoot('6-settings')
        if (name[0] !== 'B') {
          await dm.getByRole('navigation', { name: 'Settings pages' }).getByRole('button', { name: 'Appearance' }).click()
          await shoot('7-appearance')
        }
        await dm.keyboard.press('Escape')
        await dock.getByRole('button', { name: 'File' }).click()
        await shoot('8-file')
        await dm.keyboard.press('Escape')
        if (!(await vault.count())) await dock.getByRole('button', { name: 'Vault' }).click()
        // What Esc closes, one press at a time, with the focus on the Map.
        await dm.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
        const left: string[] = []
        for (let i = 0; i < 6; i++) {
          left.push(await dm.evaluate(() => `vault ${document.querySelector('.vault') ? 1 : 0}, windows ${[...document.querySelectorAll<HTMLElement>('.note-window')].filter((e) => e.offsetParent).length}`))
          await dm.keyboard.press('Escape')
          await dm.waitForTimeout(150)
        }
        console.log(`${w} ${name} Esc:`, left.join(' → '))
        expect(errors).toEqual([])
      }, data)
    })
