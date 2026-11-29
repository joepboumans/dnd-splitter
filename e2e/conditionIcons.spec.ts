import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { openNarrowCombatTracker, showPlayerScreen, startCombat, windowFor, withApp } from './electronApp'
import { solidPng } from './pngFixture'

/** What a screen's Token layer draws: each Token's Condition Icons as `name:picture[:turns left]`, and every mark's label. */
const drawn = (page: Page) => page.evaluate(() => window.__tokenLayer!.inspect())

/** Makes the next file pick answer `path`, as if the DM chose it. */
const pickFile = (app: ElectronApplication, path: string) =>
  app.evaluate(({ dialog }, path) => {
    dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
  }, path)

test('Condition Icons: built-in and uploaded icons with a turns-left badge on both screens, and a replaced 5e icon', () =>
  withApp(async (app, dm) => {
    await expect(dm.locator('.map-host canvas')).toBeVisible()
    const tracker = await openNarrowCombatTracker(dm)
    const png = [...solidPng(700, 700, [60, 90, 60])]
    await dm.evaluate(async (bytes) => {
      const api = window.dndSplitter
      const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
      await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
      await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
      const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
      if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
      await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 315, y: 315 } })
    }, png)
    await showPlayerScreen(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    await expect.poll(() => player.evaluate(() => window.__playerModel?.tokens.length)).toBe(1)
    await startCombat(dm)

    await tracker.getByRole('listitem', { name: 'Goblin 1', exact: true }).locator('.row-name').click()
    const panel = dm.getByRole('region', { name: 'Detail window' })
    await panel.getByRole('button', { name: 'Conditions of Goblin 1' }).click()

    // Restrained for 2 Rounds, then the Custom Condition Hexed with an uploaded picture.
    await panel.getByRole('checkbox', { name: 'Ends after a duration' }).check()
    await panel.getByRole('spinbutton', { name: 'Rounds' }).fill('2')
    await panel.getByRole('button', { name: 'Restrained', exact: true }).click()
    await panel.getByRole('checkbox', { name: 'Ends after a duration' }).uncheck()
    const box = panel.getByRole('textbox', { name: 'New Custom Condition on Goblin 1' })
    await box.fill('Hexed')
    await box.press('Enter')
    for (const page of [dm, player]) await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:2', 'Hexed:letters']])

    const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-icon-'))
    const upload = join(folder, 'hex.png')
    writeFileSync(upload, solidPng(300, 200, [160, 40, 200]))
    await pickFile(app, upload)
    await panel.getByRole('list', { name: 'Saved Custom Conditions' }).getByRole('button', { name: 'Icon for Hexed' }).click()

    for (const page of [dm, player]) {
      // Two icons, one with a "2" badge, and no Condition dots.
      await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:2', 'Hexed:upload']])
      expect((await drawn(page)).labels).not.toContain('conditions')
    }
    // The Turn Order Strip's line for Hexed shows the same upload, as it is (ADR-0032).
    const hexed = player.getByRole('list', { name: 'Turn Order Strip' }).locator('.line', { hasText: 'Hexed' })
    await expect(hexed).toHaveText('Hexed')
    await expect.poll(() => hexed.locator('img.icon').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(128)

    // The DM replaces Prone's built-in icon, and it shows on the Token; Back to built-in restores it.
    await panel.getByRole('button', { name: 'Prone', exact: true }).click()
    await panel.getByText('Condition Icons', { exact: true }).click()
    await pickFile(app, upload)
    await panel.getByRole('button', { name: 'Icon for Prone' }).click()
    for (const page of [dm, player]) await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:2', 'Hexed:upload', 'prone:upload']])

    await panel.getByRole('button', { name: 'Back to built-in for Prone' }).click()
    for (const page of [dm, player]) await expect.poll(async () => (await drawn(page)).icons).toEqual([['restrained:built-in:2', 'Hexed:upload', 'prone:built-in']])
  }))
