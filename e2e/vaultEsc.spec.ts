import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type Page } from '@playwright/test'
import { closeVault, itemWindow, newItem, noteEntry, notesSection, noteWindow, openFile, openItem, openNote, openRow, openVault, panelButton, pickTool, selectedDetails, toolButton, transferSection, vaultPlace, vaultRow, vaultSearch, vaultSection, vaultWindow, type NewItemName } from './dmPanels'
import { clickMap, mapPoint, openNarrowCombatTracker, resizeDm, withApp } from './electronApp'
import { solidPng } from './pngFixture'

const shots = process.env.E2E_SHOTS

const questionBox = (dm: Page) => dm.getByRole('alertdialog')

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

test('Esc closes the Vault: from inside it at once, a search cleared first; from elsewhere after the selection, before an unselected Ruler', () =>
  withApp(async (_app, dm) => {
    const { feet } = await arena(dm)
    const vault = vaultWindow(dm)

    await openVault(dm)
    const search = vaultSearch(dm)
    await search.fill('gob')
    await dm.keyboard.press('Escape')
    await expect(search).toHaveValue('')
    await expect(vault).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(vault).toBeHidden()

    // A Ruler and a selected Token.
    await openVault(dm)
    await expect(vault).toBeVisible()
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
    if (shots) await dm.screenshot({ path: `${shots}/esc-vault-open.png` })
    await dm.keyboard.press('Escape')
    await expect(detail).toBeHidden()
    await expect(vault).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(vault).toBeHidden()
    expect(await feet()).toBe(20)
    if (shots) await dm.screenshot({ path: `${shots}/esc-vault-closed.png` })
    await dm.keyboard.press('Escape')
    await expect.poll(feet).toBeNull()

    // A selected Ruler goes before the Vault, and an Esc held down does one thing.
    await openVault(dm)
    await expect(vault).toBeVisible()
    await measure()
    await dm.keyboard.down('Escape')
    await dm.keyboard.down('Escape')
    await dm.keyboard.up('Escape')
    await expect.poll(feet).toBeNull()
    await expect(vault).toBeVisible()

    // Leaving a tool comes before it too.
    await pickTool(dm, 'Polygon')
    await pickTool(dm, 'Ruler')
    await dm.keyboard.press('Escape')
    await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
    await expect(vault).toBeVisible()
    await dm.keyboard.press('Escape')
    await expect(vault).toBeHidden()
  }))

test('Esc while aiming a Spell picked in the Vault cancels the aim, and the next closes the Vault', () =>
  withApp(async (_app, dm) => {
    await arena(dm)
    const vault = vaultWindow(dm)
    await openVault(dm, 'Spells')
    const search = vaultSearch(dm)
    for (const pick of ['Enter', 'Place']) {
      await search.fill('Fireball')
      if (pick === 'Enter') await search.press('Enter')
      else await vaultPlace(dm, 'Fireball').click()
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'false')
      await dm.keyboard.press('Escape')
      await expect(toolButton(dm, 'Select')).toHaveAttribute('aria-pressed', 'true')
      await expect(vault).toBeVisible()
      await expect(search).toHaveValue('Fireball')
      await dm.keyboard.press('Escape')
      await expect(vault).toBeHidden()
      await openVault(dm)
      await expect(vault).toBeVisible()
    }
  }))

/** What the DM is making or editing, by its window's name. */
const nameField = (win: ReturnType<typeof itemWindow>) => win.getByRole('textbox', { name: 'Name', exact: true })

test('a new item not saved yet is asked about by Esc and the ✕, and Cancel keeps it; what opens beside it asks nothing and leaves it', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    await arena(dm)
    const question = questionBox(dm)
    const win = await newItem(dm, 'New Stat Block')
    const name = nameField(win)
    await name.fill('Bugbear')
    await expect(win.locator('.item-window-title')).toHaveText('New Stat Block •')
    const ways: [string, () => Promise<void>][] = [
      ['Esc in a field', () => name.press('Escape')],
      ['Esc', async () => (await win.locator('.item-window-title').click(), dm.keyboard.press('Escape'))],
      ['the ✕', () => win.getByRole('button', { name: 'Close' }).click()],
    ]
    for (const [way, close] of ways) {
      await close()
      await expect(question, way).toContainText('This Stat Block has edits you have not saved. Leave without saving?')
      if (shots && way === 'Esc') await dm.screenshot({ path: `${shots}/new-item-unsaved.png` })
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(question).toHaveCount(0)
      await expect(name, way).toHaveValue('Bugbear')
    }

    // Another item opens in a window of its own, never in this one's place, and so does another new one.
    const goblin = await openItem(dm, 'Stat Blocks', 'Goblin')
    await expect(name).toHaveValue('Bugbear')
    const spell = await newItem(dm, 'New Spell')
    await expect(goblin).toHaveCount(0)
    await expect(name).toHaveValue('Bugbear')
    // + again brings the one that is not finished to the front, instead of a second one.
    await openVault(dm, 'Stat Blocks')
    await vaultWindow(dm).getByRole('button', { name: 'New Stat Block', exact: true }).click()
    await expect(win).toHaveCount(1)
    await expect(name).toHaveValue('Bugbear')
    await expect.poll(async () => +(await win.evaluate((e) => getComputedStyle(e).zIndex)) > +(await spell.evaluate((e) => getComputedStyle(e).zIndex))).toBe(true)
    // Nor does closing the Vault or opening something under the Dock ask.
    await closeVault(dm)
    await panelButton(dm, 'On this Map').click()
    await expect(question).toHaveCount(0)
    await expect(name).toHaveValue('Bugbear')

    await name.press('Escape')
    await question.getByRole('button', { name: 'Leave without saving' }).click()
    await expect(win).toHaveCount(0)
    // One left as it was asks nothing, and gives its place to the next.
    await expect(spell).toHaveCount(1)
    await openItem(dm, 'Stat Blocks', 'Goblin')
    await expect(spell).toHaveCount(0)
    const again = await newItem(dm, 'New Stat Block')
    await nameField(again).press('Escape')
    await expect(again).toHaveCount(0)
    await expect(question).toHaveCount(0)
  }))

