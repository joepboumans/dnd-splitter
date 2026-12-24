import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { mapFit, showTableViewWindow, windowFor, withApp } from './electronApp'
import { dmPixel, pixelsAt } from './pixels'
import { solidPng } from './pngFixture'

/** A green 600 x 400 Map with a red 24 px mark centred on (150, 100), all of it revealed. */
const MARK = { x: 150, y: 100 }
const markedMap = () => [...solidPng(600, 400, [60, 90, 60], (x, y) => (Math.abs(x - MARK.x) < 12 && Math.abs(y - MARK.y) < 12 ? [220, 30, 30] : undefined))]

/** Where the pin's tip is on the page: its layer's corner plus the pin's left and top. */
const pinTip = (dm: Page) =>
  dm.getByRole('button', { name: 'Note Pin Cave' }).evaluate((el: HTMLElement) => {
    const r = el.parentElement!.getBoundingClientRect()
    return { x: r.left + parseFloat(el.style.left), y: r.top + parseFloat(el.style.top) }
  })

/** The Map's colour under the pin's tip and under its Handout outline's middle, with the HTML layer out of the way. */
async function underPin(dm: Page): Promise<{ tip: string; card: string }> {
  const tip = await pinTip(dm)
  const card = await dm.getByRole('group', { name: 'Handout Cave' }).evaluate((el) => {
    const b = el.getBoundingClientRect()
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 }
  })
  await dm.evaluate(() => document.querySelector<HTMLElement>('.note-pins-layer')!.style.setProperty('visibility', 'hidden'))
  const colour = async (at: { x: number; y: number }) => {
    const [r, g] = await dmPixel(dm, at)
    return r > 150 && g < 80 ? 'mark' : `rgb ${r},${g} at ${Math.round(at.x)},${Math.round(at.y)}`
  }
  const out = { tip: await colour(tip), card: await colour(card) }
  await dm.evaluate(() => document.querySelector<HTMLElement>('.note-pins-layer')!.style.removeProperty('visibility'))
  return out
}

