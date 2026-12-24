import { expect, test } from '@playwright/test'
import { showTableViewWindow, withApp } from './electronApp'
import { solidPng } from './pngFixture'

test('the help opens from the rail and with ?, and ? closes it again', () =>
  withApp(async (_app, dm) => {
    const help = dm.getByRole('dialog', { name: 'Help' })
    const button = dm.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Help', exact: true })

    // The help button is not a tool: the rail still has its tools, and Select stays the active one.
    await button.click()
    await expect(help).toBeVisible()
    for (const section of ['Tools', 'General', 'Table View rectangle and Table Zoom', 'Areas', 'Effect Markers', 'Tokens', 'Combat', 'View', 'Table View window']) {
      await expect(help.getByRole('heading', { name: section, exact: true })).toBeVisible()
    }
    await expect(help.getByRole('row', { name: /^▾ or right-click a Map tab .*Map Pieces….*Calibrate…/ })).toBeVisible()
    await expect(help.getByRole('row', { name: /^Right-click \(Map Pieces\) Turn/ })).toBeVisible()
    await expect(help.getByRole('row', { name: /^(I|C|R \/ Shift\+R)\b/ })).toHaveCount(0)
    await expect(help.getByRole('row', { name: /^N Next turn/ })).toBeVisible()
    await expect(help.getByRole('row', { name: /^T Open or close the Combat Tracker/ }).first()).toBeVisible()
    await dm.mouse.click(5, 300)
    await expect(help).toBeHidden()

    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('?')
    await expect(help).toBeVisible()
    await dm.keyboard.press('?')
    await expect(help).toBeHidden()
  }))

test('with the help open, Esc only closes it and Enter does not Send', () =>
  withApp(async (_app, dm) => {
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Help' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addArea', name: 'Crypt', shapes: [{ kind: 'rectangle', from: { x: 350, y: 350 }, to: { x: 630, y: 630 } }] })
    }, png)
    await showTableViewWindow(dm)
    const sidebar = dm.locator('.sidebar')
    const help = dm.getByRole('dialog', { name: 'Help' })
    const send = dm.getByRole('button', { name: /^Send/ })

    await sidebar.getByRole('region', { name: 'Areas', exact: true }).getByText('Crypt').click()
    const selected = sidebar.getByRole('region', { name: 'Selected Area' })
    await expect(selected).toBeVisible()

    await dm.keyboard.press('?')
    await expect(help).toBeVisible()
    await dm.keyboard.press('Enter')
    await expect(send).toBeEnabled()

    await dm.keyboard.press('Escape')
    await expect(help).toBeHidden()
    await expect(selected).toBeVisible()
    await expect(send).toBeEnabled()
  }))

test('a dialog draws above the Combat Tracker header, the Map tabs, the Library drawer, the Turn box and the Send box (#215)', () =>
  withApp(async (_app, dm) => {
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
      await api.dispatch({ type: 'startCombat' })
    }, png)
    await expect(dm.getByRole('complementary', { name: 'Combat Tracker' })).toBeVisible()
    await dm.getByRole('button', { name: 'Library', exact: true }).click()
    await expect(dm.getByRole('complementary', { name: 'Library' })).toBeVisible()
    // The Library takes the right panel's place, so the Map and its Turn box make room instead of covering it.
    const drawerLeft = (await dm.getByRole('complementary', { name: 'Library' }).boundingBox())!.x
    const turnBox = (await dm.locator('.turn-box').boundingBox())!
    expect(turnBox.x + turnBox.width).toBeLessThanOrEqual(drawerLeft)

    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('?')
    const help = dm.getByRole('dialog', { name: 'Help' })
    await expect(help).toBeVisible()

    // Each panel's centre hit-tests to the dialog's backdrop, not to the panel.
    const hits = await dm.evaluate(() => {
      const backdrop = document.querySelector('.modal-backdrop')!
      return ['.tracker-header', '.map-tabs', '.library-drawer', '.turn-box', '.send-box'].map((selector) => {
        const el = document.querySelector(selector)
        if (!el) return `${selector} missing`
        const r = el.getBoundingClientRect()
        return `${selector} ${backdrop.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) ? 'covered' : 'on top'}`
      })
    })
    expect(hits).toEqual(['.tracker-header covered', '.map-tabs covered', '.library-drawer covered', '.turn-box covered', '.send-box covered'])
    // The dialog's heading is the topmost element at its own position.
    const topmost = await help.getByRole('heading', { name: 'Help', level: 2 }).evaluate((h) => {
      const r = h.getBoundingClientRect()
      return h.contains(document.elementFromPoint(r.left + 4, r.top + r.height / 2))
    })
    expect(topmost).toBe(true)
  }))
