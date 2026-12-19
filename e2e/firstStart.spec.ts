import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { Session } from '../src/core'
import { withApp } from './electronApp'

const tour = (dm: Page) => dm.getByRole('dialog', { name: 'Guided tour' })

async function openProject(app: ElectronApplication) {
  const userData = await app.evaluate(({ app }) => app.getPath('userData'))
  const { lastProjectPath } = JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))
  return Session.load(new Uint8Array(readFileSync(lastProjectPath))).dmModel()
}

test('the guided tour starts on first start, Skip ends it, and a restart does not show it again', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-first-start-'))
  try {
    await withApp(
      async (_app, dm) => {
        await expect(tour(dm)).toContainText('1 / ')
        await tour(dm).getByRole('button', { name: 'Skip tour' }).click()
        await expect(tour(dm)).toHaveCount(0)
      },
      userData,
      { firstStart: true },
    )
    await withApp(async (_app, dm) => {
      await expect(dm.getByRole('button', { name: 'File', exact: true })).toBeVisible()
      await dm.waitForTimeout(500)
      await expect(tour(dm)).toHaveCount(0)
    }, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true })
  }
})

test('Take the tour again in Help starts the tour; Next walks it and Esc skips it', () =>
  withApp(async (_app, dm) => {
    await expect(tour(dm)).toHaveCount(0)
    await dm.getByRole('button', { name: 'Help', exact: true }).click()
    await dm.getByRole('dialog', { name: 'Help' }).getByRole('button', { name: 'Take the tour again' }).click()
    await expect(dm.getByRole('dialog', { name: 'Help' })).toHaveCount(0)
    await expect(tour(dm)).toContainText('Start with a Map')
    await tour(dm).getByRole('button', { name: 'Next' }).click()
    await expect(tour(dm)).toContainText('2 / ')
    await dm.keyboard.press('Escape')
    await expect(tour(dm)).toHaveCount(0)
  }))

test('Start with the sample Map opens a new unsaved Project with the Map, one Area and two Tokens', () =>
  withApp(
    async (app, dm) => {
      await tour(dm).getByRole('button', { name: 'Start with the sample Map' }).click()
      await expect(tour(dm)).toContainText('2 / 8')
      await expect(dm.getByRole('button', { name: 'Import a Map (PNG, JPG or .dd2vtt)' })).toBeHidden()

      const project = await openProject(app)
      expect(project.maps).toHaveLength(1)
      expect(project.calibration.pixelsPerSquare).toBe(40)
      expect(project.areas).toHaveLength(1)
      expect(project.tokens.map((t) => t.name)).toHaveLength(2)
      expect(project.tokens.every((t) => t.name.startsWith('Goblin'))).toBe(true)
    },
    undefined,
    { firstStart: true },
  ))
