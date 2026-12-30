import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { READY_MADE_THEMES } from '../src/shared/theme'
import { box, themeColour, windowBox } from './boxes'
import { closeVault, noteEntry, noteWindow, openAppearance, openNotes, settingsPopup } from './dmPanels'
import { mapFollowed, resizeDm, settled, showTableViewWindow, tick, windowFor, withApp } from './electronApp'
import { drawnLine, look, moveTo, openWindow, size, text, withNotesInApp } from './noteInWindow'
import { comeBack, setFolder, withNotes } from './notesFolder'
import { drawArt, SIZES } from './pictures'
import { contrast, dispatch, rgba } from './pixels'
import { solidPng } from './pngFixture'

// How the text of a Note looks (#406): its size, line length, headings, lists, callouts and tables.

const shots = process.env.E2E_SHOTS

const LONG = 'The road to the marsh is long and wet, and the lanterns of the ferrymen hang low over the black water while the frogs keep singing until the moon is gone behind the hills.'

/** Picks a Theme as `pickTheme` does, but the Note's window, a dialog too, stays open. */
async function pickThemeBesideNote(dm: Page, name: string): Promise<void> {
  await tick((await openAppearance(dm)).getByRole('radio', { name, exact: true }))
  await dm.keyboard.press('Escape')
  await expect(settingsPopup(dm)).toBeHidden()
}

/** The colour under an element: that of the nearest one around it that has any. */
const ground = (l: Locator): Promise<string> =>
  l.evaluate((el) => {
    for (let e: Element | null = el; e; e = e.parentElement) {
      const { backgroundColor } = getComputedStyle(e)
      if (!/^rgba\(.*, 0\)$/.test(backgroundColor)) return backgroundColor
    }
    return ''
  })

/** Where the lines of text in a line of the Note start and end, the room there is for them, and its text size. */
const lines = (host: Locator, holds: string) =>
  text(host).locator('.cm-line', { hasText: holds }).first().evaluate((line) => {
    const range = document.createRange()
    range.selectNodeContents(line)
    const rects = [...range.getClientRects()].filter((r) => r.width > 1)
    const room = line.closest('.note-live')!.getBoundingClientRect()
    const own = line.getBoundingClientRect()
    const s = getComputedStyle(line)
    return {
      size: s.fontSize,
      height: parseFloat(s.lineHeight),
      count: new Set(rects.map((r) => Math.round(r.top))).size,
      width: own.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight),
      widest: Math.max(...rects.map((r) => r.right)) - Math.min(...rects.map((r) => r.left)),
      before: own.left - room.left,
      after: room.right - own.right,
      room: room.width,
    }
  })

test('a Note is 15.5 px in lines of at most 580 px, centred, and 14 px in a window under 370 px (#406)', async () => {
  await withNotesInApp({ 'Road.md': `# Road\n\n${LONG}\n` }, async (dm) => {
    const win = await openWindow(dm, 'Road')
    for (const [w, h] of [[280, 200], [360, 300], [369, 300]]) {
      await size(win, w, h)
      await expect.poll(() => lines(win, 'The road'), `${w} px wide`).toMatchObject({ size: '14px', height: 21, before: 0, after: 0 })
      expect((await lines(win, 'The road')).widest, `${w} px wide`).toBeLessThanOrEqual(w)
    }
    for (const w of [370, 440]) {
      await size(win, w, 300)
      await expect.poll(async () => (await lines(win, 'The road')).size, `${w} px wide`).toBe('15.5px')
      const at = await lines(win, 'The road')
      expect(at.height, `${w} px wide`).toBeCloseTo(25.575, 1)
      expect(at.width, `${w} px wide: the text has the room there is`).toBeCloseTo(at.room, 0)
    }
    const centred = async (host: Locator, where: string) => {
      const at = await lines(host, 'The road')
      expect(at, where).toMatchObject({ size: '15.5px', width: 580 })
      expect(at.height, where).toBeCloseTo(25.575, 1)
      expect(at.widest, where).toBeLessThanOrEqual(580)
      expect(at.count, where).toBeGreaterThan(1)
      expect(at.before, where).toBeGreaterThan(20)
      expect(Math.abs(at.before - at.after), where).toBeLessThanOrEqual(1)
    }
    await size(win, 780, 600)
    await expect.poll(async () => (await lines(win, 'The road')).width).toBe(580)
    await centred(win, 'a wide Item window')
    // A press beside the lines still lands in the text.
    const line = await box(text(win).locator('.cm-line', { hasText: 'The road' }))
    await dm.mouse.click(line.x + line.width + 60, line.y + 10)
    await dm.keyboard.type('!')
    await expect(text(win).locator('.cm-line', { hasText: 'The road' })).toContainText('!')
    await dm.keyboard.press('Control+z')
    await win.getByRole('button', { name: 'Close' }).click()

  })
})

const HEADINGS = '# Keep\n\nText.\n\n## The great hall\n\nMore.\n\n### A door\n\nOak.\n\n#### Lock\n\nIron.\n\n> [!note] Read aloud\n> # In a note\n> ## Second here\n> Text.\n\n> [!warning] Beware\n> # In a warning\n> ## Second there\n\n> [!tip] Hint\n> # In a tip\n> ## Second last\n'