test('every kind of unsaved edit is asked about before its window closes; Cancel keeps it (#345, #398)', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    await arena(dm)
    const texture = join(await app.evaluate(({ app }) => app.getPath('userData')), 'Thunder.png')
    writeFileSync(texture, solidPng(140, 140, [60, 60, 90]))
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = (async () => ({ canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
    }, texture)
    const question = questionBox(dm)
    const asks = async (win: ReturnType<typeof itemWindow>, says: string) => {
      await win.getByRole('button', { name: 'Close' }).click()
      await expect(question).toContainText(`${says} edits you have not saved. Leave without saving?`)
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(question).toHaveCount(0)
      await expect(win).toBeVisible()
    }
    const kinds: [NewItemName, string, string][] = [
      ['New Feature Template', 'Template name', 'This Feature Template has'],
      ['New Spell', 'Name', 'This Spell has'],
      ['New Lair Actions', 'Name', 'These Lair Actions have'],
      ['New Custom Condition', 'Name', 'This Condition has'],
    ]
    for (const [make, field, says] of kinds) {
      const win = await newItem(dm, make)
      const input = win.getByRole('textbox', { name: field, exact: true })
      await input.fill('Half done')
      await asks(win, says)
      await expect(input).toHaveValue('Half done')
      await win.getByRole('button', { name: 'Cancel' }).click()
      await expect(win).toHaveCount(0)
    }
    const thunder = await openItem(dm, 'Marker Textures', 'Thunder')
    await thunder.getByRole('button', { name: 'Upload the texture for Thunder' }).click()
    const picked = thunder.getByRole('group', { name: 'New texture for Thunder' })
    await expect(picked).toBeVisible()
    await asks(thunder, 'This Marker Texture has')
    await expect(picked).toBeVisible()
    await picked.getByRole('button', { name: 'Cancel' }).click()
    await thunder.getByRole('button', { name: 'Close' }).click()
    await expect(thunder).toHaveCount(0)
  }))

test('another Library or another Project asks about a new item and an edit not saved yet; Cancel keeps both, leaving closes the new one (#398)', () => {
  const other = mkdtempSync(join(tmpdir(), 'dnd-splitter-other-library-e2e-'))
  writeFileSync(join(other, 'library.json'), JSON.stringify({ schemaVersion: 1, statBlocks: [{ id: 'owlbear', name: 'Owlbear', size: 'large', ac: 13, hp: 59, speed: '40 ft.' }] }))
  return withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    await arena(dm)
    await app.evaluate(({ dialog }, path) => {
      const g = globalThis as { asked?: number }
      dialog.showOpenDialog = (async () => ((g.asked = (g.asked ?? 0) + 1), { canceled: false, filePaths: [path] })) as typeof dialog.showOpenDialog
    }, other)
    const picked = () => app.evaluate(() => (globalThis as { asked?: number }).asked ?? 0)
    const question = questionBox(dm)
    const win = await newItem(dm, 'New Stat Block')
    await nameField(win).fill('Bugbear')
    const goblin = await openItem(dm, 'Stat Blocks', 'Goblin')
    await goblin.getByRole('button', { name: 'Edit Goblin' }).click()
    await goblin.getByLabel('HP', { exact: true }).fill('9')

    const choose = async () => {
      await vaultSection(dm, 'Import and export').click()
      await transferSection(dm).getByRole('button', { name: 'Choose Library folder' }).click()
    }
    const newProject = async () => {
      await (await openFile(dm)).getByRole('button', { name: 'New Project' }).click()
      await question.getByRole('button', { name: 'New Project' }).click()
    }
    for (const [leave, says] of [[choose, 'The Library has edits you have not saved. Leave them without saving?'], [newProject, '2 windows have edits you have not saved.']] as const) {
      await leave()
      await expect(question).toContainText(says)
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(question).toHaveCount(0)
      await expect(nameField(win)).toHaveValue('Bugbear')
      await expect(goblin.getByLabel('HP', { exact: true })).toHaveValue('9')
    }
    expect(await picked()).toBe(0)

    await choose()
    await question.getByRole('button', { name: 'Leave without saving' }).click()
    await expect(win).toHaveCount(0)
    await expect(dm.getByRole('dialog', { name: 'Item window goblin', exact: true })).toContainText('Not in the Library any more.')
    await vaultSection(dm, 'Stat Blocks').click()
    await expect(vaultRow(dm, 'Owlbear')).toBeVisible()
    await expect(openRow(dm, 'Goblin')).toHaveCount(0)

    // One edit is named in the question; leaving starts the new Project without it.
    const again = await newItem(dm, 'New Spell')
    await nameField(again).fill('Searing Fan')
    await newProject()
    await expect(question).toContainText('This Spell has edits you have not saved.')
    await question.getByRole('button', { name: 'Leave without saving' }).click()
    await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(0)
  }).finally(() => rmSync(other, { recursive: true, force: true }))
})

