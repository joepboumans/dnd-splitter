// PROTOTYPE (#366): pictures of the Note layouts at 1280x800. E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/noteProto.spec.ts
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
// @ts-expect-error plain JavaScript, prototype only
import { prepare } from '../scripts/protoData.mjs'
import { browserWindowShowing, withApp } from './electronApp'

for (const name of ['As #355', 'A Page', 'B Book', 'C Sections', 'D Book + bar'])
  test(name, async () => {
    test.skip(!process.env.E2E_SHOTS, 'needs E2E_SHOTS')
    test.setTimeout(120_000)
    const shots = process.env.E2E_SHOTS!
    mkdirSync(shots, { recursive: true })
    const data = mkdtempSync(join(tmpdir(), 'proto-notes-'))
    prepare(data)
    await withApp(async (app, dm) => {
      dm.setDefaultTimeout(8000)
      const errors: string[] = []
      dm.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      dm.on('pageerror', (e) => errors.push(String(e)))
      const win = await browserWindowShowing(app, 'dm.html')
      await expect.poll(() => win.evaluate((x) => x?.isMaximized() ?? false)).toBe(true)
      await win.evaluate((x) => (x!.unmaximize(), x!.setContentSize(1280, 800)))
      const bar = dm.getByRole('group', { name: 'Layout prototype' })
      const status = bar.getByRole('status')
      await expect(status).toBeVisible({ timeout: 20_000 })
      await expect.poll(async () => (await status.allTextContents())[0] ?? 'built', { timeout: 60_000 }).not.toMatch(/^Building/)
      expect(await status.allTextContents()).toEqual([])
      await bar.getByRole('button', { name, exact: true }).click()
      const key = name === 'As #355' ? '0' : name[0]
      const shoot = async (what: string) => {
        await dm.waitForTimeout(400)
        await dm.screenshot({ path: join(shots, `${key}-${what}.png`) })
      }
      await dm.getByRole('navigation', { name: 'Windows and settings' }).getByRole('button', { name: 'Vault' }).click()
      const vault = dm.locator('.vault')
      await vault.getByRole('navigation', { name: 'Vault sections' }).getByRole('button', { name: 'Notes', exact: true }).click()
      await vault.locator('.notes-entry', { hasText: 'The Ruined Hall' }).first().click()
      const note = dm.getByRole('dialog', { name: 'Note window The Ruined Hall' })
      await expect(note.locator('.cm-content')).toBeVisible()
      await shoot('1-opened')
      const unfold = dm.getByRole('button', { name: 'Unfold Vault list' })
      if (await unfold.count()) await unfold.click()
      await shoot('2-tree')
      const size = async (w: number, h: number) => {
        await note.evaluate((e, [w, h]) => Object.assign((e as HTMLElement).style, { width: `${w}px`, height: `${h}px`, left: '360px', top: '62px' }), [w, h])
        await dm.waitForTimeout(200)
      }
      await size(280, 200)
      await shoot('3-small')
      const facts = await note.evaluate((e) => {
        const box = e.getBoundingClientRect()
        const title = e.querySelector<HTMLElement>('.note-window-title')!
        const bar = e.querySelector<HTMLElement>('.note-format-bar')
        const barBox = bar?.getBoundingClientRect()
        const below = !!bar && getComputedStyle(bar).order === '2'
        const top = Math.max(e.querySelector('.note-window-body')!.getBoundingClientRect().top, !below && barBox?.height ? barBox.bottom : 0)
        return { textHeight: Math.round((below ? barBox!.top : box.bottom) - top), titleCut: title.scrollWidth > title.clientWidth, titleWidth: title.clientWidth, barFits: !bar || bar.scrollWidth <= bar.clientWidth }
      })
      console.log(key, JSON.stringify(facts))
      await dm.getByRole('button', { name: 'Close Vault list' }).click()
      await size(860, 600)
      await shoot('4-wide')
      await size(420, 480)
      if (key === 'C') await note.getByRole('button', { name: 'Formatting bar' }).click()
      // Editing: words selected, and an unsaved change.
      await note.locator('.cm-line', { hasText: 'keep watch' }).click()
      await dm.keyboard.press('End')
      await dm.keyboard.type(' They want to go home.')
      await dm.keyboard.press('Control+Shift+ArrowLeft')
      await dm.keyboard.press('Control+Shift+ArrowLeft')
      await shoot('5-editing')
      if (key === 'B') await expect(dm.locator('.note-bubble')).toBeVisible()
      if (key === 'A' || key === 'D') {
        // A new line shows the hint until something is typed; the bar and the first heading are always there.
        await dm.keyboard.press('ArrowRight')
        await dm.keyboard.press('Enter')
        await dm.keyboard.press('Enter')
        await dm.keyboard.press('ArrowUp')
        const hint = () => note.locator('.cm-empty-now').evaluateAll((els) => els.map((e) => getComputedStyle(e, '::before').content))
        await expect.poll(hint).toEqual(['"Type / for more"'])
        await shoot('6-new-line')
        await dm.keyboard.type('/')
        await expect.poll(hint).toEqual([])
        await expect(dm.locator('.cm-tooltip-autocomplete')).toBeVisible()
        await shoot('7-slash')
        await dm.keyboard.press('Escape')
        await dm.keyboard.press('Backspace')
        await expect(note.locator('.note-format-bar')).toBeVisible()
        await expect(note.locator('.cm-lp-h1')).toBeVisible()
        await expect(vault.locator('.entry-text')).toHaveCount(0)
      }
      await dm.keyboard.press('Control+s')
      await expect(note.locator('.note-window-title')).not.toContainText('•')
      expect(errors).toEqual([])
    }, data)
  })
