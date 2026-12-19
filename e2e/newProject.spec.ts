import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Session } from '../src/core'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

const load = (path: string) => Session.load(new Uint8Array(readFileSync(path))).dmModel()

test('File → New Project saves the open Project and starts an empty one with the same Player Display settings', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' }), png)
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'setDisplay', diagonalCm: 81 }))
    const file = dm.getByRole('dialog', { name: 'File' })
    const empty = dm.getByRole('button', { name: 'Import a Map (PNG, JPG or .dd2vtt)' })

    // Never saved to a file: it asks first, in the app's own dialog, and Cancel keeps the Project open.
    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await file.getByRole('button', { name: 'New Project' }).click()
    const confirm = dm.getByRole('alertdialog')
    await expect(confirm).toContainText('not saved to a file yet')
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(empty).toBeHidden()

    const project = join(mkdtempSync(join(tmpdir(), 'dnd-splitter-new-project-')), 'crypt.dndsplit')
    await app.evaluate(({ dialog }, filePath) => {
      dialog.showSaveDialog = (async () => ({ canceled: false, filePath })) as typeof dialog.showSaveDialog
    }, project)
    await file.getByRole('button', { name: 'Save as…' }).click()
    await expect(file).toBeHidden()

    // Saved to a file: no question.
    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await file.getByRole('button', { name: 'New Project' }).click()
    await expect(file).toBeHidden()
    await expect(empty).toBeVisible()
    await expect(dm.getByRole('button', { name: 'Open a Project' })).toBeVisible()

    expect(load(project).maps.map((m) => m.name)).toEqual(['Crypt'])
    const userData = await app.evaluate(({ app }) => app.getPath('userData'))
    const { lastProjectPath } = JSON.parse(readFileSync(join(userData, 'settings.json'), 'utf8'))
    expect(lastProjectPath).not.toBe(project)
    const fresh = load(lastProjectPath)
    expect(fresh.maps).toEqual([])
    expect(fresh.display.diagonalCm).toBe(81)
  }))
