import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test, type ElectronApplication, type Page } from '@playwright/test'
import { characterSheetPdf } from '../src/main/characterSheetFixtures'
import {
  closeVault, editItem, itemWindow, newItem, noteEntry, openHelp, openItem, openNotes, openNote, openRow, openVault, selectedDetails, transferSection, turnBox, VAULT_SECTIONS, vaultFilters, vaultFiltersButton,
  vaultFold, vaultSearch, vaultWindow,
} from './dmPanels'
import { mapFollowed, openNarrowCombatTracker, settled, startCombat, withApp } from './electronApp'
import { EDITORS } from './newItems'
import { setFolder, withNotes, type NotesFiles } from './notesFolder'
import { drawArt, drawSheets, onNoSheet, px, sheet, type Sheet, SIZES, slug, SQUARE, startAtSize } from './pictures'
import { dispatch } from './pixels'
import { leaveSpellsUndecided, pickFile, trackerRow } from './sheets'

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
/** The Notes folder's name is on the Vault, so it has one a DM would give it. */
const KEEP = 'The Sunken Keep'
const NOTES: NotesFiles = {
  'The Ruined Hall.md': HALL,
  'Session 12.md': '# Session 12\n\n- The bridge is out\n- Marla lied about the key\n',
  'NPCs/Marla.md': 'Keeper of the gate. She knows who took the bell rope, and says so only for a favour.\n\n**Wants:** her brother back from [[The Sunken Crypt]].\n',
  'NPCs/Old Bram.md': 'Innkeeper. Owes the party 5 gp.\n',
  'Places/The Sunken Crypt.md': 'Under the hall. The silver key opens it.\n',
  'Places/Keep/The Flooded Cellars of the Sunken Keep.md': 'Knee-deep water: difficult terrain.\n',
}

/** The DM's own items beside the sample Library, so that no section is empty. None is called as a new one that an editor is filled in for (`EDITORS`). */
const addOwnItems = (dm: Page) =>
  dm.evaluate(async () => {
    const api = window.dndSplitter
    const all = [
      await api.library({ type: 'createLairActions', lairActions: { name: 'Flooded Crypt', actions: [{ name: 'Rising Water', text: 'The water rises one foot. A creature shorter than that must swim.' }, { name: 'Undertow', text: 'A current pulls at everyone in the water.' }] } }),
      await api.library({ type: 'createLairActions', lairActions: { name: 'Volcano', actions: [{ name: 'Magma', text: 'A geyser erupts from a point on the ground.' }] } }),
      await api.library({ type: 'addCustomCondition', entry: { name: 'Marked for Death', description: 'Attacks against it have advantage' } }),
      await api.library({ type: 'addCustomCondition', entry: { name: 'Soaked', description: 'Vulnerable to lightning until it dries' } }),
      await api.library({ type: 'saveFeatureTemplate', id: null, entry: { name: 'Fire Breath', section: 'actions', template: '{name} exhales fire in a 15-foot cone. Each creature there makes a DC {dc:con} Dexterity saving throw.' } }),
      await api.library({ type: 'saveFeatureTemplate', id: null, entry: { name: 'Pack Tactics', section: 'traits', template: '{name} has advantage on an attack roll against a creature if an ally is within 5 feet of it.' } }),
      await api.library({ type: 'createSpell', spell: { name: 'Frost Fan', level: 2, castingTime: '1 action', range: 'Self', save: 'Dex', duration: 'Instantaneous', shape: 'cone', size: 30, damageType: 'cold', source: 'Homebrew', text: 'A fan of needles of ice.' } }),
      await api.library({ type: 'createSpell', spell: { name: 'Guiding Touch', level: 0, castingTime: '1 action', range: 'Touch', duration: 'Up to 1 minute', concentration: true, source: 'Homebrew', text: 'One willing creature you touch finds its way, and feels where you are until the spell ends.\n\nIt ends early when either of you leaves the plane you are on.' } }),
      await api.library({ type: 'setMarkerTexture', damageType: 'fire', texture: { builtIn: 'fire', colour: '#3a86ff' } }),
    ]
    for (const r of all) if (!r.ok) throw new Error(r.error)
  })

