import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { libraryDrawer, notesDrawer, panelButton, pickTool, selectedDetails, toolButton } from './dmPanels'
import { clickMap, mapPoint, openNarrowCombatTracker, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

const drawers = (dm: Page) => ({
  library: libraryDrawer(dm),
  notes: notesDrawer(dm),
  question: dm.getByRole('alertdialog'),
})

/** A 700 x 700 Map with a Token; `feet` is the length of the Ruler on it, or null. */
async function arena(dm: Page) {
  await expect(dm.locator('.map-host canvas')).toBeVisible()
  await openNarrowCombatTracker(dm)
  await dm.evaluate(async (bytes) => {
    const api = window.dndSplitter
    await api.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Arena' })
    await api.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 } })
    await api.dispatch({ type: 'addToken', statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 8, speed: '30 ft.' }, at: { x: 105, y: 595 } })
  }, [...solidPng(700, 700, [40, 60, 40])])
  await dm.evaluate(() => {
    window.dndSplitter.onDmModel((m) => ((window as unknown as { rulerFeet: number | null }).rulerFeet = m.ruler?.feet ?? null))
  })
  return { feet: () => dm.evaluate(() => (window as unknown as { rulerFeet?: number | null }).rulerFeet ?? null) }
}

test('Esc closes the Library: from inside it at once, a search cleared first; from elsewhere after the selection, before an unselected Ruler', () =>
  withApp(async (_app, dm) => {
    const { feet } = await arena(dm)
    const { library } = drawers(dm)

    await dm.keyboard.press('l')
    const search = library.getByRole('searchbox', { name: 'Search the Library' })
    await search.fill('gob')
    await dm.keyboard.press('Escape')
    await expect(search).toHaveValue('')
    await expect(library).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(library).toBeHidden()

    // A Ruler and a selected Token.
    await dm.keyboard.press('l')
    await expect(library).toBeVisible()
    const measure = async () => {
      await dm.keyboard.press('r')
      const [from, to] = [await mapPoint(dm, 105, 105), await mapPoint(dm, 385, 105)]
      await dm.mouse.move(from.x, from.y)
      await dm.mouse.down()
      await dm.mouse.move(to.x, to.y, { steps: 3 })
      await dm.mouse.up()
      await expect.poll(feet).toBe(20)
      await expect(dm.getByRole('button', { name: 'Remove the Ruler' })).toBeVisible()
    }
    const detail = selectedDetails(dm)
    await measure()
    await clickMap(dm, 105, 595)
    await expect(detail).toBeVisible()
    if (shots) await dm.screenshot({ path: `${shots}/esc-library-open.png` })
    await dm.keyboard.press('Escape')
    await expect(detail).toBeHidden()
    await expect(library).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(library).toBeHidden()
    expect(await feet()).toBe(20)
    if (shots) await dm.screenshot({ path: `${shots}/esc-library-closed.png` })
    await dm.keyboard.press('Escape')
    await expect.poll(feet).toBeNull()

    // A selected Ruler goes before the Library, and an Esc held down does one thing.
    await dm.keyboard.press('l')
    await expect(library).toBeVisible()
    await measure()
    await dm.keyboard.down('Escape')
    await dm.keyboard.down('Escape')
    await dm.keyboard.up('Escape')
    await expect.poll(feet).toBeNull()
    await expect(library).toBeVisible()

    // Leaving a tool comes before it too.
    await pickTool(dm, 'Polygon')
    await pickTool(dm, 'Ruler')
    await dm.keyboard.press('Escape')
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(library).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(library).toBeHidden()
  }))

test('Esc while aiming a Spell picked from the Library cancels the aim, and the next closes the Library', () =>
  withApp(async (_app, dm) => {
    await arena(dm)
    const { library } = drawers(dm)
    await dm.keyboard.press('l')
    await library.getByRole('tab', { name: 'Spells' }).click()
    const search = library.getByRole('searchbox', { name: 'Spell search' })
    for (const pick of ['Enter', 'Place']) {
      await search.fill('Fireball')
      if (pick === 'Enter') await search.press('Enter')
      else await library.getByRole('list', { name: 'Spells' }).getByRole('button', { name: /^Place/ }).first().click()
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await expect(library).toBeVisible()
      await expect(search).toHaveValue('Fireball')
      await dm.keyboard.press('Escape')
      await expect(library).toBeHidden()
      await dm.keyboard.press('l')
      await expect(library).toBeVisible()
    }
  }))

