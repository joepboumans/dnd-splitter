import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import {
  closeVault, editItem, itemWindow, newItem, openHelp, openItem, openNotes, openNote, openRow, openVault, selectedDetails, transferSection, turnBox, vaultFilters, vaultFiltersButton, vaultFold,
  vaultSearch, vaultWindow, type NewItemName, type VaultSectionName,
} from './dmPanels'
import { browserWindowShowing, mapFollowed, openNarrowCombatTracker, resizeDm, settled, startCombat, withApp } from './electronApp'
import { drawArt, drawSheets, px, type Sheet, SIZES, slug, SQUARE } from './pictures'
import { dispatch } from './pixels'
import { pickFile, trackerRow } from './sheets'

/**
 * Not a test of behaviour: pictures of the Vault and its Item windows (#403, spec #379), for the DM to judge by eye: each
 * section, a search, the Vault folded, one Reading window, three windows, each editor, a Character Sheet and no Notes
 * folder, at both sizes; then contact sheets:
 *
 *   E2E_SHOTS=<folder> npm run test:e2e:hidden -- e2e/vaultPictures.spec.ts
 *
 * Look at `<folder>/sheets` first; the pictures themselves are in `<folder>/1280x800` and `<folder>/1920x1080`, named by the
 * size of the window, frame included. Without `E2E_SHOTS` it is skipped.
 */
const shots = process.env.E2E_SHOTS

const HALL = `The party meets [[Marla]] at the gate. The bell in the tower rings by itself at night, and an [[@Ogre]] sleeps under it.

## Read aloud

> Rain drips through the broken roof onto a red rug. Somewhere below, water runs.

## Loot

| Item | Worth |
| --- | --- |
| Clay jar with coins | 50 gp |
| Silver key | opens the crypt |

- [ ] The bell rings at dusk
- [x] Marla asked for help
`
const NOTES: Record<string, string> = {
  'The Ruined Hall.md': HALL,
  'Session 12.md': '# Session 12\n\n- The bridge is out\n- Marla lied about the key\n',
  'NPCs/Marla.md': 'Keeper of the gate. She knows who took the bell rope, and says so only for a favour.\n\n**Wants:** her brother back from [[The Sunken Crypt]].\n',
  'NPCs/Old Bram.md': 'Innkeeper. Owes the party 5 gp.\n',
  'Places/The Sunken Crypt.md': 'Under the hall. The silver key opens it.\n',
  'Places/Keep/The Flooded Cellars of the Sunken Keep.md': 'Knee-deep water: difficult terrain.\n',
}

/** The DM's own items beside the sample Library, so that no section is empty. */
const addOwnItems = (dm: Page) =>
  dm.evaluate(async () => {
    const api = window.dndSplitter
    const all = [
      await api.library({ type: 'createLairActions', lairActions: { name: 'Haunted Crypt', actions: [{ name: 'Grasping Hands', text: 'Skeletal hands burst from the floor in a 20 ft square.' }, { name: 'Wailing Wind', text: 'Open flames go out.' }] } }),
      await api.library({ type: 'createLairActions', lairActions: { name: 'Volcano', actions: [{ name: 'Magma', text: 'A geyser erupts from a point on the ground.' }] } }),
      await api.library({ type: 'addCustomCondition', entry: { name: 'Hunter’s Mark', description: '1d6 extra damage from the ranger' } }),
      await api.library({ type: 'addCustomCondition', entry: { name: 'Soaked', description: 'Vulnerable to lightning until it dries' } }),
      await api.library({ type: 'saveFeatureTemplate', id: null, entry: { name: 'Rending Claws', section: 'actions', template: 'Melee Weapon Attack: {atk:str} to hit, reach 5 ft., one target. Hit: {dmg:1d8+str} slashing damage.' } }),
      await api.library({ type: 'saveFeatureTemplate', id: null, entry: { name: 'Pack Tactics', section: 'traits', template: '{name} has advantage on an attack roll against a creature if an ally is within 5 feet of it.' } }),
      await api.library({ type: 'createSpell', spell: { name: 'Searing Fan', shape: 'cone', size: 30, damageType: 'fire', source: 'Homebrew', text: 'A fan of white-hot sparks.' } }),
      await api.library({ type: 'setMarkerTexture', damageType: 'fire', texture: { builtIn: 'fire', colour: '#3a86ff' } }),
    ]
    for (const r of all) if (!r.ok) throw new Error(r.error)
  })

