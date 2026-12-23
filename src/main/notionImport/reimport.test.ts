import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { NotionChoice } from '../../shared/api'
import { NotesStore } from '../notesStore'
import { importNotionExport, type NotionImportStep } from './index'

const UUID = '0b8f1c2e-1111-4222-8333-444455556666'
const id = (digit: string) => digit.repeat(32)
const [TOP, GOBLIN, ORC, BOB] = ['a', 'b', 'c', 'd'].map(id)

let around: string
let folder: string
let store: NotesStore

/** Imports an export with these pages: Notion's path without the root folder, to its text. */
function run(pages: Record<string, string>): Promise<NotionImportStep> {
  const zip = zipSync(Object.fromEntries(Object.entries(pages).map(([path, text]) => [`Export-${UUID}/${path}`, strToU8(text)])))
  writeFileSync(join(around, 'export.zip'), zip)
  return importNotionExport(store, join(around, 'export.zip'))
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

  it('keeps and lists the Notes whose page is gone from Notion', async () => {
    await run(campaign('Rude.', { [`Campaign ${TOP}/Orc ${ORC}.md`]: 'Big.' }))
    writeFileSync(at('Campaign/Mine.md'), 'never from Notion')
    const before = everything()

    expect(summary(await run({ [`Campaign ${TOP}.md`]: '# Campaign' }))).toEqual({ ...none, gone: [NOTE, 'Campaign/Campaign/Orc.md'] })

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

    const withoutHash = (bytes: Buffer) => bytes.toString('latin1').replace(/notion-hash: \w+/, '')
    expect(withoutHash(readFileSync(at(NOTE)))).toBe(withoutHash(mine))
    expect(summary(await again())).toEqual(none)
  })

  it('still settles when the DM deleted the hash from the front matter', async () => {
    writeFileSync(at(NOTE), text(NOTE).replace(/notion-hash:.*\n/, ''))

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
