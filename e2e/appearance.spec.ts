import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { READY_MADE_THEMES, THEME_ROLES } from '../src/shared/theme'
import { settled, startCombat, tick, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

// Each Theme's background, as the browser writes it.
const DEFAULT_BG = 'rgb(17, 17, 27)'
const DARK_BG = 'rgb(21, 23, 28)'
const LIGHT_BG = 'rgb(244, 245, 248)'

/** Opens Appearance from the File dialog. */
async function openAppearance(dm: Page) {
  await dm.getByRole('button', { name: 'File', exact: true }).click()
  await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: 'Appearance…' }).click()
  return dm.getByRole('dialog', { name: 'Appearance' })
}

/** Runs `body` with a user-data folder whose settings.json holds `settings`, as an earlier version left it. */
async function withSettings(settings: object, body: (userData: string) => Promise<void>) {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-e2e-'))
  writeFileSync(join(userData, 'settings.json'), JSON.stringify(settings))
  try {
    await body(userData)
  } finally {
    rmSync(userData, { recursive: true, force: true })
  }
}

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
      // Default until the DM picks another Theme.
      await expect(dm.locator('body')).toHaveCSS('background-color', DEFAULT_BG)

      // Appearance is in the File dialog; it opens in the File dialog's place.
      await expect(dm.getByRole('button', { name: 'Appearance', exact: true })).toHaveCount(0)
      await dm.getByRole('button', { name: 'File', exact: true }).click()
      await dm.getByRole('dialog', { name: 'File' }).getByRole('button', { name: 'Appearance…' }).click()
      await expect(dm.getByRole('dialog', { name: 'File' })).toHaveCount(0)
      const dialog = dm.getByRole('dialog', { name: 'Appearance' })
      await tick(dialog.getByRole('radio', { name: 'Light', exact: true }))
      await expect(dm.locator('body')).toHaveCSS('background-color', LIGHT_BG)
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
      // The window itself opens in the Theme's background, so nothing of Default shows before the page draws.
      const windowBackground = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor())
      expect(windowBackground.toLowerCase()).toBe('#f4f5f8')
      await expect.poll(() => rootVar(dm, 'accent')).toBe('#ff0000')
      await expect(dm.locator('body')).toHaveCSS('background-color', LIGHT_BG)
      const dialog = await openAppearance(dm)
      await expect(dialog.getByRole('radio', { name: 'Mine', exact: true })).toBeChecked()
      await expect(dialog.getByRole('radio', { name: 'Mine (2)', exact: true })).toBeVisible()

      // Deleting the Theme in use falls back to Default.
      await dialog.getByRole('button', { name: 'Delete Theme' }).click()
      await dm.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
      await expect(dialog.getByRole('radio', { name: 'Default', exact: true })).toBeChecked()
      await expect(dialog.getByRole('radio', { name: 'Mine', exact: true })).toHaveCount(0)
      await expect(dm.locator('body')).toHaveCSS('background-color', DEFAULT_BG)
    }, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true })
  }
})

test('a first start is in the Default Theme, with no other colours before it (#417)', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('body')).toHaveCSS('background-color', DEFAULT_BG)
    await expect(dm.locator('body')).toHaveCSS('color', 'rgb(205, 214, 244)')
    await expect(dm.locator('.rail')).toHaveCSS('background-color', 'rgb(24, 24, 37)')
    await expect(dm.locator('html')).toHaveCSS('color-scheme', 'dark')

    // What shows before the page's script runs: the window's own background, then the style sheet's colours.
    const windowBackground = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor())
    expect(windowBackground.toLowerCase()).toBe('#11111b')
    const [sheet, theme] = await dm.evaluate((roles) => {
      const root = document.documentElement
      const colours = () => {
        const probe = document.body.appendChild(document.createElement('i'))
        const read = roles.map((role) => {
          probe.style.color = `var(--${role})`
          return `${role} ${getComputedStyle(probe).color}`
        })
        probe.remove()
        return read
      }
      const theme = colours()
      const inline = root.style.cssText
      root.style.cssText = ''
      const sheet = colours()
      root.style.cssText = inline
      return [sheet, theme]
    }, [...THEME_ROLES])
    expect(theme).toContain('bg rgb(17, 17, 27)')
    expect(sheet).toEqual(theme)
  }, undefined, { firstStart: true }))

