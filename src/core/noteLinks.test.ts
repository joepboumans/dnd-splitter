import { describe, expect, it } from 'vitest'
import { fileKind, isImagePath, isNoteOrImage, parseLinks, resolveLink, rewriteLinks, webAddress } from './noteLinks'

const vault = ['Goblin cave.md', 'NPCs/Bob.md', 'NPCs/Sildar Hallwinter.md', 'Towns/Phandalin/Bob.md', 'maps/cave.png', 'Session 1.md']

describe('reading links in a Note', () => {
  it('reads wikilinks with heading, alias and embed', () => {
    const links = parseLinks('See [[Goblin cave]], [[NPCs/Bob#Stats|the barman]] and ![[cave.png]].')

    expect(links).toEqual([
      { kind: 'wiki', embed: false, target: 'Goblin cave', text: '[[Goblin cave]]', start: 4 },
      { kind: 'wiki', embed: false, target: 'NPCs/Bob', heading: 'Stats', alias: 'the barman', text: '[[NPCs/Bob#Stats|the barman]]', start: 21 },
      { kind: 'wiki', embed: true, target: 'cave.png', text: '![[cave.png]]', start: 55 },
    ])
  })

  it('reads Markdown links to files in the folder, decoding spaces, and skips web links', () => {
    const links = parseLinks('[Sildar](NPCs/Sildar%20Hallwinter.md#Quest) ![map](maps/cave.png) [web](https://example.com/a.md)')

    expect(links).toEqual([
      { kind: 'markdown', embed: false, target: 'NPCs/Sildar Hallwinter.md', heading: 'Quest', alias: 'Sildar', text: '[Sildar](NPCs/Sildar%20Hallwinter.md#Quest)', start: 0 },
      { kind: 'markdown', embed: true, target: 'maps/cave.png', alias: 'map', text: '![map](maps/cave.png)', start: 44 },
    ])
  })
})

describe('reading links in a Note: names with [ ]', () => {
  it('reads a wikilink to a name that ends in ]', () => {
    expect(parseLinks('See [[Handout [1]]] and ![[Map [a] b.png|map]].')).toMatchObject([
      { kind: 'wiki', target: 'Handout [1]', text: '[[Handout [1]]]' },
      { kind: 'wiki', embed: true, target: 'Map [a] b.png', alias: 'map' },
    ])
  })
})

describe('resolving a link to a file in the Notes folder', () => {
  const wiki = (target: string) => ({ kind: 'wiki' as const, target })

  it('finds a Note by name in any folder', () => {
    expect(resolveLink(wiki('Sildar Hallwinter'), 'Session 1.md', vault)).toBe('NPCs/Sildar Hallwinter.md')
  })

  it('finds an image by its name with extension', () => {
    expect(resolveLink(wiki('cave.png'), 'Session 1.md', vault)).toBe('maps/cave.png')
  })

  it('ignores case, as Obsidian does', () => {
    expect(resolveLink(wiki('goblin CAVE'), 'Session 1.md', vault)).toBe('Goblin cave.md')
  })

  it('finds a Note by path from the folder root, or by the end of its path', () => {
    expect(resolveLink(wiki('Towns/Phandalin/Bob'), 'Session 1.md', vault)).toBe('Towns/Phandalin/Bob.md')
    expect(resolveLink(wiki('Phandalin/Bob'), 'Session 1.md', vault)).toBe('Towns/Phandalin/Bob.md')
  })

  it('picks the same-name Note next to the linking Note first, then the shortest path', () => {
    expect(resolveLink(wiki('Bob'), 'Towns/Phandalin/Inn.md', vault)).toBe('Towns/Phandalin/Bob.md')
    expect(resolveLink(wiki('Bob'), 'Session 1.md', vault)).toBe('NPCs/Bob.md')
  })

  it('takes a link to a heading in the same Note as that Note', () => {
    expect(resolveLink(wiki(''), 'Session 1.md', vault)).toBe('Session 1.md')
  })

  it('resolves a Markdown link from the linking Note, then from the folder root', () => {
    expect(resolveLink({ kind: 'markdown', target: '../NPCs/Bob.md' }, 'Towns/Inn.md', vault)).toBe('NPCs/Bob.md')
    expect(resolveLink({ kind: 'markdown', target: 'NPCs/Bob.md' }, 'Towns/Inn.md', vault)).toBe('NPCs/Bob.md')
  })

  it('gives null for a missing target', () => {
    expect(resolveLink(wiki('Strahd'), 'Session 1.md', vault)).toBeNull()
    expect(resolveLink({ kind: 'markdown', target: 'Strahd.md' }, 'Session 1.md', vault)).toBeNull()
  })
})

