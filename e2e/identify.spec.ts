import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import { solidPng } from './pngFixture'

test('the Player Display picker names monitors by position and Identify numbers them', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  const app = await electron.launch({
    args: [
      '.',
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      ...(process.env.WAYLAND_DISPLAY ? ['--ozone-platform=wayland'] : []),
    ],
    env: { ...process.env, DND_SPLITTER_USER_DATA: userData },
  })
  try {
    await expect.poll(() => app.windows().some((w) => w.url().includes('dm.html')), { timeout: 20_000 }).toBe(true)
    const dm = app.windows().find((w) => w.url().includes('dm.html'))!
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Identify test' }), png)

    // The Player Display dropdown and the picker use the same "number · name · resolution" labels.
    const monitorOptions = async () => (await dm.getByLabel('Player Display').locator('option').allTextContents()).filter((o) => o !== 'Normal window')
    await expect.poll(async () => (await monitorOptions()).length, { timeout: 10_000 }).toBeGreaterThan(0)
    const labels = await monitorOptions()
    expect(labels[0]).toMatch(/^1 · \S.* · \d+×\d+/)
    expect(labels.filter((l) => l.endsWith(' · DM Screen'))).toHaveLength(1)

    await dm.getByRole('button', { name: 'Show Player Screen' }).click()
    for (const label of labels) await expect(dm.getByRole('button', { name: label, exact: true })).toBeVisible()

    // Identify puts a number window on every monitor, then takes it away again.
    const identifyWindows = () => app.windows().filter((w) => w.url().startsWith('data:')).length
    await dm.locator('.modal').getByRole('button', { name: 'Identify' }).click()
    await expect.poll(identifyWindows).toBe(labels.length)
    await expect.poll(identifyWindows, { timeout: 10_000 }).toBe(0)
  } finally {
    await app.close()
    rmSync(userData, { recursive: true, force: true })
  }
})
