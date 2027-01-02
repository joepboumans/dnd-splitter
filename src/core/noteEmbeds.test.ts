import { describe, expect, it } from 'vitest'
import { embedStatus, noteFrom, noteSection, parseFrontMatter } from './noteEmbeds'

describe('an Embed of one heading: the section', () => {
  const note = '# Items\nIntro\n## Flame Tongue\nA sword.\n### Lore\nOld.\n## Frost Brand\nCold.\n# Other\nX'

  it('runs from the heading to the next heading of the same or higher level, sub-headings included', () => {
    expect(noteSection(note, 'Flame Tongue')).toBe('## Flame Tongue\nA sword.\n### Lore\nOld.')
  })

  it('ends at a higher-level heading too, and runs to the end of the Note when none follows', () => {
    expect(noteSection(note, 'Frost Brand')).toBe('## Frost Brand\nCold.')
    expect(noteSection(note, 'other')).toBe('# Other\nX')
  })

  it('is null for a heading the Note does not have', () => {
    expect(noteSection(note, 'Vorpal')).toBeNull()
  })
})

describe("a Story Board's card of one heading (#524)", () => {
  it('runs from the heading to the end of the Note, and is null for a heading the Note does not have', () => {
    const note = '# Items\r\nIntro\r\n## Flame Tongue\r\nA sword.\r\n# Other\r\nX\r\n'
    expect(noteFrom(note, ' flame tongue')).toBe('## Flame Tongue\nA sword.\n# Other\nX\n')
    expect(noteFrom(note, 'Vorpal')).toBeNull()
  })
})

describe('Embeds inside Embeds: loops and depth', () => {
  it('shows an Embed whose Note is not already shown above it', () => {
    expect(embedStatus('Items/Flame Tongue.md', ['Session.md'])).toBe('show')
    expect(embedStatus('Session.md#Loot', ['Session.md'])).toBe('show')
  })

  it('does not show a Note, or a section, again inside itself', () => {
    expect(embedStatus('Session.md', ['Session.md'])).toBe('loop')
    expect(embedStatus('B.md#Loot', ['Session.md', 'B.md#Loot', 'C.md'])).toBe('loop')
  })

  it('goes at most 3 levels deep', () => {
    expect(embedStatus('D.md', ['A.md', 'B.md', 'C.md'])).toBe('show')
    expect(embedStatus('E.md', ['A.md', 'B.md', 'C.md', 'D.md'])).toBe('too deep')
  })
})

describe('front matter properties (the YAML the Notion import writes)', () => {
  it('reads plain, quoted and list values, and where the body starts', () => {
    const note = '---\nRarity: Rare\nCost: "500 gp"\nNote: \'It\'\'s hot\'\nTags:\n  - weapon\n  - fire\nSlots: [hand, belt]\nEmpty:\n---\nA sword.'
    const fm = parseFrontMatter(note)!
    expect(fm.properties).toEqual([
      { key: 'Rarity', value: 'Rare' },
      { key: 'Cost', value: '500 gp' },
      { key: 'Note', value: "It's hot" },
      { key: 'Tags', value: ['weapon', 'fire'] },
      { key: 'Slots', value: ['hand', 'belt'] },
      { key: 'Empty', value: '' },
    ])
    expect(note.slice(fm.bodyStart)).toBe('A sword.')
    expect(note.slice(0, fm.end)).toBe(note.slice(0, note.lastIndexOf('---') + 3))
  })

  it('takes CRLF line endings, and ignores comments', () => {
    const fm = parseFrontMatter('---\r\n# from Notion\r\nType: "Weapon \\"long\\""\r\n---\r\nBody')!
    expect(fm.properties).toEqual([{ key: 'Type', value: 'Weapon "long"' }])
  })

  it('reads a quoted key, as one with a colon needs (#370)', () => {
    expect(parseFrontMatter('---\n"Damage: \\"fire\\"": 2d6\n\'It\'\'s: old\': "yes: very"\n---\n')!.properties).toEqual([
      { key: 'Damage: "fire"', value: '2d6' },
      { key: "It's: old", value: 'yes: very' },
    ])
  })

  it('is null without front matter at the very top, or when it never closes', () => {
    expect(parseFrontMatter('Text\n---\nA: b\n---')).toBeNull()
    expect(parseFrontMatter('---\nA: b\nno end')).toBeNull()
  })
})
