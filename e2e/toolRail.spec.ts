import { expect, test } from '@playwright/test'
import { withApp } from './electronApp'

test('the tool rail shows each tool with a tooltip, and M cycles the Effect Marker tools', () =>
  withApp(async (_app, dm) => {
    const rail = dm.getByRole('navigation', { name: 'Tools' })
    const tool = (name: string) => rail.getByRole('button', { name, exact: true })

    // The help button sits under the tools; it is not a tool.
    const order = ['Select', 'Player Viewport', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Ping', 'Sphere', 'Cone', 'Line', 'Cube', 'Map Pieces', 'Calibrate', 'Help']
    await expect(rail.getByRole('button')).toHaveCount(order.length)
    expect(await rail.getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))).toEqual(order)
    await expect(tool('Rectangle')).toHaveAttribute('title', /^Rectangle \(B\)/)

    // Select is the default; clicking a tool makes it the active one.
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')
    await tool('Polygon').click()
    await expect(tool('Polygon')).toHaveAttribute('aria-pressed', 'true')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'false')

    // M picks Sphere, then cycles Cone → Line → Cube → Sphere.
    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    for (const name of ['Sphere', 'Cone', 'Line', 'Cube', 'Sphere']) {
      await dm.keyboard.press('m')
      await expect(tool(name)).toHaveAttribute('aria-pressed', 'true')
    }
    await dm.keyboard.press('s')
    await expect(tool('Select')).toHaveAttribute('aria-pressed', 'true')

    // Top-bar actions are icons with tooltips; Send keeps its label.
    await expect(dm.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', 'Undo (Ctrl+Z)')
    await expect(dm.getByRole('button', { name: /^(Send|Nothing to send)/ })).toHaveText('Nothing to send')
  }))
