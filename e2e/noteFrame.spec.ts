import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { apart, bottom, box, cutOff, inside, onTopAt, right, themeColour, windowBox } from './boxes'
import { dock, hotbar, sendBox } from './dmPanels'
import { resizeDm, withApp } from './electronApp'
import { importMap, setFolder, withNotes, type NotesFiles } from './notesFolder'
import { look, moveTo, openWindow, size, text } from './noteInWindow'
import { dispatch } from './pixels'

// What is around the text of a Note in its window (#408): its one-line header, and the formatting bar along the bottom.

const shots = process.env.E2E_SHOTS

const LONG = 'The throne of the forgotten kings under the old hill'
const NOTES: NotesFiles = {
  'Places/Cellar.md': '# Cellar\n\nTo [[Bob]].\n\nLast line.\n',
  'Bob.md': '# Bob\n',
  [`Places/Old ruins/${LONG}.md`]: `# ${LONG}\n\n${'Filler line.\n\n'.repeat(40)}`,
}

/** Runs `body` with those Notes and a Map with a Note Pin for Cellar. */
const withCellar = (body: (dm: Page, folder: string, app: ElectronApplication) => Promise<void>) =>
  withNotes(NOTES, (folder) =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1500, 900)
      await setFolder(dm, folder)
      await importMap(dm)
      await dispatch(dm, { type: 'addNotePin', path: 'Places/Cellar.md', x: 100, y: 700 })
      await body(dm, folder, app)
    }),
  )