/** A Map with Tokens, PCs and a Note Pin, a Notes folder unless there is `noNotes`, and the DM's own items. */
async function setUp(app: ElectronApplication, dm: Page, [width, height]: readonly [number, number], folder: string, noNotes: boolean) {
  // The app maximises its window as it starts, which would undo a size set before that.
  const win = await browserWindowShowing(app, 'dm.html')
  await expect.poll(() => win.evaluate((w) => w?.isMaximized() ?? false)).toBe(true)
  await resizeDm(app, dm, width, height)
  // Its name is on the Vault, so it has one a DM would give it.
  const notes = join(folder, 'The Sunken Keep')
  for (const [path, text] of Object.entries(NOTES)) {
    mkdirSync(join(notes, path, '..'), { recursive: true })
    writeFileSync(join(notes, path), text)
  }
  const { map, face } = await drawArt(dm, 'light')
  writeFileSync(join(notes, 'Marla.webp'), Buffer.from(face))
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Ruined hall' }), map)
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
  if (!noNotes) {
    await dispatch(dm, { type: 'setNotesFolder', path: notes })
    await dispatch(dm, { type: 'addNotePin', path: 'The Ruined Hall.md', ...px(9.5, 7.5) })
  }
  await dm.evaluate(async (square) => {
    const api = window.dndSplitter
    const library = await api.loadLibrary()
    if (!library.ok) throw new Error(library.error)
    for (const [id, x, y] of [['ogre', 10, 4], ['goblin', 8.5, 9.5], ['goblin', 11.5, 9.5]] as const)
      await api.dispatch({ type: 'addToken', statBlock: library.library.statBlocks.find((s) => s.id === id)!, at: { x: x * square, y: y * square } })
    for (const name of ['Aria', 'Bram']) await api.dispatch({ type: 'addPc', name })
  }, SQUARE)
  await addOwnItems(dm)
  await openNarrowCombatTracker(dm)
  await mapFollowed(dm)
}

const SECTIONS: VaultSectionName[] = ['All', 'Notes', 'Stat Blocks', 'Spells', 'Lair Actions', 'Conditions', 'Feature Templates', 'Marker Textures', 'Import and export']

const EDITORS: Record<NewItemName, (form: Locator) => Promise<void>> = {
  'New Stat Block': async (form) => {
    await form.getByLabel('Name', { exact: true }).fill('Bugbear Chief')
    await form.getByLabel('AC', { exact: true }).fill('17')
    await form.getByLabel('HP', { exact: true }).fill('65')
    await form.getByLabel('Speed').fill('30 ft.')
    await form.getByRole('button', { name: 'Add', exact: true }).first().click()
    await form.getByLabel('Traits 1 name').fill('Brute')
    await form.getByLabel('Traits 1 text').fill('A melee weapon deals one extra die of its damage when the bugbear hits with it.')
  },
  'New Spell': async (form) => {
    await form.getByLabel('Name', { exact: true }).fill('Frost Lance')
    await form.getByLabel('Shape').selectOption('line')
    await form.getByLabel('Size in feet').fill('60')
    await form.getByLabel('Width in feet').fill('5')
    await form.getByLabel('Damage type').selectOption('cold')
    await form.getByRole('button', { name: 'Built-in' }).click()
  },
  'New Lair Actions': async (form) => {
    await form.getByLabel('Name', { exact: true }).fill('Flooded Cellar')
    await form.getByLabel('Action 1 name').fill('Rising Water')
    await form.getByLabel('Action 1 text').fill('The water rises one foot. A creature shorter than that must swim.')
    await form.getByRole('button', { name: 'Add action' }).click()
    await form.getByLabel('Action 2 name').fill('Undertow')
  },
  'New Custom Condition': async (form) => {
    await form.getByLabel('Name', { exact: true }).fill('Marked for Death')
    await form.getByLabel('Description').fill('Attacks against it have advantage')
  },
  'New Feature Template': async (form) => {
    await form.getByLabel('Template name').fill('Fire Breath')
    await form.getByLabel('Template section').selectOption('actions')
    await form.getByLabel('Template text').fill('{name} exhales fire in a 15-foot cone. Each creature there makes a DC {dc:con} Dexterity saving throw.')
  },
}

