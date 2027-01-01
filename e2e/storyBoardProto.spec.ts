// PROTOTYPE (#297): pictures of the Story Boards, and whether each can be worked with. E2E_SHOTS=<folder> says where they go.
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
// @ts-expect-error a plain script
import { prepare } from '../scripts/protoData.mjs'
import { noteEntry, openNotes } from './dmPanels'
import { resizeDm, withApp } from './electronApp'

const shots = process.env.E2E_SHOTS ?? 'prototypes/story-board'
const V = process.env.V ?? 'ABCD'
const shoot = async (dm: Page, name: string) => void (await dm.screenshot({ path: join(shots, `${name}.png`) }))
/** Until the board stands still: no step of its slide, or of a fade, in the last third of a second. */
const settle = async (dm: Page) => {
  const view = () => dm.evaluate(() => document.querySelector<HTMLElement>('.react-flow__viewport')?.style.transform)
  for (let was: unknown = null, now: unknown = {}; was !== now; now = await view()) {
    was = await view()
    await dm.waitForTimeout(350)
  }
}
test.describe.configure({ timeout: 90_000 })
for (const version of ['A', 'B', 'C', 'D'].filter((v) => V.includes(v)))
  test(`version ${version}`, async () => {
    mkdirSync(shots, { recursive: true })
    const data = mkdtempSync(join(tmpdir(), 'story-board-'))
    prepare(data)
    await withApp(async (app, dm) => {
      const wrong: string[] = []
      dm.on('pageerror', (e) => wrong.push(String(e)))
      dm.on('console', (m) => m.type() === 'error' && wrong.push(m.text()))
      await resizeDm(app, dm, 1600, 950)
      const board = dm.getByRole('dialog', { name: 'Story Board' })
      await expect(board).toBeVisible({ timeout: 20_000 })
      await dm.evaluate((v) => (window as unknown as { pickStoryBoard: (v: string) => void }).pickStoryBoard(v), version)
      await board.getByRole('button', { name: 'Show all' }).click()
      await settle(dm)
      await shoot(dm, `${version}1-window`)
      await board.getByRole('button', { name: 'Full screen', exact: true }).click()
      await settle(dm)
      await board.getByRole('button', { name: 'Show all' }).click()
      await settle(dm)
      await shoot(dm, `${version}2-full`)
      await steps[version](dm)
      if (version !== 'C') {
        await app.evaluate(({ clipboard }) => clipboard.writeText('https://www.example.com/moon'))
        await hands(dm, version)
      }
      await settle(dm)
      console.log(version, wrong.length ? wrong.slice(0, 6) : 'no errors')
      expect(wrong).toEqual([])
    }, data)
  })