test('an unsaved Library draft is asked about by Esc, L, J, the Dock and the ✕; Cancel keeps it', () =>
  withApp(async (_app, dm) => {
    await arena(dm)
    const { library, notes, question } = drawers(dm)
    const name = library.getByRole('textbox', { name: 'Name', exact: true })
    const blur = () => library.getByRole('heading', { name: 'Library', exact: true }).click()
    await dm.keyboard.press('l')
    await library.getByRole('button', { name: 'New Stat Block' }).click()
    await name.fill('Bugbear')
    const ways: [string, () => Promise<void>][] = [
      ['Esc in a field', () => name.press('Escape')],
      ['Esc', async () => (await blur(), dm.keyboard.press('Escape'))],
      ['L', async () => (await blur(), dm.keyboard.press('l'))],
      ['J', async () => (await blur(), dm.keyboard.press('j'))],
      ['the Library button', () => panelButton(dm, 'Library').click()],
      ['the Notes button', () => panelButton(dm, 'Notes').click()],
      ['the ✕', () => library.getByRole('button', { name: 'Close Library' }).click()],
    ]
    for (const [way, close] of ways) {
      await close()
      await expect(question, way).toContainText('The Library has edits you have not saved')
      if (shots && way === 'Esc') await dm.screenshot({ path: `${shots}/esc-library-unsaved.png` })
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(question).toHaveCount(0)
      await expect(name, way).toHaveValue('Bugbear')
      await expect(notes).toBeHidden()
    }
    await name.press('Escape')
    await question.getByRole('button', { name: 'Leave without saving' }).click()
    await expect(library).toBeHidden()
    // Nothing left to ask about.
    await dm.keyboard.press('l')
    await dm.keyboard.press('l')
    await expect(library).toBeHidden()
    await expect(question).toHaveCount(0)
  }))

test('every kind of unsaved draft in the Library is asked about before it closes; Cancel keeps it (#345)', () =>
  withApp(async (app, dm) => {
    await arena(dm)
    const texture = join(await app.evaluate(({ app }) => app.getPath('userData')), 'Thunder.png')
    writeFileSync(texture, solidPng(140, 140, [60, 60, 90]))
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
    }, texture)
    const { library, question } = drawers(dm)
    await dm.keyboard.press('l')
    const tab = (name: string) => library.getByRole('tab', { name }).click()
    const asks = async (what: string) => {
      await panelButton(dm, 'Library').click()
      await expect(question, what).toContainText('The Library has edits you have not saved')
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(question).toHaveCount(0)
      await expect(library).toBeVisible()
    }
    for (const [on, name, field] of [['Stat Blocks', 'New Feature Template', 'Template name'], ['Spells', 'New Spell', 'Name'], ['Lair Actions', 'New Lair Actions', 'Name']]) {
      await tab(on)
      await library.getByRole('button', { name }).click()
      const editor = library.getByRole('form', { name })
      await editor.getByRole('textbox', { name: field, exact: true }).fill('Half done')
      await asks(name)
      await expect(editor.getByRole('textbox', { name: field, exact: true })).toHaveValue('Half done')
      await editor.getByRole('button', { name: 'Cancel' }).click()
    }
    await tab('Textures')
    await library.getByRole('button', { name: 'Upload the texture for Thunder' }).click()
    const picked = library.getByRole('group', { name: 'New texture for Thunder' })
    await expect(picked).toBeVisible()
    await asks('a Texture')
    await expect(picked).toBeVisible()
    await picked.getByRole('button', { name: 'Cancel' }).click()
    // An editor left as it was asks nothing.
    await tab('Stat Blocks')
    await library.getByRole('button', { name: 'New Stat Block' }).click()
    await panelButton(dm, 'Library').click()
    await expect(library).toBeHidden()
    await expect(question).toHaveCount(0)
  }))