for (const size of SIZES) {
  const at = size.join('x')
  type Body = (t: { app: ElectronApplication; dm: Page; folder: string; save: (name: string) => Promise<void> }) => Promise<void>
  const part = (title: string, body: Body, { noNotes = false } = {}) =>
    test(`Vault pictures at ${at}: ${title}`, { tag: '@pictures' }, async () => {
      test.skip(!shots, 'needs E2E_SHOTS')
      const pictures = join(shots!, at)
      mkdirSync(pictures, { recursive: true })
      const folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-vault-pictures-'))
      try {
        await withApp(async (app, dm) => {
          await setUp(app, dm, size, folder, noNotes)
          await body({
            app,
            dm,
            folder,
            save: async (name) => {
              // Where nothing lights up under it.
              await dm.mouse.move(5, 5)
              await settled(dm)
              await dm.waitForTimeout(400)
              await dm.screenshot({ path: join(pictures, `${name}.png`) })
            },
          })
        })
      } finally {
        rmSync(folder, { recursive: true, force: true })
      }
    })

  part('each section, searched, and folded', async ({ dm, save }) => {
    for (const section of SECTIONS) {
      await openVault(dm, section)
      if (section === 'Notes') await expect(vaultWindow(dm).getByRole('button', { name: 'The Ruined Hall', exact: true })).toBeVisible()
      await save(`section-${slug(section)}`)
    }
    await transferSection(dm).getByRole('button', { name: 'Choose Stat Blocks' }).click()
    await vaultWindow(dm).getByRole('button', { name: 'Export Ogre', exact: true }).click()
    await save('choose-stat-blocks')
    await vaultWindow(dm).getByRole('button', { name: 'Done', exact: true }).click()
    await transferSection(dm).getByRole('button', { name: 'Choose Stat Blocks' }).click()

    for (const section of ['Stat Blocks', 'Spells'] as const) {
      await openVault(dm, section)
      await vaultFiltersButton(dm).click()
      await expect(vaultFilters(dm)).toBeVisible()
      await save(`filters-${slug(section)}`)
      await vaultFiltersButton(dm).click()
    }

    for (const [section, query, name] of [['All', 'crypt', 'search-all'], ['All', 'xyzzy', 'search-nothing-all'], ['Notes', 'xyzzy', 'search-nothing-notes'], ['Stat Blocks', 'xyzzy', 'search-nothing-stat-blocks'], ['Spells', 'xyzzy', 'search-nothing-spells']] as const) {
      await openVault(dm, section)
      await vaultSearch(dm).fill(query)
      if (query === 'xyzzy') await expect(vaultWindow(dm).getByText(/“xyzzy”/).filter({ visible: true })).toBeVisible()
      else await expect(openRow(dm, 'Haunted Crypt')).toBeVisible()
      await save(name)
      await vaultSearch(dm).fill('')
    }
    await vaultFold(dm).click()
    await expect(vaultFold(dm)).toHaveAttribute('aria-expanded', 'false')
    await save('folded')
  })

  part('one Reading window and three windows, in and out of Combat', async ({ dm, save }) => {
    const reading = await openItem(dm, 'Stat Blocks', 'Ogre')
    await save('reading-stat-block')
    await reading.getByRole('button', { name: 'Close' }).click()
    const hall = await openNote(dm, 'The Ruined Hall')
    await expect(hall.getByText('The bell in the tower')).toBeVisible()
    await save('reading-note')
    await hall.getByRole('button', { name: 'Keep open' }).click()
    await (await openItem(dm, 'Stat Blocks', 'Ogre')).getByRole('button', { name: 'Keep open' }).click()
    await openItem(dm, 'Spells', 'Fireball')
    await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(3)
    await save('three-windows')
    await openVault(dm)
    await save('three-windows-vault-open')

    await closeVault(dm)
    for (const name of ['Fireball', 'Ogre', 'The Ruined Hall']) await itemWindow(dm, name).getByRole('button', { name: 'Close' }).click()
    await startCombat(dm)
    await expect(turnBox(dm)).toBeVisible()
    await openVault(dm, 'Stat Blocks')
    await save('combat-vault')
    await (await openItem(dm, 'Stat Blocks', 'Ogre')).getByRole('button', { name: 'Keep open' }).click()
    await save('combat-reading')
    await (await openNote(dm, 'The Ruined Hall')).getByRole('button', { name: 'Keep open' }).click()
    await openItem(dm, 'Spells', 'Fireball')
    await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(3)
    await save('combat-three-windows')
  })

  part('each editor', async ({ dm, save }) => {
    for (const [name, fill] of Object.entries(EDITORS) as [NewItemName, (form: Locator) => Promise<void>][]) {
      const win = await newItem(dm, name)
      await fill(win.getByRole('form', { name, exact: true }))
      const body = win.locator('.item-window-body')
      await body.evaluate((b) => b.scrollTo(0, 0))
      await save(`editor-${slug(name).replace('new-', '')}`)
      if (await body.evaluate((b) => (b.scrollTo(0, b.scrollHeight), b.scrollTop > 0))) await save(`editor-${slug(name).replace('new-', '')}-end`)
      await win.getByRole('button', { name: 'Cancel' }).click()
      await expect(win).toHaveCount(0)
    }
    const dragon = await editItem(dm, 'Stat Blocks', 'Ancient Red Dragon')
    await save('editor-edit-stat-block')
    await dragon.getByRole('button', { name: 'Cancel' }).click()
    const texture = await openItem(dm, 'Marker Textures', 'Fire')
    await save('editor-marker-texture')
    await texture.getByRole('button', { name: 'Close' }).click()
    const note = await openNote(dm, 'Session 12')
    await note.getByText('Marla lied about the key').click()
    await dm.keyboard.press('End')
    await dm.keyboard.type(', twice')
    await save('editor-note')
  })

  part('a Character Sheet', async ({ app, dm, folder, save }) => {
    const pdf = join(folder, 'aria.pdf')
    writeFileSync(pdf, await characterSheetPdf())
    await pickFile(app, pdf)
    await trackerRow(dm, 'Aria').click()
    await selectedDetails(dm).getByRole('button', { name: 'Import sheet…' }).click()
    await selectedDetails(dm).getByRole('button', { name: 'Open sheet' }).click()
    const sheet = itemWindow(dm, 'Aria')
    await expect(sheet.getByRole('article')).toBeVisible()
    await selectedDetails(dm).evaluate((e) => e.scrollIntoView({ block: 'start' }))
    await openVault(dm, 'All')
    await save('character-sheet')
    await sheet.locator('.item-window-body').evaluate((b) => b.scrollTo(0, b.scrollHeight))
    await save('character-sheet-end')
  })

  part('no Notes folder, one that is gone, and the guided tour', async ({ dm, save }) => {
    await openNotes(dm)
    await expect(vaultWindow(dm).getByRole('button', { name: 'Choose Notes folder' })).toBeVisible()
    await save('no-notes-folder')
    await openVault(dm, 'All')
    await save('no-notes-folder-all')
    // Not one in the temporary folder: its path is in the picture, and holds the name of whoever ran this.
    await dispatch(dm, { type: 'setNotesFolder', path: 'D:\\Campaigns\\The Sunken Keep' })
    await openNotes(dm)
    await expect(vaultWindow(dm).getByText('This Project has no Notes folder yet.')).toHaveCount(0)
    await save('notes-folder-gone')
    await dispatch(dm, { type: 'setNotesFolder', path: null })

    const bubble = dm.locator('.tour-bubble')
    for (const [name, prepare] of [['tour-vault-open', async () => {}], ['tour-vault-closed', () => closeVault(dm)]] as const) {
      await prepare()
      await (await openHelp(dm)).getByRole('button', { name: 'Take the tour again' }).click()
      while ((await bubble.getByRole('heading').textContent()) !== 'Monsters') await bubble.getByRole('button', { name: 'Next' }).click()
      await save(name)
      await bubble.getByRole('button', { name: 'Skip tour' }).click()
    }
  }, { noNotes: true })
}

