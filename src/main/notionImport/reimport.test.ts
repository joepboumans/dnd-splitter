import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseLinks, resolveLink } from '../../core/noteLinks'
import type { NotionChoice } from '../../shared/api'
import { NotesStore } from '../notesStore'
import { importNotionExport, type NotionImportStep } from './index'

// These tests work the disk, which can take over the usual 5 s when the whole machine is busy.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const UUID = '0b8f1c2e-1111-4222-8333-444455556666'
const id = (digit: string) => digit.repeat(32)
const [TOP, GOBLIN, ORC, BOB] = ['a', 'b', 'c', 'd'].map(id)

let around: string
let folder: string
let store: NotesStore

/** Imports an export with these pages: Notion's path without the root folder, to its text. */
function run(pages: Record<string, string>, signal?: AbortSignal): Promise<NotionImportStep> {
  const zip = zipSync(Object.fromEntries(Object.entries(pages).map(([path, text]) => [`Export-${UUID}/${path}`, strToU8(text)])))
  writeFileSync(join(around, 'export.zip'), zip)
  return importNotionExport(store, join(around, 'export.zip'), { work: join(around, 'work'), signal })
}
const campaign = (goblin: string, more: Record<string, string> = {}) => ({
  [`Campaign ${TOP}.md`]: '# Campaign',
  [`Campaign ${TOP}/Goblin ${GOBLIN}.md`]: goblin,
  ...more,
})
const at = (path: string) => join(folder, path)
const text = (path: string) => readFileSync(at(path), 'utf8')
const edit = (path: string, from: string, to: string) => writeFileSync(at(path), text(path).replace(from, to))
const notes = () => store.list().filter((e) => !e.folder).map((e) => e.path).sort()
/** Every file with its bytes, hidden ones too: what "nothing changed" means. */
const everything = () =>
  Object.fromEntries(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => join(e.parentPath, e.name))
      .sort()
      .map((path) => [path, readFileSync(path, 'latin1')]),
  )
const summary = (step: NotionImportStep) => {
  if (!('summary' in step)) throw new Error(`asks about ${step.conflicts.map((c) => c.path).join()}`)
  return step.summary
}
const asked = (step: NotionImportStep) => {
  if (!('conflicts' in step)) throw new Error('asks nothing')
  return step
}
const NOTE = 'Campaign/Campaign/Goblin.md'
const none = { folder: 'Campaign', added: 0, updated: 0, conflicts: 0, gone: [] }

beforeEach(() => {
  around = mkdtempSync(join(tmpdir(), 'dnd-splitter-reimport-'))
  folder = join(around, 'Notes')
  mkdirSync(folder)
  store = new NotesStore(folder)
})
afterEach(() => rmSync(around, { recursive: true, force: true }))

