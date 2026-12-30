import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { bottom, box } from './boxes'
import { noteWindow, openNote } from './dmPanels'
import { settled, withApp } from './electronApp'
import { openWindow, text, withNotesInApp } from './noteInWindow'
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
      const raw = (text: string) => editor.locator('.cm-line', { hasText: text })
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
      const box = (await card.boundingBox())!
      await dm.mouse.click(box.x + box.width / 2, box.y + box.height - 10)
      await expect(editor.locator('.cm-line')).toHaveCount(lines)
      // On a smaller screen the Note is longer than its window: scroll to its end, where room is kept under the card.
      await camp.locator('.item-window-body').evaluate((el) => el.scrollTo(0, el.scrollHeight))
      const under = (await card.boundingBox())!
      const body = (await camp.locator('.item-window-body').boundingBox())!
      expect(body.y + body.height - (under.y + under.height)).toBeGreaterThan(120)
      await dm.mouse.click(under.x + 40, body.y + body.height - 60)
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
      await text(win).locator('.cm-line', { hasText: how === 'ArrowUp' ? 'After' : 'Before' }).click()
      for (const key of ['Home', how, how]) await keyboard.press(key)
    }
    await expect(text(win).locator('.cm-line', { hasText: embed })).toBeVisible({ timeout: 500 })
  }).toPass()
}
/** Saves the Note, and gives what its file then holds. */
async function saved(win: Locator, file: string): Promise<string> {
  await win.page().keyboard.press('Control+s')
  await expect(win.getByRole('button', { name: 'Save', exact: true })).toHaveCount(0)
  return readFileSync(file, 'utf8')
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
      await expectUnder(frames(win), text(win).locator('.cm-line', { hasText: embed }))
      await dm.keyboard.type('xyz')
      await expect(frames(win)).toHaveCount(1)
      const line = how === 'click' ? `${embed}xyz` : `xyz${embed}`
      expect.soft(await saved(win, join(folder, `${name}.md`)), name).toBe(`Before.\n\n${line}\n\nAfter.\n`)
    }
  })
})

