import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { mapFollowed, pickTheme, showTableViewWindow, unsent, windowFor, withApp } from './electronApp'
import { pictureRound } from './pixels'
import { solidPng } from './pngFixture'

/** How far an element is turned on the screen, in degrees: its own CSS turn plus every parent's. */
const screenTurn = (el: Locator) =>
  el.evaluate((node) => {
    let deg = 0
    for (let e: Element | null = node; e; e = e.parentElement) {
      const t = getComputedStyle(e).transform
      if (t !== 'none') deg += Math.round((Math.atan2(new DOMMatrix(t).b, new DOMMatrix(t).a) * 180) / Math.PI)
    }
    return ((deg % 360) + 360) % 360
  })
const centreOf = async (el: Locator) => {
  const b = (await el.boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height / 2, width: b.width }
}

test('Handouts: the DM shows a Note and an image; after Send players see both cards at their pins, upright like the Token Labels and over Fog; resize, moving the card, Hide and the pin\'s eye go through Send (#319, #324)', { tag: '@core' }, async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-handouts-e2e-'))
  writeFileSync(join(folder, 'Portrait.png'), solidPng(200, 300, [200, 40, 40]))
  writeFileSync(
    join(folder, 'Letter.md'),
    '# A letter\n\nMeet me at dawn.\n\n![[Portrait.png]]\n',
  )
  try {
    await withApp(async (app, dm) => {
      const png = [...solidPng(700, 700, [60, 90, 60])]
      const letterPin = await dm.evaluate(
        async ({ bytes, path }) => {
          const api = window.dndSplitter
          const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } } as const
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
          await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
          // Only the left half is revealed: the Portrait's pin is under Fog.
          const area = await api.dispatch({ type: 'addArea', name: 'Corner', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 350, y: 700 } }] })
          if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
          await api.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 105, y: 105 } })
          await api.dispatch({ type: 'rotateTableViewRect', rotation: 90 })
          const letter = await api.dispatch({ type: 'addNotePin', path: 'Letter.md', x: 175, y: 400 })
          await api.dispatch({ type: 'addNotePin', path: 'Portrait.png', x: 525, y: 400 })
          return letter.ok ? letter.result.createdId! : ''
        },
        { bytes: png, path: folder },
      )
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect.poll(() => player.evaluate(() => window.__playerModel?.tableViewRect.rotation)).toBe(90)

      // Show to players from each pin's Note window: an outline on the DM Map, nothing for players until Send.
      for (const name of ['Letter', 'Portrait.png']) {
        await dm.getByRole('button', { name: `Note Pin ${name}` }).click()
        const win = dm.getByRole('dialog', { name: `Note window ${name}` })
        await win.getByRole('button', { name: 'Show to players' }).click()
        // Showing closes the window, leaving only the outline (#329).
        await expect(win).toHaveCount(0)
        await expect(dm.getByRole('group', { name: `Handout ${name}` })).toBeVisible()
      }
      const letterOutline = dm.getByRole('group', { name: 'Handout Letter' })
      await expect(letterOutline).toBeVisible()
      await expect(dm.getByRole('group', { name: 'Handout Portrait.png' })).toBeVisible()
      await expect(unsent(dm)).toHaveText(/1 Unsent Change/)
      const cards = player.locator('#handouts .handout-card')
      await expect(cards).toHaveCount(0)

      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(cards).toHaveCount(2)
      const [letter, portrait] = [cards.nth(0), cards.nth(1)]
      await expect(letter.getByRole('heading', { name: 'A letter' })).toBeVisible()
      await expect(letter).toContainText('Meet me at dawn.')
      await expect.poll(() => letter.locator('img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(200)
      await expect.poll(() => portrait.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(200)
      await expect(portrait).toBeVisible()

      // No file path or data URL reaches the Table View window.
      expect(await player.evaluate(() => JSON.stringify(window.__playerModel))).not.toMatch(/Portrait|Letter\.md|data:/)

      // Upright like the Token Labels, though the Map is turned 90°; the Portrait, 350 px right of the Letter on the
      // Map, is below it on the turned Table View window.
      const labelTurns = await player.evaluate(() => window.__tokenLayer!.inspect().labelTurns.map((t) => ((t % 360) + 360) % 360))
      expect(labelTurns).toEqual([0])
      expect(await screenTurn(letter.locator('img').first())).toBe(labelTurns[0])
      expect(await screenTurn(portrait.locator('img'))).toBe(labelTurns[0])
      const [a, b] = [await centreOf(letter), await centreOf(portrait)]
      expect(Math.abs(a.x - b.x)).toBeLessThan(2)
      expect(b.y).toBeGreaterThan(a.y)

      // Resize the Letter's card from its outline's corner to about half: players see it after Send.
      const corner = dm.getByRole('group', { name: 'Resize or hide Letter' }).getByRole('separator', { name: 'Resize the Handout' })
      const box = (await corner.boundingBox())!
      const outline = await centreOf(letterOutline)
      await dm.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
      await dm.mouse.down()
      await dm.mouse.move(outline.x + (box.x + box.width / 2 - outline.x) / 2, outline.y + (box.y + box.height / 2 - outline.y) / 2, { steps: 6 })
      await dm.mouse.up()
      await expect(unsent(dm)).toHaveText(/1 Unsent Change/)
      expect((await centreOf(letter)).width).toBeCloseTo(a.width, 0)
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect.poll(async () => (await centreOf(letter)).width / a.width).toBeLessThan(0.6)

      // Dragging the Letter's outline moves only the card, its pin stays; players see it there after Send (#324).
      const letterPinButton = dm.getByRole('button', { name: 'Note Pin Letter' })
      const pinBefore = await letterPinButton.boundingBox()
      const grab = (await letterOutline.boundingBox())!
      const from = { x: grab.x + grab.width * 0.5, y: grab.y + grab.height * 0.85 }
      await dm.mouse.move(from.x, from.y)
      await dm.mouse.down()
      await dm.mouse.move(from.x + 60, from.y + 40, { steps: 6 })
      await dm.mouse.up()
      await expect.poll(async () => (await letterOutline.boundingBox())!.x - grab.x).toBeCloseTo(60, 0)
      expect(await letterPinButton.boundingBox()).toEqual(pinBefore)
      await expect(dm.getByRole('dialog', { name: /^Note window/ })).toHaveCount(0)
      await expect(unsent(dm)).toHaveText(/1 Unsent Change/)
      const letterBefore = await centreOf(letter)
      await dm.getByRole('button', { name: /^Send/ }).click()
      // The Table View window is turned 90°: right on the Map is down there, down is left.
      await expect.poll(async () => {
        const now = await centreOf(letter)
        return [Math.sign(Math.round(now.x - letterBefore.x)), Math.sign(Math.round(now.y - letterBefore.y))]
      }).toEqual([-1, 1])

      // An image edited in another app is an Unsent Change too, for the image Handout and the Note embedding it.
      writeFileSync(join(folder, 'Portrait.png'), solidPng(100, 150, [40, 40, 200]))
      await expect(unsent(dm)).toHaveText(/1 Unsent Change/)
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect.poll(() => portrait.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(100)
      await expect.poll(() => letter.locator('img').first().evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(100)

      // A Note edit after Send is an Unsent Change; players keep the Note as at the last Send until the next.
      writeFileSync(join(folder, 'Letter.md'), '# A letter\n\nMeet me at noon.\n')
      await expect(unsent(dm)).toHaveText(/1 Unsent Change/)
      await expect(letter).toContainText('Meet me at dawn.')
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(letter).toContainText('Meet me at noon.')

      // Even HTML handed straight to the Session is cut down to plain formatting on the Table View window.
      await dm.evaluate(
        (pinId) =>
          window.dndSplitter.dispatch({
            type: 'setHandoutContent',
            pinId,
            content: { html: '<p onclick="x()">Ink</p><script>window.__pwned = 1</script><img data-image="0" src="x" onerror="window.__pwned = 1"><a href="file:///etc">link</a><iframe src="file:///etc"></iframe>', images: [new Uint8Array([1])] },
          }),
        letterPin,
      )
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(letter).toContainText('Ink')
      const html = await letter.innerHTML()
      for (const bad of ['script', 'onclick', 'onerror', 'href', 'src="x"', 'iframe']) expect(html).not.toContain(bad)
      expect(await player.evaluate(() => (window as { __pwned?: number }).__pwned)).toBeUndefined()

      // Hide on the outline takes the card off on the next Send.
      await dm.getByRole('group', { name: 'Resize or hide Letter' }).getByRole('button', { name: 'Hide' }).click()
      await expect(letterOutline).toHaveCount(0)
      await expect(cards).toHaveCount(2)
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(cards).toHaveCount(1)
      await expect(cards.locator('img')).toHaveCount(1)

      // The pin's eye shows and hides its card through Send, like the Note window's Show to players (#324).
      const portraitPin = dm.getByRole('button', { name: 'Note Pin Portrait.png' })
      await portraitPin.hover()
      await portraitPin.getByRole('button', { name: 'Hide Portrait.png' }).click()
      await expect(dm.getByRole('group', { name: 'Handout Portrait.png' })).toHaveCount(0)
      await expect(cards).toHaveCount(1)
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(cards).toHaveCount(0)
      await portraitPin.hover()
      await portraitPin.getByRole('button', { name: 'Show Portrait.png to players' }).click()
      await expect(unsent(dm)).toHaveText(/1 Unsent Change/)
      await dm.getByRole('button', { name: /^Send/ }).click()
      await expect(cards).toHaveCount(1)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("a shown Handout's outline on the DM View is dashed in the Theme's gold, its resize corner too; the card players see stays as it is (#429)", async () => {
  const shots = process.env.E2E_SHOTS
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-handout-gold-e2e-'))
  writeFileSync(join(folder, 'Letter.md'), '# A letter\n\nMeet me at dawn.\n')
  try {
    await withApp(async (app, dm) => {
      await dm.evaluate(
        async ({ path, bytes }) => {
          const api = window.dndSplitter
          await api.dispatch({ type: 'setNotesFolder', path })
          await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Marsh' })
          // All revealed: mist moves in the Fog round the card.
          const area = await api.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 700, y: 700 } }] })
          if (area.ok) await api.dispatch({ type: 'setRevealed', areaIds: [area.result.createdId!], revealed: true })
          const pin = await api.dispatch({ type: 'addNotePin', path: 'Letter.md', x: 350, y: 350 })
          if (pin.ok) await api.dispatch({ type: 'showHandout', pinId: pin.result.createdId! })
        },
        { path: folder, bytes: [...solidPng(700, 700, [70, 110, 190])] },
      )
      await showTableViewWindow(dm)
      const player = await windowFor(app, 'player.html')
      const outline = dm.getByRole('group', { name: 'Handout Letter' })
      await expect(outline).toContainText('Meet me at dawn.')
      await dm.getByRole('button', { name: /^Send/ }).click()
      const card = player.locator('#handouts .handout-card')
      await expect(card).toContainText('Meet me at dawn.')
      await mapFollowed(dm)
      // The Table View eases into place after a Send: what players see is compared with once it stands still.
      let before = await card.screenshot()
      await expect.poll(async () => {
        const last = before
        before = await card.screenshot()
        return before.equals(last)
      }, { message: 'the players\' card stands still' }).toBe(true)

      for (const [theme, gold] of [['Default', [249, 226, 175]], ['Dark', [255, 211, 77]], ['Light', [128, 90, 0]]] as const) {
        await pickTheme(dm, theme)
        await dm.mouse.move(0, 0)
        const isGold = (p: number[]) => gold.every((v, i) => Math.abs(v - p[i]) <= 12)
        const box = (await outline.boundingBox())!
        // Along the bottom edge: dashes of gold with gaps between them.
        const middle = { x: box.x + box.width / 2, y: box.y + box.height }
        const row = async () => {
          const picture = await pictureRound(dm, dm, middle, box.width / 3)
          const inRow = (y: number) => Array.from({ length: Math.floor(picture.clip.width) }, (_, i) => isGold(picture.at(picture.clip.x + i, y)))
          return [-2, -1, 0, 1, 2].map((d) => inRow(middle.y + d)).sort((a, b) => b.filter(Boolean).length - a.filter(Boolean).length)[0]
        }
        await expect.poll(async () => (await row()).filter(Boolean).length, `gold along the outline in ${theme}`).toBeGreaterThan(box.width / 5)
        const seen = await row()
        expect(seen.filter((on, i) => on && !seen[i - 1]).length, `dashes in ${theme}`).toBeGreaterThan(4)
        const corner = (await dm.getByRole('separator', { name: 'Resize the Handout' }).boundingBox())!
        const at = { x: corner.x + corner.width / 2, y: corner.y + corner.height / 2 }
        expect(isGold((await pictureRound(dm, dm, at, 4)).at(at.x, at.y)), `the resize corner in ${theme}`).toBe(true)
        expect((await card.screenshot()).equals(before), `the players' card in ${theme}`).toBe(true)
        if (shots) await dm.locator('.map-host').screenshot({ path: `${shots}/handout-outline-${theme}.png` })
      }
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