test('heading 1 is gold, heading 2 small purple capitals and heading 3 as the text, readable in every ready-made Theme, also in a callout (#406)', async () => {
  test.slow()
  await withNotesInApp({ 'Keep.md': HEADINGS }, async (dm) => {
    const win = await openWindow(dm, 'Keep')
    await size(win, 700, 760)
    const h = (name: string) => text(win).getByRole('heading', { name })
    // The first heading shows, though it is the file's name.
    await expect(h('Keep')).toBeVisible()
    expect((await box(h('Keep'))).height).toBeGreaterThan(20)
    for (const { name: theme } of READY_MADE_THEMES) {
      await pickThemeBesideNote(dm, theme)
      await dm.mouse.move(0, 0)
      const [gold, accent, ink] = [await themeColour(dm, 'gold'), await themeColour(dm, 'accent'), await themeColour(dm, 'text')]
      // What buttons do on hover takes 80 ms; the text of a Note changes at once.
      expect(await look(h('Keep'), 'color', 'font-size', 'text-transform', 'border-bottom-width'), theme).toEqual({ color: gold, 'font-size': '21.7px', 'text-transform': 'none', 'border-bottom-width': '0px' })
      expect(await look(h('The great hall'), 'color', 'font-size', 'text-transform'), theme).toEqual({ color: accent, 'font-size': '13.02px', 'text-transform': 'uppercase' })
      expect(await look(h('A door'), 'color', 'font-size', 'text-transform'), theme).toEqual({ color: ink, 'font-size': '15.5px', 'text-transform': 'none' })
      expect(await look(h('Lock'), 'color', 'font-size'), theme).toEqual({ color: ink, 'font-size': '15.5px' })
      for (const name of ['Keep', 'The great hall', 'A door', 'Lock', 'In a note', 'Second here', 'In a warning', 'Second there', 'In a tip', 'Second last']) {
        const [colour, on] = [rgba((await look(h(name), 'color')).color), rgba(await ground(h(name)))]
        expect(contrast(colour.slice(0, 3), on.slice(0, 3)), `${name} in ${theme}`).toBeGreaterThanOrEqual(4.5)
      }
      // The grounds are the callouts' own, not the window's.
      expect(await ground(h('In a note')), theme).toBe(await themeColour(dm, 'accent-soft'))
      expect(await ground(h('In a warning')), theme).toBe(await themeColour(dm, 'notice-bg'))
    }
  })
})

test('callout titles are small capitals, and a table has only lines between its rows, as wide as the text (#406)', async () => {
  await withNotesInApp({ 'Loot.md': '# Loot\n\n> [!note] Read aloud\n> Gold glitters.\n\n| Item | Worth |\n| --- | --- |\n| Rope | 1 gp |\n| [[Loot]] | 2 gp |\n| Lamp | 5 sp |\n\nEnd.\n' }, async (dm) => {
    const win = await openWindow(dm, 'Loot')
    await size(win, 500, 600)
    const title = text(win).locator('.cm-lp-callout-title')
    const small = await look(title, 'text-transform', 'font-size', 'color')
    expect(small).toEqual({ 'text-transform': 'uppercase', 'font-size': '12.71px', color: await themeColour(dm, 'accent') })
    expect(await look(text(win).locator('.cm-line', { hasText: 'Gold glitters' }), 'text-transform', 'font-size')).toEqual({ 'text-transform': 'none', 'font-size': '15.5px' })

    const table = text(win).locator('.cm-note-table table')
    const borders = await table.evaluate((t: HTMLTableElement) =>
      [...t.rows].map((r) => [...r.cells].map((c) => {
        const s = getComputedStyle(c)
        return [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth].map(parseFloat).join(' ')
      })),
    )
    expect(borders).toEqual([...Array(3).fill(['0 0 1 0', '0 0 1 0']), ['0 0 0 0', '0 0 0 0']])
    expect(await look(table.locator('th').first(), 'background-color', 'color', 'text-align')).toEqual({ 'background-color': 'rgba(0, 0, 0, 0)', color: await themeColour(dm, 'muted'), 'text-align': 'left' })
    const [t, line] = [await box(table), await box(text(win).locator('.cm-line', { hasText: 'End.' }))]
    expect(t.width).toBeCloseTo(line.width, 0)
  })
})

