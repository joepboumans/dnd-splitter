import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type Locator } from '@playwright/test'
import { bottom, box, inside } from './boxes'
import { look, openWindow, text, withNotesInApp } from './noteInWindow'

// A Note file with Windows line ends (CRLF), or with both kinds (#490): an edit lands where the DM makes it, and the file has one kind of line end after it.

const shots = process.env.E2E_SHOTS

/** The text of a file written with Windows line ends. */
const windows = (text: string) => text.replaceAll('\n', '\r\n')
/** The text of a Note's file as it is on disk. */
const onDisk = (folder: string, name: string) => readFileSync(join(folder, `${name}.md`), 'utf8')

const TABLE = '| Item | Value |\n| --- | --- |\n| Rope | 1 gp |'
const cell = (win: Locator) => text(win).getByRole('textbox', { name: 'Row 1, column 2', exact: true })
const lines = (win: Locator) => text(win).locator('.cm-line')
const line = (win: Locator, words: string) => lines(win).filter({ hasText: words })
const saveButton = (win: Locator) => win.getByRole('button', { name: 'Save', exact: true })

/** Saves the edits made in this window with Ctrl+S, and waits until they are written. */
async function save(win: Locator): Promise<void> {
  await expect(saveButton(win)).toBeVisible()
  await win.page().keyboard.press('Control+s')
  await expect(saveButton(win)).toBeHidden()
}

for (const [where, before, after] of [
  ['on the first line', `${TABLE}\n\nEnd\n`, '| Item | Value |\r\n| --- | --- |\r\n| Rope | 1 gpX |\r\n\r\nEnd\r\n'],
  ['in the middle', `Loot\n\n${TABLE}\n\nEnd\n`, 'Loot\r\n\r\n| Item | Value |\r\n| --- | --- |\r\n| Rope | 1 gpX |\r\n\r\nEnd\r\n'],
  ['at the end', `Loot\n\n${TABLE}`, 'Loot\r\n\r\n| Item | Value |\r\n| --- | --- |\r\n| Rope | 1 gpX |'],
  ['with padded columns', 'Loot\n\n| Item | Value |\n| ---- | ----- |\n| Rope | 1 gp  |\n\nEnd\n', 'Loot\r\n\r\n| Item | Value |\r\n| ---- | ----- |\r\n| Rope | 1 gpX |\r\n\r\nEnd\r\n'],
])
  test(`typing in a cell of a table ${where} of a CRLF Note changes that cell only (#490)`, () =>
    withNotesInApp({ 'Loot.md': windows(before) }, async (dm, folder) => {
      const win = await openWindow(dm, 'Loot')
      await cell(win).click()
      await dm.keyboard.press('End')
      await dm.keyboard.type('X')
      await save(win)
      expect(onDisk(folder, 'Loot')).toBe(after)
    }))

for (const [choice, after] of [
  ['Insert row below', 'Loot\r\n\r\n| Item | Value |\r\n| --- | --- |\r\n| Rope | 1 gp |\r\n|  |  |\r\n\r\nEnd\r\n'],
  ['Insert column right', 'Loot\r\n\r\n| Item | Value |  |\r\n| --- | --- | --- |\r\n| Rope | 1 gp |  |\r\n\r\nEnd\r\n'],
])
  test(`${choice} in a CRLF Note changes the table only (#490)`, () =>
    withNotesInApp({ 'Loot.md': windows(`Loot\n\n${TABLE}\n\nEnd\n`) }, async (dm, folder) => {
      const win = await openWindow(dm, 'Loot')
      await cell(win).click({ button: 'right' })
      await dm.getByRole('menuitem', { name: choice }).click()
      await save(win)
      expect(onDisk(folder, 'Loot')).toBe(after)
    }))

test('lines pasted in a CRLF Note get CRLF line ends (#490)', () =>
  withNotesInApp({ 'Inn.md': windows('One\nTwo\n') }, async (dm, folder) => {
    const win = await openWindow(dm, 'Inn')
    await line(win, 'One').click()
    await dm.keyboard.press('End')
    // Not through the clipboard, which the DM's own apps and other runs use too.
    await text(win).evaluate((el) => {
      const data = new DataTransfer()
      data.setData('text/plain', ' and\na half\nmore')
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    })
    await save(win)
    expect(onDisk(folder, 'Inn')).toBe('One and\r\na half\r\nmore\r\nTwo\r\n')
  }))

