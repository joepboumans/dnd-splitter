import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { Session } from '../src/core'
import { withApp } from './electronApp'
import { solidPng } from './pngFixture'

const load = (path: string) => Session.load(new Uint8Array(readFileSync(path))).dmModel()

test('File → New Project asks for a never-saved Project with content (Cancel, Save as…), not for an empty or saved one, and keeps the Player Display settings', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(140, 140, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' }), png)
    await dm.evaluate(() => window.dndSplitter.dispatch({ type: 'setDisplay', diagonalCm: 81 }))
    const file = dm.getByRole('dialog', { name: 'File' })
    const empty = dm.getByRole('button', { name: 'Import a Map (PNG, JPG or .dd2vtt)' })

    const saveTo = (filePath: string | null) =>
      app.evaluate(({ dialog }, filePath) => {
        dialog.showSaveDialog = (async () => (filePath ? { canceled: false, filePath } : { canceled: true, filePath: '' })) as typeof dialog.showSaveDialog
      }, filePath)
    const confirm = dm.getByRole('alertdialog')
    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-new-project-'))

    // Never saved to a file: it asks first, in the app's own dialog, and Cancel keeps the Project open.
    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await file.getByRole('button', { name: 'New Project' }).click()
    await expect(confirm).toContainText('not saved to a file yet')
    await confirm.getByRole('button', { name: 'Cancel' }).click()
    await expect(empty).toBeHidden()

    // Save as…, then cancelling the file picker: nothing happens.
    await saveTo(null)
    await file.getByRole('button', { name: 'New Project' }).click()
    await confirm.getByRole('button', { name: 'Save as…' }).click()
    await expect(confirm).toBeHidden()
    await expect(empty).toBeHidden()

    // Save as… with a file: it saves there, then starts the empty Project.
    const project = join(folder, 'crypt.dndsplit')
    await saveTo(project)
    await file.getByRole('button', { name: 'New Project' }).click()
    await confirm.getByRole('button', { name: 'Save as…' }).click()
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

    // An empty, never-saved Project: no question. Open sample sets it up outside the Undo history.
    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await file.getByRole('button', { name: 'Open sample' }).click()
    await expect(file).toBeHidden()
    await expect(empty).toBeHidden()
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('Control+z')

    // Saved to a file: no question.
    const sample = join(folder, 'sample.dndsplit')
    await saveTo(sample)
    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await file.getByRole('button', { name: 'Save as…' }).click()
    await expect(file).toBeHidden()
    const saved = load(sample)
    expect(saved.maps).toHaveLength(1)
    expect(saved.areas).toHaveLength(1)
    expect(saved.tokens).toHaveLength(2)
    await dm.getByRole('button', { name: 'File', exact: true }).click()
    await file.getByRole('button', { name: 'New Project' }).click()
    await expect(file).toBeHidden()
    await expect(empty).toBeVisible()
  }))
