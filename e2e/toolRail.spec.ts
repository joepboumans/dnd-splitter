import { expect, test } from '@playwright/test'
import { effectMarkersButton, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the tool rail shows each tool with a tooltip, and M cycles the Effect Marker tools', () =>
  withApp(async (_app, dm) => {
    const rail = dm.getByRole('navigation', { name: 'Tools' })
    const tool = (name: string) => rail.getByRole('button', { name, exact: true })

    // Sphere, Cone, Line and Cube are one button; under the tools sit the Combat Tracker, Library, Player Screen and
    // File, then Help (ADR-0033). None of these is a tool.
    const order = ['Select', 'Player Viewport', 'Path', 'Polygon', 'Rectangle', 'Edit corners', 'Fog', 'Effect Markers', 'Map Pieces', 'Calibrate', 'Combat Tracker', 'Library', 'Player Screen', 'File', 'Help']
    await expect(rail.getByRole('button')).toHaveCount(order.length)
    expect(await rail.getByRole('button').evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label')))).toEqual(order)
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

    // The top bar keeps only Undo, Redo, Revert and Send for now; Send keeps its label.
    await expect(dm.getByRole('button', { name: 'Undo' })).toHaveAttribute('title', 'Undo (Ctrl+Z)')
    await expect(dm.getByRole('button', { name: /^(Send|Nothing to send)/ })).toHaveText('Nothing to send')
    for (const moved of ['File', 'Library', 'Player Screen', 'Appearance', 'Start combat']) {
      await expect(dm.locator('header.toolbar').getByRole('button', { name: moved, exact: true })).toHaveCount(0)
    }
  }))

test('at 1280×800 the whole rail fits, Help included, and its app buttons work by mouse and by key', () =>
  withApp(async (app, dm) => {
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Forest ruins' }), png)
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('dm.html'))!
      win.unmaximize()
      win.setFullScreen(false)
      win.setSize(1280, 800)
    })
    await expect.poll(() => dm.evaluate(() => window.outerWidth)).toBe(1280)

    const rail = dm.getByRole('navigation', { name: 'Tools' })
    const button = (name: string) => rail.getByRole('button', { name, exact: true })
    await expect.poll(() => rail.evaluate((r) => r.scrollHeight - r.clientHeight)).toBe(0)
    const help = await button('Help').boundingBox()
    expect(help!.y + help!.height).toBeLessThanOrEqual(await dm.evaluate(() => window.innerHeight))

    // The window title carries the Project's name and save status.
    await expect(dm).toHaveTitle('Forest ruins — All changes saved')

    // The Combat Tracker: its button and T.
    const tracker = dm.getByRole('complementary', { name: 'Combat Tracker' })
    const trackerOpen = await tracker.isVisible()
    await button('Combat Tracker').click()
    await expect(tracker).toBeVisible({ visible: !trackerOpen })
    await dm.keyboard.press('t')
    await expect(tracker).toBeVisible({ visible: trackerOpen })

    // The Library: its button and L.
    const library = dm.getByRole('complementary', { name: 'Library' })
    await button('Library').click()
    await expect(library).toBeVisible()
    await expect(button('Library')).toHaveAttribute('aria-pressed', 'true')
    await dm.locator('.map-host canvas').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('l')
    await expect(library).toBeHidden()

    // Player Screen and File open their dialogs.
    await button('Player Screen').click()
    await expect(dm.getByRole('dialog', { name: 'Player Screen' })).toBeVisible()
    await dm.keyboard.press('Escape')
    await button('File').click()
    await expect(dm.getByRole('dialog', { name: 'File' })).toBeVisible()
    await dm.keyboard.press('Escape')
  }))
