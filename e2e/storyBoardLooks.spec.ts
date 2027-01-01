import { expect, test, type Locator, type Page } from '@playwright/test'
import { READY_MADE_THEMES } from '../src/shared/theme'
import { apart, box, cutOff, inside, right, themeColour, type Box } from './boxes'
import { closeVault, combatColumnCard, openAppearance, panelButton, settingsPopup } from './dmPanels'
import { tick } from './electronApp'
import { contrast } from './pixels'
import { boardCard, boardFrame, boardLine, canvas, frame, line, noteCard, openBoard, SALT_ROAD, SALT_ROAD_NOTES, showAll, textCard, webCard, withBoards, zoomOf } from './storyBoards'

// How a Story Board looks (#524): its cards, lines and Frames, near and far, in every Theme. What it does is in storyBoard.spec.ts.

const shots = process.env.E2E_SHOTS
const shot = async (win: Locator, name: string) => void (shots && (await win.screenshot({ path: `${shots}/${name}.png` })))

const canvasOf = (win: Locator) => win.locator('.board-canvas')
const text = (card: Locator) => card.locator('.board-text')
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })

/** Zooms with the wheel in the middle of the board, until `done`. */
async function wheel(dm: Page, win: Locator, by: number, done: (zoom: number) => boolean) {
  const at = middle(await box(canvasOf(win)))
  await dm.mouse.move(at.x, at.y)
  for (let zoom = await zoomOf(win); !done(zoom); zoom = await zoomOf(win)) await dm.mouse.wheel(0, by)
}