test('the blank line under a heading is a small gap the cursor reaches by keyboard and mouse, and typing in it makes it a line (#406)', async () => {
  const NOTE = '# Keep\n\nFirst text.\n\nSecond text.\n\n## Hall\n\nThird text.\n'
  await withNotesInApp({ 'Keep.md': NOTE }, async (dm, folder) => {
    const file = () => readFileSync(join(folder, 'Keep.md'), 'utf8')
    const win = await openWindow(dm, 'Keep')
    await size(win, 600, 600)
    const editor = text(win)
    const row = (n: number) => editor.locator('.cm-line').nth(n)
    const tall = async (n: number) => (await box(row(n))).height
    // Under each heading, and not between two paragraphs.
    for (const n of [1, 7]) {
      expect(await tall(n), `line ${n + 1}`).toBeGreaterThan(4)
      expect(await tall(n), `line ${n + 1}`).toBeLessThan(12)
    }
    expect(await tall(3)).toBeCloseTo(25.6, 0)

    const typed = async (what: string, there: string) => {
      await dm.keyboard.type(what)
      await expect.poll(() => tall(1), 'what is typed in the gap has a whole line').toBeGreaterThan(20)
      await dm.keyboard.press('Control+s')
      await expect.poll(file).toBe(there)
      await dm.keyboard.press('Control+a')
      // Two letters typed slowly are two steps to undo.
      await expect.poll(async () => (await dm.keyboard.press('Control+z'), await tall(1))).toBeLessThan(12)
    }
    // Down from the heading, and up from the text under it.
    await row(0).click()
    await dm.keyboard.press('End')
    await dm.keyboard.press('ArrowDown')
    await typed('down', NOTE.replace('\n\nFirst', '\ndown\nFirst'))
    await row(2).click()
    await dm.keyboard.press('ArrowUp')
    await typed('up', NOTE.replace('\n\nFirst', '\nup\nFirst'))
    // Through it: the cursor keeps its column.
    await row(0).click()
    await dm.keyboard.press('Home')
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown']) await dm.keyboard.press(key)
    await dm.keyboard.type('X')
    await expect(row(2)).toHaveText(/^F\w?X/)
    await dm.keyboard.press('Control+z')
    // Shift and an arrow selects to it.
    await row(0).click()
    await dm.keyboard.press('Home')
    await dm.keyboard.press('Shift+ArrowDown')
    await dm.keyboard.type('Y')
    await expect(row(0)).toHaveText('Y')
    await expect(row(1)).toHaveText('First text.')
    await dm.keyboard.press('Control+z')
    // A press in it.
    const gap = await box(row(1))
    await dm.mouse.click(gap.x + 80, gap.y + gap.height / 2)
    await typed('mouse', NOTE.replace('\n\nFirst', '\nmouse\nFirst'))
  })
})

/** Types `what` where the cursor is, sees the file become `there`, and takes it back. */
async function typeAndUndo(dm: Page, file: string, what: string, there: string): Promise<void> {
  const shown = () => dm.evaluate(() => (document.activeElement as HTMLElement).innerText)
  const before = await shown()
  await dm.keyboard.type(what)
  await dm.keyboard.press('Control+s')
  await expect.poll(() => readFileSync(file, 'utf8')).toBe(there)
  // On a slow computer half a second can pass between two letters, which are then two steps to undo.
  await expect.poll(async () => (await dm.keyboard.press('Control+z'), await shown())).toBe(before)
}

test('↑ from under a table stops at the small gap above it, and at what is nearer than a gap (#406)', async () => {
  const table = '| a | b |\n| - | - |\n| 1 | 2 |\n'
  const files = { 'Loot.md': `# Loot\n\n${table}\nAfter.\n`, 'Near.md': `# Near\n\nNearer.\n\n${table}\nAfter.\n`, 'Held.md': `# Held\n\n![[Loot]]\n\nAfter.\n` }
  await withNotesInApp(files, async (dm, folder) => {
    const under = async (name: string) => {
      const win = await openWindow(dm, name)
      await size(win, 600, 700)
      await text(win).locator('.cm-line', { hasText: 'After.' }).last().click()
      await dm.keyboard.press('ArrowUp')
      await dm.keyboard.press('ArrowUp')
      return win
    }
    await under('Loot')
    await typeAndUndo(dm, join(folder, 'Loot.md'), 'up', files['Loot.md'].replace('\n\n|', '\nup\n|'))
    // An Embed right under the gap shows its own text, as the cursor is on it.
    await expect(text(await under('Held'))).toContainText('![[Loot]]')
    await under('Near')
    await typeAndUndo(dm, join(folder, 'Near.md'), 'x', files['Near.md'].replace('Nearer.\n\n|', 'Nearer.\nx\n|'))
  })
})

test('the blank > line under a heading in a quote or callout is a small gap too, and typing in it stays in the quote (#406)', async () => {
  const NOTE = 'Top.\n\n> # Quoted\n>\n> First text.\n>\n> Second text.\n\n> [!note] Box\n> ## Boxed\n> \n> Third text.\n\n# Hall\n>\n> Fourth text.\n'
  await withNotesInApp({ 'Keep.md': NOTE }, async (dm, folder) => {
    const file = join(folder, 'Keep.md')
    const win = await openWindow(dm, 'Keep')
    await size(win, 600, 700)
    const row = (n: number) => text(win).locator('.cm-line').nth(n)
    const tall = async (n: number) => (await box(row(n))).height
    const small = async (n: number, when: string) => {
      await expect.poll(() => tall(n), `line ${n + 1}, ${when}`).toBeLessThan(12)
      expect(await tall(n), `line ${n + 1}, ${when}`).toBeGreaterThan(4)
    }
    for (const n of [3, 10]) await small(n, 'read')
    // Not between two paragraphs, nor where a quote starts under a heading outside it.
    for (const n of [5, 14]) expect(await tall(n), `line ${n + 1}`).toBeGreaterThan(20)
    for (const [n, from, key, what, there] of [
      [3, 2, 'ArrowDown', 'down', NOTE.replace('>\n> First', '>down\n> First')],
      [3, 4, 'ArrowUp', 'up', NOTE.replace('>\n> First', '>up\n> First')],
      [10, 9, 'ArrowDown', 'down', NOTE.replace('> \n> Third', '> down\n> Third')],
      [10, 11, 'ArrowUp', 'up', NOTE.replace('> \n> Third', '> up\n> Third')],
    ] as const) {
      await row(from).click()
      await dm.keyboard.press(key)
      await small(n, `after ${key}`)
      await typeAndUndo(dm, file, what, there)
    }
    // A press in it; what is typed has a whole line.
    const gap = await box(row(3))
    await dm.mouse.click(gap.x + 80, gap.y + gap.height / 2)
    await small(3, 'pressed')
    await dm.keyboard.type('in')
    await expect.poll(() => tall(3)).toBeGreaterThan(20)
    await expect(row(3)).toContainText('in')
  })
})

