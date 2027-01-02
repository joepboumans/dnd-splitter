import { expect, test } from '@playwright/test'
import { helpDialog, openOnThisMap, onThisMap, openVault, panelButton, selectArea } from './dmPanels'
import { showTableViewWindow, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

test('the help opens from the Dock and with ?, and ? closes it again', () =>
  withApp(async (_app, dm) => {
    const help = helpDialog(dm)
    const button = panelButton(dm, 'Help')

    // The help button is not a tool: the Hotbar still has its tools, and Select stays the active one.
    await button.click()
    await expect(help).toBeVisible()
    for (const section of ['Tools', 'General', 'Story Board', 'Table View rectangle and Table Zoom', 'Areas', 'Effect Markers', 'Tokens', 'Combat', 'View', 'Table View window']) {
      await expect(help.getByRole('heading', { name: section, exact: true })).toBeVisible()
    }
    await expect(help.getByRole('row', { name: /^▾ or right-click a Map tab .*Map Pieces….*Calibrate…/ })).toBeVisible()
    await expect(help.getByRole('row', { name: /^Right-click \(Map Pieces\) Turn/ })).toBeVisible()
    await expect(help.getByRole('row', { name: /^(I|C|R \/ Shift\+R)\b/ })).toHaveCount(0)
    await expect(help.getByRole('row', { name: /^N Next turn/ })).toBeVisible()
    await expect(help.getByRole('row', { name: /^Open sheet .*Click a spell to read it, also one that the Combat options leave out/ })).toBeVisible()
    if (shots) await help.getByRole('row', { name: /^Open sheet / }).screenshot({ path: `${shots}/help-open-sheet.png` })
    await expect(help.getByRole('row', { name: /^T Open or close the Combat Tracker/ }).first()).toBeVisible()
    for (const row of [/^New Story Board /, /^Tools at the left \(Story Board\) .*the Note stays/, /^Right-click an empty spot, .*Shift\+F10 .*\(Story Board\) /, /^Right-click a card, .*Shift\+F10 .*\(Story Board\) /, /^Paste a web address \(Story Board\) /, /^Drag from the Vault \(Story Board\) /, /^Double-click an empty spot \(Story Board\) /, /^Double-click a card \/ Enter on a picked one \(Story Board\) .*window of its own/, /^Click outside the card \/ Esc while you type \(Story Board\) .*stays open/, /^Ctrl\+Z while you type \(Story Board\) /, /^Click \/ Shift\+drag \(Story Board\) /, /^Drag a card /, /^Drag a corner of a picked card /, /^Mouse wheel \/ Ctrl\+wheel \(Story Board\) .*picked card/, /^Arrow keys \(Story Board\) /, /^Tab \/ Shift\+Tab \(Story Board\) /, /^Del \(Story Board\) .*Notes stay/, /^Ctrl\+Z \/ Ctrl\+Shift\+Z \(Story Board\) /, /^Esc \(Story Board\) /])
      await expect(help.getByRole('row', { name: row })).toHaveCount(1)
    if (shots) {
      await help.getByRole('row', { name: /^Arrow keys \(Story Board\)/ }).scrollIntoViewIfNeeded()
      await dm.screenshot({ path: `${shots}/help-story-board.png` })
    }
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
    const help = helpDialog(dm)
    const send = dm.getByRole('button', { name: /^Send/ })

    const selected = await selectArea(dm, 'Crypt')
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

test('a dialog draws above the Combat Tracker header, the Map tabs, On this Map, the Vault, the Turn box and the Send box (#215)', () =>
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
    await openVault(dm)
    await openOnThisMap(dm)
    // On this Map opens under the Dock, clear of the Turn box.
    const listLeft = (await onThisMap(dm).boundingBox())!.x
    const turnBox = (await dm.locator('.turn-box').boundingBox())!
    expect(turnBox.x + turnBox.width).toBeLessThanOrEqual(listLeft)

    await dm.locator('body').click({ position: { x: 5, y: 5 } })
    await dm.keyboard.press('?')
    const help = helpDialog(dm)
    await expect(help).toBeVisible()

    // Each panel's centre hit-tests to the dialog's backdrop, not to the panel.
    const hits = await dm.evaluate(() => {
      const backdrop = document.querySelector('.modal-backdrop')!
      return ['.tracker-header', '.map-tabs', '.under-dock', '.vault', '.turn-box', '.send-box'].map((selector) => {
        const el = document.querySelector(selector)
        if (!el) return `${selector} missing`
        const r = el.getBoundingClientRect()
        return `${selector} ${backdrop.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) ? 'covered' : 'on top'}`
      })
    })
    expect(hits).toEqual(['.tracker-header covered', '.map-tabs covered', '.under-dock covered', '.vault covered', '.turn-box covered', '.send-box covered'])
    // The dialog's heading is the topmost element at its own position.
    const topmost = await help.getByRole('heading', { name: 'Help', level: 2 }).evaluate((h) => {
      const r = h.getBoundingClientRect()
      return h.contains(document.elementFromPoint(r.left + 4, r.top + r.height / 2))
    })
    expect(topmost).toBe(true)
  }))