/** What only a hand can do on the free boards: lines, drops, pasting, a box around cards. */
async function hands(dm: Page, version: string) {
  const board = dm.getByRole('dialog', { name: 'Story Board' })
  const cards = dm.locator('.react-flow__node-card')
  const lines = dm.locator('.react-flow__edge')
  await board.getByRole('button', { name: 'Show all' }).click()
  await settle(dm)
  const [hadCards, hadLines] = [await cards.count(), await lines.count()]
  const card = (name: string) => cards.filter({ hasText: name }).last()
  const draw = async (from: string, to: { x: number; y: number }) => {
    await card(from).hover()
    const dot = (await card(from).locator('.react-flow__handle-right').boundingBox())!
    await dm.mouse.move(dot.x + dot.width / 2, dot.y + dot.height / 2)
    await dm.mouse.down()
    await dm.mouse.move(to.x, to.y, { steps: 8 })
    await dm.mouse.up()
    await settle(dm)
  }
  const pane = (await dm.locator('.react-flow__pane').boundingBox())!
  // From card to card, then from a card to an empty spot.
  const bell = (await card('example.com').boundingBox())!
  await draw('Spring tide', { x: bell.x + 20, y: bell.y + bell.height / 2 })
  expect(await lines.count(), 'a line from dot to card').toBe(hadLines + 1)
  const spot = { x: pane.x + 110, y: pane.y + pane.height - 130 }
  await draw('Spring tide', spot)
  await dm.keyboard.type('What if nobody comes?')
  // The editor's own list of suggestions takes an Escape that comes at once.
  await settle(dm)
  await dm.keyboard.press('Escape')
  await settle(dm)
  expect([await cards.count(), await lines.count()], 'a joined text card').toEqual([hadCards + 1, hadLines + 2])
  await expect(card('What if nobody comes?')).toBeVisible()
  // An address pasted.
  await dm.keyboard.press('Control+v')
  await settle(dm)
  expect(await cards.count(), 'a pasted address').toBe(hadCards + 2)
  await dm.keyboard.press('Control+z')
  await settle(dm)
  expect(await cards.count()).toBe(hadCards + 1)
  // Shift and drag takes what it goes around.
  await dm.keyboard.press('Escape')
  await dm.keyboard.down('Shift')
  await dm.mouse.move(pane.x + 80, pane.y + 30)
  await dm.mouse.down()
  await dm.mouse.move(pane.x + pane.width * 0.45, pane.y + pane.height * 0.5, { steps: 8 })
  await dm.mouse.up()
  await dm.keyboard.up('Shift')
  await settle(dm)
  expect(await dm.locator('.react-flow__node-card.selected').count(), 'several picked').toBeGreaterThan(1)
  await shoot(dm, `${version}x-several`)
  await dm.keyboard.press('Escape')
  // A Note from the Vault, in the ordinary window.
  await board.getByRole('button', { name: /^(Leave|Exit|Close) full screen|Back to/ }).click()
  await settle(dm)
  await openNotes(dm)
  await expect(noteEntry(dm, 'Old Marrow')).toBeVisible()
  await shoot(dm, `${version}y-vault`)
  const b = (await dm.locator('.react-flow__pane').boundingBox())!
  await noteEntry(dm, 'Old Marrow').dragTo(dm.locator('.react-flow__pane'), { targetPosition: { x: 90, y: b.height - 80 } })
  await settle(dm)
  expect(await cards.count(), 'a Note dropped from the Vault').toBe(hadCards + 2)
  await shoot(dm, `${version}z-dropped`)
}