test('opening a Note over an unsaved Library draft asks once: Cancel keeps both the draft and the Item window', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-drawer-esc-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  try {
    await withApp(async (_app, dm) => {
      await arena(dm)
      await dm.evaluate(async (path) => {
        await window.dndSplitter.dispatch({ type: 'setNotesFolder', path })
        await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Cave.md', x: 350, y: 350 })
      }, folder)
      const { library, notes, question } = drawers(dm)
      const cave = dm.getByRole('dialog', { name: 'Item window Cave' })
      await dm.keyboard.press('l')
      await library.getByRole('button', { name: 'New Stat Block' }).click()
      await library.getByRole('textbox', { name: 'Name', exact: true }).fill('Bugbear')
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await cave.getByRole('button', { name: 'Open in drawer' }).click()
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(cave).toBeVisible()
      await expect(library.getByRole('textbox', { name: 'Name', exact: true })).toHaveValue('Bugbear')

      await cave.getByRole('button', { name: 'Open in drawer' }).click()
      await question.getByRole('button', { name: 'Leave without saving' }).click()
      await expect(notes.getByRole('heading', { name: 'The Cave' })).toBeVisible()
      await expect(question).toHaveCount(0)
      await expect(cave).toBeHidden()
      await expect(library).toBeHidden()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('Esc closes the Notes drawer, docked or floating, after what is open in it, asking first about an unsaved Note', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-drawer-esc-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n\nSee [[Bob]].\n')
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  try {
    await withApp(async (_app, dm) => {
      await arena(dm)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const { notes, question } = drawers(dm)
      const entry = (name: string) => notes.getByRole('button', { name, exact: true })
      const editor = notes.getByRole('textbox', { name: 'Note text' })
      await dm.keyboard.press('j')

      // A rename box, then the tree's menu, then the drawer.
      await entry('Bob').click()
      await dm.keyboard.press('F2')
      await expect(notes.getByRole('textbox', { name: 'New name' })).toBeFocused()
      await dm.keyboard.press('Escape')
      await expect(notes.getByRole('textbox', { name: 'New name' })).toHaveCount(0)
      await entry('Bob').click({ button: 'right' })
      await expect(dm.getByRole('menu', { name: 'Notes tree menu' })).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(dm.getByRole('menu', { name: 'Notes tree menu' })).toHaveCount(0)
      await expect(notes).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(notes).toBeHidden()

      for (const place of ['docked', 'floating']) {
        await dm.keyboard.press('j')
        if (place === 'floating') await notes.getByRole('button', { name: 'Pop out' }).click()
        await expect(notes).toHaveClass(new RegExp(place))
        // Afresh, now the tree is loaded: a Note shown before it draws its links as missing.
        await entry('Bob').click()
        await entry('Cave').click()

        // A Link preview first.
        await expect(editor.getByRole('heading', { level: 1 })).toHaveText('The Cave')
        await editor.getByRole('link', { name: 'Bob' }).hover()
        await expect(notes.locator('.note-preview')).toBeVisible()
        await entry('Cave').focus()
        await dm.keyboard.press('Escape')
        await expect(notes.locator('.note-preview')).toHaveCount(0)
        await expect(notes).toBeVisible()

        // Then the [[ list, then the question about the unsaved Note.
        await editor.locator('.cm-line').last().click()
        await editor.press('Control+End')
        await editor.pressSequentially('[[')
        await expect(dm.locator('.cm-tooltip-autocomplete')).toBeVisible()
        await dm.keyboard.press('Escape')
        await expect(dm.locator('.cm-tooltip-autocomplete')).toHaveCount(0)
        await expect(question).toHaveCount(0)
        await dm.keyboard.press('Escape')
        await expect(question).toContainText('not saved')
        if (shots) await dm.screenshot({ path: `${shots}/esc-notes-${place}.png` })
        await question.getByRole('button', { name: 'Cancel' }).click()
        await expect(notes).toBeVisible()
        await editor.press('Escape')
        await question.getByRole('button', { name: 'Leave without saving' }).click()
        await expect(notes).toBeHidden()
        expect(readFileSync(join(folder, 'Cave.md'), 'utf8')).toBe('# The Cave\n\nSee [[Bob]].\n')
      }

      // From elsewhere too.
      await dm.keyboard.press('j')
      await expect(notes).toBeVisible()
      await dm.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await dm.keyboard.press('Escape')
      await expect(notes).toBeHidden()
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