for (const [name, drawn, after] of [
  ['Table', ['One', '', 'Two', ''], 'One\r\n\r\n| Column 1 | Column 2 | Column 3 |\r\n| --- | --- | --- |\r\n|  |  |  |\r\n|  |  |  |\r\nTwo\r\n'],
  ['Code', ['One', '```', '', '```', 'Two', ''], 'One\r\n```\r\n\r\n```\r\nTwo\r\n'],
] as const)
  test(`/${name.toLowerCase()} in a CRLF Note adds lines with CRLF line ends, and the next line stays in sight (#490)`, () =>
    withNotesInApp({ 'Inn.md': windows('One\nTwo\n') }, async (dm, folder) => {
      const win = await openWindow(dm, 'Inn')
      await line(win, 'One').click()
      await dm.keyboard.press('End')
      await dm.keyboard.press('Enter')
      await dm.keyboard.type('/')
      const list = dm.locator('.cm-tooltip-autocomplete')
      await expect(list).toBeVisible()
      // At a person's pace: CodeMirror ignores an Enter in the first 75 ms after its list opens.
      await dm.keyboard.type(name.toLowerCase(), { delay: 40 })
      await expect(list.getByRole('option', { selected: true })).toContainText(name)
      await dm.keyboard.press('Enter')
      await save(win)
      expect.soft(onDisk(folder, 'Inn')).toBe(after)
      await expect(lines(win)).toHaveText([...drawn])
      if (shots) await win.screenshot({ path: join(shots, `crlf-slash-${name.toLowerCase()}.png`) })
    }))

test('the line after a table in a CRLF Note is drawn in full under the table, and can be made a heading (#490)', () =>
  withNotesInApp({ 'Loot.md': windows(`Loot\n\n${TABLE}\nEnd of the loot\nLast line\n`) }, async (dm, folder) => {
    const win = await openWindow(dm, 'Loot')
    await expect(lines(win)).toHaveText(['Loot', '', 'End of the loot', 'Last line', ''])
    const [table, end, last] = [text(win).locator('.cm-note-table'), line(win, 'End of the loot'), line(win, 'Last line')]
    const fontSize = async () => parseFloat((await look(end, 'font-size'))['font-size'])
    /** Under the table, above the line after it, in sight and as tall as its text. */
    const drawnInFull = async () => {
      const at = await box(end)
      expect(at.y).toBeGreaterThanOrEqual(bottom(await box(table)) - 1)
      expect(bottom(at)).toBeLessThanOrEqual((await box(last)).y + 1)
      expect(inside(at, await box(win.locator('.item-window-body')))).toBe(true)
      expect(at.height).toBeGreaterThanOrEqual(await fontSize())
    }
    await drawnInFull()
    expect(await look(end, 'color', 'font-size')).toEqual(await look(last, 'color', 'font-size'))
    if (shots) await win.screenshot({ path: join(shots, 'crlf-line-after-table.png') })

    const plain = await fontSize()
    await end.click()
    await dm.keyboard.press('Control+1')
    await expect(end).toHaveRole('heading')
    expect(await fontSize()).toBeGreaterThan(plain)
    await drawnInFull()
    if (shots) await win.screenshot({ path: join(shots, 'crlf-heading-after-table.png') })
    await save(win)
    expect(onDisk(folder, 'Loot')).toBe('Loot\r\n\r\n| Item | Value |\r\n| --- | --- |\r\n| Rope | 1 gp |\r\n# End of the loot\r\nLast line\r\n')
  }))

const MIXED = { 'CRLF first': 'One\r\nTwo\nThree\r\nFour\n', 'LF first': 'One\nTwo\r\nThree\nFour\r\n' }

test('a CRLF, an LF and a mixed Note opened and saved without typing keep their files byte for byte (#490)', () => {
  const notes: Record<string, string> = { ...MIXED, Harbour: windows(`Loot\n\n${TABLE}\n\nEnd\n`), Tavern: `Loot\n\n${TABLE}\n\nEnd\n` }
  const names = Object.keys(notes)
  return withNotesInApp(Object.fromEntries(names.map((name) => [`${name}.md`, notes[name]])), async (dm, folder) => {
    for (const name of names) {
      const win = await openWindow(dm, name)
      await lines(win).first().click()
      for (const key of ['ArrowDown', 'End', 'ArrowUp', 'Control+s']) await dm.keyboard.press(key)
      await expect(saveButton(win)).toBeHidden()
    }
    // Read once the others are opened and saved too, so a write that should not be there has had its time.
    expect(Object.fromEntries(names.map((name) => [name, onDisk(folder, name)]))).toEqual(notes)
  })
})

for (const [name, after] of [['CRLF first', 'One\r\nTwoX\r\nThree\r\nFour\r\n'], ['LF first', 'One\nTwoX\nThree\nFour\n']] as const)
  test(`typing in a Note with both line ends, ${name}, gives the whole file its first one (#490)`, () =>
    withNotesInApp({ [`${name}.md`]: MIXED[name] }, async (dm, folder) => {
      const win = await openWindow(dm, name)
      await expect.soft(lines(win)).toHaveText(['One', 'Two', 'Three', 'Four', ''])
      await line(win, 'Two').click()
      await dm.keyboard.press('Home')
      for (let i = 0; i < 3; i++) await dm.keyboard.press('ArrowRight')
      await dm.keyboard.type('X')
      await save(win)
      expect(onDisk(folder, name)).toBe(after)
    }))
