// PROTOTYPE (#353): pictures of the Turn Order Strip looks, in parts that can run side by side.
// E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/stripLook.spec.ts
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { browserWindowShowing, settled, windowFor, withApp } from './electronApp'

const LOOKS = [['today', 'Today'], ['a', 'A Hand'], ['b', 'B Now and next'], ['c', 'C Queue']]
type Go = { press: (name: string) => Promise<unknown>; each: (name: string) => Promise<void>; turns: (n: number) => Promise<void> }

const part = (title: string, body: (go: Go) => Promise<void>) =>
  test(`strip looks: ${title}`, async () => {
    test.skip(!process.env.E2E_SHOTS, 'needs E2E_SHOTS')
    test.setTimeout(90_000)
    const shots = process.env.E2E_SHOTS!
    mkdirSync(shots, { recursive: true })
    await withApp(async (app, dm) => {
      const errors: string[] = []
      dm.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      const bar = dm.getByRole('group', { name: 'Map look prototype' })
      const status = bar.getByRole('status')
      await expect(status).toBeVisible({ timeout: 20_000 })
      await expect.poll(async () => ((await status.count()) ? await status.textContent() : 'built'), { timeout: 60_000 }).not.toMatch(/^Building/)
      expect(await status.allTextContents()).toEqual([])
      const player = await windowFor(app, 'player.html')
      player.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      player.on('pageerror', (e) => errors.push(String(e)))
      const win = await browserWindowShowing(app, 'player.html')
      await win.evaluate((w) => { w!.setContentSize(1920, 1080); w!.setPosition(0, 0) })
      const press = (name: string) => bar.getByRole('button', { name, exact: true }).first().evaluate((b) => (b as HTMLButtonElement).click())
      const each = async (name: string) => {
        for (const [id, look] of LOOKS) {
          await press(look)
          await settled(player)
          await player.waitForTimeout(450)
          await player.screenshot({ path: join(shots, `${id}-${name}.png`) })
        }
      }
      const turns = async (n: number) => {
        for (let i = 0; i < n; i++) {
          await press('Next turn')
          await dm.waitForTimeout(120)
        }
      }
      await press('Forest')
      await press('bottom')
      await press('1.5×')
      await body({ press, each, turns })
      if (title === 'grounds') await dm.screenshot({ path: join(shots, 'dm.png') })
      expect(errors).toEqual([])
    })
  })

part('grounds', async ({ press, each, turns }) => {
  await turns(1)
  for (const ground of ['Light', 'Dark']) {
    await press(ground)
    await each(ground.toLowerCase())
  }
})
part('turns', async ({ each, turns }) => {
  await turns(4)
  await each('group')
  await turns(8)
  await each('last')
})
part('sizes', async ({ press, each, turns }) => {
  await turns(1)
  for (const size of ['1×', '2×', '3×']) {
    await press(size)
    await each(size)
  }
})
part('edges', async ({ press, each, turns }) => {
  await turns(1)
  await press('Flip')
  await each('flipped')
  await press('Flip')
  await press('left')
  await each('left')
})
