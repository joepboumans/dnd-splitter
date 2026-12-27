import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import type { AppStatus } from '../src/shared/api'
import { apart, bottom, box, inside, right } from './boxes'
import { combatColumn, combatColumnCard, combatColumnResizer, detailsTab, hotbar, openTurnSection, selectedDetails, selectedDetailsBox, sendBox, turnBox, turnSection } from './dmPanels'
import { DRAGON, fight, row, tracker, twoConditions } from './dragonFight'
import { mapFollowed, resizeDm, withApp } from './electronApp'
import { onScreen } from './pixels'

// The Combat column starts at 340 px and is dragged from 280 px until just before the Hotbar; the app remembers the width the DM
// chose, and a smaller window narrows it only on screen (#392).

const shots = process.env.E2E_SHOTS
const shot = async (dm: Page, name: string) => {
  if (shots) await dm.screenshot({ path: `${shots}/${name}.png` })
}
const width = async (dm: Page) => (await box(tracker(dm))).width
/** How wide the column can be on this page, which is narrower than its window by the frame: 10 px of Map before the Hotbar, in the middle. */
const widestNow = async (dm: Page) => {
  const [card, bar, innerWidth] = [await box(combatColumnCard(dm)), await box(hotbar(dm)), await dm.evaluate(() => window.innerWidth)]
  const edges = card.x + card.width - (await width(dm))
  return Math.floor((innerWidth - bar.width) / 2 - 10 - edges)
}
const mapAt = async (dm: Page) => {
  await mapFollowed(dm)
  return onScreen(dm, [{ x: 0, y: 0 }, { x: 1200, y: 800 }])
}

/** Drags the right edge by `dx`, calling `during` before letting go. */
async function dragEdge(dm: Page, dx: number, during?: () => Promise<void>) {
  const b = await box(combatColumnResizer(dm))
  const [x, y] = [b.x + b.width / 2, b.y + 60]
  await dm.mouse.move(x, y)
  await dm.mouse.down()
  await dm.mouse.move(x + dx / 2, y, { steps: 4 })
  await dm.mouse.move(x + dx, y, { steps: 4 })
  await during?.()
  await dm.mouse.up()
}

/** The column ends before the Hotbar, which stands whole in the middle of the window where the column leaves it there, over nothing. */
async function expectClearOfHotbar(dm: Page, { middle = true } = {}) {
  await expect.poll(async () => {
    const [column, bar, innerWidth] = [await box(combatColumnCard(dm)), await box(hotbar(dm)), await dm.evaluate(() => window.innerWidth)]
    return { gap: bar.x - right(column) >= 9, middle: !middle || Math.abs(bar.x + bar.width / 2 - innerWidth / 2) < 1, whole: right(bar) <= innerWidth }
  }).toEqual({ gap: true, middle: true, whole: true })
}

for (const [w, h] of [[1280, 800], [1920, 1080]])
  test(`the Combat column starts at 340 px, is dragged from 280 px until just before the Hotbar in a ${w}x${h} window without moving the Map, and keeps its width after a restart`, async () => {
    const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-column-'))
    // As the version before left it: the Combat Tracker's own width, which is not this one's.
    writeFileSync(join(userData, 'settings.json'), JSON.stringify({ tourSeen: true, panelWidths: { rightPanel: 330, libraryDrawer: 400, notesDrawer: 0, combatTracker: 600 } }))
    let widest = 0
    try {
      await withApp(async (app, dm) => {
        await fight(app, dm, w, h)
        widest = await widestNow(dm)
        expect(await width(dm)).toBe(340)
        expect((await box(turnBox(dm))).width).toBe(340)
        await expect(combatColumnResizer(dm)).toHaveAttribute('aria-valuemax', String(widest))
        await shot(dm, `first-${w}`)

        const map = await mapAt(dm)
        await dragEdge(dm, 900, async () => {
          await expect.poll(() => width(dm)).toBe(widest)
          expect(await mapAt(dm), 'while dragging').toEqual(map)
          await expectClearOfHotbar(dm)
        })
        // The Hotbar's margin is all there is between them.
        expect((await box(hotbar(dm))).x - right(await box(combatColumnCard(dm)))).toBeLessThan(11)
        for (const other of [hotbar(dm), dm.locator('.map-tabs'), sendBox(dm), dm.locator('.dock')]) expect(apart(await box(combatColumnCard(dm)), await box(other))).toBe(true)
        expect(await mapAt(dm)).toEqual(map)
        await shot(dm, `widest-${w}`)

        await dragEdge(dm, -900, async () => {
          await expect.poll(() => width(dm)).toBe(280)
          expect(await mapAt(dm), 'while dragging').toEqual(map)
        })
        await dragEdge(dm, 70)
        await expect.poll(() => width(dm)).toBe(350)
        // The arrow keys move the edge too, and stop where dragging does.
        await combatColumnResizer(dm).focus()
        await expect(async () => {
          await dm.keyboard.press('ArrowRight')
          expect(await width(dm)).toBe(widest)
        }).toPass({ intervals: [50] })
        await dm.keyboard.press('ArrowRight')
        await expect.poll(() => width(dm)).toBe(widest)
        await dm.keyboard.press('ArrowLeft')
        await expect.poll(() => width(dm)).toBe(widest - 20)
        expect(await mapAt(dm)).toEqual(map)
      }, userData)
      await withApp(async (app, dm) => {
        // The Project opens again, in its Combat.
        await resizeDm(app, dm, w, h)
        await expect(turnBox(dm)).toBeVisible()
        await expect.poll(() => width(dm)).toBe(widest - 20)
        // The other panels' widths were not touched.
        const status = await dm.evaluate(() => new Promise<AppStatus>((done) => {
          const stop = window.dndSplitter.onStatus((s) => (stop(), done(s)))
          window.dndSplitter.ready()
        }))
        expect(status.panelWidths).toEqual({ rightPanel: 330, libraryDrawer: 400, notesDrawer: 0, combatColumn: widest - 20 })
      }, userData)
    } finally {
      rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    }
  })