const header = (win: Locator) => win.locator('.floating-bar')
const title = (win: Locator) => header(win).locator('.item-window-title')
const button = (win: Locator, name: string) => header(win).getByRole('button', { name, exact: true })
/** The names of the header's buttons, from left to right. */
const buttons = async (win: Locator) => {
  const all = await header(win).getByRole('button').all()
  const at = await Promise.all(all.map(async (b) => ({ name: (await b.getAttribute('aria-label'))!, x: (await box(b)).x })))
  return at.sort((a, b) => a.x - b.x).map((b) => b.name)
}
const CLEAR = 'rgba(0, 0, 0, 0)'
const middle = async (l: Locator) => {
  const b = await box(l)
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
/** Whether its middle can be seen, and is not cut off by what it is in. */
const inSight = async (l: Locator) => onTopAt(l, await middle(l))

test('a Note’s header is one line without a border or grip: the name small and muted, its folder before it where there is room (#408)', () =>
  withCellar(async (dm) => {
    const [cellar, muted] = [await openWindow(dm, 'Cellar'), await themeColour(dm, 'muted')]
    const folder = header(cellar).getByText('Places /', { exact: true })
    for (const [w, h] of [[280, 200], [360, 300], [440, 300], [780, 300]]) {
      await size(cellar, w, h)
      const [bar, frame] = [await box(header(cellar)), await box(cellar)]
      expect(bar.height, `${w} px wide`).toBeLessThanOrEqual(34)
      expect(bar.width, `${w} px wide`).toBeCloseTo(frame.width - 2, 0)
      expect(await look(header(cellar), 'border-bottom-width', 'background-color')).toEqual({ 'border-bottom-width': '0px', 'background-color': CLEAR })
      expect(await look(title(cellar), 'font-size', 'color')).toEqual({ 'font-size': '12px', color: muted })
      // The folder, then the name, on the line of the buttons.
      const [f, name] = [await box(folder), await box(title(cellar))]
      expect(await look(folder, 'font-size', 'color')).toEqual({ 'font-size': '12px', color: muted })
      expect(inside(f, bar) && inside(name, bar), `${w} px wide`).toBe(true)
      expect((await inSight(folder)) && (await inSight(title(cellar))), `${w} px wide`).toBe(true)
      expect(right(f), `${w} px wide`).toBeLessThanOrEqual(name.x)
      expect(Math.abs(bottom(f) - bottom(name)), `${w} px wide`).toBeLessThanOrEqual(1)
      expect(right(name), `${w} px wide`).toBeLessThanOrEqual((await box(button(cellar, 'Show to players'))).x)
    }
    await expect(header(cellar).locator('> svg'), 'no grip').toHaveCount(0)
    if (shots) await cellar.screenshot({ path: join(shots, 'header-folder.png') })
    // A Note at the top of the Notes folder has none.
    const bob = await openWindow(dm, 'Bob')
    await expect(header(bob)).toHaveText('Bob')

    // Too long for the folder beside it, then for itself: the folder goes whole, and the name is cut before any button is.
    const long = await openWindow(dm, LONG)
    await size(long, 780, 300)
    const ruins = header(long).getByText('Old ruins /', { exact: true })
    expect(await inSight(ruins)).toBe(true)
    const cut = () => title(long).evaluate((el) => el.scrollWidth > el.clientWidth)
    expect(await cut()).toBe(false)
    await size(long, 440, 300)
    expect(await inSight(ruins), 'the folder').toBe(false)
    expect(inside(await box(title(long)), await box(header(long))) && (await inSight(title(long)))).toBe(true)
    expect(await cut()).toBe(false)
    await size(long, 280, 200)
    expect(await cut()).toBe(true)
    expect(await look(title(long), 'text-overflow')).toEqual({ 'text-overflow': 'ellipsis' })
    expect((await box(title(long))).height).toBeLessThan(24)
    for (const b of ['Keep open', 'Close']) {
      expect(inside(await box(button(long, b)), await box(header(long))), b).toBe(true)
      expect(right(await box(title(long))), b).toBeLessThanOrEqual((await box(button(long, b))).x)
    }
    if (shots) await long.screenshot({ path: join(shots, 'header-cut.png') })

    // The other kinds of Item windows keep theirs.
    await dm.keyboard.press('Control+Space')
    await dm.getByRole('combobox', { name: 'Search Notes and the Library' }).pressSequentially('Goblin')
    await expect(dm.getByRole('option', { selected: true })).toContainText('Goblin')
    await dm.keyboard.press('Enter')
    const goblin = dm.getByRole('dialog', { name: 'Item window Goblin' })
    await size(goblin, 440, 300)
    await expect(header(goblin).locator('> svg')).toBeVisible()
    expect(await look(header(goblin), 'border-bottom-width', 'background-color')).toEqual({ 'border-bottom-width': '1px', 'background-color': await themeColour(dm, 'bg') })
  }))

test('a Note’s header has only the buttons that can be used, icons with a name, faint until the pointer or the focus is in the window (#408)', () =>
  withCellar(async (dm, folder) => {
    const [cellar, bob] = ['Cellar', 'Bob'].map((name) => dm.getByRole('dialog', { name: `Item window ${name}` }))
    await openWindow(dm, 'Bob')
    expect(await buttons(bob), 'not pinned to the Map, nothing typed, nowhere to go back to').toEqual(['Keep open', 'Close'])
    await button(bob, 'Close').click()
    await openWindow(dm, 'Cellar')
    await size(cellar, 280, 200)
    expect(await buttons(cellar)).toEqual(['Show to players', 'Keep open', 'Close'])

    // Save, while there is something to save.
    await text(cellar).locator('.cm-line', { hasText: 'Last line' }).click()
    await dm.keyboard.press('Control+End')
    await dm.keyboard.type('New.')
    expect(await buttons(cellar)).toEqual(['Save', 'Show to players', 'Keep open', 'Close'])
    await expect(title(cellar)).toHaveText('Cellar •')
    await expect(button(cellar, 'Save')).toHaveCSS('color', await themeColour(dm, 'accent'))
    await button(cellar, 'Save').click()
    await expect(button(cellar, 'Save')).toHaveCount(0)
    expect(readFileSync(join(folder, 'Places/Cellar.md'), 'utf8')).toContain('New.')

    // Back and Forward, while there is a Note to go to.
    await text(cellar).getByRole('link', { name: 'Bob' }).click()
    await expect(text(bob).getByRole('heading', { name: 'Bob' })).toBeVisible()
    expect(await buttons(bob)).toEqual(['Back', 'Keep open', 'Close'])
    await button(bob, 'Back').click()
    await expect(text(cellar)).toContainText('Last line')
    expect(await buttons(cellar)).toEqual(['Forward', 'Show to players', 'Keep open', 'Close'])
    await dm.keyboard.press('Control+End')
    await text(cellar).locator('.cm-line', { hasText: 'To Bob' }).click()
    await dm.keyboard.type('!')
    await expect(button(cellar, 'Save')).toBeVisible()

    // Each an icon of one size with a box of its own, in the narrowest window; the eye has a name and says what it does.
    const all = await header(cellar).getByRole('button').all()
    const at = await Promise.all(all.map(box))
    for (const [i, b] of at.entries()) {
      const name = (await all[i].getAttribute('aria-label'))!
      expect(inside(b, await box(header(cellar))), name).toBe(true)
      expect([b.y, b.height, b.width], name).toEqual([at[0].y, at[0].height, at[0].width])
      expect((await box(all[i].locator('svg'))).width, name).toBe(16)
      if (i) expect(apart(b, at[i - 1]), name).toBe(true)
      expect(apart(b, await box(title(cellar))), name).toBe(true)
      await expect(all[i], name).toHaveText('')
    }
    await expect(button(cellar, 'Show to players')).toHaveAttribute('title', /^Show to players/)
    if (shots) await cellar.screenshot({ path: join(shots, 'header-all.png') })

    // Faint while the pointer and the focus are elsewhere.
    const eye = button(cellar, 'Show to players')
    const faint = (yes: boolean, when: string) =>
      expect.poll(async () => Promise.all(all.map(async (b) => Number((await look(b, 'opacity')).opacity) < 0.6)), when).toEqual(all.map(() => yes))
    await dm.mouse.move(5, 5)
    await faint(false, 'the focus is in its text')
    await dm.evaluate(() => (document.activeElement as HTMLElement).blur())
    await faint(true, 'neither')
    expect(Number((await look(eye, 'opacity')).opacity)).toBeGreaterThan(0.2)
    if (shots) await cellar.screenshot({ path: join(shots, 'header-faint.png') })
    await text(cellar).hover()
    await faint(false, 'the pointer is in its text')
    await expect(eye).toHaveCSS('background-color', CLEAR)
    await eye.hover()
    await expect(eye).toHaveCSS('background-color', await themeColour(dm, 'panel-2'))
  }))

test('the whole header of a Note drags its window, and a second press where a button just went does nothing (#408)', () =>
  withCellar(async (dm) => {
    const [cellar, bob] = ['Cellar', 'Bob'].map((name) => dm.getByRole('dialog', { name: `Item window ${name}` }))
    await openWindow(dm, 'Cellar')
    await size(cellar, 440, 300)
    const drag = async (from: { x: number; y: number }) => {
      const before = await box(cellar)
      await dm.mouse.move(from.x, from.y)
      await dm.mouse.down()
      await dm.mouse.move(from.x - 30, from.y + 20, { steps: 4 })
      await dm.mouse.up()
      const after = await box(cellar)
      return [after.x - before.x, after.y - before.y].map(Math.round)
    }
    await expect(header(cellar)).toHaveCSS('cursor', 'grab')
    expect(await drag(await middle(title(cellar))), 'by the name').toEqual([-30, 20])
    expect(await drag(await middle(header(cellar).getByText('Places /'))), 'by the folder').toEqual([-30, 20])
    const b = await box(header(cellar))
    expect(await drag({ x: b.x + b.width / 2, y: b.y + 3 }), 'by the empty part').toEqual([-30, 20])
    expect(await drag({ x: b.x - 30 + 4, y: b.y + 20 + b.height - 3 }), 'by its corner').toEqual([-30, 20])

    // Save goes once it has saved. A quick second press there is no double click on the header, which would keep the window open.
    const twice = async (l: Locator) => {
      const { x, y } = await middle(l)
      await dm.mouse.click(x, y)
      await expect(l).toHaveCount(0)
      await dm.mouse.down({ clickCount: 2 })
      await dm.mouse.up({ clickCount: 2 })
    }
    await text(cellar).locator('.cm-line', { hasText: 'To Bob' }).click()
    await dm.keyboard.type('!')
    await twice(button(cellar, 'Save'))
    await expect(button(cellar, 'Keep open')).toHaveAttribute('aria-pressed', 'false')
    // Nor is it a press on what comes in the place of Back.
    await text(cellar).getByRole('link', { name: 'Bob' }).click()
    await expect(text(bob)).toContainText('Bob')
    await twice(button(bob, 'Back'))
    await expect(text(cellar)).toContainText('Last line')
    await expect(button(cellar, 'Forward')).toBeVisible()
    await expect(button(cellar, 'Keep open')).toHaveAttribute('aria-pressed', 'false')
    // A real double click on it still keeps it.
    await title(cellar).dblclick()
    await expect(button(cellar, 'Keep open')).toHaveAttribute('aria-pressed', 'true')
  }))

const bar = (win: Locator) => win.getByRole('toolbar', { name: 'Formatting' })
const NARROW = ['Heading', 'Bold', 'Italic', 'Bullet list', 'Task', 'Quote or callout', 'Link to Note']
const LEFT_OUT = ['Image', 'Table', 'Code']

test('the formatting bar is one row along the bottom at every width, and leaves at least 130 px for the text at 280×200 (#408)', () =>
  withCellar(async (dm) => {
    const win = await openWindow(dm, LONG)
    const line = text(win).locator('.cm-line')
    for (const [w, h] of [[280, 200], [360, 300], [369, 300], [370, 300], [440, 300], [780, 600]]) {
      const at = `${w} px wide`
      await size(win, w, h)
      const [frame, tools, head] = [await box(win), await box(bar(win)), await box(header(win))]
      expect(bottom(tools), at).toBeCloseTo(bottom(frame) - 1, 0)
      expect([tools.x, right(tools)], at).toEqual([frame.x + 1, right(frame) - 1])
      expect(tools.height, at).toBeLessThanOrEqual(33)
      expect(await look(bar(win), 'background-color', 'border-top-width', 'border-top-color')).toEqual({ 'background-color': await themeColour(dm, 'bg'), 'border-top-width': '1px', 'border-top-color': await themeColour(dm, 'line') })
      // Under 370 px without Image, Table and Code; each of the rest beside the last, clear of the corner that resizes the window.
      const names = w < 370 ? NARROW : [...NARROW, ...LEFT_OUT]
      const all = await bar(win).getByRole('button').all()
      expect(await Promise.all(all.map((b) => b.getAttribute('aria-label'))), at).toEqual(names)
      const boxes = await Promise.all(all.map(box))
      for (const [i, b] of boxes.entries()) {
        expect(inside(b, tools) && b.y === boxes[0].y && b.height === boxes[0].height, `${names[i]}, ${at}`).toBe(true)
        expect((await box(all[i].locator('svg').first())).width, `${names[i]}, ${at}`).toBe(16)
        if (i) expect(b.x, `${names[i]}, ${at}`).toBeGreaterThanOrEqual(right(boxes[i - 1]))
      }
      expect(right(boxes.at(-1)!), at).toBeLessThanOrEqual(right(frame) - 16)
      // The text has all that is between the header and the bar, from its first line to the bar.
      const first = await box(line.first())
      expect(first.y, at).toBeGreaterThanOrEqual(bottom(head))
      if (h === 200) expect(tools.y - first.y).toBeGreaterThanOrEqual(130)
      for (const y of [first.y + 2, tools.y - 2]) expect(await onTopAt(text(win), { x: first.x + 20, y }), at).toBe(true)
      if (shots) await win.screenshot({ path: join(shots, `bar-${w}.png`) })
    }
    // The bar's own hint is gone.
    await expect(bar(win)).toHaveText('')

    // The bar stays as the text scrolls, and the line typed on stays above it.
    await size(win, 280, 200)
    const tools = await box(bar(win))
    await line.first().click()
    await dm.keyboard.press('Control+End')
    await dm.keyboard.type('Last words')
    const last = line.filter({ hasText: 'Last words' })
    expect(bottom(await box(last))).toBeLessThanOrEqual(tools.y)
    expect(await inSight(last)).toBe(true)
    expect(await box(bar(win))).toEqual(tools)
    for (let i = 0; i < 8; i++) await dm.keyboard.press('Enter')
    await dm.keyboard.type('More words')
    expect(bottom(await box(line.filter({ hasText: 'More words' })))).toBeLessThanOrEqual(tools.y)
    if (shots) await win.screenshot({ path: join(shots, 'bar-typed.png') })
  }))

test('the menus of the formatting bar open upwards and stay whole on screen in the smallest window at the bottom, and the / menu has what the bar leaves out (#408)', () =>
  withCellar(async (dm, folder) => {
    const cellar = await openWindow(dm, 'Cellar')
    await size(cellar, 280, 200)
    const screen = await windowBox(dm)
    /** Opens a menu of the bar, and sees it whole on screen and on top, right above its button. */
    const opened = async (name: string, choices: string[]) => {
      const b = bar(cellar).getByRole('button', { name, exact: true })
      await b.click()
      const menu = dm.getByRole('menu', { name })
      await expect(menu.getByRole('menuitem')).toHaveCount(choices.length)
      const [m, own] = [await box(menu), await box(b)]
      const at = `${name} at ${(await box(cellar)).x}`
      expect(inside(m, screen), at).toBe(true)
      expect(bottom(m), at).toBeLessThanOrEqual(own.y)
      expect(own.y - bottom(m), at).toBeLessThan(8)
      expect(m.x <= right(own) && right(m) >= own.x, `${at}: over or under its button`).toBe(true)
      expect(m.width, at).toBeLessThan(260)
      await expect(menu).toHaveCSS('background-color', await themeColour(dm, 'panel'))
      expect(await cutOff(menu), at).toEqual([])
      for (const choice of choices) expect(await inSight(menu.getByRole('menuitem', { name: choice })), `${choice}, ${at}`).toBe(true)
      return menu
    }
    const HEADINGS = ['Heading 1', 'Heading 2', 'Heading 3', 'Normal text']
    const QUOTES = ['Quote', 'Callout: Note', 'Callout: Tip', 'Callout: Warning']
    // At the bottom, at the left edge and beside the Hotbar, which lies over the windows; at the right edge above the Send box; and as high as a window goes.
    const beside = Math.floor((await box(hotbar(dm))).x)
    const low = screen.height - 200
    for (const [x, y] of [[0, low], [beside - 280, low], [screen.width - 280, Math.floor((await box(sendBox(dm))).y) - 200], [500, bottom(await box(dock(dm))) + 10]]) {
      await moveTo(cellar, x, y)
      for (const [name, choices] of [['Heading', HEADINGS], ['Quote or callout', QUOTES]] as const) {
        const menu = await opened(name, [...choices])
        if (shots) await dm.screenshot({ path: join(shots, `menu-${x}-${name.split(' ')[0]}.png`) })
        // Esc closes it and nothing else, as does a press elsewhere.
        await dm.keyboard.press('Escape')
        await expect(menu).toHaveCount(0)
        await expect(cellar).toBeVisible()
      }
    }
    await size(cellar, 440, 200)
    await moveTo(cellar, beside - 440, low)
    const image = await opened('Image', ['Image from Notes', 'Add file…'])
    await title(cellar).click()
    await expect(image).toHaveCount(0)

    // What it writes goes where the cursor is.
    await size(cellar, 280, 200)
    await moveTo(cellar, beside - 280, low)
    await text(cellar).locator('.cm-line', { hasText: 'Last line' }).click()
    await opened('Heading', HEADINGS)
    await dm.getByRole('menuitem', { name: 'Heading 2' }).click()
    await dm.keyboard.press('Control+s')
    await expect.poll(() => readFileSync(join(folder, 'Places/Cellar.md'), 'utf8')).toBe('# Cellar\n\nTo [[Bob]].\n\n## Last line.\n')

    // The / menu, whole on screen above or under the line, with the three the narrow bar has not.
    await dm.keyboard.press('Control+End')
    const slash = dm.locator('.cm-tooltip-autocomplete')
    for (const [typed, option] of [['/', 'Heading 1'], ['/image', 'Image from Notes'], ['/table', 'Table'], ['/code', 'Code']]) {
      await dm.keyboard.press('Shift+Home')
      // The list opens on the /, and the word comes after at a person's pace: CodeMirror ignores an Enter in the first 75 ms after it opens.
      await dm.keyboard.type('/')
      await expect(slash, typed).toBeVisible()
      await dm.keyboard.type(typed.slice(1), { delay: 40 })
      const found = slash.getByRole('option', { name: option })
      await expect(found, typed).toBeVisible()
      expect(inside(await box(slash), screen), typed).toBe(true)
      expect(await inSight(found), typed).toBe(true)
      if (shots) await dm.screenshot({ path: join(shots, `slash-${typed.slice(1) || 'all'}.png`) })
    }
    await dm.keyboard.press('Enter')
    await dm.keyboard.press('Control+s')
    await expect.poll(() => readFileSync(join(folder, 'Places/Cellar.md'), 'utf8')).toContain('```\n\n```')
  }))

/** The hint the browser draws on a line, or null: where, and in what colour. */
const hints = (win: Locator) =>
  text(win).locator('.cm-line').evaluateAll((lines) =>
    lines.flatMap((line, i) => {
      const s = getComputedStyle(line, '::before')
      return /Type/.test(s.content) ? [{ line: i, says: s.content, colour: s.color, faint: Number(s.opacity), display: s.display }] : []
    }),
  )

test('the empty line that holds the cursor shows a faint "Type / for more" until something is typed, and it is never saved (#408)', () =>
  withCellar(async (dm, folder) => {
    const file = () => readFileSync(join(folder, 'Places/Cellar.md'), 'utf8')
    const win = await openWindow(dm, 'Cellar')
    await size(win, 440, 400)
    const line = (n: number) => text(win).locator('.cm-line').nth(n)
    const none = (when: string) => expect.poll(() => hints(win), when).toEqual([])
    const on = async (n: number, when: string) => {
      await expect.poll(async () => (await hints(win)).map((h) => h.line), when).toEqual([n])
      const [hint] = await hints(win)
      expect(hint.says, when).toContain('Type / for more')
      expect(hint.colour, when).toBe(await themeColour(dm, 'muted'))
      expect(hint.faint, when).toBeGreaterThan(0.3)
      expect(hint.faint, when).toBeLessThan(0.8)
    }
    await none('just opened: no cursor in the text')
    await text(win).getByRole('heading', { name: 'Cellar' }).click()
    await none('on a line with text')

    // An empty line keeps its height and the lines under it their place, with the cursor at its start.
    const [before, under] = [await box(line(3)), await box(line(4))]
    await line(3).click()
    await on(3, 'on an empty line')
    expect([await box(line(3)), await box(line(4))]).toEqual([before, under])
    if (shots) await win.screenshot({ path: join(shots, 'hint.png'), caret: 'initial' })
    // The small gap under a heading is an empty line too.
    await dm.keyboard.press('ArrowUp')
    await none('on the line above')
    await dm.keyboard.press('ArrowUp')
    await on(1, 'in the gap under the heading')
    if (shots) await win.screenshot({ path: join(shots, 'hint-gap.png'), caret: 'initial' })

    // A selection is no cursor, and without the focus there is none.
    await dm.keyboard.press('Shift+ArrowDown')
    await none('with text selected')
    await line(3).click()
    await on(3, 'on the empty line again')
    await title(win).click()
    await none('the focus is elsewhere')

    // It goes on typing, / included, and comes back once that is gone. Neither the file nor a copy ever has it.
    await line(3).click()
    await on(3, 'before typing')
    for (const typed of ['x', '/']) {
      await dm.keyboard.type(typed)
      await none(`typed ${typed}`)
      await dm.keyboard.press('Backspace')
      await on(3, `${typed} taken back`)
    }
    await dm.keyboard.press('Control+s')
    await expect(button(win, 'Save')).toHaveCount(0)
    expect(file()).toBe(NOTES['Places/Cellar.md'])
    expect(await text(win).innerText()).not.toContain('for more')
    await dm.keyboard.type('Typed')
    await dm.keyboard.press('Control+s')
    await expect.poll(file).toBe('# Cellar\n\nTo [[Bob]].\nTyped\nLast line.\n')
  }))
