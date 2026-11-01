import { expect, test } from '@playwright/test'
import { playerScreenSettings, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the Player Display dropdown names monitors by position and Identify numbers them', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Identify test' }), png)

    // The Player Display dropdown labels monitors "number · name · resolution".
    const settings = await playerScreenSettings(dm)
    const monitorOptions = async () => (await settings.getByLabel('Player Display').locator('option').allTextContents()).filter((o) => o !== 'Windowed')
    await expect.poll(async () => (await monitorOptions()).length, { timeout: 10_000 }).toBeGreaterThan(0)
    const labels = await monitorOptions()
    expect(labels[0]).toMatch(/^1 · \S.* · \d+×\d+/)
    expect(labels.filter((l) => l.endsWith(' · DM Screen'))).toHaveLength(1)


    // Identify puts a number window on every monitor, then takes it away again.
    const identifyWindows = () => app.windows().filter((w) => w.url().startsWith('data:')).length
    await settings.getByRole('button', { name: 'Identify' }).click()
    await expect.poll(identifyWindows).toBe(labels.length)
    await expect.poll(identifyWindows, { timeout: 10_000 }).toBe(0)
  }))