/** A Map with Tokens, PCs and a Note Pin, the Notes folder `notes` unless there is `noNotes`, and the DM's own items. */
async function setUp(app: ElectronApplication, dm: Page, size: readonly [number, number], notes: string, noNotes: boolean) {
  await startAtSize(app, dm, size)
  const { map, face } = await drawArt(dm, 'light')
  writeFileSync(join(notes, 'Marla.webp'), Buffer.from(face))
  await dm.evaluate((bytes) => window.dndSplitter.dispatch({ type: 'importImageMap', bytes: new Uint8Array(bytes), name: 'Ruined hall' }), map)
  await dispatch(dm, { type: 'setCalibration', calibration: { pixelsPerSquare: SQUARE, offsetX: 0, offsetY: 0 } })
  if (!noNotes) {
    await setFolder(dm, notes)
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

/** Waits until every Marker Texture that shows in a list or an editor is drawn: each is read after the rest is there. */
const texturesDrawn = (dm: Page) =>
  expect
    .poll(() =>
      dm.locator('canvas.texture-preview').evaluateAll((all) =>
        (all as HTMLCanvasElement[]).filter((c) => c.checkVisibility()).every((c) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data.some(Boolean)),
      ),
    )
    .toBe(true)

for (const size of SIZES) {
  const at = size.join('x')
  type Body = (t: { app: ElectronApplication; dm: Page; folder: string; save: (name: string) => Promise<void> }) => Promise<void>
  const part = (title: string, body: Body, { noNotes = false } = {}) =>
    test(`Vault pictures at ${at}: ${title}`, { tag: '@pictures' }, async () => {
      test.skip(!shots, 'needs E2E_SHOTS')
      const pictures = join(shots!, at)
      mkdirSync(pictures, { recursive: true })
      await withNotes(Object.fromEntries(Object.entries(NOTES).map(([path, text]) => [`${KEEP}/${path}`, text])), (folder) =>
        withApp(async (app, dm) => {
          await setUp(app, dm, size, join(folder, KEEP), noNotes)
          await body({
            app,
            dm,
            folder,
            save: async (name) => {
              // Where nothing lights up under it.
              await dm.mouse.move(5, 5)
              await mapFollowed(dm)
              await settled(dm)
              await texturesDrawn(dm)
              await dm.screenshot({ path: join(pictures, `${name}.png`) })
            },
          })
        }),
      )
    })

  part('each section, searched, and folded', async ({ dm, save }) => {
    for (const section of VAULT_SECTIONS) {
      await openVault(dm, section)
      if (section === 'All' || section === 'Notes') await expect(noteEntry(dm, 'The Ruined Hall')).toBeVisible()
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
      else await expect(openRow(dm, 'Flooded Crypt')).toBeVisible()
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
    const touch = await openItem(dm, 'Spells', 'Guiding Touch')
    await save('reading-spell')
    await touch.getByRole('button', { name: 'Close' }).click()
    const hall = await openNote(dm, 'The Ruined Hall')
    await expect(hall.getByText('The bell in the tower')).toBeVisible()
    await save('reading-note')
    await hall.getByRole('button', { name: 'Keep open' }).click()
    await (await openItem(dm, 'Stat Blocks', 'Ogre')).getByRole('button', { name: 'Keep open' }).click()
    await openItem(dm, 'Spells', 'Fireball')
    await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(3)
    await save('three-windows')
    // Only under 1600 px wide the Vault folded as they opened: this is the other way round.
    await vaultFold(dm).click()
    await save(size[0] < 1600 ? 'three-windows-vault-open' : 'three-windows-vault-folded')

    await closeVault(dm)
    for (const name of ['Fireball', 'Ogre', 'The Ruined Hall']) await itemWindow(dm, name).getByRole('button', { name: 'Close' }).click()
    await startCombat(dm)
    await expect(turnBox(dm)).toBeVisible()
    await openVault(dm, 'Stat Blocks')
    await save('combat-vault')
    const ogre = await openItem(dm, 'Stat Blocks', 'Ogre')
    await save('combat-reading')
    await ogre.getByRole('button', { name: 'Keep open' }).click()
    await (await openNote(dm, 'The Ruined Hall')).getByRole('button', { name: 'Keep open' }).click()
    await openItem(dm, 'Spells', 'Fireball')
    await expect(dm.getByRole('dialog', { name: /^Item window / })).toHaveCount(3)
    await save('combat-three-windows')
  })

  part('each editor', async ({ dm, save }) => {
    for (const { make, fill } of EDITORS) {
      const win = await newItem(dm, make)
      await fill(win.getByRole('form', { name: make, exact: true }))
      const name = `editor-${slug(make).replace('new-', '')}`
      const body = win.locator('.item-window-body')
      await body.evaluate((b) => b.scrollTo(0, 0))
      await save(name)
      if (await body.evaluate((b) => (b.scrollTo(0, b.scrollHeight), b.scrollTop > 0))) await save(`${name}-end`)
      await win.getByRole('button', { name: 'Cancel' }).click()
      await expect(win).toHaveCount(0)
    }
    const dragon = await editItem(dm, 'Stat Blocks', 'Ancient Red Dragon')
    await save('editor-edit-stat-block')
    await dragon.getByRole('button', { name: 'Cancel' }).click()
    const touch = await editItem(dm, 'Spells', 'Guiding Touch')
    await save('editor-edit-spell')
    await touch.getByRole('button', { name: 'Cancel' }).click()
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
    await leaveSpellsUndecided(dm)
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
    await setFolder(dm, 'D:\\Campaigns\\The Sunken Keep')
    await expect((await openNotes(dm)).getByText('The Notes folder D:\\Campaigns\\The Sunken Keep is missing')).toBeVisible()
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

const WINDOWS = sheet('Item windows', [
  ['folded', 'The Vault folded by its button'], ['reading-stat-block', 'A Stat Block in the Reading window'], ['reading-spell', 'A Spell without an area in the Reading window'], ['reading-note', 'A Note in the Reading window'], ['three-windows', 'Three windows: a Note, a Stat Block and a Spell'],
])
WINDOWS.rows.push([
  ['The same, with the Vault unfolded, 1280x800', '1280x800/three-windows-vault-open.png'],
  ['The same, with the Vault folded by its button, 1920x1080', '1920x1080/three-windows-vault-folded.png'],
])
const SHEETS: Record<string, Sheet> = {
  '01-sections': sheet('The Vault at each section', VAULT_SECTIONS.slice(0, 6).map((s) => [`section-${slug(s)}`, s])),
  '02-supporting-items': sheet('The Vault’s supporting items', [...VAULT_SECTIONS.slice(6).map((s): [string, string] => [`section-${slug(s)}`, s]), ['choose-stat-blocks', 'Choosing Stat Blocks to export']]),
  '03-search-and-filters': sheet('Searching the Vault, and its filters', [
    ['search-all', 'A search in All'], ['search-nothing-all', 'Nothing found in All'], ['search-nothing-notes', 'Nothing found in Notes'],
    ['search-nothing-stat-blocks', 'Nothing found in Stat Blocks'], ['search-nothing-spells', 'Nothing found in Spells'], ['filters-stat-blocks', 'The Stat Blocks filters'], ['filters-spells', 'The Spells filters'],
  ]),
  '04-windows': WINDOWS,
  '05-windows-in-combat': sheet('The Vault and Item windows in Combat', [['combat-vault', 'The Vault'], ['combat-reading', 'A Stat Block in the Reading window'], ['combat-three-windows', 'Three windows']]),
  '06-editors': sheet('Each editor', [
    ['editor-stat-block', 'A new Stat Block'], ['editor-stat-block-end', 'The same, scrolled to its end'], ['editor-edit-stat-block', 'Editing a Stat Block'], ['editor-spell', 'A new Spell'],
    ['editor-spell-end', 'The same, scrolled to its end'], ['editor-edit-spell', 'Editing a Spell without an area'], ['editor-lair-actions', 'New Lair Actions'],
    ['editor-custom-condition', 'A new Custom Condition'], ['editor-feature-template', 'A new Feature Template'], ['editor-marker-texture', 'A damage type’s Marker Texture'], ['editor-note', 'A Note being edited'],
  ]),
  '07-character-sheet': sheet('A Character Sheet in its window', [['character-sheet', 'As it opens, beside the Vault'], ['character-sheet-end', 'Scrolled to its end']]),
  '08-no-notes-folder': sheet('Without Notes', [['no-notes-folder', 'No Notes folder, at Notes'], ['no-notes-folder-all', 'No Notes folder, in All'], ['notes-folder-gone', 'A Notes folder that is gone']]),
  '09-guided-tour': sheet('The guided tour’s Monsters step', [['tour-vault-closed', 'With the Vault closed'], ['tour-vault-open', 'With the Vault open']]),
}

test('Vault pictures: contact sheets', { tag: '@pictures' }, async () => {
  test.skip(!shots, 'needs E2E_SHOTS')
  await withApp(async (_app, dm) => expect(await drawSheets(dm, shots!, SHEETS), 'missing').toEqual([]))
  expect(onNoSheet(shots!, SHEETS), 'on no contact sheet').toEqual([])
})