test('a code block that starts beside its bullet has the bullet inside its box (#406)', async () => {
  await withNotesInApp({ 'Code.md': '# Code\n\n- ```js\n  const chest = 1\n  ```\n- After\n\n```\nalone\n```\n' }, async (dm) => {
    const win = await openWindow(dm, 'Code')
    await size(win, 600, 500)
    if (shots) await win.screenshot({ path: `${shots}/note-code-in-list.png` })
    const first = text(win).locator('.cm-line.cm-lp-codeblock-first').first()
    const inBox = () => first.evaluate((line) => {
      const range = document.createRange()
      range.selectNodeContents(line)
      const lefts = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => r.left)
      return Math.min(...lefts) - line.getBoundingClientRect().left
    })
    expect(await inBox(), 'read').toBeCloseTo(12, 0)
    await first.click()
    expect(await inBox(), 'edited').toBeCloseTo(12, 0)
    if (shots) await win.screenshot({ path: `${shots}/note-code-in-list-edited.png` })
    // A code block of its own keeps its look.
    expect(await look(text(win).locator('.cm-line', { hasText: 'alone' }), 'padding-left', 'padding-right')).toEqual({ 'padding-left': '12px', 'padding-right': '12px' })
  })
})

const LISTS = [
  '# Lists', '', `- Bullet ${LONG}`, `    - Nested ${LONG}`, `        - Deeper ${LONG}`, `1. Numbered ${LONG}`, `    - Under a number ${LONG}`, `10. Tenth ${LONG}`,
  `100. Hundredth ${LONG}`, '', `- [ ] Open task ${LONG}`, `- [x] Done task ${LONG}`, `    - [ ] Nested task ${LONG}`, '', `* Star ${LONG}`, `  Goes on ${LONG}`, '', `> - Quoted ${LONG}`, `>   Quoting on ${LONG}`, `>     - Inner ${LONG}`, '', `> 1. Cited ${LONG}`, `>    Citing on ${LONG}`, '',
  `> [!note] Box\n> - Boxed ${LONG}\n>   Boxing on ${LONG}\n> - [ ] Ticked ${LONG}`, '', `- > Said ${LONG}`, `  > Saying on ${LONG}`, '', '- Holds', '', `  > Held ${LONG}`, `  > Holding on ${LONG}`, `  > - Within ${LONG}`, '', 'Last.', '',
].join('\n')

/** How far each line of text of the list item that holds `name` starts from the left, its mark left out. */
const starts = (host: Locator, name: string) =>
  text(host).locator('.cm-line', { hasText: name }).first().evaluate((line, name) => {
    const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
    const lefts = new Map<number, number>()
    let found = false
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const from = found ? 0 : node.textContent!.indexOf(name)
      if (from < 0) continue
      found = true
      // Word by word: a space at the end of a line hangs over it.
      for (const { 0: word, index } of node.textContent!.slice(from).matchAll(/\S+/g)) {
        const range = document.createRange()
        range.setStart(node, from + index)
        range.setEnd(node, from + index + word.length)
        const r = range.getClientRects()[0]
        const y = Math.round(r.top)
        lefts.set(y, Math.min(lefts.get(y) ?? Infinity, r.left))
      }
    }
    return [...lefts.values()].map((x) => x - line.getBoundingClientRect().left)
  }, name)

const ITEMS = ['Bullet', 'Nested', 'Deeper', 'Numbered', 'Under a number', 'Tenth', 'Hundredth', 'Open task', 'Done task', 'Nested task', 'Star', 'Goes on', 'Quoted', 'Quoting on', 'Inner', 'Cited', 'Citing on', 'Boxed', 'Boxing on', 'Ticked', 'Said', 'Saying on', 'Held', 'Holding on', 'Within']

