// PROTOTYPE (#315): walks the Note Pins prototype and takes its screenshots into NOTE_PINS_SHOTS (or skips them).
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { mapFit, settled, showPlayerScreen, windowFor, withApp } from './electronApp'

const shots = process.env.NOTE_PINS_SHOTS
const shot = (page: Page, name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : Promise.resolve(Buffer.from('')))

test('Note Pins prototype: pin, open, show, resize and Send (#315)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-pins-'))
  cpSync('prototypes/note-pins/notes', folder, { recursive: true })
  try {
    await withApp(async (app, dm) => {
      const png = [...readFileSync('prototypes/demo-map.png')]
      await dm.evaluate(
        async ({ bytes, path }) => {
          const api = window.dndSplitter
          // The docked drawer as wide as the right panel, so the Map stays fitted when it opens.
          await api.setPanelWidth('notesDrawer', 330)
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Forest ruins' })
          await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 40, offsetX: 0, offsetY: 0 } })
          // The west two-thirds revealed; the east third (where the old map lands) stays under Fog.
          const area = await api.dispatch({ type: 'addArea', name: 'Clearing', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 800, y: 800 } }] })
          if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
          await api.dispatch({ type: 'rotatePlayerViewport', rotation: 90 })
          await api.dispatch({ type: 'zoomPlayerViewport', zoom: 0.5 })
          await api.dispatch({ type: 'centrePlayerViewport', centre: { x: 660, y: 430 } })
          await api.dispatch({ type: 'setNotesFolder', path })
        },
        { bytes: png, path: folder },
      )
      await showPlayerScreen(dm)
      const player = await windowFor(app, 'player.html')
      await dm.getByRole('button', { name: /^Send/ }).click()

      await dm.getByRole('button', { name: 'Notes', exact: true }).click()
      const tree = dm.getByRole('complementary', { name: 'Notes' }).getByRole('list', { name: 'Notes folder' })
      await expect(tree.getByRole('button', { name: 'The ruined hall' })).toBeVisible()
      const fit = await mapFit(dm, 1200, 800)

      const dragTo = async (name: string, at: { x: number; y: number }, screenshot?: string) => {
        await tree.getByRole('button', { name, exact: true }).hover()
        await dm.mouse.down()
        const to = fit.onPage(at.x, at.y)
        await dm.mouse.move(to.x - 40, to.y - 20, { steps: 8 })
        await dm.mouse.move(to.x, to.y, { steps: 4 })
        if (screenshot) await shot(dm, screenshot)
        await dm.mouse.up()
        await expect(dm.getByRole('button', { name: `Note Pin ${name.replace(/\.md$/, '')}` })).toBeVisible()
      }
      await dragTo('The ruined hall', { x: 600, y: 250 }, '2-dragging-a-note-onto-the-map')
      await dragTo('Letter from the lord', { x: 330, y: 560 })
      await dragTo('Old map of the ruins.png', { x: 980, y: 300 })
      await dragTo('Bob the Barkeep', { x: 160, y: 200 })
      await dm.mouse.move(5, 5)
      await shot(dm, '1-pins-on-the-map')

      const letter = dm.getByRole('button', { name: 'Note Pin Letter from the lord' })
      await letter.hover()
      await expect(letter.getByRole('button', { name: 'Open in the side drawer' })).toBeVisible()
      await shot(dm, '3-hover-split-button')

      // Close the drawer so the Map has the room.
      await dm.getByRole('button', { name: 'Close Notes' }).click()
      await letter.hover()
      await letter.getByRole('button', { name: /Open$/ }).click()
      const win = dm.getByRole('region', { name: 'Note window Letter from the lord' })
      await expect(win.getByRole('heading', { level: 1 })).toHaveText('A letter')
      await dm.mouse.move(5, 5)
      await shot(dm, '4-floating-note-window')

      await win.getByRole('button', { name: 'Show to players' }).click()
      await expect(dm.getByLabel('Card Letter from the lord, shown to players')).toBeVisible()
      // The old map: open it in the same (shared) window and show it too.
      const oldMap = dm.getByRole('button', { name: 'Note Pin Old map of the ruins.png' })
      await oldMap.hover()
      await oldMap.getByRole('button', { name: /Open$/ }).click()
      await dm.getByRole('region', { name: 'Note window Old map of the ruins.png' }).getByRole('button', { name: 'Show to players' }).click()
      await dm.getByRole('region', { name: 'Note window Old map of the ruins.png' }).getByRole('button', { name: 'Close' }).click()
      // Grow the old map's card by its corner.
      const handle = dm.getByLabel('Card Old map of the ruins.png, shown to players').getByRole('separator', { name: 'Resize the card' })
      const box = (await handle.boundingBox())!
      await dm.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await dm.mouse.down()
      await dm.mouse.move(box.x + 60, box.y + 40, { steps: 6 })
      await dm.mouse.up()
      await dm.mouse.move(5, 5)
      await settled(dm)
      await shot(dm, '5-shown-card-outline-with-resize-handle')

      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect.poll(() => player.evaluate(() => window.__playerModel?.noteCards?.length)).toBe(2)
      await player.waitForTimeout(1500)
      await shot(player, '6-player-screen-two-cards-turned-like-token-labels')
      await shot(dm, '7-dm-screen-after-send')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
