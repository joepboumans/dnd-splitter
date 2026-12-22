import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { withApp, tick } from './electronApp'

const rootVar = (dm: Page, role: string) => dm.evaluate((role) => getComputedStyle(document.documentElement).getPropertyValue(`--${role}`).trim(), role)

test('the DM picks a ready-made Theme, customises it, exports and imports Theme files, and keeps them across a restart', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  const exported = join(userData, 'Mine.theme.json')
  const partial = join(userData, 'partial.theme.json')
  const broken = join(userData, 'broken.theme.json')
  writeFileSync(partial, JSON.stringify({ format: 'dnd-splitter-theme', version: 1, name: 'Mine', mode: 'dark', colours: { bg: '#102030', glow: '#ffffff' } }))
  writeFileSync(broken, JSON.stringify({ format: 'dnd-splitter-theme', version: 1, name: 'Evil', mode: 'dark', colours: { bg: 'red; background: url(x)' } }))
  try {
    await withApp(async (app, dm) => {
      // Dark until the DM picks another Theme.
      await expect(dm.locator('body')).toHaveCSS('background-color', 'rgb(21, 23, 28)')

      // Appearance is in the File dialog; it opens in the File dialog's place.
      await expect(dm.getByRole('button', { name: 'Appearance', exact: true })).toHaveCount(0)
      await dm.getByRole('button', { name: 'File', exact: true }).click()
      await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: 'Appearance…' }).click()
      await expect(dm.getByRole('dialog', { name: 'File' })).toHaveCount(0)
      const dialog = dm.getByRole('dialog', { name: 'Appearance' })
      await tick(dialog.getByRole('radio', { name: 'Light', exact: true }))
      await expect(dm.locator('body')).toHaveCSS('background-color', 'rgb(244, 245, 248)')
      await expect(dialog).toHaveCSS('background-color', 'rgb(255, 255, 255)')
      await expect(dm.locator('html')).toHaveCSS('color-scheme', 'light')
      await expect(dialog.getByText('Ready-made Themes can’t be edited')).toBeVisible()

      // Customise makes an editable copy; a colour change applies at once.
      await dialog.getByRole('button', { name: 'Customise' }).click()
      await expect(dialog.getByRole('radio', { name: 'Light (2)', exact: true })).toBeChecked()
      const name = dialog.getByRole('textbox', { name: 'Theme name' })
      await name.fill('Mine')
      await name.press('Enter')
      await expect(dialog.getByRole('radio', { name: 'Mine', exact: true })).toBeChecked()
      await dialog.getByLabel('Accent', { exact: true }).fill('#ff0000')
      await expect.poll(() => rootVar(dm, 'accent')).toBe('#ff0000')

      // Export writes the Theme file.
      await app.evaluate(({ dialog }, path) => {
        dialog.showSaveDialog = (async () => ({ canceled: false, filePath: path })) as typeof dialog.showSaveDialog
      }, exported)
      await dialog.getByRole('button', { name: 'Export…' }).click()
      await expect(dialog.getByRole('status')).toHaveText(`Exported to ${exported}`)
      const file = JSON.parse(readFileSync(exported, 'utf8'))
      expect(file).toMatchObject({ format: 'dnd-splitter-theme', version: 1, name: 'Mine', mode: 'light', colours: { accent: '#ff0000', bg: '#f4f5f8' } })

      // Import a file whose name is taken and that lacks most roles: renamed, and Dark's colours fill the gaps.
      const pick = (path: string) =>
        app.evaluate(({ dialog }, path) => {
          dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
        }, path)
      await pick(partial)
      await dialog.getByRole('button', { name: 'Import…' }).click()
      await expect(dialog.getByRole('radio', { name: 'Mine (2)', exact: true })).toBeChecked()
      await expect.poll(() => rootVar(dm, 'bg')).toBe('#102030')
      expect(await rootVar(dm, 'panel')).toBe('#1d2027')

      // A file with a colour that isn't one is refused with a plain message.
      await pick(broken)
      await dialog.getByRole('button', { name: 'Import…' }).click()
      await expect(dialog.getByRole('alert')).toHaveText('This Theme has a colour that is not a valid colour: bg.')
      await expect(dialog.getByRole('radio', { name: 'Evil' })).toHaveCount(0)

      // Choose the customised Theme to keep.
      await tick(dialog.getByRole('radio', { name: 'Mine', exact: true }))
      await expect.poll(() => rootVar(dm, 'accent')).toBe('#ff0000')
    }, userData)

    // After a restart the custom Themes are still there, and the chosen one is on from the first paint.
    await withApp(async (app, dm) => {
      // The window itself opens in the Theme's background, so nothing of Dark shows before the page draws.
      const windowBackground = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor())
      expect(windowBackground.toLowerCase()).toBe('#f4f5f8')
      await expect.poll(() => rootVar(dm, 'accent')).toBe('#ff0000')
      await expect(dm.locator('body')).toHaveCSS('background-color', 'rgb(244, 245, 248)')
      await dm.getByRole('button', { name: 'File', exact: true }).click()
      await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: 'Appearance…' }).click()
      const dialog = dm.getByRole('dialog', { name: 'Appearance' })
      await expect(dialog.getByRole('radio', { name: 'Mine', exact: true })).toBeChecked()
      await expect(dialog.getByRole('radio', { name: 'Mine (2)', exact: true })).toBeVisible()

      // Deleting the Theme in use falls back to Dark.
      await dialog.getByRole('button', { name: 'Delete Theme' }).click()
      await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await expect(dialog.getByRole('radio', { name: 'Dark', exact: true })).toBeChecked()
      await expect(dialog.getByRole('radio', { name: 'Mine', exact: true })).toHaveCount(0)
      await expect(dm.locator('body')).toHaveCSS('background-color', 'rgb(21, 23, 28)')
    }, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true })
  }
})