test('a DM on Dark from v1.3.0 opens in Default once, and Dark picked after that stays (#417)', () =>
  withSettings({ tourSeen: true, appearance: { themeName: 'Dark', custom: [] } }, async (userData) => {
    await withApp(async (_app, dm) => {
      await expect(dm.locator('body')).toHaveCSS('background-color', DEFAULT_BG)
      const dialog = await openAppearance(dm)
      await expect(dialog.getByRole('radio', { name: 'Default', exact: true })).toBeChecked()
      await expect(dialog).toHaveCSS('background-color', 'rgb(24, 24, 37)')

      // Default comes first of the choices, side by side, each inside the dialog, its swatch in its own colours.
      const choices = dialog.locator('.theme-choice')
      await expect(choices).toHaveText(['Default', 'Dark', 'Light', 'Parchment', 'High contrast'])
      const inside = (await dialog.boundingBox())!
      const boxes = await Promise.all((await choices.all()).map(async (c) => (await c.boundingBox())!))
      for (const [i, box] of boxes.entries()) {
        expect(box.x).toBeGreaterThanOrEqual(inside.x)
        expect(box.x + box.width).toBeLessThanOrEqual(inside.x + inside.width)
        const next = boxes[i + 1]
        if (next) expect(next.x >= box.x + box.width || next.y >= box.y + box.height).toBe(true)
      }
      await expect(choices.first().locator('.theme-swatch')).toHaveCSS('background-color', DEFAULT_BG)
      await expect(choices.first().locator('.theme-swatch')).toHaveCSS('border-top-color', 'rgb(203, 166, 247)')
      if (shots) await dm.screenshot({ path: join(shots, 'default-theme.png') })

      await tick(dialog.getByRole('radio', { name: 'Dark', exact: true }))
      await expect(dm.locator('body')).toHaveCSS('background-color', DARK_BG)
    }, userData)
    await withApp(async (_app, dm) => {
      await expect(dm.locator('body')).toHaveCSS('background-color', DARK_BG)
      await expect((await openAppearance(dm)).getByRole('radio', { name: 'Dark', exact: true })).toBeChecked()
    }, userData)
  }))

test('a DM on Light from v1.3.0 stays on Light (#417)', () =>
  withSettings({ tourSeen: true, appearance: { themeName: 'Light', custom: [] } }, (userData) =>
    withApp(async (_app, dm) => {
      await expect(dm.locator('body')).toHaveCSS('background-color', LIGHT_BG)
      await expect((await openAppearance(dm)).getByRole('radio', { name: 'Light', exact: true })).toBeChecked()
    }, userData)))

test('an own Theme called Default from v1.3.0 is kept as “Default (2)”, still chosen (#417)', () =>
  withSettings({ tourSeen: true, appearance: { themeName: 'Default', custom: [{ name: 'Default', mode: 'dark', colours: { bg: '#102030' } }] } }, (userData) =>
    withApp(async (_app, dm) => {
      await expect(dm.locator('body')).toHaveCSS('background-color', 'rgb(16, 32, 48)')
      const dialog = await openAppearance(dm)
      await expect(dialog.getByRole('radio', { name: 'Default (2)', exact: true })).toBeChecked()
      await expect(dialog.getByRole('radio', { name: 'Default', exact: true })).not.toBeChecked()
    }, userData)))

test('“No Map yet.” and the Lair bar’s Used can be read in every ready-made Theme (#420)', () =>
  withApp(async (_app, dm) => {
    /** The WCAG contrast of `text`'s colour on `ground`, both as the browser writes a colour. */
    const contrast = (text: string, ground: string) => {
      const [a, b] = [text, ground].map((colour) => {
        const [r, g, b] = colour.match(/[\d.]+/g)!.slice(0, 3).map((v) => Number(v) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        return 0.2126 * r + 0.7152 * g + 0.0722 * b
      })
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    }
    const css = (el: Locator, property: string) => el.evaluate((el, property) => getComputedStyle(el).getPropertyValue(property), property)
    const inEveryTheme = async (check: (theme: string) => Promise<void>) => {
      for (const { name } of READY_MADE_THEMES) {
        await tick((await openAppearance(dm)).getByRole('radio', { name, exact: true }))
        await dm.keyboard.press('Escape')
        await settled(dm)
        await check(name)
      }
    }

    // The canvas paints the Map's background, the same near-black (#101216) in every Theme.
    await inEveryTheme(async (theme) => {
      expect.soft(contrast(await css(dm.getByText('No Map yet.'), 'color'), 'rgb(16, 18, 22)'), `No Map yet. in ${theme}`).toBeGreaterThanOrEqual(4.5)
      if (shots) await dm.screenshot({ path: `${shots}/no-map-${theme}.png` })
    })

    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Crypt' })
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'addLairAction', name: 'Falling Rocks', text: 'Rocks fall.' })
    }, [...solidPng(700, 700, [60, 90, 60])])
    await startCombat(dm)
    const bar = dm.getByRole('region', { name: 'Turn box' }).locator('.turn-section.lair h4')
    const used = bar.getByRole('button', { name: 'Used this round: Lair' })
    for (const pressed of ['false', 'true']) {
      if (pressed === 'true') await used.click()
      await expect(used).toHaveAttribute('aria-pressed', pressed)
      await inEveryTheme(async (theme) => {
        const colour = await css(used, 'color')
        expect.soft(contrast(colour, await css(bar, 'background-color')), `Used, pressed ${pressed}, in ${theme}`).toBeGreaterThanOrEqual(4.5)
        expect.soft(await css(used, 'border-top-color'), `its edge, pressed ${pressed}, in ${theme}`).toBe(colour)
        if (shots) await bar.screenshot({ path: `${shots}/lair-used-${pressed}-${theme}.png` })
      })
    }
  }))
