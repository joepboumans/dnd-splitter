import { describe, expect, it } from 'vitest'
import { fuzzyScore, headingsOf, searchNotes } from './noteSearch'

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
})
