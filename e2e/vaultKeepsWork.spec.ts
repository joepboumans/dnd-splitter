import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication } from '@playwright/test'
import { IPC } from '../src/shared/api'
import type { Open5eDocument } from '../src/core/open5eWeb'
import { box, inside, themeColour, windowBox } from './boxes'
import { closeVault, dock, editItem, helpDialog, itemWindow, newItem, openRow, openTransfer, openVault, panelButton, reloadLibrary, sendBox, setItemWindowWidth, transferSection, vaultRow, vaultWindow, type VaultSectionName } from './dmPanels'
import { resizeDm, withApp } from './electronApp'
import { solidPng } from './pngFixture'

// What the DM is busy with in the Vault and its Item windows is never lost, nor written over something else (#398).

const shots = process.env.E2E_SHOTS

const DOCUMENTS: Open5eDocument[] = [{ key: 'srd-2014', name: 'SRD 5.1', publisher: 'Wizards of the Coast', licence: 'CC-BY-4.0', creatureCount: 325, spellCount: 319, source: 'SRD 5.1 · CC-BY-4.0, via Open5e' }]

test('the Open5e import lies over the whole DM View, and L, J, Enter and the Dock leave it and its download alone', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    // The network's part: a document to pick, and a download that ends when the test says so.
    await app.evaluate(
      ({ ipcMain, app }, [list, download, load, documents]) => {
        ipcMain.removeHandler(list)
        ipcMain.handle(list, () => ({ ok: true, documents }))
        ipcMain.removeHandler(download)
        ipcMain.handle(download, async () => {
          await new Promise<void>((done) => app.once('test-downloaded' as never, done))
          const { library } = await (globalThis as unknown as { loadNow: () => Promise<{ library: unknown }> }).loadNow()
          return { ok: true, library, report: { added: [{ index: 0, label: 'Aboleth', id: 'aboleth', name: 'Aboleth', notes: [] }], filledIn: [], skipped: [] } }
        })
        const handlers = (ipcMain as unknown as { _invokeHandlers: Map<string, (e: unknown) => Promise<{ library: unknown }>> })._invokeHandlers
        Object.assign(globalThis, { loadNow: () => handlers.get(load)!({}) })
      },
      [IPC.open5eDocuments, IPC.importOpen5eDocument, IPC.loadLibrary, DOCUMENTS] as const,
    )
    const from = (await openTransfer(dm)).getByRole('button', { name: 'From Open5e…' })
    await from.click()
    const dialog = dm.getByRole('dialog', { name: 'Import from Open5e' })
    await dialog.getByRole('button', { name: 'Import', exact: true }).click()
    await expect(dialog.getByRole('progressbar')).toBeVisible()
    if (shots) await dm.screenshot({ path: `${shots}/open5e-over-all.png` })

    // What a click in the middle of each would hit.
    for (const [name, place] of [['Dock', panelButton(dm, 'Vault')], ['Hotbar', dm.locator('.hotbar')], ['Send box', sendBox(dm)], ['Vault', vaultWindow(dm)]] as const) {
      const { x, y, width, height } = await box(place)
      const hit = await dm.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.modal-backdrop'), [x + width / 2, y + height / 2])
      expect(hit, name).toBe(true)
    }
    expect(inside(await box(dialog), await windowBox(dm))).toBe(true)
    await expect(dialog).toHaveCSS('background-color', await themeColour(dm, 'panel'))

    for (const key of ['l', 'j', 'l', '?', 'Enter', 'Control+Space']) await dm.keyboard.press(key)
    // Nor does the keyboard reach what is under it.
    for (let i = 0; i < 12; i++) {
      await dm.keyboard.press('Tab')
      expect(await dm.evaluate(() => !!document.activeElement?.closest('.app'))).toBe(false)
    }
    await expect(dialog.getByRole('button', { name: 'Cancel' })).toBeVisible()
    await expect(helpDialog(dm)).toHaveCount(0)
    await expect(vaultWindow(dm)).toHaveCount(1)

    await app.evaluate(({ app }) => void app.emit('test-downloaded'))
    await expect(dialog).toHaveCount(0)
    await expect(transferSection(dm)).toContainText('Aboleth')
    // The DM View is the DM's again, from the button that opened the dialog.
    await expect(from).toBeFocused()
    await dm.keyboard.press('l')
    await expect(vaultWindow(dm)).toHaveCount(0)
    await dock(dm).getByRole('button', { name: 'Vault' }).click()
    await expect(vaultWindow(dm)).toBeVisible()
  }))

const libraryFile = async (app: ElectronApplication) => join(await app.evaluate(({ app }) => app.getPath('userData')), 'library', 'library.json')
type Entry = Record<string, unknown>
type LibraryJson = Record<'statBlocks' | 'spells' | 'lairActions' | 'customConditions' | 'featureTemplates', Entry[]>
const read = (file: string): LibraryJson => JSON.parse(readFileSync(file, 'utf8'))
const change = (file: string, to: (library: LibraryJson) => Partial<LibraryJson>) => {
  const now = read(file)
  writeFileSync(file, JSON.stringify({ ...now, ...to(now) }))
}