test('the wrapped lines of a list item line up with its text: nested, numbered, tasks, in a quote or callout and around a quote, read and edited (#406)', async () => {
  await withNotesInApp({ 'Lists.md': LISTS }, async (dm, folder) => {
    const win = await openWindow(dm, 'Lists')
    const editor = text(win)
    /** The line that holds `name`, whole in sight: the editor draws only the lines near what shows, and drops the others a frame after a scroll. */
    const find = async (name: string) => {
      const line = editor.locator('.cm-line', { hasText: name }).first()
      const body = win.locator('.item-window-body')
      const scroller = await body.elementHandle()
      const inSight = async () => {
        await body.evaluate(() => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))))
        return line.evaluateAll(([line], b) => {
          const [at, room] = [line?.getBoundingClientRect(), b!.getBoundingClientRect()]
          if (at && at.top >= room.top && at.bottom <= room.bottom) return true
          // From where it is to the end, then again from the top.
          if (line) line.scrollIntoView({ block: 'center' })
          else b!.scrollTop = b!.scrollTop + b!.clientHeight >= b!.scrollHeight - 2 ? 0 : b!.scrollTop + 400
          return false
        }, scroller)
      }
      await expect.poll(inSight, { message: name, intervals: [0] }).toBe(true)
      return line
    }
    for (const w of [280, 600]) {
      await size(win, w, 760)
      const aligned = async (name: string, when: string) => {
        await find(name)
        const at = await starts(win, name)
        expect(at.length, `${name} wraps, ${when} at ${w} px`).toBeGreaterThan(1)
        for (const x of at) expect(Math.abs(x - at[0]), `${name}, ${when} at ${w} px: ${at.map((x) => x.toFixed(1)).join(' ')}`).toBeLessThanOrEqual(1)
        return at[0]
      }
      const read: Record<string, number> = {}
      for (const name of ITEMS) read[name] = await aligned(name, 'read')
      // Each level further in, a mark's room at the most; and going on with an item is as far in as the item.
      expect(read.Nested - read.Bullet).toBeGreaterThan(10)
      expect(read.Deeper - read.Nested).toBeCloseTo(read.Nested - read.Bullet, 0)
      expect(read.Deeper).toBeLessThan(80)
      for (const [on, item] of [['Goes on', 'Star'], ['Quoting on', 'Quoted'], ['Citing on', 'Cited'], ['Boxing on', 'Boxed'], ['Saying on', 'Said'], ['Held', 'Said'], ['Holding on', 'Held']]) {
        expect(read[on], `${on} at ${w} px`).toBeCloseTo(read[item], 0)
      }
      // With the cursor in it, where its marks show, the text stays where it was.
      for (const name of ITEMS) {
        await (await find(name)).click()
        await dm.keyboard.press('Home')
        expect(await aligned(name, 'edited'), `${name} edited at ${w} px`).toBeCloseTo(read[name], 0)
      }
      await editor.blur()
    }
    // Typing at the start of an item's text goes there.
    const nested = await find('Nested The')
    const place = () => nested.evaluate((line) => {
      const range = document.createRange()
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.textContent!.includes('Nested')) {
        range.setStart(n, n.textContent!.indexOf('Nested'))
        range.setEnd(n, n.textContent!.indexOf('Nested') + 1)
      }
      const r = range.getBoundingClientRect()
      return { x: r.left + 1, y: r.top + r.height / 2 }
    })
    // The lines it scrolled past are measured, which can move this one.
    let at = await place()
    await expect.poll(async () => {
      const last = at
      await settled(dm)
      at = await place()
      return at.y === last.y
    }).toBe(true)
    await dm.mouse.click(at.x, at.y)
    await dm.keyboard.type('Q')
    await dm.keyboard.press('Control+s')
    await expect.poll(() => readFileSync(join(folder, 'Lists.md'), 'utf8')).toBe(LISTS.replace('    - Nested', '    - QNested'))
  })
})

const CODE = `${'const treasure = findTheHiddenChest(room, "the third pillar");'.repeat(4)}${'x'.repeat(200)}`

test('images, long code and the text beside a wide table stay inside the window, also in a list (#406)', async () => {
  const note = `# Art\n\n| A wide table | With many columns | That does not fit | In a small window |\n| - | - | - | - |\n| Unshortened words | Unshortened words | Unshortened words | Unshortened words |\n\n${LONG}\n\n![[wide.png]]\n\n- In a list\n- ![[wide.png]]\n\n\`\`\`js\n${CODE}\n\`\`\`\n\nSome \`${CODE}\` code.\n\n- \`${CODE}\`\n`
  await withNotesInApp({ 'Art.md': note, 'wide.png': solidPng(1600, 300, [90, 60, 120]) }, async (dm) => {
    const win = await openWindow(dm, 'Art')
    for (const w of [280, 440, 780]) {
      await size(win, w, 600)
      const images = text(win).locator('img.cm-lp-image')
      await expect(images).toHaveCount(2)
      for (const i of [0, 1]) await expect.poll(() => images.nth(i).evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1600)
      const drawn = () => win.locator('.item-window-body').evaluate((body) => {
        const edge = body.getBoundingClientRect()
        const live = body.querySelector('.note-live')!.getBoundingClientRect()
        return {
          scrolls: body.scrollWidth - body.clientWidth,
          out: [...body.querySelectorAll('.cm-line, .cm-line *, img')].flatMap((e) => [...e.getClientRects()]).filter((r) => r.left < edge.left || r.right > live.right + 1 || r.right > edge.right).length,
          wide: body.querySelector<HTMLElement>('.cm-note-table')!.offsetWidth - live.width,
          images: [...body.querySelectorAll('img.cm-lp-image')].map((i) => i.getBoundingClientRect().width),
        }
      })
      await expect.poll(async () => Math.min(...(await drawn()).images), `both images show, ${w} px wide`).toBeGreaterThan(200)
      const out = await drawn()
      expect(out, `${w} px wide`).toMatchObject({ scrolls: 0, out: 0 })
      expect(out.wide, `the table's own box, ${w} px wide`).toBeLessThanOrEqual(0)
      expect(Math.max(...out.images), `${w} px wide`).toBeLessThanOrEqual(580)
    }
  })
})