test('a smaller window narrows the Combat column on screen, clear of the Hotbar, and it gets its chosen width back with the room', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-column-'))
  const at = async (app: ElectronApplication, dm: Page, size: [number, number], expected: number | 'widest') => {
    await resizeDm(app, dm, ...size)
    await expect.poll(async () => (await width(dm)) - (expected === 'widest' ? await widestNow(dm) : expected), { message: size.join('x') }).toBe(0)
    await expectClearOfHotbar(dm, { middle: size[0] >= 1280 })
  }
  try {
    await withApp(async (app, dm) => {
      await fight(app, dm, 1920, 1080)
      await dragEdge(dm, 260)
      await expect.poll(() => width(dm)).toBe(600)
      await at(app, dm, [1280, 800], 'widest')
      await shot(dm, 'narrowed-1280')
      await at(app, dm, [1000, 700], 280)
      // Trying the edge where there is no more room is not a choice, nor is moving it and putting it back.
      await at(app, dm, [1280, 800], 'widest')
      await dragEdge(dm, 200)
      await at(app, dm, [1920, 1080], 600)
      await at(app, dm, [1280, 800], 'widest')
    }, userData)
    await withApp(async (app, dm) => {
      await expect(turnBox(dm)).toBeVisible()
      await at(app, dm, [1280, 800], 'widest')
      await at(app, dm, [1920, 1080], 600)
    }, userData)
  } finally {
    rmSync(userData, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
  }
})

/** What is wrong with the texts and controls in `part`: over each other, out of it sideways, or cut off without an "…". */
const wrong = (part: Locator): Promise<string[]> =>
  part.evaluate((root) => {
    const found: string[] = []
    const all = root.getBoundingClientRect()
    const shown = [...root.querySelectorAll<HTMLElement>('*')].flatMap((e) => {
      const own = [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())
      if (!(own || e.matches('input, select')) || e.closest('svg') || getComputedStyle(e).opacity === '0' || !e.checkVisibility()) return []
      const r = e.getBoundingClientRect()
      const what = `${e.className || e.tagName} "${e.textContent!.trim().slice(0, 30)}"`
      // What an "…" cuts short ends at the box that cuts it.
      let dots: HTMLElement | null = e
      while (dots && dots !== root && getComputedStyle(dots).textOverflow !== 'ellipsis') dots = dots.parentElement
      if (dots && dots !== root) return dots === e ? [{ e, r, what }] : []
      if (r.left < all.left - 1 || r.right > all.right + 1) found.push(`${what} sticks out`)
      if (getComputedStyle(e).display !== 'inline' && (e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 2) && !e.matches('input')) found.push(`${what} is cut off`)
      return [{ e, r, what }]
    })
    for (const [i, a] of shown.entries())
      for (const b of shown.slice(i + 1)) {
        if (a.e.contains(b.e) || b.e.contains(a.e)) continue
        const [x, y] = [Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left), Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)]
        if (x > 1 && y > 1) found.push(`${a.what} and ${b.what} overlap by ${Math.round(x)} x ${Math.round(y)}`)
      }
    return found
  })

test('nothing in the Turn box or the Details overlaps or is cut at 280, 340 px and the widest, where whole names and action lines fit', () =>
  withApp(async (app, dm) => {
    await fight(app, dm, 1920, 1080).then((ids) => twoConditions(dm, ids))
    const cut = (l: Locator) => l.evaluate((e) => e.scrollWidth > e.clientWidth + 1)
    const name = row(dm, DRAGON).locator('.row-name')
    const line = turnSection(dm, 'Actions').locator('.turn-line-text').first()
    const widest = await widestNow(dm)
    for (const to of [280, 340, widest]) {
      await dragEdge(dm, to - (await width(dm)))
      await expect.poll(() => width(dm)).toBe(to)
      for (const section of ['Traits', 'Legendary', 'Lair'] as const) await openTurnSection(dm, section)
      expect(await wrong(turnBox(dm)), `Turn box at ${to}`).toEqual([])
      if (to !== 340) expect([await cut(name), await cut(line)], `the Dragon's name and first Action at ${to}`).toEqual(to === widest ? [false, false] : [true, true])
      await shot(dm, `turn-${to}`)
      await row(dm, 'Goblin 1').locator('.row-name').click()
      await expect(detailsTab(dm)).toHaveText('Goblin 1')
      expect(await wrong(selectedDetails(dm)), `Details at ${to}`).toEqual([])
      expect(inside(await box(detailsTab(dm)), await box(combatColumn(dm)))).toBe(true)
      expect(bottom(await box(selectedDetailsBox(dm)))).toBeLessThanOrEqual(bottom(await box(combatColumn(dm))))
      await shot(dm, `details-${to}`)
      await dm.keyboard.press('Escape')
    }
  }))