const bite = { name: 'Bite', section: 'actions', template: 'Hit: {dmg:1d8+str} piercing damage.' }
const claw = { name: 'Claw', section: 'actions', template: 'Hit: {dmg:1d6+str} slashing damage.' }
const KINDS: { section: VaultSectionName; list: keyof LibraryJson; entry: Entry & { name: string }; field: string; saved: string }[] = [
  { section: 'Stat Blocks', list: 'statBlocks', entry: { id: 'ooze', name: 'Lost Ooze', size: 'large', ac: 8, hp: 45, speed: '10 ft.' }, field: 'Notes', saved: 'text' },
  { section: 'Spells', list: 'spells', entry: { id: 'lost-spell', name: 'Lost Spell', shape: 'sphere', size: 20 }, field: 'Text', saved: 'text' },
  { section: 'Lair Actions', list: 'lairActions', entry: { id: 'lost-lair', name: 'Lost Lair', actions: [{ name: 'Tremor', text: 'It shakes.' }] }, field: 'Action 1 text', saved: 'actions' },
  { section: 'Conditions', list: 'customConditions', entry: { name: 'Lost Condition', description: 'Hm' }, field: 'Description', saved: 'description' },
  { section: 'Feature Templates', list: 'featureTemplates', entry: { ...bite, name: 'Lost Template' }, field: 'Template text', saved: 'template' },
]
const DRAFT = 'An hour of typing'

for (const { section, list, entry, field, saved } of KINDS) {
  test(`${section}: an edit stays, draft and all, when library.json breaks or loses the item, and Save puts it back`, () =>
    withApp(async (app, dm) => {
      await resizeDm(app, dm, 1700, 1000)
      await openVault(dm)
      const file = await libraryFile(app)
      change(file, (l) => ({ [list]: [...(l[list] ?? []), entry] }))
      await reloadLibrary(dm)
      const win = await editItem(dm, section, entry.name)
      const text = win.getByRole('form').getByLabel(field, { exact: true })
      const save = win.getByRole('button', { name: 'Save', exact: true })
      await text.fill(DRAFT)

      // Broken, and read again as the Vault opens: Save says so, and the draft stays.
      const good = readFileSync(file, 'utf8')
      writeFileSync(file, `${good} oops`)
      await closeVault(dm)
      await panelButton(dm, 'Vault').click()
      await expect(vaultWindow(dm).locator('.vault-error')).toBeVisible()
      await expect(text).toHaveValue(DRAFT)
      await expect(win.locator('.item-window-title')).toHaveText(`${entry.name} •`)
      await save.click()
      await expect(win.locator('form .error')).toBeVisible()
      await save.scrollIntoViewIfNeeded()
      if (shots) await win.screenshot({ path: `${shots}/broken-${list}.png` })
      expect(readFileSync(file, 'utf8')).toBe(`${good} oops`)

      // Mended, but without the item.
      writeFileSync(file, good)
      change(file, (l) => ({ [list]: l[list].filter((e) => e.name !== entry.name) }))
      await reloadLibrary(dm)
      await expect(vaultWindow(dm).locator('.vault-error')).toHaveCount(0)
      await expect(text).toHaveValue(DRAFT)
      await save.click()
      await expect(win.getByRole('form')).toHaveCount(0)
      await expect(win.getByRole('button', { name: `Edit ${entry.name}` })).toBeVisible()
      const back = read(file)[list].filter((e) => e.name === entry.name)
      expect(back).toHaveLength(1)
      expect(JSON.stringify(back[0][saved])).toContain(DRAFT)
      await openVault(dm, section)
      await expect(vaultRow(dm, entry.name)).toHaveCount(1)
    }))
}

test('Save on a Feature Template finds the one that was opened after others moved in library.json, and never writes over another', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    await openVault(dm)
    const file = await libraryFile(app)
    change(file, () => ({ featureTemplates: [bite, claw] }))
    await reloadLibrary(dm)
    const win = await editItem(dm, 'Feature Templates', 'Bite')
    const form = win.getByRole('form', { name: 'Edit Bite' })
    const text = form.getByLabel('Template text')
    const tail = { ...claw, name: 'Tail' }

    // Moved behind another, seen by the app or not.
    for (const [reread, order, says] of [[true, [claw, bite], 'Hit: {dmg:2d8+str}.'], [false, [tail, claw, { ...bite, template: 'Hit: {dmg:2d8+str}.' }], 'Hit: {dmg:3d8+str}.']] as const) {
      if (!(await form.isVisible())) await win.getByRole('button', { name: 'Edit Bite' }).click()
      await text.fill(says)
      change(file, () => ({ featureTemplates: [...order] }))
      if (reread) await reloadLibrary(dm)
      await expect(text).toHaveValue(says)
      await form.getByRole('button', { name: 'Save' }).click()
      await expect(win.getByRole('form')).toHaveCount(0)
      expect(read(file).featureTemplates).toEqual([...order.slice(0, -1), { ...bite, template: says }])
      await expect(win.getByText(says, { exact: true })).toBeVisible()
    }

    // Gone, before the app read that: an error, and the draft stays.
    await win.getByRole('button', { name: 'Edit Bite' }).click()
    await text.fill('Hit: {dmg:4d8+str}.')
    change(file, () => ({ featureTemplates: [claw, tail] }))
    await form.getByRole('button', { name: 'Save' }).click()
    await expect(form.locator('.error')).toContainText('Bite')
    await expect(text).toHaveValue('Hit: {dmg:4d8+str}.')
    expect(read(file).featureTemplates).toEqual([claw, tail])
    // Another's row opens that one, not the editor that has its old place.
    await reloadLibrary(dm)
    await expect(vaultRow(dm, 'Bite')).toHaveCount(0)
    await openRow(dm, 'Claw').click()
    await expect(itemWindow(dm, 'Claw').getByRole('button', { name: 'Edit Claw' })).toBeVisible()
    await expect(text).toHaveValue('Hit: {dmg:4d8+str}.')
    await form.getByRole('button', { name: 'Save' }).click()
    await expect.poll(() => read(file).featureTemplates).toEqual([claw, tail, { ...bite, template: 'Hit: {dmg:4d8+str}.' }])
  }))