test('a Note opened and saved without typing keeps its file byte for byte, and typing changes only what is typed (#406)', async () => {
  const odd = '---\r\ntags: [a,  b]\r\n---\r\n# Odd  #\r\n\r\n\r\n##Not a heading\r\n## Two ##\r\n   \r\n* star\r\n\t- tab  \r\n 1) one\r\n\r\n|a|b|\r\n|-|:-:|\r\n|1|2|\r\n\r\n> [!tip]- Fold\r\n> x\r\n\r\ntrailing   \r\n\r\n'
  const files = { 'Odd.md': Buffer.from(odd), 'Unix.md': Buffer.from('# Unix\n\n## Two\n\n- a\n    - b\n\n\nEnd without a line end') }
  await withNotesInApp(files, async (dm, folder) => {
    for (const name of ['Odd', 'Unix'] as const) {
      const win = await openWindow(dm, name)
      const file = join(folder, `${name}.md`)
      await expect(text(win).getByRole('heading', { level: 1 })).toBeVisible()
      await text(win).getByRole('heading', { level: 1 }).click()
      for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowUp', 'Control+s']) await dm.keyboard.press(key)
      await dm.keyboard.press('Control+End')
      await dm.keyboard.type('Z')
      await dm.keyboard.press('Backspace')
      await dm.keyboard.press('Control+s')
      await settled(dm)
      expect(readFileSync(file).equals(files[`${name}.md`]), name).toBe(true)
      await dm.keyboard.type('Z')
      await dm.keyboard.press('Control+s')
      await expect.poll(() => readFileSync(file, 'utf8')).toBe(`${files[`${name}.md`].toString()}Z`)
    }
  })
})

const SHOWN = `# Letter\n\n${LONG}\n\n## A second heading\n\n### A third\n\n- One\n    - Two\n\n1. First\n\n> [!note] Box\n> Boxed.\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n\`code\`\n\n![[Inner]]\n`
const INNER = `# Inner\n\n${LONG}\n\n## Deep\n\n- One\n\n| a | b |\n| - | - |\n| 1 | 2 |\n`

/** The size, line height, colour, capitals and frame of each kind of element in a rendered Note. */
const rendered = (note: Locator, kinds: string[]) =>
  note.evaluate((note, kinds) =>
    Object.fromEntries(kinds.map((kind) => {
      const s = getComputedStyle(note.querySelector(kind)!)
      return [kind, [s.fontSize, s.lineHeight, s.color, s.textTransform, s.letterSpacing, s.borderWidth, s.backgroundColor, s.textIndent].join(' | ')]
    })), kinds)

test('a Handout, an Embed and a Link preview look as they did before the Notes changed (#406)', async () => {
  await withNotesInApp({ 'Letter.md': SHOWN, 'Inner.md': INNER, 'Links.md': 'To [[Inner]].\n\n![[Inner]]\n\n- ![[Inner]]\n' }, async (dm, _folder, app) => {
    const pinId = await dispatch(dm, { type: 'addNotePin', path: 'Letter.md', x: 350, y: 350 })
    await dispatch(dm, { type: 'showHandout', pinId })
    const outline = dm.getByRole('group', { name: 'Handout Letter' })
    await expect(outline).toContainText('Deep')
    await showTableViewWindow(dm)
    const player = await windowFor(app, 'player.html')
    await dm.getByRole('button', { name: /^Send/ }).click()
    const card = player.locator('#handouts .handout-card')
    await expect(card).toContainText('Deep')
    // What the integration branch drew before this change (5c67f8c).
    for (const host of [card, outline]) expect(await rendered(host.locator('.note').first(), Object.keys(HANDOUT))).toEqual(HANDOUT)
    if (shots) {
      // Alone and at its own size, whatever the Table View: for comparing the picture with another branch's.
      const html = await card.evaluate((c) => c.outerHTML)
      await player.evaluate((html) => {
        const page = document.body.appendChild(document.createElement('div'))
        page.id = 'alone'
        page.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#fff'
        page.innerHTML = html
        Object.assign((page.firstChild as HTMLElement).style, { transform: 'none', maxHeight: 'none' })
      }, html)
      await player.locator('#alone .handout-card').screenshot({ path: `${shots}/handout.png` })
      await player.evaluate(() => document.getElementById('alone')!.remove())
    }

    const win = await openWindow(dm, 'Links')
    for (const w of [300, 560]) {
      await size(win, w, 700)
      for (const n of [0, 1]) {
        const embed = win.locator('.note-embed').nth(n)
        expect(await rendered(embed, Object.keys(EMBED)), `Embed ${n + 1} at ${w} px`).toEqual(EMBED)
      }
    }
    if (shots) await win.locator('.note-embed').first().screenshot({ path: `${shots}/embed.png` })
    await win.getByRole('link', { name: 'Inner' }).first().hover()
    const preview = dm.locator('.note-preview')
    await expect(preview).toContainText('The road')
    expect(await rendered(preview.locator('xpath=..'), Object.keys(PREVIEW))).toEqual(PREVIEW)
    if (shots) await preview.screenshot({ path: `${shots}/link-preview.png` })
  })
})

