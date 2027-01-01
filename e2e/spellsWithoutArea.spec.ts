import { expect, test, type Page } from '@playwright/test'
import { apart, box, cutOff, inside, right, themeColour } from './boxes'
import { editItem, itemWindow, openRow, openVault, toolButton, toolOptions, vaultFold, vaultPlace, vaultRow, vaultSearch } from './dmPanels'
import { resizeDm, withApp } from './electronApp'
import { solidPng } from './pngFixture'

// A Library Spell may have no area (#488, ADR-0041): it is listed, found, read and edited as any other, and never placed.

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => void (shots && (await dm.screenshot({ path: `${shots}/spells-without-area-${name}.png`, animations: 'disabled' })))

const TOUCH = { name: 'Guiding Touch', level: 0, castingTime: '1 action', range: 'Touch', save: 'Wis', duration: 'Up to 1 minute', concentration: true, text: 'One willing creature you touch finds its way.' }

const saved = (dm: Page, name: string) => dm.evaluate((name) => window.dndSplitter.loadLibrary().then((r) => (r.ok ? r.library.spells.find((s) => s.name === name) : undefined)), name)

for (const [width, height] of [[1280, 800], [1920, 1080]] as const)
  test(`a Spell without an area is in the Vault and Search all without Place, and an edit keeps its details, at ${width}x${height} (#488)`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, width, height)
      await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' }), [...solidPng(1200, 800, [40, 60, 40])])
      await expect(dm.locator('.map-tabs')).toContainText('Arena')
      await dm.evaluate(async (touch) => {
        await window.dndSplitter.library({ type: 'createSpell', spell: touch })
        await window.dndSplitter.library({ type: 'createSpell', spell: { name: 'Guiding Fan', shape: 'cone', size: 15, damageType: 'radiant', texture: { builtIn: 'smoke' } } })
      }, TOUCH)
      const vault = await openVault(dm, 'Spells')
      await vaultSearch(dm).fill('guiding')

      // Beside one with an area: the same row, saying that it has none, and no Place.
      const [fan, touch] = [vaultRow(dm, 'Guiding Fan'), vaultRow(dm, 'Guiding Touch')]
      await expect(fan).toContainText('Cone · 15 ft · radiant')
      await expect(touch).toContainText('Cantrip · No area')
      await expect(vaultPlace(dm, 'Guiding Fan')).toBeVisible()
      await expect(vaultPlace(dm, 'Guiding Touch')).toHaveCount(0)
      const about = touch.locator('.about')
      await expect(about).toHaveCSS('color', await themeColour(dm, 'muted'))
      const [fanBox, touchBox, name, aboutBox] = [await box(fan), await box(touch), await box(touch.locator('.name')), await box(about)]
      expect([touchBox.x, touchBox.width, touchBox.height]).toEqual([fanBox.x, fanBox.width, fanBox.height])
      expect(apart(fanBox, touchBox)).toBe(true)
      expect(name.x).toBe((await box(fan.locator('.name'))).x)
      for (const part of [name, aboutBox]) expect(inside(part, touchBox)).toBe(true)
      expect(apart(name, aboutBox)).toBe(true)
      expect(right(touchBox)).toBeLessThanOrEqual(right(await box(vault)))
      await shot(dm, `vault-${width}`)

      // Enter places the top one, and opens it when it has no area: the Vault folds as for a click where there is little room.
      const win = itemWindow(dm, 'Guiding Touch')
      await vaultSearch(dm).fill('guiding touch')
      await expect(fan).toHaveCount(0)
      await vaultSearch(dm).press('Enter')
      await expect(win.getByRole('article', { name: 'Guiding Touch Spell' })).toBeVisible()
      await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', String(width >= 1600))
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await expect(toolOptions(dm, 'Place Area')).toHaveCount(0)
      await win.getByRole('button', { name: 'Close' }).click()
      await openVault(dm)

      // Search all: no Place, and Ctrl+Enter leaves the search open; Enter opens its card.
      await dm.keyboard.press('Control+Space')
      const search = dm.getByRole('dialog', { name: 'Search all', exact: true })
      await search.getByRole('combobox').fill('guiding touch')
      const hit = search.getByRole('option').first()
      await expect(hit).toContainText('Guiding Touch')
      await expect(hit.getByRole('button')).toHaveCount(0)
      await dm.keyboard.press('Control+Enter')
      await expect(search).toBeVisible()
      await shot(dm, `search-all-${width}`)
      await dm.keyboard.press('Enter')
      await expect(win.getByText('Cantrip · No area', { exact: true })).toBeVisible()
      await expect(win.getByText('Up to 1 minute · Concentration', { exact: true })).toBeVisible()
      await expect(win.getByText(TOUCH.text)).toBeVisible()
      await shot(dm, `card-${width}`)

      // Its editor says it has no area, with no size to fill in, and saves the rest as it was.
      await win.getByRole('button', { name: 'Edit Guiding Touch' }).click()
      const form = win.getByRole('form')
      const shape = form.getByLabel('Shape')
      await expect(shape).toHaveValue('')
      await expect(shape.locator('option:checked')).toHaveText('No area')
      await expect(form.getByLabel('Size in feet')).toHaveCount(0)
      expect(await cutOff(win.locator('.item-window-body'))).toEqual([])
      await shot(dm, `editor-${width}`)
      await form.getByLabel('Text', { exact: true }).fill('It finds its way home.')
      await form.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(win.getByText('It finds its way home.')).toBeVisible()
      expect(await saved(dm, 'Guiding Touch')).toEqual({ ...TOUCH, id: 'guiding-touch', text: 'It finds its way home.' })

      // Given a shape it needs a size, under the shape; then it can be placed.
      await win.getByRole('button', { name: 'Edit Guiding Touch' }).click()
      await shape.selectOption('Cube')
      const size = form.getByLabel('Size in feet')
      await expect(size).toBeVisible()
      expect((await box(size)).y).toBeGreaterThanOrEqual((await box(shape)).y + (await box(shape)).height)
      await expect(form.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()
      await size.fill('10')
      await form.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(win.getByText('Cantrip · Cube · 10 ft', { exact: true })).toBeVisible()
      await openVault(dm, 'Spells')
      await expect(openRow(dm, 'Guiding Touch')).toContainText('Cube · 10 ft')
      await expect(vaultPlace(dm, 'Guiding Touch')).toBeVisible()
      await vaultSearch(dm).press('Enter')
      await expect(toolOptions(dm, 'Place Area')).toBeVisible()
      await dm.keyboard.press('Escape')

      await vaultSearch(dm).fill('')

      // One that loses its area keeps its own Marker Texture, which the editor then does not show.
      const fanWin = await editItem(dm, 'Spells', 'Guiding Fan')
      await expect(fanWin.getByRole('group', { name: 'Texture' }).getByRole('button', { name: 'Built-in' })).toHaveAttribute('aria-pressed', 'true')
      await fanWin.getByLabel('Shape').selectOption({ label: 'No area' })
      await expect(fanWin.getByRole('group', { name: 'Texture' })).toHaveCount(0)
      await fanWin.getByRole('button', { name: 'Save', exact: true }).click()
      await expect(fanWin.getByText('No area · radiant', { exact: true })).toBeVisible()
      expect(await saved(dm, 'Guiding Fan')).toEqual({ id: 'guiding-fan', name: 'Guiding Fan', damageType: 'radiant', texture: { builtIn: 'smoke' } })
    }))
