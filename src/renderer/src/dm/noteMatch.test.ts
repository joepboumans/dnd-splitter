import { describe, expect, it } from 'vitest'
import type { LibraryEntry } from '../../../core/libraryRefs'
import { fuzzyScore, headingsOf, hitKind, searchNotes } from './noteMatch'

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

  it('lists every Note by name for an empty query', () => {
    expect(searchNotes('', notes)).toEqual([{ path: 'Session 1.md' }, { path: 'NPCs/Bob the Barkeep.md' }])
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
  const fireball: LibraryEntry = { kind: 'Condition', id: 'x', name: 'Fireball' }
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

  it('lists every Note, then every Library item, for an empty query', () => {
    expect(searchNotes('', notes, false, library)).toEqual([{ path: 'Goblin camp.md' }, { entry: fireball }, { entry: goblin }])
  })

  it('labels each hit with its kind', () => {
    expect(searchNotes('', notes, false, library).map(hitKind)).toEqual(['Note', 'Condition', 'Stat Block'])
  })
})