const HANDOUT: Record<string, string> = {
  p: '15px | 21.75px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  h1: '22px | 31.9px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  h2: '22.5px | 32.625px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  h3: '17.55px | 25.4475px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  li: '15px | 21.75px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  blockquote: '15px | 21.75px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  th: '15px | 21.75px | rgb(34, 34, 34) | none | normal | 1px | rgba(0, 0, 0, 0) | 0px',
  td: '15px | 21.75px | rgb(34, 34, 34) | none | normal | 1px | rgba(0, 0, 0, 0) | 0px',
  code: '15px | 21.75px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  '.note-embed': '15px | 21.75px | rgb(34, 34, 34) | none | normal | 1px 1px 1px 3px | rgba(0, 0, 0, 0.04) | 0px',
  '.note-embed-title': '12px | 17.4px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  '.note-embed h1': '22px | 31.9px | rgb(34, 34, 34) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
}
const EMBED: Record<string, string> = {
  '.note-embed-title': '12px | 19.2px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  h1: '30px | 48px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  'p:not(.note-embed-title)': '15px | 24px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  h2: '22.5px | 36px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  li: '15px | 24px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  th: '15px | 24px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  td: '15px | 24px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
}
const PREVIEW: Record<string, string> = {
  '.note-preview-title': '13px | 18.85px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
  p: '13px | 18.85px | rgb(205, 214, 244) | none | normal | 0px | rgba(0, 0, 0, 0) | 0px',
}

const PICTURE = `# The Ruined Hall

> [!note] Read aloud
> Moss covers the broken pillars, and somewhere above you a chain creaks. The air smells of wet ash.

Three [[Goblins]] keep watch from the balcony. They are bored, and **more afraid of the dragon** than of the party.

## What the party can find

- A cracked **sun medallion** under the third pillar (DC 13 Investigation). It is warm to the touch and glows when Old Marrow is near
    - Its back reads *for the one who waits below the lake*, in Dwarvish
- Fresh claw marks, far too large for a goblin

1. First the door closes behind them, and the braziers light up one by one
2. Then the floor tilts

- [x] Prepare the ambush for when they come back up
- [ ] Draw the balcony

### Treasure

| Item | Where | Worth |
| --- | --- | --- |
| Rope | Under the stairs | 1 gp |
| Silver mirror | The high shelf | 25 gp |
| Old key | [[Goblins]] | nothing |

![[hall.png]]

> [!warning] The floor
> It gives way under more than two people.

\`\`\`js
${'rollInitiative(goblins, { surprised: false, light: "dim" }); '.repeat(3)}
\`\`\`

![[Goblins]]

End.
`