describe('importing the same pages again', () => {
  it('writes nothing when nothing changed', async () => {
    await run(campaign('Rude.'))
    const before = everything()
    const written = statSync(at(NOTE)).ino

    expect(summary(await run(campaign('Rude.')))).toEqual(none)

    expect(everything()).toEqual(before)
    expect(statSync(at(NOTE)).ino).toBe(written)
  })

  it('updates a Note changed only in Notion, and adds a new page', async () => {
    await run(campaign('Rude.'))

    expect(summary(await run(campaign('Polite.', { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Big.' })))).toEqual({ ...none, added: 1, updated: 1 })

    expect(text(NOTE)).toContain('Polite.')
    expect(text('Campaign/Campaign/Orc.md')).toContain('Big.')
    // The update is what the import wrote last, so the next one is quiet and can update it again.
    expect(summary(await run(campaign('Kind.', { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Big.' })))).toEqual({ ...none, updated: 1 })
  })

  it('keeps a Note changed only by the DM, byte for byte', async () => {
    await run(campaign('Rude.'))
    edit(NOTE, 'Rude.', 'Rude, and owes Bob money.')
    const before = everything()

    expect(summary(await run(campaign('Rude.')))).toEqual(none)

    expect(everything()).toEqual(before)
  })

  it('does not ask when both sides made the same change', async () => {
    await run(campaign('Rude.'))
    edit(NOTE, 'Rude.', 'Dead.')

    expect(summary(await run(campaign('Dead.')))).toEqual(none)
    expect(summary(await run(campaign('Undead.')))).toEqual({ ...none, updated: 1 })
  })

  it('matches a renamed or moved Note by its page id, and leaves it where the DM put it', async () => {
    await run(campaign('Rude.', { [`Campaign ${TOP}/Goblin ${GOBLIN}/Loot ${ORC}.md`]: 'Gold.' }))
    store.move(NOTE, 'Campaign/NPCs/Snik.md')
    store.move('Campaign/Campaign/Goblin', 'Campaign/NPCs/Snik')

    const step = await run(campaign('Polite.', { [`Campaign ${TOP}/Goblin ${GOBLIN}/Loot ${ORC}.md`]: 'Gold.', [`Campaign ${TOP}/Goblin ${GOBLIN}/Bob ${BOB}.md`]: 'New.' }))

    expect(summary(step)).toEqual({ ...none, added: 1, updated: 1 })
    // A new sub-page goes with the folder the DM moved.
    expect(notes()).toEqual(['Campaign/Campaign.md', 'Campaign/NPCs/Snik.md', 'Campaign/NPCs/Snik/Bob.md', 'Campaign/NPCs/Snik/Loot.md'])
    expect(text('Campaign/NPCs/Snik.md')).toContain('Polite.')
  })

  it('leaves new sub-pages in the folder that is there when the DM renamed only the parent Note', async () => {
    const loot = { [`Campaign ${TOP}/Goblin ${GOBLIN}/Loot ${ORC}.md`]: 'Gold.' }
    await run(campaign('Rude.', loot))
    store.move(NOTE, 'Campaign/Campaign/Snik.md')

    await run(campaign('Rude.', { ...loot, [`Campaign ${TOP}/Goblin ${GOBLIN}/Bob ${BOB}.md`]: 'New.' }))

    expect(notes()).toContain('Campaign/Campaign/Goblin/Bob.md')
  })

  it('keeps a Note in its place when its page was renamed in Notion', async () => {
    await run(campaign('Rude.'))

    await run({ [`Campaign ${TOP}.md`]: '# Campaign', [`Campaign ${TOP}/Snik ${GOBLIN}.md`]: 'Rude.', [`Campaign ${TOP}/Snik ${GOBLIN}/Loot ${ORC}.md`]: 'Gold.' })

    expect(notes()).toEqual(['Campaign/Campaign.md', NOTE, 'Campaign/Campaign/Goblin/Loot.md'])
  })

  it('never writes a new page over a Note of the DM’s with that name', async () => {
    await run(campaign('Rude.'))
    writeFileSync(at('Campaign/Campaign/orc.md'), 'my own orc')

    expect(summary(await run(campaign('Rude.', { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Big.' })))).toEqual({ ...none, added: 1 })

    expect(text('Campaign/Campaign/orc.md')).toBe('my own orc')
    expect(text('Campaign/Campaign/Orc (2).md')).toContain('Big.')
  })

  it('leaves the DM’s copy of a Note alone, though it has the same page id', async () => {
    await run(campaign('Rude.'))
    writeFileSync(at('Campaign/Campaign/A copy.md'), text(NOTE))

    expect(summary(await run(campaign('Polite.')))).toEqual({ ...none, updated: 1 })

    expect(text(NOTE)).toContain('Polite.')
    expect(text('Campaign/Campaign/A copy.md')).toContain('Rude.')
  })

  it('does not take the links the app rewrote after a rename for the DM’s own change', async () => {
    const pages = (top: string) => ({ [`Campaign ${TOP}.md`]: top, [`Campaign ${TOP}/Goblin ${GOBLIN}.md`]: 'Rude.' })
    await run(pages('See [[Goblin]].'))
    store.move(NOTE, 'Campaign/Campaign/Snik.md')
    expect(text('Campaign/Campaign.md')).toContain('[[Snik]]')
    const before = everything()

    expect(summary(await run(pages('See [[Goblin]].')))).toEqual(none)
    expect(everything()).toEqual(before)
    expect(summary(await run(pages('Welcome. See [[Goblin]].')))).toEqual({ ...none, updated: 1 })
  })

  it('does not ask about links the app rewrote when a linked Note was renamed twice, or also in Notion', async () => {
    const pages = (top: string, goblin = 'Goblin') => ({
      [`Campaign ${TOP}.md`]: `${top} [G](x%20${GOBLIN}.md) ![](Campaign%20${TOP}/map.png)`,
      [`Campaign ${TOP}/${goblin} ${GOBLIN}.md`]: 'Rude.',
      [`Campaign ${TOP}/map.png`]: 'map',
    })
    await run(pages('One.'))
    store.move(NOTE, 'Campaign/Campaign/Snik.md')
    // Changed in Notion in between, so the Note's links were last written with its new name.
    expect(summary(await run(pages('Two.')))).toEqual({ ...none, updated: 1 })
    store.move('Campaign/Campaign/Snik.md', 'Campaign/Campaign/Snok.md')
    store.move('Campaign/Campaign/map.png', 'Campaign/Campaign/lair.png')
    expect(text('Campaign/Campaign.md')).toContain('Two. [[Snok|G]] ![[lair.png]]')

    expect(summary(await run(pages('Three.', 'Goblin King')))).toEqual({ ...none, updated: 1 })
    expect(text('Campaign/Campaign.md')).toContain('Three. [[Snok|G]]')
  })

  it('still asks about a Note the DM edited, however often the app rewrote its links', async () => {
    const pages = (top: string) => ({ [`Campaign ${TOP}.md`]: `${top} [G](x%20${GOBLIN}.md)`, [`Campaign ${TOP}/Goblin ${GOBLIN}.md`]: 'Rude.' })
    await run(pages('One.'))
    edit('Campaign/Campaign.md', 'One.', 'One, says the DM.')
    store.move(NOTE, 'Campaign/Campaign/Snik.md')
    store.move('Campaign/Campaign/Snik.md', NOTE)

    expect(asked(await run(pages('Two.'))).conflicts).toHaveLength(1)
  })

  it('keeps and lists the Notes whose page is gone from Notion', async () => {
    await run(campaign('Rude.', { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Big.' }))
    writeFileSync(at('Campaign/Mine.md'), 'never from Notion')
    const before = everything()

    expect(summary(await run({ [`Campaign ${TOP}.md`]: '# Campaign' }))).toEqual({ ...none, gone: [NOTE, 'Campaign/Campaign/Orc.md'] })

    expect(everything()).toEqual(before)
  })
})

describe('finding the folder of an earlier import', () => {
  const orc = { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Big.' }
  const again = (folder: string, more: object = {}) => ({ ...none, folder, updated: 1, ...more })

  it('finds it by the top page’s id when that page was renamed in Notion', async () => {
    await run(campaign('Rude.', orc))
    const before = notes()

    const renamed = { [`The Valley ${TOP}.md`]: '# Campaign', [`The Valley ${TOP}/Goblin ${GOBLIN}.md`]: 'Polite.', [`The Valley ${TOP}/Orc ${ORC}.md`]: 'Big.' }
    expect(summary(await run(renamed))).toEqual(again('Campaign'))

    expect(notes()).toEqual(before)
  })

  it.each([
    ['renamed it', 'Old', () => renameSync(at('Campaign'), at('Old'))],
    ['renamed it and has another folder of that name', 'Old', () => (renameSync(at('Campaign'), at('Old')), store.createNote('Campaign/Mine.md', 'mine'))],
    ['moved it into another folder', 'Worlds/One', () => store.move('Campaign', 'Worlds/One')],
    ['moved it, and the top page’s Note deeper into it', 'Worlds/One', () => (store.move('Campaign', 'Worlds/One'), store.move('Worlds/One/Campaign.md', 'Worlds/One/Start/Here.md'))],
    ['renamed it and copied its first Note elsewhere', 'Old', () => (store.move('Campaign', 'Old'), store.createNote('A/Copy.md', text('Old/Campaign.md')))],
    ['moved only the top page’s Note out of it', 'Campaign', () => store.move('Campaign/Campaign.md', 'NPCs/Campaign.md'), 1],
  ])('still updates it after the DM %s', async (_what, folder, change, added = 0) => {
    await run(campaign('Rude.', orc))
    change()
    const before = notes()

    expect(summary(await run(campaign('Polite.', orc)))).toEqual(again(folder, { added }))

    expect(notes()).toHaveLength(before.length + added)
  })

  it('is not stopped by a Note elsewhere that cannot be read', async () => {
    // A link to a folder is listed as a file. A junction, as Windows lets any account make one.
    symlinkSync(around, at('Linked.md'), 'junction')

    expect(summary(await run(campaign('Rude.')))).toEqual({ ...none, added: 2 })
  })

  it('goes by the name when the DM deleted the top page’s Note', async () => {
    await run(campaign('Rude.', orc))
    rmSync(at('Campaign/Campaign.md'))

    expect(summary(await run(campaign('Polite.', orc)))).toEqual(again('Campaign', { added: 1 }))
  })

  it('gives a sub-page exported on its own a folder of its own, and does not list the Notes around the older one as gone', async () => {
    await run(campaign('Rude.', orc))

    expect(summary(await run({ [`Goblin ${GOBLIN}.md`]: 'Rude.' }))).toEqual({ ...none, folder: 'Goblin', added: 1 })
  })
})

describe('links and files, importing again', () => {
  const link = (title: string, page: string) => `[${title}](x%20${page}.md)`
  const pages = (top: string, more: Record<string, string> = {}) => ({ [`Campaign ${TOP}.md`]: top, [`Campaign ${TOP}/Goblin ${GOBLIN}.md`]: 'Rude.', ...more })
  const TOP_NOTE = 'Campaign/Campaign.md'
  const ART = `Campaign ${TOP}/map.png`
  const PICTURE = `![map.png](Campaign%20${TOP}/map.png)`
  const withMap = (map: string, top = PICTURE) => pages(top, { [ART]: map })
  const MAP = 'Campaign/Campaign/map.png'

  it.each([
    ['adds a Note of the same name', () => store.createNote('NPCs/Goblin.md', 'mine')],
    ['renames the Note it links to', () => renameSync(at(NOTE), at('Campaign/Campaign/Snik.md'))],
    ['moves the Note it links to', () => store.move(NOTE, 'Campaign/NPCs/Goblin.md')],
  ])('does not take a link written another way for a change in Notion, when the DM %s', async (_what, change) => {
    const top = `See ${link('Goblin', GOBLIN)}.`
    await run(pages(top))
    edit(TOP_NOTE, 'See', 'My own words. See')
    change()
    const before = everything()

    expect(summary(await run(pages(top)))).toEqual(none)
    expect(everything()).toEqual(before)

    // Settled once, another such change does not bring the question back.
    await asked(await run(pages(`Look at ${link('Goblin', GOBLIN)}.`))).resolve({ [TOP]: 'mine' })
    store.createNote('Elsewhere/Snik.md', 'mine')
    store.createNote('Elsewhere/Goblin.md', 'mine')
    expect(summary(await run(pages(`Look at ${link('Goblin', GOBLIN)}.`)))).toEqual(none)
  })

  it('links to where the DM put a Note', async () => {
    await run(pages('Nobody.'))
    store.move(NOTE, 'Campaign/NPCs/Snik.md')

    await run(pages(`See ${link('Goblin', GOBLIN)}.`))

    expect(text(TOP_NOTE)).toContain('See [[Snik|Goblin]].')
  })

  it('does not copy an image or attachment again, also after the DM moved its folder', async () => {
    await run(withMap('old map'))
    const before = everything()
    expect(summary(await run(withMap('old map')))).toEqual(none)
    expect(everything()).toEqual(before)

    store.move('Campaign/Campaign', 'Campaign/Places')
    const moved = notes()
    expect(summary(await run(withMap('old map', `New words. ${PICTURE}`)))).toEqual({ ...none, updated: 1 })
    expect(notes()).toEqual(moved)
    expect(text(TOP_NOTE)).toContain('New words. ![[map.png]]')
  })

  it('leaves an image the DM replaced, also when the page’s text changed in Notion', async () => {
    await run(withMap('old map'))
    writeFileSync(at(MAP), 'the DM’s map')

    expect(summary(await run(withMap('old map')))).toEqual(none)
    expect(summary(await run(withMap('old map', `New words. ${PICTURE}`)))).toEqual({ ...none, updated: 1 })

    expect(text(MAP)).toBe('the DM’s map')
    expect(text(TOP_NOTE)).toContain('New words. ![[map.png]]')
    expect(notes()).toEqual([TOP_NOTE, NOTE, MAP].sort())
  })

  it('adds an image replaced in Notion beside the old one, and shows it', async () => {
    await run(withMap('old map'))

    expect(summary(await run(withMap('new map')))).toEqual({ ...none, updated: 1 })

    expect(text(MAP)).toBe('old map')
    expect(text('Campaign/Campaign/map (2).png')).toBe('new map')
    expect(text(TOP_NOTE)).toContain('![[map (2).png]]')
    const before = everything()
    expect(summary(await run(withMap('new map')))).toEqual(none)
    expect(everything()).toEqual(before)

    // The DM replaces that one: their picture stays in the Note.
    writeFileSync(at('Campaign/Campaign/map (2).png'), 'the DM’s map')
    await run(withMap('new map', `New words. ${PICTURE}`))
    expect(text(TOP_NOTE)).toContain('New words. ![[map (2).png]]')
    expect(text('Campaign/Campaign/map (2).png')).toBe('the DM’s map')
  })

  it('asks when Notion’s image changed under a Note the DM edited, and Keep mine brings no image in', async () => {
    await run(withMap('old map'))
    edit(TOP_NOTE, '![[', 'My words. ![[')

    await asked(await run(withMap('new map'))).resolve({ [TOP]: 'mine' })

    expect(text(TOP_NOTE)).toContain('My words. ![[map.png]]')
    expect(notes()).toEqual([TOP_NOTE, NOTE, MAP].sort())
    expect(summary(await run(withMap('new map')))).toEqual(none)
  })

  it('does not bring back an image the DM deleted while nothing changed in Notion', async () => {
    await run(withMap('old map'))
    rmSync(at(MAP))

    expect(summary(await run(withMap('old map')))).toEqual(none)
    expect(existsSync(at(MAP))).toBe(false)
  })

  it('takes a new image away again when the import fails', async () => {
    await run(withMap('old map'))
    const before = everything()
    store.write = () => {
      throw new Error('The disk is full')
    }

    await expect(run(withMap('new map'))).rejects.toThrow('The disk is full')

    expect(everything()).toEqual(before)
  })
})

describe('a new page with the title of an older one', () => {
  const INN = `Campaign ${TOP}/Inn ${ORC}`
  const BARD = 'Campaign/Campaign/Inn/Bard.md'
  /** A page in the Inn that links the Goblin outside it, and what a new Goblin in the Inn would take that link from. */
  const pages = (more: Record<string, string> = {}) => campaign('Rude.', { [`${INN}.md`]: 'Beer.', [`${INN}/Bard ${BOB}.md`]: `Café. See [Goblin](x%20${GOBLIN}.md).`, ...more })
  const twin = { [`${INN}/Goblin ${id('e')}.md`]: 'Another.' }
  /** The Note each link of `path` opens in the app. */
  const opens = (path: string) => parseLinks(text(path)).map((l) => resolveLink(l, path, notes()))

  it('leaves the links of an older Note on the Note they opened, without asking about it later', async () => {
    await run(pages())
    expect(text(BARD)).toContain('See [[Goblin]].')

    expect(summary(await run(pages(twin)))).toEqual({ ...none, added: 1 })

    expect(text(BARD)).toContain('Café. See [[Campaign/Goblin]].')
    expect(opens(BARD)).toEqual([NOTE])
    const before = everything()
    expect(summary(await run(pages(twin)))).toEqual(none)
    expect(everything()).toEqual(before)
    expect(summary(await run(pages({ ...twin, [`${INN}/Bard ${BOB}.md`]: 'Gone home.' })))).toEqual({ ...none, updated: 1 })
  })

  it('changes nothing but that link in a Note the DM edited, byte for byte, which still counts as edited', async () => {
    await run(pages())
    // Windows line endings, a letter that is not UTF-8, and links of the DM's own.
    const own = Buffer.from('\r\nCaf\xe9 [[Goblin#Loot|him]] ![[Goblin]] [[Nobody]] [[Bard]] [x](../Goblin.md)', 'latin1')
    const bytes = Buffer.concat([Buffer.from(text(BARD).replace('[[Goblin]]', '[[goblin]]').replaceAll('\n', '\r\n')), own])
    writeFileSync(at(BARD), bytes)

    expect(summary(await run(pages(twin)))).toEqual({ ...none, added: 1 })

    const expected = bytes.toString('latin1').replace('[[goblin]]', '[[Campaign/Goblin]]').replace('[[Goblin#', '[[Campaign/Goblin#').replace('![[Goblin]]', '![[Campaign/Goblin]]')
    expect(readFileSync(at(BARD), 'latin1')).toBe(expected)
    expect(opens(BARD)).toEqual([NOTE, NOTE, NOTE, null, BARD, NOTE])
    expect(asked(await run(pages({ ...twin, [`${INN}/Bard ${BOB}.md`]: 'Gone home.' }))).conflicts).toHaveLength(1)
  })

  it('does the same in a Note the DM keeps, and in one whose page is gone', async () => {
    const other = 'Campaign/Campaign/Inn/Cook.md'
    await run(pages({ [`${INN}/Cook ${id('f')}.md`]: `Ask [Goblin](x%20${GOBLIN}.md).` }))
    edit(BARD, 'See', 'Now see')

    const step = asked(await run(pages({ ...twin, [`${INN}/Bard ${BOB}.md`]: 'Gone home.' })))
    await step.resolve({ [BOB]: 'mine' })

    expect(text(BARD)).toContain('Now see [[Campaign/Goblin]].')
    expect(text(other)).toContain('Ask [[Campaign/Goblin]].')
    expect(summary(await run(pages({ ...twin, [`${INN}/Bard ${BOB}.md`]: 'Gone home.' })))).toEqual({ ...none, gone: [other] })
  })

  it('puts such a link back when the import fails', async () => {
    await run(pages())
    const before = everything()
    const write = store.write.bind(store)
    store.write = (path, body) => {
      write(path, body)
      throw new Error('The disk is full')
    }

    await expect(run(pages(twin))).rejects.toThrow('The disk is full')

    expect(everything()).toEqual(before)
  })
})

describe('a Note changed on both sides', () => {
  beforeEach(async () => {
    await run(campaign('Rude.', { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Big.' }))
    edit(NOTE, 'Rude.', 'Rude, says the DM.')
  })
  const again = (goblin = 'Polite, says Notion.') => run(campaign(goblin, { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Huge.' }))

  it('is asked about before anything is written, so Cancel loses nothing', async () => {
    const before = everything()

    expect(asked(await again()).conflicts).toEqual([{ id: GOBLIN, path: NOTE, editedSince: false }])

    expect(everything()).toEqual(before)
  })

  it.each<[NotionChoice, string, string[]]>([
    ['mine', 'Rude, says the DM.', []],
    ['notion', 'Polite, says Notion.', []],
    ['both', 'Rude, says the DM.', ['Campaign/Campaign/Goblin (Notion).md']],
  ])('is settled by “%s”, and the same export does not ask again', async (choice, kept, extra) => {
    const step = await asked(await again()).resolve({ [GOBLIN]: choice })

    expect(summary(step)).toEqual({ ...none, updated: 1, conflicts: 1 })
    expect(text(NOTE)).toContain(kept)
    expect(text('Campaign/Campaign/Orc.md')).toContain('Huge.')
    expect(notes()).toEqual(['Campaign/Campaign.md', NOTE, 'Campaign/Campaign/Orc.md', ...extra].sort())
    // Notion's version beside it is a Note of the DM's own from now on.
    for (const path of extra) expect(text(path)).toBe('Polite, says Notion.')
    const settled = everything()
    expect(summary(await again())).toEqual(none)
    expect(everything()).toEqual(settled)
    // A later change in Notion is a new question, unless the DM took Notion's.
    expect('conflicts' in (await again('Dead, says Notion.'))).toBe(choice !== 'notion')
  })

  it('keeps every other byte of the DM’s Note with Keep mine: line endings, and letters that are not UTF-8', async () => {
    const mine = Buffer.from(text(NOTE).replaceAll('\n', '\r\n') + '\r\nCaf\xe9', 'latin1')
    writeFileSync(at(NOTE), mine)

    await asked(await again()).resolve({ [GOBLIN]: 'mine' })

    const withoutHash = (bytes: Buffer) => bytes.toString('latin1').replace(/notion-(hash|source): [\w-]+/g, '')
    expect(withoutHash(readFileSync(at(NOTE)))).toBe(withoutHash(mine))
    expect(summary(await again())).toEqual(none)
  })

  it('still settles when the DM deleted the hashes from the front matter', async () => {
    writeFileSync(at(NOTE), text(NOTE).replace(/notion-(hash|source):.*\n/g, ''))

    await asked(await again()).resolve({ [GOBLIN]: 'mine' })

    expect(text(NOTE)).toContain('says the DM.')
    expect(summary(await again())).toEqual(none)
  })

  it('numbers Keep both’s Note when that name is taken', async () => {
    writeFileSync(at('Campaign/Campaign/Goblin (Notion).md'), 'mine too')

    await asked(await again()).resolve({ [GOBLIN]: 'both' })

    expect(text('Campaign/Campaign/Goblin (Notion).md')).toBe('mine too')
    expect(text('Campaign/Campaign/Goblin (Notion) (2).md')).toContain('says Notion.')
  })

  it('asks again, writing nothing, about a Note edited while the list was open', async () => {
    const step = asked(await again())
    edit(NOTE, 'says the DM.', 'says the DM, twice.')
    edit('Campaign/Campaign/Orc.md', 'Big.', 'Big and new.')
    const before = everything()

    const second = asked(await step.resolve({ [GOBLIN]: 'notion' }))

    expect(second.conflicts).toEqual([
      { id: GOBLIN, path: NOTE, editedSince: true },
      { id: ORC, path: 'Campaign/Campaign/Orc.md', editedSince: true },
    ])
    expect(everything()).toEqual(before)
    expect(summary(await second.resolve({ [GOBLIN]: 'mine', [ORC]: 'mine' }))).toEqual({ ...none, conflicts: 2 })
    expect(text(NOTE)).toContain('says the DM, twice.')
    expect(text('Campaign/Campaign/Orc.md')).toContain('Big and new.')
  })

  it('comes back with the whole list, so the DM can keep or change the other choices', async () => {
    edit('Campaign/Campaign/Orc.md', 'Big.', 'Big, says the DM.')
    const step = asked(await again())
    edit(NOTE, 'says the DM.', 'says the DM, twice.')

    const second = asked(await step.resolve({ [GOBLIN]: 'notion', [ORC]: 'notion' }))

    expect(second.conflicts.map((c) => [c.id, c.editedSince])).toEqual([[GOBLIN, true], [ORC, false]])
  })

  it('asks again about a Note without an answer', async () => {
    const step = asked(await again())

    expect(asked(await step.resolve({})).conflicts).toHaveLength(1)
    expect(text(NOTE)).toContain('says the DM.')
  })

  it('puts every Note back as it was when one cannot be written', async () => {
    const step = asked(await run(campaign('Polite.', { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Huge.', [`Campaign ${TOP}/New ${BOB}/Deep ${id('e')}.md`]: 'x' })))
    const before = everything()
    const write = store.write.bind(store)
    store.write = (path, body) => {
      if (path.includes('Orc')) throw new Error('The disk is full')
      write(path, body)
    }

    await expect(step.resolve({ [GOBLIN]: 'notion' })).rejects.toThrow('The disk is full')

    expect(everything()).toEqual(before)
    expect(existsSync(at('Campaign/Campaign/New'))).toBe(false)
  })

  it.each([
    ['a Note was updated', 'write'],
    ['a Note was added', 'createNote'],
    ['a file is half copied', 'createCopy'],
  ] as const)('puts everything back when the import is stopped, as on quitting, right after %s', async (_what, call) => {
    const stop = new AbortController()
    const page = `Polite. ![x](Goblin%20${GOBLIN}/map.png)`
    const step = asked(await run(campaign(page, { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Huge.', [`Campaign ${TOP}/New ${BOB}.md`]: 'x', [`Campaign ${TOP}/Goblin ${GOBLIN}/map.png`]: 'map'.repeat(100_000) })))
    const before = everything()
    const original = store[call].bind(store) as (...args: unknown[]) => unknown
    Object.assign(store, {
      [call]: (...args: unknown[]) => {
        const done = original(...args)
        stop.abort(new Error('The app was closed'))
        return done
      },
    })

    await expect(step.resolve({ [GOBLIN]: 'notion' }, stop.signal)).rejects.toThrow('The app was closed; nothing was imported.')

    expect(everything()).toEqual(before)
    expect(readdirSync(at('Campaign/Campaign')).sort()).toEqual(['Goblin.md', 'Orc.md'])
    expect(existsSync(join(around, 'work'))).toBe(false)
  })

  it('stops while it still reads the export, or compares it with the Notes', async () => {
    const before = everything()

    await expect(run(campaign('Polite.'), AbortSignal.abort(new Error('The app was closed')))).rejects.toThrow('The app was closed')

    expect(everything()).toEqual(before)
    expect(existsSync(join(around, 'work'))).toBe(false)
  })

  it('leaves what the DM saves during the import, and still puts the rest back', async () => {
    const step = asked(await again())
    const write = store.write.bind(store)
    store.write = (path, body) => {
      write(path, body)
      if (path === NOTE) edit('Campaign/Campaign/Orc.md', 'Big.', 'Big, saved just now.')
    }

    await expect(step.resolve({ [GOBLIN]: 'notion' })).rejects.toThrow(/Orc.*changed/)

    expect(text(NOTE)).toContain('says the DM.')
    expect(text('Campaign/Campaign/Orc.md')).toContain('Big, saved just now.')
  })

  it('keeps the export’s files until the DM has answered, and removes them after, or on Cancel', async () => {
    const pages = (goblin: string) => campaign(`${goblin} ![x](Goblin%20${GOBLIN}/map.png)`, { [`Campaign ${TOP}/Goblin ${GOBLIN}/map.png`]: 'map' })
    const work = join(around, 'work')

    const cancelled = asked(await run(pages('Polite.')))
    expect(existsSync(work)).toBe(true)
    await cancelled.cancel()
    expect(existsSync(work)).toBe(false)

    const step = asked(await run(pages('Polite.')))
    const second = asked(await step.resolve({}))
    expect(existsSync(work)).toBe(true)
    await second.resolve({ [GOBLIN]: 'notion' })
    expect(text('Campaign/Campaign/Goblin/map.png')).toBe('map')
    expect(existsSync(work)).toBe(false)

    edit(NOTE, 'Polite.', 'Mine.')
    const failing = asked(await run(pages('Kind.')))
    store.write = () => {
      throw new Error('The disk is full')
    }
    await expect(failing.resolve({ [GOBLIN]: 'notion' })).rejects.toThrow()
    expect(existsSync(work)).toBe(false)
  })

  it('keeps the DM’s text in a folder it names when a Note cannot be put back', async () => {
    const step = asked(await again())
    const write = store.write.bind(store)
    store.write = (path, body) => {
      if (path.includes('Orc')) {
        // Nothing can be renamed over a folder.
        renameSync(at(NOTE), at('elsewhere'))
        mkdirSync(at(NOTE))
        throw new Error('The disk is full')
      }
      write(path, body)
    }

    const error = (await step.resolve({ [GOBLIN]: 'notion' }).then(() => null, (e: Error) => e))!

    const kept = readdirSync(folder).find((name) => name.startsWith('.notion-import-'))!
    expect(error.message).toContain(kept)
    expect(Object.values(everything()).some((t) => t.includes('says the DM.'))).toBe(true)
    expect(dirname(at(kept))).toBe(folder)
  })
})

describe('importing a database again (#370)', () => {
  const LOOT = `Campaign ${TOP}/Loot ${GOBLIN}`
  const TABLE = 'Campaign/Campaign/Loot.md'
  const ROPE = 'Campaign/Campaign/Loot/Rope.md'
  const owner = `Bob (https://www.notion.so/Bob-${BOB}?pvs=21)`
  /** An export with a database without a page of its own, whose one row has this price. */
  const loot = (price: string, more: Record<string, string> = {}) => ({
    [`Campaign ${TOP}.md`]: '# Campaign',
    [`Campaign ${TOP}/Bob ${BOB}.md`]: '# Bob',
    [`${LOOT}.csv`]: 'Name\nRope',
    [`${LOOT}_all.csv`]: `Name,Price,notion-id,Owner\nRope,${price},mine,${owner}`,
    [`${LOOT}/Rope ${ORC}.md`]: `# Rope\n\nPrice: ${price}\nnotion-id: mine\nOwner: ${owner}\n\nLong.`,
    ...more,
  })

  it('writes nothing when the table and its rows are the same', async () => {
    await run(loot('1 gp'))
    expect(text(TABLE)).toContain('| [[Rope]] | 1 gp | mine | [[Bob]] |')
    const before = everything()

    expect(summary(await run(loot('1 gp')))).toEqual(none)

    expect(everything()).toEqual(before)
  })

  it('updates the table and the row quietly when a cell changed in Notion', async () => {
    await run(loot('1 gp'))

    expect(summary(await run(loot('2 gp')))).toEqual({ ...none, updated: 2 })

    expect(text(TABLE)).toContain('| [[Rope]] | 2 gp | mine | [[Bob]] |')
    expect(text(ROPE)).toContain('\nPrice: 2 gp\n')
    expect(summary(await run(loot('2 gp')))).toEqual(none)
  })

  it('asks about a table the DM edited too, and keeps their cells until they choose', async () => {
    await run(loot('1 gp'))
    edit(TABLE, '| 1 gp |', '| 1 gp, stolen |')
    const before = everything()
    // Only the DM's change: nothing to ask.
    expect(summary(await run(loot('1 gp')))).toEqual(none)

    const step = asked(await run(loot('2 gp')))

    expect(step.conflicts).toEqual([{ id: GOBLIN, path: TABLE, editedSince: false }])
    expect(everything()).toEqual(before)
    expect(summary(await step.resolve({ [GOBLIN]: 'mine' }))).toEqual({ ...none, updated: 1, conflicts: 1 })
    expect(text(TABLE)).toContain('| 1 gp, stolen |')
    expect(text(ROPE)).toContain('\nPrice: 2 gp\n')
    expect(summary(await run(loot('2 gp')))).toEqual(none)
  })

  it('sees no change when only the form of the links changed, as after the DM moves or adds a Note of that name', async () => {
    await run(loot('1 gp'))
    store.move(ROPE, 'Campaign/Gear/Hemp.md')
    expect(text(TABLE)).toContain('| [[Hemp]] | 1 gp |')
    store.createNote('Elsewhere/Bob.md', 'Mine.')
    const before = everything()

    expect(summary(await run(loot('1 gp')))).toEqual(none)
    expect(everything()).toEqual(before)

    // Nor is a link the app rewrote the DM's own change.
    expect(summary(await run(loot('2 gp')))).toEqual({ ...none, updated: 2 })
    expect(text(TABLE)).toContain('| [[Hemp\\|Rope]] | 2 gp | mine | [[Campaign/Bob]] |')
  })

  it('updates a table whose links have their own text after the DM renamed a row’s Note', async () => {
    const twins = (price: string) =>
      loot('1 gp', {
        [`${LOOT}_all.csv`]: `Name,Price\nRope,1 gp\nRope,${price}`,
        [`${LOOT}/Rope ${id('e')}.md`]: `# Rope\n\nPrice: ${price}`,
      })
    await run(twins('5 gp'))
    expect(text(TABLE)).toContain('| [[Rope (2)\\|Rope]] | 5 gp |')
    store.move('Campaign/Campaign/Loot/Rope (2).md', 'Campaign/Campaign/Loot/Silk.md')
    expect(text(TABLE)).toContain('| [[Silk\\|Rope]] | 5 gp |')

    expect(summary(await run(twins('6 gp')))).toEqual({ ...none, updated: 2 })
    expect(text(TABLE)).toContain('| [[Silk\\|Rope]] | 6 gp |')
  })

  it('keeps the Notes of a database that is gone from the export, and lists them', async () => {
    await run(loot('1 gp'))

    expect(summary(await run({ [`Campaign ${TOP}.md`]: '# Campaign', [`Campaign ${TOP}/Bob ${BOB}.md`]: '# Bob' })).gone.sort()).toEqual([TABLE, ROPE])
  })
})