test('a new Custom Condition is refused the name of a 5e condition or of one there already, ignoring case and spaces around it', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    const make = async () => (await newItem(dm, 'New Custom Condition')).getByRole('form')
    const first = await make()
    await first.getByLabel('Name', { exact: true }).fill('Hexed')
    await first.getByRole('button', { name: 'Save' }).click()
    await expect(itemWindow(dm, 'Hexed')).toBeVisible()

    const form = await make()
    const win = itemWindow(dm, 'New Custom Condition')
    await setItemWindowWidth(dm, win, 280)
    for (const [typed, says] of [[' pOISONED ', '"Poisoned" is a 5e condition'], ['  hexed', '"Hexed" is already a Custom Condition']]) {
      await form.getByLabel('Name', { exact: true }).fill(typed)
      await expect(form.getByRole('alert')).toHaveText(new RegExp(says))
      await expect(form.getByRole('alert')).toHaveCSS('color', await themeColour(dm, 'danger-text'))
      expect(inside(await box(form.getByRole('alert')), await box(win))).toBe(true)
      await expect(form.getByRole('button', { name: 'Save' })).toBeDisabled()
      if (shots) await win.screenshot({ path: `${shots}/condition-${typed.trim()}.png` })
    }
    await form.getByLabel('Name', { exact: true }).fill('Hexed twice')
    await expect(form.getByRole('alert')).toHaveCount(0)
    await form.getByRole('button', { name: 'Save' }).click()
    await expect(itemWindow(dm, 'Hexed twice')).toBeVisible()
  }))

test('a new Stat Block whose Token Image could not be stored is in the list, and saving again finishes that one', () =>
  withApp(async (app, dm) => {
    await resizeDm(app, dm, 1700, 1000)
    const win = await newItem(dm, 'New Stat Block')
    const file = await libraryFile(app)
    const images = join(file, '..', 'images')
    // A file where the folder must be: nothing can be stored in it.
    rmSync(images, { recursive: true, force: true })
    writeFileSync(images, '')
    const form = win.getByRole('form')
    for (const [label, value] of [['Name', 'Bugbear Chief'], ['AC', '17'], ['HP', '65'], ['Speed', '30 ft.']]) await form.getByLabel(label, { exact: true }).fill(value)
    await form.getByLabel('Token Image file').setInputFiles({ name: 'chief.png', mimeType: 'image/png', buffer: solidPng(40, 40, [200, 40, 40]) })
    await expect(form.getByLabel('Token Image URL')).toHaveValue('chief.png')
    await form.getByRole('button', { name: 'Save' }).click()

    const made = itemWindow(dm, 'Bugbear Chief')
    const edit = made.getByRole('form')
    await expect(edit.locator('.error')).toContainText('the Token Image was not')
    await expect(edit.getByLabel('Token Image URL')).toHaveValue('chief.png')
    await expect(made.locator('.item-window-title')).toHaveText('Bugbear Chief •')
    await expect(vaultRow(dm, 'Bugbear Chief')).toHaveCount(1)
    await edit.getByRole('button', { name: 'Save' }).scrollIntoViewIfNeeded()
    if (shots) await dm.screenshot({ path: `${shots}/image-not-stored.png` })

    rmSync(images)
    mkdirSync(images)
    await edit.getByLabel('HP', { exact: true }).fill('66')
    await edit.getByRole('button', { name: 'Save' }).click()
    await expect(made.getByRole('form')).toHaveCount(0)
    await expect(made.locator('img')).toBeVisible()
    const chiefs = read(file).statBlocks.filter((s) => String(s.name).startsWith('Bugbear Chief'))
    expect(chiefs).toMatchObject([{ name: 'Bugbear Chief', hp: 66, image: expect.stringMatching(/^images\//) }])
    await expect(vaultRow(dm, 'Bugbear Chief')).toHaveCount(1)
  }))