const steps: Record<string, (dm: Page) => Promise<void>> = {
  A: async (dm) => {
    const card = (name: string) => dm.locator('.react-flow__node-card').filter({ has: dm.locator('.sb-name', { hasText: name }) }).first()
    const ilse = card('Ilse, harbour master')
    // Drag a Frame by its title: its cards come along, and Undo brings all back.
    const spot = () => ilse.evaluate((e) => e.style.transform)
    const before = await spot()
    const title = (await dm.locator('.sb-frame-title', { hasText: 'Saltmere' }).boundingBox())!
    await dm.mouse.move(title.x + 20, title.y + 8)
    await dm.mouse.down()
    await dm.mouse.move(title.x + 60, title.y + 48, { steps: 6 })
    await dm.mouse.up()
    expect(await spot(), 'the Frame takes its card along').not.toBe(before)
    await dm.keyboard.press('Control+z')
    await expect.poll(spot, 'Undo brings it back').toBe(before)
    // Type in a Note on the board.
    await ilse.locator('.sb-body').dblclick()
    await dm.keyboard.press('Control+End')
    await dm.keyboard.type('\nShe lies about the lamp.')
    await settle(dm)
    await shoot(dm, 'A3-typing')
    await dm.keyboard.press('Escape')
    await expect(ilse.locator('.sb-read')).toContainText('She lies about the lamp.')
    // Right-click for the menus.
    await card('The Reef Witch').click({ button: 'right', position: { x: 60, y: 60 } })
    await settle(dm)
    await shoot(dm, 'A4-menu')
    await dm.getByRole('menuitem', { name: 'Show whole Note' }).click()
    await settle(dm)
    await shoot(dm, 'A5-whole-note')
    await dm.getByTitle('Open it in its own window').nth(1).click()
    await settle(dm)
    await shoot(dm, 'A5b-note-beside')
    await dm.mouse.move(700, 420)
    for (let i = 0; i < 4; i++) await dm.mouse.wheel(0, 120)
    await settle(dm)
    await shoot(dm, 'A6-far')
  },
  B: async (dm) => {
    await dm.locator('.sb-chip', { hasText: 'The missing ferry' }).click()
    await settle(dm)
    await shoot(dm, 'B3-reading')
    await dm.locator('.sb-follow button', { hasText: 'was carrying' }).click()
    await settle(dm)
    await expect(dm.locator('.sb-reader h3')).toBeHidden()
    await expect(dm.locator('.sb-reader .note-heading, .sb-reader .cm-line').first()).toContainText('The drowned bell')
    await dm.getByRole('button', { name: 'Line: click two cards' }).click()
    await dm.locator('.sb-chip', { hasText: 'The drowned bell' }).click()
    // By hand, on the part that shows: Playwright would first scroll the whole card into view.
    const half = (await dm.locator('.sb-chip', { hasText: 'Lamp Keepers' }).boundingBox())!
    await dm.mouse.click(half.x + 20, half.y + half.height / 2)
    await settle(dm)
    await shoot(dm, 'B4-new-line')
    const [keepers, map] = [await dm.locator('.sb-chip', { hasText: 'Lamp Keepers' }).boundingBox(), await dm.locator('.sb-B .react-flow').boundingBox()]
    expect(keepers!.x + keepers!.width, 'the picked card is beside the reader, not under it').toBeLessThan(map!.x + map!.width)
  },
  C: async (dm) => {
    await dm.locator('[data-card="witch"]').getByRole('button', { name: 'Unfold' }).click()
    await settle(dm)
    await shoot(dm, 'C3-unfolded')
    await dm.locator('.sb-tray li', { hasText: 'Saltmere market' }).dragTo(dm.locator('[data-card="favour"]'))
    await settle(dm)
    await expect(dm.locator('section[aria-label="Saltmere"]')).toContainText('Saltmere market')
    await dm.locator('[data-card="tide"]').dragTo(dm.locator('[data-card="bram"]'))
    await settle(dm)
    await shoot(dm, 'C4-moved')
  },
  D: async (dm) => {
    const card = (name: string) => dm.locator('.react-flow__node-card').filter({ has: dm.locator('.sb-name', { hasText: name }) }).first()
    const high = async (name: string) => card(name).evaluate((e) => (e as HTMLElement).offsetHeight)
    const menu = async (name: string, item: string, shot?: string) => {
      await card(name).click({ button: 'right', position: { x: 16, y: 12 } })
      await settle(dm)
      if (shot) await shoot(dm, shot)
      await dm.getByRole('menuitem', { name: item }).click()
      await settle(dm)
    }
    // A picked card fades what it is not joined to.
    await card('The drowned bell').click({ position: { x: 18, y: 24 } })
    await settle(dm)
    await shoot(dm, 'D3-picked')
    await expect(card('Bram the guide').locator('.away')).toBeVisible()
    await expect(card('The Reef Witch').locator('.away')).toHaveCount(0)
    await dm.keyboard.press('Escape')
    // Small to whole and back.
    expect(await high('Lamp Keepers')).toBe(48)
    await menu('Lamp Keepers', 'Show whole Note', 'D4-menu')
    expect(await high('Lamp Keepers')).toBeGreaterThan(150)
    await expect(card('Lamp Keepers')).toContainText('What they hide')
    await shoot(dm, 'D5-opened')
    await dm.keyboard.press('Control+z')
    await expect.poll(() => high('Lamp Keepers')).toBe(48)
    await menu('The missing ferry', 'Show only the name')
    expect(await high('The missing ferry')).toBe(48)
    await shoot(dm, 'D6-named')
    await dm.keyboard.press('Control+z')
    // A double-click opens a small card to type in.
    await card('Bram the guide').dblclick({ position: { x: 18, y: 24 } })
    await settle(dm)
    await dm.keyboard.press('Control+End')
    await dm.keyboard.type('\nHe saw the lamp too.')
    await settle(dm)
    await shoot(dm, 'D7-typing')
    await dm.keyboard.press('Escape')
    await expect(card('Bram the guide').locator('.sb-read')).toContainText('He saw the lamp too.')
    // The Line tool: two clicks, and the nearest sides.
    const had = await dm.locator('.react-flow__edge').count()
    await dm.getByRole('button', { name: 'Line: click two cards' }).click()
    await card('Lamp Keepers').click({ position: { x: 18, y: 24 } })
    await card('The drowned bell').click({ position: { x: 18, y: 24 } })
    await settle(dm)
    expect(await dm.locator('.react-flow__edge').count()).toBe(had + 1)
    await shoot(dm, 'D8-line')
  },
}