for (const scale of [1, 1.5]) test(`at display scaling ${scale}: a Note Pin and its Handout outline stay on their Map spot through pan, zoom, arrow keys, the Notes drawer and a window resize`, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-pins-follow-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  try {
    await withApp(async (app, dm) => {
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      await dm.evaluate(
        async ({ path, png, mark }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
          const all = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 600, y: 400 } }] })
          if (all.ok) await api.dispatch({ type: 'setRevealed', areaIds: [all.result.createdId!], revealed: true })
          const pin = await api.dispatch({ type: 'addNotePin', path: 'Cave.md', x: mark.x, y: mark.y })
          if (pin.ok) await api.dispatch({ type: 'showHandout', pinId: pin.result.createdId!, width: 60 })
        },
        { path: folder, png: markedMap(), mark: MARK },
      )
      await expect(dm.getByRole('group', { name: 'Handout Cave' })).toBeVisible()
      const fit = await mapFit(dm, 600, 400)
      const onMark = { tip: 'mark', card: 'mark' }
      await expect.poll(() => underPin(dm), { message: 'as placed' }).toEqual(onMark)

      // Drag-pan with each button that pans in Select, from empty Map.
      for (const [button, dx, dy] of [['middle', -90, -50], ['right', 120, 70], ['left', -40, 20]] as const) {
        const from = fit.onPage(450, 300)
        await dm.mouse.move(from.x, from.y)
        await dm.mouse.down({ button })
        await dm.mouse.move(from.x + dx, from.y + dy, { steps: 8 })
        await dm.mouse.up({ button })
        await expect.poll(() => underPin(dm), { message: `${button}-drag pan` }).toEqual(onMark)
      }

      // Wheel zoom in and out, away from the pin.
      const tip = await pinTip(dm)
      await dm.mouse.move(tip.x + 60, tip.y + 40)
      await dm.mouse.wheel(0, -400)
      await expect.poll(() => underPin(dm), { message: 'zoom in' }).toEqual(onMark)
      await dm.mouse.wheel(0, 250)
      await expect.poll(() => underPin(dm), { message: 'zoom out' }).toEqual(onMark)

      // Arrow keys with nothing selected pan the view.
      await dm.locator('body').click({ position: { x: 5, y: 5 } })
      await dm.keyboard.press('ArrowLeft')
      await dm.keyboard.press('ArrowUp')
      await expect.poll(() => underPin(dm), { message: 'arrow keys' }).toEqual(onMark)

      // The Notes drawer docked beside the Map narrows its host, and closing it widens it again.
      const notes = dm.getByRole('button', { name: 'Notes', exact: true })
      await notes.click()
      await expect(dm.getByRole('complementary', { name: 'Notes' })).toBeVisible()
      await expect.poll(() => underPin(dm), { message: 'drawer open' }).toEqual(onMark)
      await notes.click()
      await expect.poll(() => underPin(dm), { message: 'drawer closed' }).toEqual(onMark)

      // The window resized.
      await app.evaluate(({ BrowserWindow }) => {
        const w = BrowserWindow.getAllWindows().find((b) => b.webContents.getURL().includes('dm.html'))!
        const [width, height] = w.getSize()
        w.setSize(width - 200, height - 120)
      })
      await expect.poll(() => underPin(dm), { message: 'window resized' }).toEqual(onMark)

      // Dragging the Handout outline, near its left edge, moves the card by as much; its pin stays (#324).
      // Near the edge: when the Map is zoomed out (a small screen) the pin covers the card's middle.
      const before = await pinTip(dm)
      const outline = dm.getByRole('group', { name: 'Handout Cave' })
      const box = (await outline.boundingBox())!
      await dm.mouse.move(box.x + box.width * 0.1, box.y + box.height * 0.6)
      await dm.mouse.down()
      await dm.mouse.move(box.x + box.width * 0.1 + 50, box.y + box.height * 0.6 + 30, { steps: 6 })
      await dm.mouse.up()
      await expect.poll(async () => {
        const now = (await outline.boundingBox())!
        return [Math.round(now.x - box.x), Math.round(now.y - box.y)]
      }).toEqual([50, 30])
      expect(await pinTip(dm)).toEqual(before)
      await expect(dm.getByRole('dialog', { name: /^Note window/ })).toHaveCount(0)
    }, undefined, { scale })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('a shown Note Pin\'s card is over its Map spot on the Table View window at every Table View rectangle rotation and Player Zoom', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-pins-player-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  try {
    await withApp(async (app, dm) => {
      await expect(dm.locator('.map-host canvas')).toBeVisible()
      await dm.evaluate(
        async ({ path, png, mark }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(png), name: 'Cave' })
          await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 } })
          const all = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 600, y: 400 } }] })
          if (all.ok) await api.dispatch({ type: 'setRevealed', areaIds: [all.result.createdId!], revealed: true })
          // Off the Table View rectangle's centre, so a wrong turn or zoom moves the card off the mark.
          await api.dispatch({ type: 'centreTableViewRect', centre: { x: mark.x + 60, y: mark.y + 40 } })
          const pin = await api.dispatch({ type: 'addNotePin', path: 'Cave.md', x: mark.x, y: mark.y })
          if (pin.ok) await api.dispatch({ type: 'showHandout', pinId: pin.result.createdId!, width: 40 })
        },
        { path: folder, png: markedMap(), mark: MARK },
      )
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      const card = player.locator('#handouts .handout-card')
      for (const zoom of [1, 1.5]) {
        for (const rotation of [0, 90, 180, 270] as const) {
          await dm.evaluate(
            async ({ rotation, zoom }) => {
              await window.dndSplitter.dispatch({ type: 'rotateTableViewRect', rotation })
              await window.dndSplitter.dispatch({ type: 'zoomTableViewRect', zoom })
            },
            { rotation, zoom },
          )
          await dm.getByRole('button', { name: /^Send/ }).click()
          await expect.poll(() => player.evaluate(() => [window.__playerModel?.tableViewRect.rotation, window.__playerModel?.tableViewRect.zoom])).toEqual([rotation, zoom])
          await expect(card).toHaveCount(1)
          const underCard = async () => {
            const b = (await card.boundingBox())!
            await player.evaluate(() => document.getElementById('handouts')!.style.setProperty('visibility', 'hidden'))
            const [[r, g]] = await pixelsAt(player, dm, [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }])
            await player.evaluate(() => document.getElementById('handouts')!.style.removeProperty('visibility'))
            return r > 150 && g < 80 ? 'mark' : `rgb ${r},${g}`
          }
          await expect.poll(underCard, { message: `rotation ${rotation}, zoom ${zoom}` }).toBe('mark')
        }
      }
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
