import { expect, test } from '@playwright/test'
import { effectMarkersButton, hotbar } from './dmPanels'
import { withApp } from './electronApp'

test('the Hotbar shows each tool with a tooltip, and M cycles the Effect Marker tools', () =>
  withApp(async (_app, dm) => {
    const tool = (name: string) => hotbar(dm).getByRole('button', { name, exact: true })

    // Sphere, Cone, Line and Cube are one button (ADR-0033); Undo and Redo come first (ADR-0038).
    const order = ['Undo', 'Redo', 'Select', 'Table View', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Ruler', 'Effect Markers']
    await expect(hotbar(dm).getByRole('button')).toHaveCount(order.length)
    expect(await hotbar(dm).getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))).toEqual(order)
    await expect(tool('Rectangle')).toHaveAttribute('title', /^Rectangle \(B\)/)
    await expect(effectMarkersButton(dm)).toHaveAttribute('title', /^Effect Markers \(M\)/)

    // Select is the default; clicking a tool makes it the active one.
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    await tool('Polygon').click()
    await expect(tool('Polygon')).toHaveAttribute('aria-pressed', 'true')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'false')

    // M picks Sphere, then cycles Cone → Line → Cube → Sphere; the Effect Markers button shows the active one.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    for (const name of ['Sphere', 'Cone', 'Line', 'Cube', 'Sphere']) {
      await dm.keyboard.press('m')
      await expect(effectMarkersButton(dm)).toHaveAttribute('title', new RegExp(`^${name} · Effect Markers`))
      await expect(effectMarkersButton(dm)).toHaveClass(/active/)
    }
    await dm.keyboard.press('s')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(effectMarkersButton(dm)).not.toHaveClass(/active/)

    // The Effect Markers button opens a menu of the four with their names; picking one closes it.
    const menu = dm.getByRole('menu', { name: 'Effect Markers' })
    await effectMarkersButton(dm).click()
    for (const name of ['Sphere', 'Cone', 'Line', 'Cube']) await expect(menu.getByRole('menuitemradio', { name, exact: true })).toBeVisible()
    await menu.getByRole('menuitemradio', { name: 'Line', exact: true }).click()
    await expect(menu).toHaveCount(0)
    await expect(effectMarkersButton(dm)).toHaveAttribute('title', /^Line · /)
    // Esc closes the menu and leaves the tool as it was; a click outside it closes it too.
    await effectMarkersButton(dm).click()
    await expect(menu.getByRole('menuitemradio', { name: 'Line', exact: true })).toHaveAttribute('aria-checked', 'true')
    await dm.keyboard.press('Escape')
    await expect(menu).toHaveCount(0)
    await expect(effectMarkersButton(dm)).toHaveAttribute('title', /^Line · /)
    await effectMarkersButton(dm).click()
    await dm.mouse.click(600, 400)
    await expect(menu).toHaveCount(0)

    // There is no top bar (ADR-0033).
    await expect(dm.locator('header.toolbar')).toHaveCount(0)
  }))