describe('rewriting links after a move', () => {
  it('points wikilinks at the new name, keeping heading, alias and embed', () => {
    const moves = new Map([['NPCs/Sildar Hallwinter.md', 'NPCs/Sildar.md']])
    const text = 'Meet [[Sildar Hallwinter#Quest|him]] and [[NPCs/Sildar Hallwinter]] at [[Goblin cave]].'

    expect(rewriteLinks(text, 'Session 1.md', vault, moves)).toBe('Meet [[Sildar#Quest|him]] and [[NPCs/Sildar]] at [[Goblin cave]].')
  })

  it('writes the path when the new name alone would find another Note', () => {
    const moves = new Map([['Goblin cave.md', 'Places/Bob.md']])

    expect(rewriteLinks('[[Goblin cave]]', 'Session 1.md', vault, moves)).toBe('[[Places/Bob]]')
  })

  it('points Markdown links at the new path relative to the linking Note', () => {
    const moves = new Map([['NPCs/Sildar Hallwinter.md', 'Towns/Sildar Hallwinter.md']])

    expect(rewriteLinks('[S](../Sildar%20Hallwinter.md#Quest)', 'NPCs/x/Inn.md', [...vault, 'NPCs/x/Inn.md'], moves)).toBe('[S](../../Towns/Sildar%20Hallwinter.md#Quest)')
  })

  it('fixes a moved Note’s own relative Markdown links', () => {
    const moves = new Map([['Session 1.md', 'Sessions/Session 1.md']])

    expect(rewriteLinks('[cave](maps/cave.png) [[Goblin cave]]', 'Session 1.md', vault, moves)).toBe('[cave](../maps/cave.png) [[Goblin cave]]')
  })

  it('fixes links to a file whose name has [ ] in it, once it is renamed to a link-safe name (#333)', () => {
    const paths = [...vault, 'maps/Night [21x29].png']
    const moves = new Map([['maps/Night [21x29].png', 'maps/Night (21x29).png']])

    expect(rewriteLinks('Here ![[Night [21x29].png]] and [x] [y](cave.md)', 'Session 1.md', paths, moves)).toBe('Here ![[Night (21x29).png]] and [x] [y](cave.md)')
    // A lone `]` still ends no link.
    expect(parseLinks('[[a] and [b](Goblin%20cave.md) ]]').map((l) => l.text)).toEqual(['[b](Goblin%20cave.md)'])
  })

  it('writes ( ) in a Markdown link as %28 %29, so the link still reads back whole', () => {
    const paths = [...vault, 'maps/Night [21x29].png']
    const moves = new Map([['maps/Night [21x29].png', 'maps/Night (21x29).png']])

    const out = rewriteLinks('![n](maps/Night%20%5B21x29%5D.png)', 'Session 1.md', paths, moves)
    expect(out).toBe('![n](maps/Night%20%2821x29%29.png)')
    expect(parseLinks(out)).toMatchObject([{ kind: 'markdown', target: 'maps/Night (21x29).png', text: out }])
  })

  it('reads and rewrites a link with text in a table, whose | is written \\| (#370)', () => {
    const row = '| [[Goblin cave\\|the cave]] | [[Goblin cave#Loot\\|loot]] |'
    const moves = new Map([['Goblin cave.md', 'Cave.md']])

    expect(parseLinks(row)).toMatchObject([
      { target: 'Goblin cave', alias: 'the cave' },
      { target: 'Goblin cave', heading: 'Loot', alias: 'loot' },
    ])
    expect(rewriteLinks(row, 'Session 1.md', vault, moves)).toBe('| [[Cave\\|the cave]] | [[Cave#Loot\\|loot]] |')
  })

  it('leaves missing targets as they are', () => {
    const moves = new Map([['Goblin cave.md', 'Cave.md']])

    expect(rewriteLinks('[[Strahd]] [x](nowhere.md)', 'Session 1.md', vault, moves)).toBe('[[Strahd]] [x](nowhere.md)')
  })
})

describe('Library references (#327)', () => {
  it('reads `[[@Name]]` and `![[@Name]]` as Library references, not Notes, and never rewrites them', () => {
    const links = parseLinks('Beware [[@Goblin]] and ![[@Fireball (Spell)|the blast]].')

    expect(links).toEqual([
      { kind: 'library', embed: false, target: 'Goblin', text: '[[@Goblin]]', start: 7 },
      { kind: 'library', embed: true, target: 'Fireball (Spell)', alias: 'the blast', text: '![[@Fireball (Spell)|the blast]]', start: 23 },
    ])
    expect(resolveLink(links[0], 'Session 1.md', [...vault, 'Goblin.md'])).toBeNull()
    expect(rewriteLinks('[[@Goblin]]', 'Session 1.md', ['Session 1.md', 'Goblin.md'], new Map([['Goblin.md', 'NPCs/Goblin.md']]))).toBe('[[@Goblin]]')
  })
})

describe('isImagePath', () => {
  it('knows an image by its extension, whatever the name and the case of the extension', () => {
    expect(isImagePath('Places/Church of Abbathor - Night [21x29].png')).toBe(true)
    expect(isImagePath('maps/Old Map.JPEG')).toBe(true)
    expect(isImagePath('Campfire.Webp')).toBe(true)
    expect(isImagePath('Handout [1].pdf')).toBe(false)
  })
})

describe('what a file in the Notes folder opens as', () => {
  it('goes by its extension, in capitals or not', () => {
    expect(['NPCs/Bob.md', 'Old.MD', 'maps/cave.png', 'Story/Chapter 1.canvas', 'Story/Old.CANVAS', 'rules.pdf', 'README', 'canvas', 'Bob.md.bak'].map(fileKind)).toEqual([
      'Note', 'Note', 'Image', 'Story Board', 'Story Board', 'File', 'File', 'File', 'File',
    ])
  })

  it('a Story Board is not a Note, nor an image', () => {
    expect(isNoteOrImage('Story/Chapter 1.canvas')).toBe(false)
    expect(isNoteOrImage('NPCs/Bob.md')).toBe(true)
  })
})

describe('webAddress', () => {
  it('takes only http and https, as anything else could start a program', () => {
    expect(webAddress('https://www.example.com/tides?day=3')).toBe('https://www.example.com/tides?day=3')
    expect(webAddress('HTTP://example.com')).toBe('http://example.com/')
    for (const no of ['', 'www.example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'ms-settings:', 'obsidian://open?path=x', '\\\\server\\share', undefined, 3, { href: 'https://x.y' }]) expect(webAddress(no)).toBeNull()
  })
})
