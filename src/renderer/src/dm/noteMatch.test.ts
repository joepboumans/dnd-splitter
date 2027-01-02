import { describe, expect, it } from 'vitest'
import type { LibraryEntry } from '../../../core/libraryRefs'
import { firstHits, fuzzyScore, headingsOf, hitKind, placeableOf, searchNotes } from './noteMatch'

describe('fuzzyScore', () => {
  it('matches the query letters in order, ignoring case, and rejects the rest', () => {
    expect(fuzzyScore('bbk', 'Bob the Barkeep')).not.toBeNull()
    expect(fuzzyScore('kbb', 'Bob the Barkeep')).toBeNull()
    expect(fuzzyScore('xyz', 'Bob the Barkeep')).toBeNull()
  })

  it('ranks letters in a row and at word starts above scattered ones', () => {
    expect(fuzzyScore('bar', 'Barkeep')!).toBeGreaterThan(fuzzyScore('bar', 'bandit lair')!)
    expect(fuzzyScore('tb', 'The Barkeep')!).toBeGreaterThan(fuzzyScore('tb', 'outbreak')!)
  })

  it('ranks a name starting with the query above one holding it later (#332)', () => {
    expect(fuzzyScore('Fireball', 'Fireball')!).toBeGreaterThan(fuzzyScore('Fireball', 'Delayed Blast Fireball')!)
  })
})

describe('headingsOf', () => {
  it('lists the Markdown headings, without the hashes and outside code blocks', () => {
    expect(headingsOf('# Bob\n\nSells ale.\n## Secrets ##\n```\n# not a heading\n```\n#tag\n')).toEqual(['Bob', 'Secrets'])
  })
})

describe('searchNotes', () => {
  const notes = [
    { path: 'Session 1.md', headings: ['Session 1', 'The ambush'] },
    { path: 'NPCs/Bob the Barkeep.md', headings: ['Bob'] },
  ]

  it('finds Notes by name and by heading, best first', () => {
    expect(searchNotes('bob', notes)).toEqual([
      { path: 'NPCs/Bob the Barkeep.md' },
      { path: 'NPCs/Bob the Barkeep.md', heading: 'Bob' },
    ])
    expect(searchNotes('ambu', notes)).toEqual([{ path: 'Session 1.md', heading: 'The ambush' }])
  })

  it('finds nothing for an empty query (#332)', () => {
    expect(searchNotes('', notes)).toEqual([])
    expect(searchNotes('  ', notes, true)).toEqual([])
  })

  it('with text, finds lines inside Notes with their line numbers, after every name and heading hit', () => {
    const withText = [
      { path: 'Session 1.md', headings: ['Session 1'], text: '# Session 1\n\nThe goblins wait under the bridge.\nNothing here.\n' },
      { path: 'Goblin camp.md', headings: [], text: 'Tents.\n' },
    ]
    expect(searchNotes('goblin', withText, true)).toEqual([
      { path: 'Goblin camp.md' },
      { path: 'Session 1.md', line: 3, text: 'The goblins wait under the bridge.' },
    ])
    // Names only leaves the text alone.
    expect(searchNotes('goblin', withText)).toEqual([{ path: 'Goblin camp.md' }])
  })

  it('ranks a line holding the word above one with its letters scattered', () => {
    const scattered = [{ path: 'a.md', headings: [], text: 'a gnome bought a lion\nbring the goblin' }]
    expect(searchNotes('goblin', scattered, true).map((h) => h.line)).toEqual([2, 1])
  })
})

describe('searchNotes over Notes and the Library', () => {
  const notes = [{ path: 'Goblin camp.md', headings: ['Tents'], text: 'The goblin boss sleeps.\n' }]
  const fireball: LibraryEntry = { kind: 'Condition', id: 'x', name: 'Fireball', custom: false }
  const goblin = { kind: 'Stat Block', id: 'g', name: 'Goblin', statBlock: {} } as LibraryEntry
  const library = [fireball, goblin]

  it('ranks Library items by name among the Note names and headings (Notes first on a tie), text lines still last', () => {
    expect(searchNotes('goblin', notes, true, library)).toEqual([
      { path: 'Goblin camp.md' },
      { entry: goblin },
      { path: 'Goblin camp.md', line: 1, text: 'The goblin boss sleeps.' },
    ])
    expect(searchNotes('fire', notes, false, library)).toEqual([{ entry: fireball }])
  })

  it('finds every Library kind by name (#332)', () => {
    const every = [
      { kind: 'Spell', id: 'srd:fireball', name: 'Fireball', spell: {} },
      { kind: 'Lair Actions', id: 'l', name: 'Fire Lair', lairActions: {} },
      { kind: 'Condition', id: 'c', name: 'On Fire' },
      { kind: 'Stat Block', id: 's', name: 'Fire Giant', statBlock: {} },
    ] as LibraryEntry[]
    expect(searchNotes('fire', [], false, every).map(hitKind).sort()).toEqual(['Condition', 'Lair Actions', 'Spell', 'Stat Block'])
  })

  it('labels each hit with its kind, an image in the Notes folder as an Image (#332)', () => {
    const withImage = [...notes, { path: 'Maps/Goblin camp.jpg', headings: [] }]
    expect(searchNotes('goblin', withImage, false, library).map(hitKind)).toEqual(['Note', 'Image', 'Stat Block'])
  })

  it('finds a Story Board by its name without .canvas, and says what it is (#531)', () => {
    const withBoard = [...notes, { path: 'Story/Goblin camp.canvas', headings: [] }, { path: 'Goblins.pdf', headings: [] }]
    expect(searchNotes('goblin', withBoard, true, [])).toEqual([{ path: 'Goblin camp.md' }, { path: 'Story/Goblin camp.canvas' }, { path: 'Goblins.pdf' }, { path: 'Goblin camp.md', line: 1, text: 'The goblin boss sleeps.' }])
    expect(searchNotes('goblin', withBoard, false, []).map(hitKind)).toEqual(['Note', 'Story Board', 'File'])
    expect(searchNotes('canvas', withBoard, true, [])).toEqual([])
  })
})

describe('firstHits', () => {
  it('keeps the first 50 hits and counts the rest (#332)', () => {
    const hits = Array.from({ length: 53 }, (_, i) => ({ path: `${i}.md` }))
    expect(firstHits(hits)).toEqual({ shown: hits.slice(0, 50), more: 3 })
    expect(firstHits(hits.slice(0, 2))).toEqual({ shown: hits.slice(0, 2), more: 0 })
  })
})

describe('what Search all can place (#343)', () => {
  const spell = (changes: object): LibraryEntry => ({ kind: 'Spell', id: 'x', name: 'X', spell: { id: 'x', name: 'X', kind: 'library', ...changes } })

  it('is a Spell with an area, and not one without (#488)', () => {
    const withArea = spell({ shape: 'cone', size: 15 })
    expect(placeableOf({ entry: withArea })).toBe(withArea)
    expect(placeableOf({ entry: spell({ range: 'Touch' }) })).toBeNull()
  })

  it('is no Note and no Condition', () => {
    expect(placeableOf({ path: 'Inn.md' })).toBeNull()
    expect(placeableOf({ entry: { kind: 'Condition', id: 'prone', name: 'Prone', custom: false } })).toBeNull()
  })
})