/** Pictures of a Note in its window (#406, #408), for the DM to judge; they assert nothing themselves. */
for (const [width, height] of SIZES)
  test(`pictures of a Note at ${width}x${height}: every size, edited, its menus and header, beside the tree, in a dark and two light Themes (#406, #408)`, { tag: '@pictures' }, async () => {
    test.skip(!shots, 'needs E2E_SHOTS')
    test.slow()
    const to = join(shots!, `${width}x${height}`)
    mkdirSync(to, { recursive: true })
    const art = solidPng(900, 420, [70, 80, 110], (x, y) => ((x >> 5) + (y >> 5)) % 2 ? [90, 100, 130] : undefined)
    const files = { 'Places/The Ruined Hall.md': PICTURE, 'Places/Goblins.md': '# Goblins\n\nFour of them, with *short bows*. Their chief is [[Old Marrow]].\n', 'Places/hall.png': art, 'NPCs/Old Marrow.md': '# Old Marrow\n\nWaits in the cellar.\n', 'Session 1.md': '# Session 1\n' }
    await withNotes(files, (folder) =>
      withApp(async (app, dm) => {
        await resizeDm(app, dm, width, height)
        await setFolder(dm, folder)
        const { map } = await drawArt(dm, 'dark')
        await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Ruined hall' }), map)
        await mapFollowed(dm)
        await dispatch(dm, { type: 'addNotePin', path: 'Places/The Ruined Hall.md', x: 1900, y: 400 })
        const hall = noteWindow(dm, 'The Ruined Hall')
        const line = (holds: string) => text(hall).locator('.cm-line', { hasText: holds }).first()
        /** The whole DM View, the pointer away from the window unless `here`. */
        const save = async (name: string, { here = false } = {}) => {
          if (!here) await dm.mouse.move(2, 400)
          await settled(dm)
          await dm.screenshot({ path: join(to, `${name}.png`), caret: 'initial' })
        }
        const place = async (w: number, h: number) => {
          await moveTo(hall, 100, 80)
          await size(hall, w, h)
          await hall.locator('.item-window-body').evaluate((b) => (b.scrollTop = 0))
        }
        /** Scrolls to a line further on, to the top or `block`. */
        const scrollTo = async (holds: string, block: ScrollLogicalPosition = 'start') => (await drawnLine(hall, holds)).evaluate((l, block) => l.scrollIntoView({ block }), block)
        await openWindow(dm, 'The Ruined Hall')
        for (const theme of ['Default', 'Light', 'Parchment']) {
          await pickThemeBesideNote(dm, theme)
          const own = theme.toLowerCase()
          for (const [w, h] of [[280, 200], [360, 480], [440, 600], [780, 600]]) {
            if (theme === 'Parchment' && w !== 440) continue
            await place(w, h)
            await save(`${own}-note-${w === 780 ? 'wide-' : ''}${w}x${h}`)
            if (w < 440 || theme === 'Parchment') continue
            await scrollTo('Treasure')
            await save(`${own}-table-and-image-${w}`)
            await scrollTo('rollInitiative', 'center')
            await save(`${own}-long-code-${w}`)
          }
          if (theme === 'Parchment') continue

          // Typed in, with words selected, then on a new line.
          await place(440, 600)
          await line('keep watch').click()
          // The end of the row, then of the paragraph.
          for (let i = 0; i < 2; i++) await dm.keyboard.press('End')
          await dm.keyboard.type(' They want to go home.')
          for (let i = 0; i < 2; i++) await dm.keyboard.press('Control+Shift+ArrowLeft')
          await save(`${own}-editing-440`)
          await dm.keyboard.press('ArrowRight')
          for (const key of ['End', 'Enter', 'Enter', 'ArrowUp']) await dm.keyboard.press(key)
          await save(`${own}-editing-new-line-440`)
          await dm.keyboard.type('/')
          await expect(dm.locator('.cm-tooltip-autocomplete')).toBeVisible()
          await save(`${own}-slash-menu-440`)
          await dm.keyboard.press('Escape')
          for (let i = 0; i < 4; i++) await dm.keyboard.press('Control+z')
          await expect(line('Three')).not.toContainText('home')
          await dm.keyboard.press('Control+s')
          await expect(hall.getByRole('button', { name: 'Save' })).toHaveCount(0)

          // Beside the tree. Where the Vault is, and whether it is folded, is the app's.
          await openNotes(dm)
          for (const name of ['Places', 'NPCs']) if ((await noteEntry(dm, name).getAttribute('aria-expanded')) !== 'true') await noteEntry(dm, name).click()
          await save(`${own}-tree-and-note-440`)
          await closeVault(dm)
        }

        // The rest in Default's colours. The small gap under a heading and a list, edited.
        await pickThemeBesideNote(dm, 'Default')
        await place(440, 600)
        await line('The Ruined Hall').click()
        await dm.keyboard.press('ArrowDown')
        await save('default-editing-in-gap-440')
        await line('Its back reads').click()
        await dm.keyboard.press('Home')
        await save('default-editing-list-440')
        // An Embed, with its frame under its text.
        await scrollTo('End.', 'end')
        await text(hall).locator('.note-embed').getByText('Four of them').click()
        await expect(line('![[Goblins]]')).toBeVisible()
        await save('default-editing-embed-440')
        // The pointer and the focus elsewhere.
        await dm.evaluate(() => (document.activeElement as HTMLElement).blur())
        await save('default-header-faint-440')
        // The smallest window at the bottom, with each menu.
        await size(hall, 280, 200)
        const low = (await windowBox(dm)).height - 200
        await moveTo(hall, 60, low)
        const menu = (name: string) => hall.getByRole('toolbar', { name: 'Formatting' }).getByRole('button', { name, exact: true })
        for (const [name, file] of [['Heading', 'heading'], ['Quote or callout', 'quote']]) {
          await menu(name).click()
          await save(`default-menu-${file}-280-at-the-bottom`)
          await dm.keyboard.press('Escape')
        }
        await size(hall, 440, 200)
        await menu('Image').click()
        await save('default-menu-image-440-at-the-bottom')
        await dm.keyboard.press('Escape')
        // Every button of the header: between two other Notes read there, in an Obsidian vault, kept open, and with something typed.
        await size(hall, 280, 200)
        await moveTo(hall, 100, 80)
        mkdirSync(join(folder, '.obsidian'))
        await comeBack(dm)
        await openWindow(dm, 'Session 1')
        await openWindow(dm, 'The Ruined Hall')
        await scrollTo('Three')
        await text(hall).getByRole('link', { name: 'Goblins' }).first().click()
        const goblins = noteWindow(dm, 'Goblins')
        await text(goblins).getByRole('link', { name: 'Old Marrow' }).click()
        await noteWindow(dm, 'Old Marrow').getByRole('button', { name: 'Back' }).click()
        await goblins.getByRole('button', { name: 'Back' }).click()
        await line('The Ruined Hall').click()
        await dm.keyboard.press('End')
        await dm.keyboard.type('!')
        await hall.getByRole('button', { name: 'Keep open' }).click()
        for (const name of ['Back', 'Forward', 'Save', 'Show to players', 'Open in Obsidian', 'Keep open', 'Close']) await expect(hall.getByRole('button', { name, exact: true })).toBeVisible()
        await save('default-header-every-button-280')
        await size(hall, 440, 600)
        await save('default-header-every-button-440')
      }),
    )
  })
