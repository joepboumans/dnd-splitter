import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { bottom, box } from './boxes'
import { noteWindow, openNote } from './dmPanels'
import { settled, withApp } from './electronApp'
import { line, onDisk, openWindow, save, text, withNotesInApp } from './noteInWindow'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

/** `below` starts under the words of `line` (no overlap) and is drawn wide enough to read. The line's own box may hold it, so only its words count. */
async function expectUnder(below: Locator, line: Locator): Promise<void> {
  await expect(async () => {
    const l = await line.evaluate((el) => {
      const words = document.createRange()
      words.selectNodeContents(el)
      const frame = el.querySelector('.cm-lp-embed')
      if (frame) words.setEndBefore(frame)
      const { y, height } = words.getBoundingClientRect()
      return { y, height }
    })
    const b = (await below.boundingBox())!
    expect(l.height).toBeGreaterThan(10)
    expect(b.y).toBeGreaterThanOrEqual(l.y + l.height - 1)
    expect(b.y - (l.y + l.height)).toBeLessThan(40)
    expect(b.width).toBeGreaterThan(100)
    expect(b.height).toBeGreaterThan(40)
  }).toPass({ timeout: 5000 })
}

test('an Embed being edited shows its raw text with the image, Note or Library card still under it (#336)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-embed-editing-e2e-'))
  writeFileSync(join(folder, 'Campfire.png'), solidPng(300, 200, [220, 120, 40]))
  writeFileSync(join(folder, 'Lore.md'), 'Old stories by the fire.\n')
  writeFileSync(join(folder, 'Camp.md'), '# Camp\n\n![[Campfire.png]]\n\nBeware [[@Goblin]].\n\n![[Lore]]\n\n![[@Goblin]]')
  const read = () => readFileSync(join(folder, 'Camp.md'), 'utf8')
  try {
    await withApp(async (_app, dm) => {
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const camp = await openNote(dm, 'Camp')
      const editor = camp.getByRole('textbox', { name: 'Note text' })
      const image = editor.getByRole('img', { name: 'Campfire.png' })
      const card = editor.locator('.note-library-embed')
      const note = editor.locator('.note-embed', { hasText: 'Old stories' })
      const raw = (words: string) => line(camp, words)
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300)
      await expect(card).toHaveCount(1)
      await expect(raw('![[')).toHaveCount(0)

      // The image line: its text to edit, the image under it.
      await editor.getByRole('heading', { level: 1 }).click()
      await dm.keyboard.press('Control+Home')
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('ArrowDown')
      await expect(raw('![[Campfire.png]]')).toBeVisible()
      await expect(image).toHaveCount(1)
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(300)
      await expectUnder(image, raw('![[Campfire.png]]'))

      // A plain link being edited adds nothing under it.
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('End')
      await dm.keyboard.press('ArrowLeft')
      await expect(raw('[[@Goblin]].')).toBeVisible()
      await expect(raw('![[Campfire.png]]')).toHaveCount(0)
      await expect(card).toHaveCount(1)

      // ArrowDown lands on the embedded Note's line (not past it): its text shows; ArrowUp from below lands there too.
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('ArrowDown')
      await expect(raw('![[Lore]]')).toBeVisible()
      await dm.keyboard.press('ArrowDown')
      await dm.keyboard.press('ArrowDown')
      await expect(raw('![[@Goblin]]')).toBeVisible()
      await expect(raw('![[Lore]]')).toHaveCount(0)
      await dm.keyboard.press('ArrowUp')
      await dm.keyboard.press('ArrowUp')
      await expect(raw('![[Lore]]')).toBeVisible()
      await dm.keyboard.press('ArrowUp')
      await dm.keyboard.press('ArrowUp')
      await dm.keyboard.press('End')
      await dm.keyboard.press('ArrowLeft')
      await expect(raw('[[@Goblin]].')).toBeVisible()
      await expect(raw('![[Lore]]')).toHaveCount(0)

      // An embedded Note, by a click on its frame.
      await note.getByText('Old stories').click()
      await expect(raw('![[Lore]]')).toBeVisible()
      await expect(note).toHaveCount(1)
      await expectUnder(note, raw('![[Lore]]'))

      // The Library card on the last line; it follows the typing, "not found" while the name is wrong.
      await dm.keyboard.press('Control+End')
      await expect(raw('![[@Goblin]]')).toBeVisible()
      await expect(raw('![[Lore]]')).toHaveCount(0)
      await expect(card).toHaveCount(1)
      await expectUnder(card, raw('![[@Goblin]]'))
      if (shots) await camp.screenshot({ path: join(shots, 'embed-while-editing.png') })
      await dm.keyboard.press('ArrowLeft')
      await dm.keyboard.press('ArrowLeft')
      await dm.keyboard.type('x')
      await expect(editor.locator('.note-embed-missing')).toContainText('Not in Library: @Goblinx')
      await dm.keyboard.press('Backspace')
      await expect(card).toHaveCount(1)
      await expect(card).toContainText('Goblin')

      // A click on the card adds no line; one below it types on a new last line, and the card shows alone again.
      const lines = await editor.locator('.cm-line').count()
      const at = await box(card)
      await dm.mouse.click(at.x + at.width / 2, at.y + at.height - 10)
      await expect(editor.locator('.cm-line')).toHaveCount(lines)
      // On a smaller screen the Note is longer than its window: scroll to its end, where room is kept under the card. The editor draws
      // the card anew a moment after the click, and it has no place until then.
      const body = camp.locator('.item-window-body')
      const room = async () => {
        await body.evaluate((el) => el.scrollTo(0, el.scrollHeight))
        return bottom(await box(body)) - bottom(await box(card))
      }
      await expect.poll(room).toBeGreaterThan(120)
      await dm.mouse.click((await box(card)).x + 40, bottom(await box(body)) - 60)
      await expect(raw('![[@Goblin]]')).toHaveCount(0)
      await expect(card).toHaveCount(1)
      await dm.keyboard.type('After.')
      await dm.keyboard.press('Control+s')
      await expect.poll(read).toBe('# Camp\n\n![[Campfire.png]]\n\nBeware [[@Goblin]].\n\n![[Lore]]\n\n![[@Goblin]]\nAfter.')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

/** What the Notes of the tests below embed. */
const EMBEDDED = { 'Campfire.png': solidPng(300, 120, [220, 120, 40]), 'Lore.md': 'Old stories by the fire.\n' }
/** Where an Embed is drawn, framed or as an image. */
const frames = (win: Locator) => text(win).locator('.cm-lp-embed, .cm-lp-image')
/** Waits until `count` Embeds are drawn and their images are in: what is still growing moves the lines under the keys and the mouse. */
async function drawn(win: Locator, count = 1): Promise<void> {
  await expect(frames(win)).toHaveCount(count)
  await expect.poll(() => text(win).locator('.cm-lp-embed img, img.cm-lp-image').evaluateAll((all) => all.every((img) => (img as HTMLImageElement).naturalWidth > 0))).toBe(true)
  await settled(win.page())
}
/** A click in the lower half of a frame, clear of its links and buttons: it puts the cursor at the end of the Embed's line. */
const frameEnd = async (frame: Locator) => {
  const { width, height } = await box(frame)
  return { x: width - 8, y: height * 0.7 }
}
type Reach = 'ArrowUp' | 'ArrowDown' | 'click'
/** Puts the cursor on the line of the Note's only drawn `embed`, from the words above or below it or by a click on its frame. */
async function reach(win: Locator, embed: string, how: Reach): Promise<void> {
  const { keyboard } = win.page()
  // The editor measures a line anew a moment after its image came in: a key pressed before lands elsewhere, so then again.
  await expect(async () => {
    if (how === 'click') await frames(win).click({ position: await frameEnd(frames(win)) })
    else {
      await line(win, how === 'ArrowUp' ? 'After' : 'Before').click()
      for (const key of ['Home', how, how]) await keyboard.press(key)
    }
    await expect(line(win, embed)).toBeVisible({ timeout: 500 })
  }).toPass()
}

test('typing on the line of an Embed changes only that line in the saved file, whatever it embeds and however the line is reached (#491)', async () => {
  const embeds = { Note: '![[Lore]]', Image: '![[Campfire.png]]', Card: '![[@Goblin]]', Missing: '![[Nowhere]]' }
  const cases = Object.entries(embeds).flatMap(([kind, embed]) =>
    // A click on an image itself does not put the cursor on its line.
    (kind === 'Image' ? (['ArrowUp', 'ArrowDown'] as const) : (['ArrowUp', 'ArrowDown', 'click'] as const)).map((how) => ({ name: `${kind} by ${how}`, embed, how })),
  )
  const notes = Object.fromEntries(cases.map(({ name, embed }) => [`${name}.md`, `Before.\n\n${embed}\n\nAfter.\n`]))
  await withNotesInApp({ ...EMBEDDED, ...notes }, async (dm, folder) => {
    for (const { name, embed, how } of cases) {
      const win = await openWindow(dm, name)
      await drawn(win)
      await reach(win, embed, how)
      await expect(frames(win)).toHaveCount(1)
      await expectUnder(frames(win), line(win, embed))
      await dm.keyboard.type('xyz')
      await expect(frames(win)).toHaveCount(1)
      const typed = how === 'click' ? `${embed}xyz` : `xyz${embed}`
      await save(win)
      expect.soft(onDisk(folder, name), name).toBe(`Before.\n\n${typed}\n\nAfter.\n`)
    }
  })
})

test('typing on the line of an Embed keeps what is right below it, and typing below it keeps the Embed (#491)', async () => {
  const cases: { name: string; note: string; keys: string[]; after: string }[] = [
    { name: 'Text below', note: 'Before.\n\n![[Lore]]\nAfter.\n', keys: [], after: 'Before.\n\nxyz![[Lore]]\nAfter.\n' },
    { name: 'Embed below', note: 'Before.\n\n![[Lore]]\n![[@Goblin]]\nAfter.\n', keys: ['End'], after: 'Before.\n\n![[Lore]]xyz\n![[@Goblin]]\nAfter.\n' },
    { name: 'Embed above', note: 'Before.\n\n![[Lore]]\n![[@Goblin]]\nAfter.\n', keys: ['ArrowDown'], after: 'Before.\n\n![[Lore]]\nxyz![[@Goblin]]\nAfter.\n' },
    { name: 'Last line', note: 'Before.\n\n![[Lore]]', keys: ['End'], after: 'Before.\n\n![[Lore]]xyz' },
    { name: 'In a sentence', note: 'Before.\n\nSee ![[Lore]] first.\nAfter.\n', keys: Array(4).fill('ArrowRight'), after: 'Before.\n\nSee xyz![[Lore]] first.\nAfter.\n' },
    // The first End stops before the frame drawn in the line, which shows the Embed's text.
    { name: 'In a list', note: 'Before.\n\n- ![[Lore]]\n- After.\n', keys: ['End', 'End'], after: 'Before.\n\n- ![[Lore]]xyz\n- After.\n' },
    { name: 'Windows line ends', note: 'Before.\r\n\r\n![[Lore]]\r\nAfter.\r\n', keys: [], after: 'Before.\r\n\r\nxyz![[Lore]]\r\nAfter.\r\n' },
    { name: 'Line below', note: 'Before.\n\n![[Lore]]\n\nAfter.\n', keys: ['ArrowDown'], after: 'Before.\n\n![[Lore]]\nxyz\nAfter.\n' },
  ]
  await withNotesInApp({ ...EMBEDDED, ...Object.fromEntries(cases.map(({ name, note }) => [`${name}.md`, note])) }, async (dm, folder) => {
    for (const { name, note, keys, after } of cases) {
      const win = await openWindow(dm, name)
      await drawn(win, note.split('![[').length - 1)
      await line(win, 'Before').click()
      for (const key of ['Home', 'ArrowDown', 'ArrowDown', ...keys]) await dm.keyboard.press(key)
      await dm.keyboard.type('xyz')
      await save(win)
      expect.soft(onDisk(folder, name), name).toBe(after)
    }
  })
})

test('↑, ↓, End and a click on its frame go where they go without the frame of an Embed being edited, and the text below stays right under it (#491)', async () => {
  const note = 'Before it are some words.\n\n![[Lore]]\n\nAfter it are some words.\n'
  await withNotesInApp({ ...EMBEDDED, 'Keys.md': note, 'Close.md': 'Before.\n\n![[Lore]]\nAfter.\n' }, async (dm, folder) => {
    /** Where the cursor stands on a line with words. */
    const cursor = () => dm.evaluate(() => (({ x, y, height }) => ({ x, y: y + height / 2 }))(getSelection()!.getRangeAt(0).getBoundingClientRect()))
    const inLine = async (line: Locator) => {
      const [at, { y, height }] = [await cursor(), await box(line)]
      return at.y > y && at.y < y + height
    }
    const win = await openWindow(dm, 'Keys')
    const [raw, after, frame] = [line(win, '![[Lore]]'), line(win, 'After'), frames(win)]
    await drawn(win)

    // ↓ past the frame keeps the cursor's place on the line, over the blank line too; ↑ comes back onto the Embed's line, and leaves it.
    await reach(win, '![[Lore]]', 'ArrowDown')
    await dm.keyboard.press('End')
    const end = await cursor()
    for (const key of ['ArrowDown', 'ArrowDown']) await dm.keyboard.press(key)
    await expect(raw).toHaveCount(0)
    expect(await inLine(after)).toBe(true)
    expect(Math.abs((await cursor()).x - end.x)).toBeLessThan(10)
    for (const key of ['ArrowUp', 'ArrowUp']) await dm.keyboard.press(key)
    await expect(raw).toBeVisible()
    for (const key of ['ArrowUp', 'ArrowUp']) await dm.keyboard.press(key)
    await expect(raw).toHaveCount(0)
    expect(await inLine(line(win, 'Before'))).toBe(true)

    // A click on the frame shows the Embed's text, and one on the frame under that text stays on its line.
    await reach(win, '![[Lore]]', 'click')
    await expectUnder(frame, raw)
    await frame.click({ position: await frameEnd(frame) })
    await expect(raw).toBeVisible()
    // The cursor stands beside that text, not beside the frame.
    expect(await inLine(raw)).toBe(true)
    expect((await cursor()).y).toBeLessThan((await box(frame)).y)
    await dm.keyboard.type('x')
    await save(win)
    expect(onDisk(folder, 'Keys')).toBe(note.replace('![[Lore]]', '![[Lore]]x'))

    // No empty line between the frame and the text below it.
    const close = await openWindow(dm, 'Close')
    await drawn(close)
    const gap = async () => (await box(line(close, 'After'))).y - bottom(await box(text(close).locator('.note-embed')))
    const before = await gap()
    await reach(close, '![[Lore]]', 'ArrowDown')
    if (shots) await close.screenshot({ path: join(shots, 'embed-while-editing-close.png') })
    await expect.poll(gap).toBeCloseTo(before, 0)
  })
})

test('the frame of an Embed keeps its place and width while its text is edited, on a line of its own and in a list, a quote and a callout (#491)', async () => {
  const sources = { 'On its own': '![[Lore]]', 'In a list': '- ![[Lore]]', 'In a quote': '> ![[Lore]]', 'In a callout': '> [!note] Read aloud\n> ![[Lore]]' }
  const notes = Object.fromEntries(Object.entries(sources).map(([name, source]) => [`${name}.md`, `Before.\n\n${source}\n\nAfter.\n`]))
  await withNotesInApp({ ...EMBEDDED, ...notes }, async (dm) => {
    for (const name of Object.keys(sources)) {
      const win = await openWindow(dm, name)
      await drawn(win)
      const frame = text(win).locator('.note-embed')
      const [rest, { x: left, width: room }] = [await box(frame), await box(line(win, 'Before'))]
      if (name === 'On its own') expect(rest, name).toMatchObject({ x: left, width: room })
      else expect(rest.x, `${name}: set in`).toBeGreaterThan(left + 10)
      await reach(win, '![[Lore]]', 'click')
      const edited = await box(frame)
      expect.soft(edited.x, `${name}: its left edge`).toBeCloseTo(rest.x, 0)
      expect.soft(edited.width, `${name}: its width`).toBeCloseTo(rest.width, 0)
      await expectUnder(frame, line(win, '![[Lore]]'))
      if (shots) await win.screenshot({ path: join(shots, `embed-edited-${name.toLowerCase().replaceAll(' ', '-')}.png`), caret: 'initial' })
    }
  })
})

/**
 * Where a press on the frame of the Embed in `source` puts the cursor, which types a `y`. At rest: before or after the Embed's text, by the half of the
 * frame it is on, the upper and lower one of an Embed alone on its line and else the left and right one. While its text is edited, which `keys` reach
 * from the start of the line: at the end of the line.
 */
const PRESSES: { name: string; source: string; keys: string[]; rest: Record<string, string>; edited: string }[] = [
  {
    name: 'Alone',
    source: '![[Lore]]',
    keys: [],
    rest: { 'left top': 'y![[Lore]]', 'left bottom': '![[Lore]]y', 'right top': 'y![[Lore]]', 'right bottom': '![[Lore]]y' },
    edited: '![[Lore]]y',
  },
  {
    name: 'In a list',
    source: '- ![[Lore]]',
    keys: ['End'],
    rest: { 'left top': '- y![[Lore]]', 'left bottom': '- y![[Lore]]', 'right top': '- ![[Lore]]y', 'right bottom': '- ![[Lore]]y' },
    edited: '- ![[Lore]]y',
  },
  {
    name: 'In a sentence',
    source: 'See ![[Lore]] first.',
    keys: Array(4).fill('ArrowRight'),
    rest: { 'left top': 'See y![[Lore]] first.', 'left bottom': 'See y![[Lore]] first.', 'right top': 'See ![[Lore]]y first.', 'right bottom': 'See ![[Lore]]y first.' },
    edited: 'See ![[Lore]] first.y',
  },
]
for (const { name, source, keys, rest, edited } of PRESSES)
  test(`a press anywhere on the frame of an Embed ${name.toLowerCase()} places the cursor and selects nothing, also when the mouse moves a little before its release (#491)`, () => {
    const note = (line: string) => `Before.\n\n${line}\n\nAfter.\n`
    return withNotesInApp({ ...EMBEDDED, [`${name}.md`]: note(source) }, async (dm, folder) => {
      const win = await openWindow(dm, name)
      const [frame, raw] = [frames(win), line(win, '![[')]
      await drawn(win)
      for (const editing of [false, true])
        for (const [place, typed] of Object.entries(rest))
          for (const move of ['', 'a double click', '1 px', '8 px']) {
            await line(win, 'Before').click()
            await expect(raw).toHaveCount(0)
            if (editing) {
              for (const key of ['Home', 'ArrowDown', 'ArrowDown', ...keys]) await dm.keyboard.press(key)
              await expect(raw).toBeVisible()
            }
            const { x, y, width, height } = await box(frame)
            // Clear of the link on top of the frame.
            const at = { x: place.startsWith('left') ? x + 36 : x + width - 36, y: place.endsWith('top') ? y + 6 : y + height - 8 }
            await dm.mouse.move(at.x, at.y)
            await dm.mouse.down()
            if (move.endsWith('px')) await dm.mouse.move(at.x + parseInt(move), at.y + parseInt(move))
            await dm.mouse.up()
            if (move === 'a double click') {
              await dm.mouse.down({ clickCount: 2 })
              await dm.mouse.up({ clickCount: 2 })
            }
            await dm.keyboard.type('y')
            await save(win)
            expect.soft(onDisk(folder, name), `${editing ? 'edited' : 'at rest'}, ${place}, ${move}`).toBe(note(editing ? edited : typed))
            await dm.keyboard.press('Control+z')
            await save(win)
            expect(onDisk(folder, name)).toBe(note(source))
          }
    })
  })

test('a drag of the mouse still selects text across an Embed, onto its frame and from it, and a link in the frame still opens its Note (#491)', () => {
  const note = 'Before.\n\n![[Lore]]\n\nAfter.\n'
  return withNotesInApp({ ...EMBEDDED, 'Across.md': note }, async (dm, folder) => {
    const win = await openWindow(dm, 'Across')
    const [frame, before, after] = [frames(win), line(win, 'Before'), line(win, 'After')]
    await drawn(win)
    const beforeIt = async () => (({ x, y, height }) => ({ x: x + 1, y: y + height / 2 }))(await box(before))
    const afterIt = async () => (({ x, y, width, height }) => ({ x: x + width - 4, y: y + height / 2 }))(await box(after))
    /** On the frame, under the middle of the Embed's text. */
    const onIt = async () => (({ x, y, height }) => ({ x: x + 36, y: y + height * 0.75 }))(await box(frame))
    for (const [name, from, to, left] of [
      ['across it', beforeIt, afterIt, '\n'],
      ['down onto it', beforeIt, onIt, '\n\nAfter.\n'],
      ['up onto it', afterIt, onIt, 'Before.\n\n![[Lore]]\n'],
      ['down from it', onIt, afterIt, 'Before.\n\n![[Lore]]\n'],
      ['up from it', onIt, beforeIt, '\n\nAfter.\n'],
    ] as const) {
      // Off the Embed's line, so that a press finds its frame at rest.
      await after.click()
      await expect(line(win, '![[')).toHaveCount(0)
      const at = await from()
      await dm.mouse.move(at.x, at.y)
      await dm.mouse.down()
      // Selecting the Embed shows its text, which moves what is below it: so where it ends is measured on the way too.
      for (const part of [0.3, 0.6, 1, 1]) {
        const end = await to()
        await dm.mouse.move(at.x + (end.x - at.x) * part, at.y + (end.y - at.y) * part)
      }
      await dm.mouse.up()
      await dm.keyboard.press('Backspace')
      await save(win)
      expect.soft(onDisk(folder, 'Across'), name).toBe(left)
      await dm.keyboard.press('Control+z')
      await save(win)
      expect(onDisk(folder, 'Across')).toBe(note)
    }

    await reach(win, '![[Lore]]', 'click')
    await frame.getByRole('link', { name: 'Lore' }).click()
    await expect(text(noteWindow(dm, 'Lore'))).toContainText('Old stories by the fire.')
  })
})