test('a Note opened from its pin beside an unsaved new item asks nothing and leaves it (#394)', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-vault-esc-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n')
  try {
    await withApp(async (_app, dm) => {
      await arena(dm)
      await dm.evaluate(async (path) => {
        await window.dndSplitter.dispatch({ type: 'setNotesFolder', path })
        await window.dndSplitter.dispatch({ type: 'addNotePin', path: 'Cave.md', x: 350, y: 350 })
      }, folder)
      const win = await newItem(dm, 'New Stat Block')
      await nameField(win).fill('Bugbear')
      await closeVault(dm)
      await dm.getByRole('button', { name: 'Note Pin Cave' }).click()
      await expect(noteWindow(dm, 'Cave').getByRole('heading', { name: 'The Cave' })).toBeVisible()
      await expect(questionBox(dm)).toHaveCount(0)
      await expect(nameField(win)).toHaveValue('Bugbear')
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test('Esc closes the Vault at Notes after what is open in it, and a Note’s window after what is open there, asking first when it is unsaved', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-vault-esc-e2e-'))
  writeFileSync(join(folder, 'Cave.md'), '# The Cave\n\nSee [[Bob]].\n')
  writeFileSync(join(folder, 'Bob.md'), '# Bob\n')
  try {
    await withApp(async (_app, dm) => {
      await arena(dm)
      await dm.evaluate((path) => window.dndSplitter.dispatch({ type: 'setNotesFolder', path }), folder)
      const question = questionBox(dm)
      const vault = vaultWindow(dm)
      await dm.keyboard.press('j')

      // A rename box, then the tree's menu, then the Vault.
      const rename = notesSection(dm).getByRole('textbox', { name: 'New name' })
      await noteEntry(dm, 'Bob').focus()
      await dm.keyboard.press('F2')
      await expect(rename).toBeFocused()
      await dm.keyboard.press('Escape')
      await expect(rename).toHaveCount(0)
      const menu = dm.getByRole('menu', { name: 'Notes tree menu' })
      await noteEntry(dm, 'Bob').click({ button: 'right' })
      await expect(menu).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(menu).toHaveCount(0)
      await expect(vault).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(vault).toHaveCount(0)

      // In the window of a Note: a Link preview first.
      const cave = await openNote(dm, 'Cave')
      const editor = cave.getByRole('textbox', { name: 'Note text' })
      await editor.getByRole('link', { name: 'Bob' }).hover()
      await expect(cave.locator('.note-preview')).toBeVisible()
      await cave.getByRole('button', { name: 'Keep open' }).focus()
      await dm.keyboard.press('Escape')
      await expect(cave.locator('.note-preview')).toHaveCount(0)
      await expect(cave).toBeVisible()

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
      if (shots) await dm.screenshot({ path: `${shots}/esc-note-unsaved.png` })
      await question.getByRole('button', { name: 'Cancel' }).click()
      await expect(cave).toBeVisible()
      await editor.press('Escape')
      await question.getByRole('button', { name: 'Leave without saving' }).click()
      await expect(cave).toHaveCount(0)
      await expect(vault).toBeVisible()
      expect(readFileSync(join(folder, 'Cave.md'), 'utf8')).toBe('# The Cave\n\nSee [[Bob]].\n')

      // From the Map the Reading window goes first, then the Vault.
      await openNote(dm, 'Bob')
      await dm.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      await dm.keyboard.press('Escape')
      await expect(noteWindow(dm, 'Bob')).toHaveCount(0)
      await expect(vault).toBeVisible()
      await dm.keyboard.press('Escape')
      await expect(vault).toHaveCount(0)
    })
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
