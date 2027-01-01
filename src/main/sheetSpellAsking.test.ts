// What main asks the DM after each import of a Character Sheet, one import at a time (#488). All spells are invented.
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { KnownSheetSpell } from '../core/characterSheet'
import { Session } from '../core/session'
import type { SpellChoice } from '../core/spellAnswers'
import { sheetSpell, sheetWithSpells } from '../core/testing'
import type { SheetSpellAsk } from '../shared/api'
import { LibraryStore } from './libraryStore'
import { SheetSpellAsking } from './sheetSpellAsking'

const ashfall = (says: Partial<KnownSheetSpell> = {}) => sheetSpell('Ashfall', { level: 3, time: '1 a', range: '150 ft', ...says })
const bell = sheetSpell('Hollow Bell', { level: 1, time: '1 bns', range: '60 ft' })
const ashfallInLibrary = { id: 'ashfall', name: 'Ashfall', level: 3, castingTime: '1 action', range: '30 ft', text: 'Ash rains down.' }

describe('asking about the spells of a sheet just imported (#488)', () => {
  let folder: string
  let session: Session
  let asking: SheetSpellAsking
  /** What the DM View was told, the last one last; null closes it. */
  let shown: (SheetSpellAsk | null)[]
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-asking-'))
    library([])
    session = new Session()
    shown = []
    asking = new SheetSpellAsking({ session: () => session, library: () => new LibraryStore(folder), show: (ask) => shown.push(ask) })
  })
  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  const file = () => join(folder, 'library.json')
  const library = (spells: object[]) => writeFileSync(file(), JSON.stringify({ schemaVersion: 1, statBlocks: [], spells }))
  const inLibrary = () => new LibraryStore(folder).load().spells.map(({ name, range }) => `${name} ${range}`)
  /** As main does: the sheet goes to the PC, then its spells are asked about. */
  const imported = (spells: KnownSheetSpell[], { pcId = null, name = 'Maelis Crane', texts = {} }: { pcId?: string | null; name?: string; texts?: Record<string, string> } = {}) => {
    const sheet = sheetWithSpells(spells)
    sheet.data.header.name = name
    const { createdId } = session.dispatch({ type: 'importCharacterSheet', pcId, sheet })
    asking.imported(createdId ?? pcId!, new Map(Object.entries(texts)))
    return createdId ?? pcId!
  }
  const now = () => shown.at(-1) ?? null
  const names = () => now() && [now()!.pcName, ...now()!.offers.map(({ spell }) => spell.name), ...now()!.clashes.map((c) => `${c.library.name} differs`)]
  /** Answers all there is to ask now with the one choice. */
  const all = (ask: SheetSpellAsk | null, choice: SpellChoice) => Object.fromEntries([...ask!.offers, ...ask!.clashes].map(({ id }) => [id, choice]))
  const answer = (choice: SpellChoice) => asking.answer(now()!.id, all(now(), choice))
  const answersOf = (pcId: string) => session.dmModel().pcs.find((pc) => pc.id === pcId)?.tracking?.spellAnswers?.map(({ key, answer }) => `${key}: ${answer}`)

  it('asks about the new ones and those that differ, writes what the DM chose at once and remembers it with the PC', () => {
    library([ashfallInLibrary])
    const pcId = imported([ashfall(), bell], { texts: { 'hollow bell': 'A bell tolls.' } })
    expect(names()).toEqual(['Maelis Crane', 'Hollow Bell', 'Ashfall differs'])
    expect(now()!.again).toBe(false)
    const [offer, clash] = [now()!.offers[0], now()!.clashes[0]]
    asking.answer(now()!.id, { [offer.id]: 'yes', [clash.id]: 'replace' })
    expect(inLibrary()).toEqual(['Ashfall 150 ft', 'Hollow Bell 60 ft'])
    expect(new LibraryStore(folder).load().spells[1].text).toBe('A bell tolls.')
    expect(answersOf(pcId)).toEqual(['hollow bell: yes', 'ashfall: replace'])
    expect(now()).toBeNull()

    shown = []
    imported([ashfall(), bell], { pcId })
    expect(shown).toEqual([])
  })

  it('shows nothing when there is nothing to ask, and for a Library that can not be read', () => {
    library([{ ...ashfallInLibrary, range: '150 ft' }])
    imported([ashfall()])
    writeFileSync(file(), '{')
    imported([bell])
    expect(shown).toEqual([])
  })

  it('does not open for spells of which the sheet has only the name, but says which when it opens for others', () => {
    const [ember, verse] = [sheetSpell('Far Ember', { level: 1 }), sheetSpell('Old Verse')]
    const pcId = imported([ember, verse])
    expect(shown).toEqual([])
    imported([ember, bell, verse], { pcId })
    expect(now()).toMatchObject({ offers: [{ spell: { name: 'Hollow Bell' } }], nameOnly: ['Far Ember', 'Old Verse'] })
    answer('yes')
    expect(now()).toBeNull()
  })

  it('does not touch the Library file for a no, and closing without an answer decides nothing', () => {
    utimesSync(file(), 1000, 1000)
    const pcId = imported([bell])
    asking.answer(now()!.id, {})
    expect([now(), answersOf(pcId)]).toEqual([null, undefined])
    imported([bell], { pcId })
    expect(names()).toEqual(['Maelis Crane', 'Hollow Bell'])
    answer('no')
    expect(answersOf(pcId)).toEqual(['hollow bell: no'])
    expect(statSync(file()).mtimeMs).toBe(1_000_000)
  })

  it('closes without an answer also while the Library can not be read', () => {
    const pcId = imported([bell])
    writeFileSync(file(), '{')
    asking.answer(now()!.id, {})
    expect([now(), answersOf(pcId)]).toEqual([null, undefined])
  })

  it('asks about one import after the other, each beside the Library as it is by then', () => {
    imported([bell])
    const second = imported([bell, ashfall()], { name: 'Orrin Tallow' })
    expect(names()).toEqual(['Maelis Crane', 'Hollow Bell'])
    expect(shown).toHaveLength(1)
    answer('yes')
    // The first import added the Hollow Bell, so the second asks only about the other.
    expect(names()).toEqual(['Orrin Tallow', 'Ashfall'])
    answer('yes')
    expect(now()).toBeNull()
    expect(inLibrary()).toEqual(['Hollow Bell 60 ft', 'Ashfall 150 ft'])
    expect(answersOf(second)).toEqual(['ashfall: yes'])
  })

  it('asks about the newest sheet of a PC when it is imported again before the DM answered', () => {
    const pcId = imported([bell])
    const first = now()!
    imported([ashfall()], { pcId })
    expect(names()).toEqual(['Maelis Crane', 'Ashfall'])
    expect(() => asking.answer(first.id, all(first, 'yes'))).toThrow('no longer open')
    expect(inLibrary()).toEqual([])
  })

  it.each([
    ['the PC is deleted', (pcId: string) => void session.dispatch({ type: 'removePc', pcId })],
    ['the import is undone', () => void session.dispatch({ type: 'undo' })],
    ['another Project is opened', () => void (session = Session.load(session.save()))],
  ])('closes the question when %s, writing nothing, and goes on with the next', (_, happens) => {
    const waits = (session.dispatch({ type: 'addPc', name: 'Bran' }), session.dmModel().pcs[0].id)
    const pcId = imported([bell])
    const open = now()!
    happens(pcId)
    expect(() => asking.answer(open.id, all(open, 'yes'))).toThrow()
    asking.follow()
    expect(now()).toBeNull()
    expect(inLibrary()).toEqual([])
    imported([ashfall()], { pcId: waits })
    expect(names()).toEqual(['Bran', 'Ashfall'])
  })

  it('leaves the question open while the DM does other things', () => {
    const pcId = imported([bell])
    session.dispatch({ type: 'renamePc', pcId, name: 'Mae' })
    session.dispatch({ type: 'addPc', name: 'Bran' })
    asking.follow()
    expect(shown).toHaveLength(1)
    answer('yes')
    expect(answersOf(pcId)).toEqual(['hollow bell: yes'])
  })

  it('asks again about what changed in the Library meanwhile, and leaves that as it is', () => {
    const pcId = imported([bell, ashfall()])
    library([ashfallInLibrary])
    answer('yes')
    expect(inLibrary()).toEqual(['Ashfall 30 ft', 'Hollow Bell 60 ft'])
    expect(names()).toEqual(['Maelis Crane', 'Ashfall differs'])
    expect(now()!.again).toBe(true)
    answer('skip')
    expect(answersOf(pcId)).toEqual(['hollow bell: yes', 'ashfall: skip'])
    expect(now()).toBeNull()
  })

  it('keeps the question open when the Library can not be written, so that the DM can answer again', () => {
    const pcId = imported([bell])
    const sound = readFileSync(file())
    writeFileSync(file(), '{')
    expect(() => answer('yes')).toThrow('not valid JSON')
    expect(answersOf(pcId)).toBeUndefined()
    writeFileSync(file(), sound)
    answer('yes')
    expect(inLibrary()).toEqual(['Hollow Bell 60 ft'])
  })

  it('tells a DM View that starts again what is open', () => {
    imported([bell])
    shown = []
    asking.tell()
    expect(names()).toEqual(['Maelis Crane', 'Hollow Bell'])
  })
})
