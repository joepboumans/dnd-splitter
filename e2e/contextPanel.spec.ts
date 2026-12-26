import { expect, test } from '@playwright/test'
import { openOnThisMap, pickTool, toolOptions, underDock } from './dmPanels'
import { mapFit, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('On this Map shows the Areas and Effect Markers lists, and the selected Areas in their place; the tool options show above the Hotbar', () =>
  withApp(async (_app, dm) => {
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Context panel' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Entrance hall', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 280, y: 210 } }] })
      await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 350, y: 350 }, to: { x: 630, y: 630 } }] })
      await api.dispatch({ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 350, y: 70 }, sizeFt: 15, widthFt: 5 } })
    }, png)
    await openOnThisMap(dm)
    const region = (name: string) => underDock(dm).getByRole('region', { name, exact: true })

    // Select tool, nothing selected: both lists, with reveal toggles and Unsent tags on Areas.
    await expect(region('Areas')).toBeVisible()
    await expect(region('Effect Markers')).toBeVisible()
    await expect(region('Areas').getByRole('button', { name: 'Reveal Crypt' })).toBeVisible()
    await expect(region('Areas').getByText('unsent')).toHaveCount(2)
    // Effect Markers reach players live, so they are never unsent.
    await expect(region('Effect Markers').getByText('unsent')).toHaveCount(0)
    await expect(region('Effect Markers').getByText('Cone · 15 ft')).toBeVisible()

    // The Effect Markers list hides an Effect Marker from players in one click, without selecting it; Undo shows it again.
    const markers = region('Effect Markers')
    await expect(markers.getByRole('button', { name: 'Hide Cone from players' })).toHaveAttribute('title', 'Shown to players: click to hide')
    await markers.getByRole('button', { name: 'Hide Cone from players' }).click()
    await expect(markers.getByRole('button', { name: 'Show Cone to players' })).toHaveAttribute('title', 'Hidden from players: click to show')
    await expect(dm.getByRole('region', { name: 'Selected Effect Marker' })).toHaveCount(0)
    await expect(markers.getByText('hidden', { exact: true })).toHaveCount(0)
    await dm.getByRole('button', { name: 'Undo', exact: true }).click()
    await expect(markers.getByRole('button', { name: 'Hide Cone from players' })).toBeVisible()

    // One Area selected: its name, Reveal/Hide, rename, delete and Shapes; the lists step aside.
    await region('Areas').getByText('Crypt').click()
    const area = region('Selected Area')
    await expect(area.getByRole('heading', { name: 'Crypt' })).toBeVisible()
    await expect(region('Areas')).toHaveCount(0)
    await area.getByRole('button', { name: 'Reveal Crypt' }).click()
    await expect(area.getByRole('button', { name: 'Hide Crypt' })).toBeVisible()
    // Delete Area asks in the in-app dialog (#139); Cancel keeps the Area.
    await area.getByRole('button', { name: 'Delete Area' }).click()
    await expect(dm.getByRole('alertdialog')).toContainText('Delete the Area “Crypt”?')
    await dm.getByRole('alertdialog').getByRole('button', { name: 'Cancel' }).click()
    await expect(dm.getByRole('alertdialog')).toHaveCount(0)
    await expect(area.getByRole('list', { name: 'Shapes' }).getByRole('listitem')).toHaveCount(1)
    await area.getByRole('button', { name: 'Rename' }).click()
    await area.getByRole('textbox', { name: 'Area name' }).fill('Old crypt')
    await dm.keyboard.press('Enter')
    await expect(area.getByRole('heading', { name: 'Old crypt' })).toBeVisible()

    // A drawing tool with an Area selected says where the next Shape goes.
    await pickTool(dm, 'Rectangle')
    await expect(toolOptions(dm, 'Rectangle').getByText('Adds a Shape to Old crypt.')).toBeVisible()
    await expect(area).toBeVisible()

    // Several Areas: bulk Reveal/Hide. Shift-click the Entrance hall on the Map, at map point (140, 105).
    await pickTool(dm, 'Select')
    const hall = (await mapFit(dm)).onCanvas(140, 105)
    await dm.locator('.map-host canvas').click({ position: hall, modifiers: ['Shift'] })
    const areas = region('Selected Areas')
    await expect(areas.getByRole('heading', { name: '2 Areas selected' })).toBeVisible()
    await areas.getByRole('button', { name: 'Hide 2' }).click()
    await areas.getByRole('button', { name: 'Clear selection' }).click()
    await expect(region('Areas').getByRole('button', { name: 'Reveal Old crypt' })).toBeVisible()

    // An Effect Marker: its options and delete are in the Map box, On this Map keeps its lists.
    await region('Effect Markers').getByText('Cone · 15 ft').click()
    const marker = dm.getByRole('region', { name: 'Selected Effect Marker' })
    await expect(marker.getByRole('spinbutton').first()).toHaveValue('15')
    await expect(marker.getByRole('button', { name: 'Shown to players: click to hide' })).toBeVisible()
    await expect(marker.getByRole('button', { name: /^Delete Effect Marker/ })).toBeVisible()
    await expect(marker.getByRole('button', { name: /^Rotate 45° left/ })).toHaveAttribute('title', 'Rotate 45° left')
    await expect(region('Areas')).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(marker).toHaveCount(0)
    await expect(region('Areas')).toBeVisible()

    // Another tool: its options and hint, above the Hotbar; On this Map keeps its lists.
    await dm.getByRole('button', { name: 'Context panel menu' }).click()
    await dm.getByRole('menuitem', { name: 'Calibrate…' }).click()
    await expect(toolOptions(dm, 'Calibrate').getByText('Pixels per Square')).toBeVisible()
    await expect(region('Areas')).toBeVisible()
    await expect(toolOptions(dm, 'Calibrate').getByText('1. Click a Grid corner on the Map.')).toBeVisible()

    // Typing the battlemap's size in Squares fits the Grid: 700 px over 20 Squares is 35 px per Square.
    const calibrate = toolOptions(dm, 'Calibrate')
    await expect(calibrate.getByText('Context panel is 10 × 10 Squares (700 × 700 px)')).toBeVisible()
    await calibrate.getByLabel('Map Squares across').fill('20')
    await calibrate.getByLabel('Map Squares down').fill('20')
    await calibrate.getByRole('button', { name: 'Fit Grid' }).click()
    await expect(calibrate.getByText('Context panel is 20 × 20 Squares (700 × 700 px)')).toBeVisible()
    await expect(calibrate.getByLabel('Pixels per Square')).toHaveValue('35')
    await dm.keyboard.press('Control+z')
    await expect(calibrate.getByText('Context panel is 10 × 10 Squares (700 × 700 px)')).toBeVisible()
    await dm.keyboard.press('v')
    await toolOptions(dm, 'Table View').getByRole('button', { name: '90°' }).click()
    await expect(toolOptions(dm, 'Table View').getByRole('button', { name: '90°' })).toHaveClass(/active/)
    await dm.keyboard.press('p')
    await expect(toolOptions(dm, 'Polygon').getByText('Creates a new Area.')).toBeVisible()
    await dm.keyboard.press('m')
    await expect(toolOptions(dm, 'Sphere')).toBeVisible()
  }))