test('typing on the line of an Embed keeps what is right below it, and typing below it keeps the Embed (#491)', async () => {
  const cases: { name: string; note: string; keys: string[]; there: string }[] = [
    { name: 'Text below', note: 'Before.\n\n![[Lore]]\nAfter.\n', keys: [], there: 'Before.\n\nxyz![[Lore]]\nAfter.\n' },
    { name: 'Embed below', note: 'Before.\n\n![[Lore]]\n![[@Goblin]]\nAfter.\n', keys: ['End'], there: 'Before.\n\n![[Lore]]xyz\n![[@Goblin]]\nAfter.\n' },
    { name: 'Embed above', note: 'Before.\n\n![[Lore]]\n![[@Goblin]]\nAfter.\n', keys: ['ArrowDown'], there: 'Before.\n\n![[Lore]]\nxyz![[@Goblin]]\nAfter.\n' },
    { name: 'Last line', note: 'Before.\n\n![[Lore]]', keys: ['End'], there: 'Before.\n\n![[Lore]]xyz' },
    { name: 'In a sentence', note: 'Before.\n\nSee ![[Lore]] first.\nAfter.\n', keys: Array(4).fill('ArrowRight'), there: 'Before.\n\nSee xyz![[Lore]] first.\nAfter.\n' },
    // The first End stops before the frame drawn in the line, which shows the Embed's text.
    { name: 'In a list', note: 'Before.\n\n- ![[Lore]]\n- After.\n', keys: ['End', 'End'], there: 'Before.\n\n- ![[Lore]]xyz\n- After.\n' },
    { name: 'Windows line ends', note: 'Before.\r\n\r\n![[Lore]]\r\nAfter.\r\n', keys: [], there: 'Before.\r\n\r\nxyz![[Lore]]\r\nAfter.\r\n' },
    { name: 'Line below', note: 'Before.\n\n![[Lore]]\n\nAfter.\n', keys: ['ArrowDown'], there: 'Before.\n\n![[Lore]]\nxyz\nAfter.\n' },
  ]
  await withNotesInApp({ ...EMBEDDED, ...Object.fromEntries(cases.map(({ name, note }) => [`${name}.md`, note])) }, async (dm, folder) => {
    for (const { name, note, keys, there } of cases) {
      const win = await openWindow(dm, name)
      await drawn(win, note.split('![[').length - 1)
      await text(win).locator('.cm-line', { hasText: 'Before' }).click()
      for (const key of ['Home', 'ArrowDown', 'ArrowDown', ...keys]) await dm.keyboard.press(key)
      await dm.keyboard.type('xyz')
      expect.soft(await saved(win, join(folder, `${name}.md`)), name).toBe(there)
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
    const [raw, after, frame] = [text(win).locator('.cm-line', { hasText: '![[Lore]]' }), text(win).locator('.cm-line', { hasText: 'After' }), frames(win)]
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
    expect(await inLine(text(win).locator('.cm-line', { hasText: 'Before' }))).toBe(true)

    // A click on the frame shows the Embed's text, and one on the frame under that text stays on its line.
    await reach(win, '![[Lore]]', 'click')
    await expectUnder(frame, raw)
    await frame.click({ position: await frameEnd(frame) })
    await expect(raw).toBeVisible()
    // The cursor stands beside that text, not beside the frame.
    expect(await inLine(raw)).toBe(true)
    expect((await cursor()).y).toBeLessThan((await box(frame)).y)
    await dm.keyboard.type('x')
    expect(await saved(win, join(folder, 'Keys.md'))).toBe(note.replace('![[Lore]]', '![[Lore]]x'))

    // No empty line between the frame and the text below it.
    const close = await openWindow(dm, 'Close')
    await drawn(close)
    const gap = async () => (await box(text(close).locator('.cm-line', { hasText: 'After' }))).y - bottom(await box(text(close).locator('.note-embed')))
    const before = await gap()
    await reach(close, '![[Lore]]', 'ArrowDown')
    if (shots) await close.screenshot({ path: join(shots, 'embed-while-editing-close.png') })
    await expect.poll(gap).toBeCloseTo(before, 0)
  })
})

/**
 * Where a press on the frame of the Embed in `line` puts the cursor, which types a `y`. At rest: before or after the Embed's text, by the half of the
 * frame it is on, the upper and lower one of an Embed alone on its line and else the left and right one. While its text is edited, which `keys` reach
 * from the start of the line: at the end of the line.
 */
const PRESSES: { name: string; line: string; keys: string[]; rest: Record<string, string>; edited: string }[] = [
  {
    name: 'Alone',
    line: '![[Lore]]',
    keys: [],
    rest: { 'left top': 'y![[Lore]]', 'left bottom': '![[Lore]]y', 'right top': 'y![[Lore]]', 'right bottom': '![[Lore]]y' },
    edited: '![[Lore]]y',
  },
  {
    name: 'In a list',
    line: '- ![[Lore]]',
    keys: ['End'],
    rest: { 'left top': '- y![[Lore]]', 'left bottom': '- y![[Lore]]', 'right top': '- ![[Lore]]y', 'right bottom': '- ![[Lore]]y' },
    edited: '- ![[Lore]]y',
  },
  {
    name: 'In a sentence',
    line: 'See ![[Lore]] first.',
    keys: Array(4).fill('ArrowRight'),
    rest: { 'left top': 'See y![[Lore]] first.', 'left bottom': 'See y![[Lore]] first.', 'right top': 'See ![[Lore]]y first.', 'right bottom': 'See ![[Lore]]y first.' },
    edited: 'See ![[Lore]] first.y',
  },
]
for (const { name, line, keys, rest, edited } of PRESSES)
  test(`a press anywhere on the frame of an Embed ${name.toLowerCase()} places the cursor and selects nothing, also when the mouse moves a little before its release (#491)`, () => {
    const note = (line: string) => `Before.\n\n${line}\n\nAfter.\n`
    return withNotesInApp({ ...EMBEDDED, [`${name}.md`]: note(line) }, async (dm, folder) => {
      const win = await openWindow(dm, name)
      const [frame, raw] = [frames(win), text(win).locator('.cm-line', { hasText: '![[' })]
      await drawn(win)
      for (const editing of [false, true])
        for (const [place, typed] of Object.entries(rest))
          for (const move of ['', 'a double click', '1 px', '8 px']) {
            await text(win).locator('.cm-line', { hasText: 'Before' }).click()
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
            expect.soft(await saved(win, join(folder, `${name}.md`)), `${editing ? 'edited' : 'at rest'}, ${place}, ${move}`).toBe(note(editing ? edited : typed))
            await dm.keyboard.press('Control+z')
            expect(await saved(win, join(folder, `${name}.md`))).toBe(note(line))
          }
    })
  })

test('a drag of the mouse still selects text across an Embed, onto its frame and from it, and a link in the frame still opens its Note (#491)', () => {
  const note = 'Before.\n\n![[Lore]]\n\nAfter.\n'
  return withNotesInApp({ ...EMBEDDED, 'Drag.md': note }, async (dm, folder) => {
    const win = await openWindow(dm, 'Drag')
    const [frame, before, after] = [frames(win), text(win).locator('.cm-line', { hasText: 'Before' }), text(win).locator('.cm-line', { hasText: 'After' })]
    await drawn(win)
    const beforeIt = async () => (({ x, y, height }) => ({ x: x + 1, y: y + height / 2 }))(await box(before))
    const afterIt = async () => (({ x, y, width, height }) => ({ x: x + width - 4, y: y + height / 2 }))(await box(after))
    /** Over the raw text of the Embed, had it been the line above that counts. */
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
      await expect(text(win).locator('.cm-line', { hasText: '![[' })).toHaveCount(0)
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
      expect.soft(await saved(win, join(folder, 'Drag.md')), name).toBe(left)
      await dm.keyboard.press('Control+z')
      expect(await saved(win, join(folder, 'Drag.md'))).toBe(note)
    }

    await reach(win, '![[Lore]]', 'click')
    await frame.getByRole('link', { name: 'Lore' }).click()
    await expect(text(noteWindow(dm, 'Lore'))).toContainText('Old stories by the fire.')
  })
})