test('every kind of card shows what it holds, cleaned as in an Embed (#524)', () =>
  withBoards(
    {
      ...SALT_ROAD_NOTES,
      'Long.md': `---\nRarity: Rare\n---\n# Long\n\nIt starts here. <img src=x onerror="window.hacked = true"><script>window.hacked = true</script>\n\n![[Story/The old watch.png]]\n\n${'Filler line.\n\n'.repeat(40)}## Exits\n\nNorth.\n\n## After\n\nSouth, the last line.\n`,
      'rules.pdf': '%PDF-1.4',
      'Kinds.canvas': canvas([
        noteCard('long', 'Long.md', [0, 0, 300, 260]),
        { ...noteCard('part', 'Long.md', [330, 0, 300, 160]), subpath: '#Exits' },
        noteCard('image', 'Story/The old watch.png', [660, 0, 260, 180]),
        textCard('items', 'They meet a [[@Goblin]] and:\n\n![[@Goblin]]', [950, 0, 320, 400]),
        webCard('web', 'https://www.example.com/tides', [0, 300, 260, 64]),
        noteCard('other', 'rules.pdf', [0, 400, 260, 64]),
        noteCard('board', SALT_ROAD, [0, 500, 260, 64]),
        noteCard('small', 'Story/Ilse, harbour master.md', [330, 300, 220, 71]),
        noteCard('enough', 'Story/Bram the guide.md', [330, 400, 220, 72]),
        noteCard('smallImage', 'Story/The old watch.png', [330, 500, 220, 48]),
        noteCard('gone', 'Story/Nobody.md', [660, 300, 260, 200]),
        noteCard('gonePicture', 'Nothing.png', [660, 520, 260, 48]),
        noteCard('longName', 'Story/Ilse, harbour master.md', [950, 430, 120, 40]),
        { id: 'unknown', type: 'dice', x: 1000, y: 600, width: 100, height: 100 },
      ]),
    },
    [1920, 1080],
    async (dm) => {
      const win = await openBoard(dm, 'Kinds.canvas')
      await closeVault(dm)

      // A whole Note: its name, its text without its properties or its first heading, its image, and the rest by its scrollbar.
      const long = boardCard(win, 'Long').first()
      await expect(text(long)).toContainText('It starts here. <img src=x onerror="window.hacked = true"><script>')
      await expect(long).not.toContainText('Rarity')
      await expect(long.getByText('Long', { exact: true })).toHaveCount(1)
      await expect.poll(() => text(long).getByRole('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(100)
      expect(await dm.evaluate(() => 'hacked' in window)).toBe(false)
      await expect(text(long)).toHaveCSS('overflow-y', 'hidden')
      await text(long).hover()
      await expect(text(long)).toHaveCSS('overflow-y', 'auto')
      const [whole, zoom] = [await box(text(long)), await zoomOf(win)]
      const last = text(long).getByText('South, the last line.')
      expect(await last.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThan(whole.y + whole.height)
      const view = await win.locator('.react-flow__viewport').getAttribute('style')
      await dm.mouse.move(right(whole) - 4 * zoom, whole.y + 24 * zoom)
      await dm.mouse.down()
      await dm.mouse.move(right(whole) - 4 * zoom, whole.y + whole.height + 20, { steps: 8 })
      await dm.mouse.up()
      expect(await win.locator('.react-flow__viewport').getAttribute('style')).toBe(view)
      await expect.poll(async () => inside(await box(last), whole)).toBe(true)

      // From its heading to the end of the Note.
      await expect(text(boardCard(win, 'Long › Exits'))).toHaveText(/^Exits\s*North\.\s*After\s*South, the last line\.\s*$/)

      const image = boardCard(win, 'The old watch.png').first()
      const [picture, frameOfIt] = [await box(image.getByRole('img')), await box(image)]
      expect(picture.height / zoom).toBeGreaterThan(170)
      expect(inside(picture, frameOfIt)).toBe(true)
      await expect(image.locator('.board-name')).toHaveCount(0)

      const items = win.getByRole('article', { name: 'Text' })
      await expect(items.getByRole('link', { name: 'Goblin', exact: true }).first()).toHaveCSS('color', await themeColour(dm, 'gold'))
      await expect(items.locator('.note-library-embed')).toContainText('Armor Class')

      // By name and icon, and small cards too.
      for (const name of ['rules.pdf', 'The salt road', 'Ilse, harbour master']) {
        const card = boardCard(win, name).first()
        const [icon, label] = [await box(card.locator('svg')), await box(card.locator('.board-name span'))]
        expect(icon.width / zoom).toBeCloseTo(17, 0)
        expect(right(icon)).toBeLessThan(label.x)
        expect(inside(label, await box(card))).toBe(true)
        await expect(text(card)).toHaveCount(0)
      }
      await expect(text(boardCard(win, 'Bram the guide'))).toHaveText('Afraid of the dark.')
      await expect(boardCard(win, 'The old watch.png').nth(1).getByRole('img')).toHaveCount(0)
      const web = boardCard(win, 'Web page example.com')
      await expect(web).toContainText('example.com')
      await expect(web.locator('small')).toHaveText('www.example.com/tides')

      for (const name of ['Nobody', 'Nothing.png']) {
        const gone = boardCard(win, name)
        await expect(gone).toContainText('Not found')
        await expect(gone).toHaveCSS('border-top-style', 'dashed')
        await expect(gone.getByRole('button')).toHaveCount(0)
      }
      // A name too long for its card goes on past it.
      const squeezed = boardCard(win, 'Ilse, harbour master').nth(1)
      expect(inside(await box(squeezed.locator('.board-name span')), await box(squeezed))).toBe(true)
      // What nobody knows isn't drawn.
      await expect(win.locator('.board-card')).toHaveCount(13)
      await dm.mouse.move(5, 500)
      await shot(win, 'kinds')
    },
  ))

test('lines run between the sides in the file, or the nearest ones, with their text, arrow and colour (#524)', () =>
  withBoards(
    {
      ...SALT_ROAD_NOTES,
      'Lines.canvas': canvas(
        [
          textCard('a', 'A', [0, 0, 200, 100]),
          textCard('b', 'B', [500, 0, 200, 100]),
          textCard('c', 'C', [0, 400, 200, 100]),
          frame('f', 'A Frame', [500, 400, 300, 200]),
        ],
        [
          line('a', 'b', 'from the top', { sides: 'top bottom', color: '1' }),
          line('a', 'c', 'nearest'),
          line('c', 'f', undefined, { sides: 'right left', toEnd: 'none' }),
          line('b', 'f', 'both', { sides: 'right right', fromEnd: 'arrow', color: '#12ab9f' }),
          line('b', 'nowhere'),
        ],
      ),
    },
    [1920, 1080],
    async (dm) => {
      const win = await openBoard(dm, 'Lines.canvas')
      await closeVault(dm)
      const zoom = await zoomOf(win)
      /** Where a line starts and ends on the page, and its middle. */
      const points = (id: string) =>
        boardLine(win, id).evaluate((path: Element) => {
          const line = path as SVGPathElement
          return [0, 1, 0.5].map((part) => {
            const at = line.getPointAtLength(line.getTotalLength() * part).matrixTransform(line.getScreenCTM()!)
            return { x: at.x, y: at.y }
          })
        })
      const near = (at: { x: number; y: number }, x: number, y: number) => expect(Math.hypot(at.x - x, at.y - y)).toBeLessThan(1.5)
      const [a, b, c] = await Promise.all(['A', 'B', 'C'].map((t) => box(win.getByRole('article', { name: 'Text' }).filter({ hasText: new RegExp(`^\\s*${t}\\s*$`) }))))
      const f = await box(boardFrame(win, 'A Frame'))
      // An arrow's point stays just off its card.
      const gap = 7 * zoom

      let [start, end] = await points('a-b')
      near(start, middle(a).x, a.y)
      near(end, middle(b).x, b.y + b.height + gap)
      const label = win.getByText('from the top')
      near((await points('a-b'))[2], middle(await box(label)).x, middle(await box(label)).y)
      await expect(label).toHaveCSS('background-color', await themeColour(dm, 'bg'))
      ;[start, end] = await points('a-c')
      near(start, middle(a).x, a.y + a.height)
      near(end, middle(c).x, c.y - gap)
      ;[start, end] = await points('c-f')
      near(start, right(c), middle(c).y)
      near(end, f.x, middle(f).y)
      ;[start, end] = await points('b-f')
      near(start, right(b) + gap, middle(b).y)
      near(end, right(f) + gap, middle(f).y)

      const arrows = async (id: string) => boardLine(win, id).evaluate((el) => [el.getAttribute('marker-start'), el.getAttribute('marker-end')].map((m) => !!m && m !== 'none'))
      expect(await arrows('a-b')).toEqual([false, true])
      expect(await arrows('c-f')).toEqual([false, false])
      expect(await arrows('b-f')).toEqual([true, true])
      await expect(boardLine(win, 'b-f')).toHaveCSS('stroke', 'rgb(18, 171, 159)')
      expect(await boardLine(win, 'a-b').evaluate((el) => getComputedStyle(el).stroke)).not.toBe(await boardLine(win, 'a-c').evaluate((el) => getComputedStyle(el).stroke))
      // The arrow has its line's colour.
      const arrowColour = await boardLine(win, 'b-f').evaluate((el) => getComputedStyle(document.getElementById(el.getAttribute('marker-end')!.slice(6, -2))!.querySelector('polyline')!).fill)
      expect(arrowColour).toBe('rgb(18, 171, 159)')
      await expect(win.locator('.react-flow__edge')).toHaveCount(4)
      await shot(win, 'lines')
    },
  ))

const SIX = ['1', '2', '3', '4', '5', '6']
test('the six colours, the background and the scrollbars fit every ready-made Theme (#524)', () =>
  withBoards(
    {
      ...SALT_ROAD_NOTES,
      'Colours.canvas': canvas(
        SIX.flatMap((n, i) => [frame(`f${n}`, `Frame ${n}`, [i * 340, 0, 320, 420], n), noteCard(`n${n}`, 'Story/The missing ferry.md', [i * 340 + 30, 40, 240, 160], n), textCard(`t${n}`, `Text ${n}`, [i * 340 + 30, 320, 240, 64], n)]),
        SIX.map((n) => line(`n${n}`, `t${n}`, `Line ${n}`, { color: n })),
      ),
    },
    [1920, 1080],
    async (dm) => {
      const win = await openBoard(dm, 'Colours.canvas')
      await closeVault(dm)
      await wheel(dm, win, -100, (zoom) => zoom > 0.55)
      /** A colour as it is drawn, whichever way the browser writes it. */
      const drawn = (place: Locator, what: string) =>
        place.evaluate((el, what) => {
          const context = document.createElement('canvas').getContext('2d')!
          context.fillStyle = getComputedStyle(el).getPropertyValue(what)
          context.fillRect(0, 0, 1, 1)
          return [...context.getImageData(0, 0, 1, 1).data]
        }, what)
      for (const { name: theme, mode } of READY_MADE_THEMES) {
        await tick((await openAppearance(dm)).getByRole('radio', { name: theme, exact: true }))
        await dm.keyboard.press('Escape')
        await expect(settingsPopup(dm)).toBeHidden()
        await expect(win.locator('.story-board'), theme).toHaveCSS('background-color', await themeColour(dm, 'bg'))
        await showAll(win).click()
        const back = await drawn(win.locator('.story-board'), 'background-color')
        const seen = new Set<string>()
        for (const n of SIX) {
          const [title, card, curve] = [boardFrame(win, `Frame ${n}`).locator('.board-frame-title'), win.getByRole('article', { name: 'Text' }).filter({ hasText: `Text ${n}` }), boardLine(win, `n${n}-t${n}`)]
          const edges = [await drawn(curve, 'stroke'), await drawn(boardFrame(win, `Frame ${n}`), 'border-top-color'), await drawn(card, 'border-top-color')]
          for (const edge of edges) expect(contrast(edge, back), `${theme} ${n}`).toBeGreaterThanOrEqual(3)
          expect(contrast(await drawn(title, 'color'), await drawn(title, 'background-color')), `${theme} title ${n}`).toBeGreaterThanOrEqual(4.5)
          seen.add(String(edges[0]))
        }
        expect(seen.size, theme).toBe(6)
        // The scrollbars are drawn by the browser, light or dark.
        expect(await win.locator('.react-flow').evaluate((el) => getComputedStyle(el).colorScheme), theme).toBe(mode)
        const sheet = boardCard(win, 'The missing ferry').first()
        expect(contrast(await drawn(sheet.locator('.board-name'), 'color'), await drawn(sheet, 'background-color')), `${theme} name`).toBeGreaterThanOrEqual(4.5)
        await shot(win, `colours-${theme.toLowerCase().replace(' ', '-')}`)
      }
    },
  ))

/** The titles of its Frames and the names and texts of its cards, as far as they show. */
const words = (win: Locator) => win.locator('.board-frame-title, .board-name span, .board-card.text .board-text')
const boxes = async (all: Locator) => Promise.all((await all.all()).map(box))

for (const [size, column] of [[[1920, 1080], false], [[1280, 800], false], [[1280, 800], true]] as [[number, number], boolean][])
  test(`the whole board is in view at first and after Show all, its names whole, at ${size[0]}${column ? ' beside the Combat column' : ''} (#524)`, () =>
    withBoards(SALT_ROAD_NOTES, size, async (dm) => {
      if (column) {
        await panelButton(dm, 'Combat Tracker').click()
        await expect(combatColumnCard(dm)).toBeVisible()
      }
      const win = await openBoard(dm, SALT_ROAD)
      await closeVault(dm)
      const allInView = async () => {
        await expect(win.getByRole('article')).toHaveCount(10)
        const area = await box(canvasOf(win))
        for (const b of [...(await boxes(win.getByRole('article'))), ...(await boxes(win.getByRole('region', { name: /^Frame / }))), ...(await boxes(words(win)))]) expect(inside(b, area)).toBe(true)
        for (const word of await words(win).all()) expect(await cutOff(word)).toEqual([])
      }
      await allInView()
      const first = await zoomOf(win)
      expect(first).toBeLessThanOrEqual(1)
      // Beside the column the board is so small that only the names show: each whole, large enough to read, and clear of the others.
      expect(first < 0.5).toBe(column)
      if (column) {
        const names = await boxes(words(win))
        expect(names).toHaveLength(13)
        // The folded corner lies under a name that reaches it.
        await expect(boardCard(win, 'Bram the guide').locator('.board-name')).toHaveCSS('z-index', '1')
        for (const [i, name] of names.entries()) {
          expect(name.height).toBeGreaterThanOrEqual(15)
          for (const other of names.slice(0, i)) expect(apart(name, other)).toBe(true)
        }
        await expect(win.locator('.board-line-text').first()).toBeHidden()
      } else {
        await expect(text(boardCard(win, 'The Reef Witch'))).toContainText('Then it rises.')
        await expect(win.getByText('light false lamps for')).toBeVisible()
      }
      await shot(win, `all-${size[0]}${column ? '-column' : ''}`)

      await wheel(dm, win, -200, (zoom) => zoom > 1.5)
      await showAll(win).click()
      await expect.poll(() => zoomOf(win)).toBeCloseTo(first, 3)
      await allInView()
    }))

test('the wheel zooms from 10% to 200% around the mouse, an empty spot moves the board, and below 50% only names show (#524)', () =>
  withBoards(SALT_ROAD_NOTES, [1920, 1080], async (dm) => {
    const win = await openBoard(dm, SALT_ROAD)
    await closeVault(dm)
    const area = await box(canvasOf(win))
    const ferry = boardCard(win, 'The missing ferry')

    // By an empty spot, and by one in a Frame: everything goes along with the mouse.
    for (const spot of [{ x: area.x + area.width / 2, y: area.y + 20 }, await box(boardFrame(win, 'The old forest')).then((f) => ({ x: right(f) - 20, y: f.y + f.height - 20 }))]) {
      const before = await box(ferry)
      await dm.mouse.move(spot.x, spot.y)
      await dm.mouse.down()
      await dm.mouse.move(spot.x - 60, spot.y + 45, { steps: 4 })
      await dm.mouse.up()
      const after = await box(ferry)
      expect(after.x - before.x).toBeCloseTo(-60, 0)
      expect(after.y - before.y).toBeCloseTo(45, 0)
    }

    // What is under the mouse stays there.
    const before = await box(ferry)
    const at = middle(before)
    await dm.mouse.move(at.x, at.y)
    await dm.mouse.wheel(0, -120)
    await expect.poll(async () => (await box(ferry)).width).toBeGreaterThan(before.width * 1.1)
    const grown = middle(await box(ferry))
    expect(Math.hypot(grown.x - at.x, grown.y - at.y)).toBeLessThan(1)
    for (let i = 0; i < 12; i++) await dm.mouse.wheel(0, -300)
    await expect.poll(() => zoomOf(win)).toBe(2)
    await dm.waitForTimeout(300)
    await shot(win, 'zoom-200')
    for (let i = 0; i < 25; i++) await dm.mouse.wheel(0, 300)
    await expect.poll(() => zoomOf(win)).toBeCloseTo(0.1, 5)
    await shot(win, 'zoom-10')

    // Names take over below 50%, as large on the screen at any zoom.
    await showAll(win).click()
    await expect(text(ferry)).toHaveCount(1)
    const size = () => ferry.locator('.board-name span').evaluate((el) => parseFloat(getComputedStyle(el).fontSize)).then(async (px) => px * (await zoomOf(win)))
    for (const zoom of [0.45, 0.3]) {
      await wheel(dm, win, 20, (now) => now < zoom)
      await expect(win.locator('.board-text')).toHaveCount(0)
      await expect(win.locator('.board-line-text').first()).toBeHidden()
      await expect.poll(size).toBeCloseTo(13, 0)
      await expect(ferry.getByRole('button', { name: 'The missing ferry' })).toBeVisible()
      await expect(win.getByText('Ilse now owes the party a favour', { exact: true })).toBeVisible()
      await expect(win.getByRole('img', { name: 'The old watch.png' })).toBeVisible()
      await dm.waitForTimeout(300)
      await shot(win, `zoom-${zoom * 100}`)
    }
    // And a click on one opens its Note from there too.
    await ferry.getByRole('button').click()
    await expect(dm.getByRole('dialog', { name: 'Item window The missing ferry', exact: true })).toBeVisible()
  }))