const sheet = (title: string, all: [string, string][]): Sheet => ({
  title,
  width: 1200,
  rows: all.map(([name, caption]) => SIZES.map((s): [string, string] => [`${caption}, ${s.join('x')}`, `${s.join('x')}/${name}.png`])),
})
const SHEETS: Record<string, Sheet> = {
  '01-sections': sheet('The Vault at each section', SECTIONS.slice(0, 6).map((s) => [`section-${slug(s)}`, s])),
  '02-supporting-items': sheet('The Vault’s supporting items', [...SECTIONS.slice(6).map((s): [string, string] => [`section-${slug(s)}`, s]), ['choose-stat-blocks', 'Choosing Stat Blocks to export']]),
  '03-search-and-filters': sheet('Searching the Vault, and its filters', [
    ['search-all', 'A search in All'], ['search-nothing-all', 'Nothing found in All'], ['search-nothing-notes', 'Nothing found in Notes'],
    ['search-nothing-stat-blocks', 'Nothing found in Stat Blocks'], ['search-nothing-spells', 'Nothing found in Spells'], ['filters-stat-blocks', 'The Stat Blocks filters'], ['filters-spells', 'The Spells filters'],
  ]),
  '04-windows': sheet('Item windows', [
    ['folded', 'The Vault folded by its button'], ['reading-stat-block', 'A Stat Block in the Reading window'], ['reading-note', 'A Note in the Reading window'],
    ['three-windows', 'Three windows: a Note, a Stat Block and a Spell'], ['three-windows-vault-open', 'The same, with the Vault unfolded'],
  ]),
  '05-windows-in-combat': sheet('The Vault and Item windows in Combat', [['combat-vault', 'The Vault'], ['combat-reading', 'A Stat Block kept open'], ['combat-three-windows', 'Three windows']]),
  '06-editors': sheet('Each editor', [
    ['editor-stat-block', 'A new Stat Block'], ['editor-stat-block-end', 'The same, scrolled to its end'], ['editor-edit-stat-block', 'Editing a Stat Block'], ['editor-spell', 'A new Spell'], ['editor-lair-actions', 'New Lair Actions'],
    ['editor-custom-condition', 'A new Custom Condition'], ['editor-feature-template', 'A new Feature Template'], ['editor-marker-texture', 'A damage type’s Marker Texture'], ['editor-note', 'A Note being edited'],
  ]),
  '07-character-sheet': sheet('A Character Sheet in its window', [['character-sheet', 'As it opens, beside the Vault'], ['character-sheet-end', 'Scrolled to its end']]),
  '08-no-notes-folder': sheet('Without Notes', [['no-notes-folder', 'No Notes folder, at Notes'], ['no-notes-folder-all', 'No Notes folder, in All'], ['notes-folder-gone', 'A Notes folder that is gone']]),
  '09-guided-tour': sheet('The guided tour’s Monsters step', [['tour-vault-closed', 'With the Vault closed'], ['tour-vault-open', 'With the Vault open']]),
}

test('Vault pictures: contact sheets', { tag: '@pictures' }, async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  await withApp(async (_app, dm) => expect(await drawSheets(dm, shots!, SHEETS)).toEqual([]))
})
