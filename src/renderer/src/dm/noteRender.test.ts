import { describe, expect, it } from 'vitest'
import { renderNote, renderNoteWithEmbeds } from './noteRender'
import { libraryEntries } from '../../../core/libraryRefs'

const paths = ['Index.md', 'NPCs/Bob the Barkeep.md', 'NPCs/Gilda.md', 'maps/cave.png']

describe('rendering a Note', () => {
  it('turns a wikilink into a link to the Note it names', () => {
    expect(renderNote('Meet [[Bob the Barkeep]].', 'Index.md', paths)).toBe('<p>Meet <a href="#" data-note="NPCs/Bob the Barkeep.md">Bob the Barkeep</a>.</p>\n')
  })
})

describe('rendering a Note: links and images', () => {
  const render = (md: string) => renderNote(md, 'Index.md', paths)

  it('shows a wikilink alias, and keeps its heading for scrolling to', () => {
    expect(render('[[Gilda#Stats|the smith]]')).toBe('<p><a href="#" data-note="NPCs/Gilda.md" data-heading="Stats">the smith</a></p>\n')
  })

  it('marks a wikilink to a missing Note instead of linking it', () => {
    expect(render('[[Nobody]]')).toBe('<p><span class="note-missing" title="No Note named Nobody">Nobody</span></p>\n')
  })

  it('resolves a Markdown link inside the Notes folder, spaces encoded', () => {
    expect(render('[Bob](NPCs/Bob%20the%20Barkeep.md)')).toBe('<p><a href="#" data-note="NPCs/Bob the Barkeep.md">Bob</a></p>\n')
  })

  it('does not link to the web', () => {
    expect(render('[site](https://example.com)')).toBe('<p><span class="note-external" title="https://example.com">site</span></p>\n')
  })

  it('leaves images in the Notes folder for the window to load, by wikilink or Markdown', () => {
    expect(render('![[cave.png]]')).toBe('<p><img data-file="maps/cave.png" alt="cave.png"></p>\n')
    expect(render('![The cave](maps/cave.png)')).toBe('<p><img data-file="maps/cave.png" alt="The cave"></p>\n')
  })

  it('shows an image whose name has [ ] in it, added before names were made link-safe (#333)', () => {
    expect(renderNote('![[Night [21x29].png]]', 'Index.md', [...paths, 'maps/Night [21x29].png'])).toBe('<p><img data-file="maps/Night [21x29].png" alt="Night [21x29].png"></p>\n')
  })

  it('links a Note whose name ends in ]', () => {
    expect(renderNote('[[Handout [1]]]', 'Index.md', [...paths, 'Handout [1].md'])).toBe('<p><a href="#" data-note="Handout [1].md">Handout [1]</a></p>\n')
  })

  it('shows raw HTML as text', () => {
    expect(render('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(render('a <b onclick="x">b</b>')).toBe('<p>a &lt;b onclick=&quot;x&quot;&gt;b&lt;/b&gt;</p>\n')
  })
})

describe('rendering a Note: links to a Story Board (#531)', () => {
  const withBoard = [...paths, 'Story/Chapter 1.canvas']
  const read = () => null
  const LINK = (text: string) => `<a href="#" data-note="Story/Chapter 1.canvas">${text}</a>`

  it('shows its name without .canvas, as a link, also where it is written as an Embed', () => {
    for (const embeds of [undefined, { read }]) {
      const render = (md: string) => renderNote(md, 'Index.md', withBoard, embeds)
      expect(render('[[Chapter 1.canvas]]')).toBe(`<p>${LINK('Chapter 1')}</p>\n`)
      expect(render('![[Chapter 1.canvas]]')).toBe(`<p>${LINK('Chapter 1')}</p>\n`)
      expect(render('![[Story/Chapter 1.canvas|the plan]]')).toBe(`<p>${LINK('the plan')}</p>\n`)
      expect(render('![the plan](Story/Chapter%201.canvas)')).toBe(`<p>${LINK('the plan')}</p>\n`)
    }
  })

  it('of a missing one it offers no Create, which would make a Note', () => {
    expect(renderNote('![[Gone.canvas]]', 'Index.md', withBoard, { read })).toBe('<p><span class="note-missing" title="No Story Board named Gone">Gone</span></p>\n')
    expect(renderNote('![[Gone.canvas ]]', 'Index.md', withBoard, { read })).toBe('<p><span class="note-missing" title="No Story Board named Gone ">Gone </span></p>\n')
  })

  it('a Note whose name ends in .canvas is no Story Board', () => {
    expect(renderNote('[[Old.canvas]]', 'Index.md', [...withBoard, 'Old.canvas.md'])).toBe('<p><a href="#" data-note="Old.canvas.md">Old.canvas</a></p>\n')
  })

  it('leaves each link to one out of a Handout, its text too, also in an embedded Note and of a missing one', async () => {
    const plans = ['[[Chapter 1.canvas]]', '![[Chapter 1.canvas]]', '[[Chapter 1.canvas|the plan]]', '[the plan](Story/Chapter%201.canvas)', '![the plan](Story/Chapter%201.canvas)', '[[Gone.canvas]]', '![[Gone.canvas]]', '![Gone](Gone.canvas)'].join(' ')
    const html = await renderNoteWithEmbeds(`Hello ${plans}\n\n![[Gilda]]`, 'Index.md', withBoard, async () => `Smith ${plans}`)
    expect(html).toContain('Hello')
    expect(html).toContain('Smith')
    expect(html).not.toMatch(/Chapter|canvas|plan|Gone|data-file/)
  })

  it('leaves it out of the properties a Handout shows too', async () => {
    const note = '---\nRole: smith\nStory: "[[Chapter 1.canvas]]"\nSee:\n  - "[[Chapter 1.canvas|the plan]]"\n  - "[[Gilda]]"\n---\nHello.'
    expect(renderNote(note, 'Index.md', withBoard)).toContain('[[Chapter 1.canvas]]')
    const html = await renderNoteWithEmbeds(note, 'Index.md', withBoard, async () => null)
    expect(html).toContain('<td>smith</td>')
    expect(html).toContain('[[Gilda]]')
    expect(html).not.toMatch(/Chapter|canvas|plan/)
  })

  const handout = (md: string) => renderNoteWithEmbeds(md, 'Index.md', withBoard, async () => null)
  const property = async (value: string) => /<td>(.*)<\/td>/.exec(await handout(`---\nStory: ${value}\n---\n`))![1]

  it('leaves it out of a property written without quotes, alone and in a list', async () => {
    for (const link of ['[[Chapter 1.canvas]]', '![[Chapter 1.canvas]]', '[[Chapter 1.canvas ]]', '[[Chapter 1.canvas|the plan]]', '[[Chapter 1.canvas#part]]', '[[Chapter 1, the plan.canvas]]', '[[Gone.canvas]]']) {
      expect(await property(link), link).toBe('')
      expect(await property(`[${link}]`), link).toBe('')
      expect(await property(`[smith, ${link}, "[[Gilda]]"]`), link).toBe('smith, [[Gilda]]')
      expect(await property(`\n  - ${link}\n  - smith`), link).toBe(', smith')
      for (const two of [`${link}, ${link}`, `${link} ${link}`]) expect(await property(two), two).toMatch(/^,? *$/)
    }
    const plan = '[the plan](Story/Chapter%201.canvas)'
    expect(await property(`${plan} [[Gilda]]`)).toBe('[Gilda]')
    expect(await property(`[smith, "${plan}", !${plan}]`)).toBe('smith')
  })

  it('leaves one with a stray space or bracket out of the text too', async () => {
    for (const link of ['[[Chapter 1.canvas ]]', '![[Chapter 1.canvas ]]', '[[Chapter 1.canvas |the plan]]', '[[Chapter 1.canvas #part]]', '[[[Chapter 1.canvas]]]', '[the plan](Story/Chapter%201.canvas%20)']) {
      expect(await handout(`Hello ${link}`), link).toBe('<p>Hello </p>\n')
    }
  })

  it('shows a link to a Note in a property as before, to the DM and to players', async () => {
    for (const [value, shown] of [['[[Gilda]]', '[Gilda]'], ['"[[Gilda]]"', '[[Gilda]]'], ['[[[Gilda]], smith]', '[[Gilda]], smith'], ['\n  - [[Gilda]]', '[[Gilda]]']]) {
      expect(await property(value), value).toBe(shown)
      expect(renderNote(`---\nStory: ${value}\n---\n`, 'Index.md', withBoard), value).toContain(`<td>${shown}</td>`)
    }
  })
})

describe('rendering a Note: Embeds and properties', () => {
  const files: Record<string, string> = {
    'Index.md': 'Loot: ![[Gilda#Stats]]\n\n![[Bob the Barkeep]]',
    'NPCs/Gilda.md': '# Gilda\nSmith.\n## Stats\nStrong.',
    'NPCs/Bob the Barkeep.md': '---\nRole: barkeep\n---\nPours ale. ![[Bob the Barkeep]]',
  }
  const read = (path: string) => files[path] ?? null

  it('frames the embedded Note or section under its name, without its properties, and stops a loop', () => {
    const html = renderNote(files['Index.md'], 'Index.md', paths, { read })
    expect(html).toContain('<a href="#" data-note="NPCs/Gilda.md" data-heading="Stats">Gilda › Stats</a>')
    expect(html).toContain('<p>Strong.</p>')
    expect(html).not.toContain('Smith.')
    expect(html).toContain('Pours ale.')
    expect(html).not.toContain('barkeep</td>')
    expect(html).toContain('already shown above')
  })

  it('says Not found, with Create, for a missing Note', () => {
    expect(renderNote('![[Nobody]]', 'Index.md', paths, { read })).toContain('Not found')
    expect(renderNote('![[Nobody]]', 'Index.md', paths, { read })).toContain('data-create="Nobody.md"')
  })

  it('leaves a missing Embed out of a Handout, where players could not create it', async () => {
    const html = await renderNoteWithEmbeds('Intro\n\n![[Nobody]]\n\n![[Gilda]]', 'Index.md', paths, async () => '![[Ghost]] Smith.')
    expect(html).toContain('Intro')
    expect(html).toContain('Smith.')
    expect(html).not.toMatch(/Not found|Nobody|Ghost|data-create/)
  })

  it('gives a Handout each embedded Note framed under its name, nested ones with their images (#334)', async () => {
    const notes: Record<string, string> = { 'Outer.md': '# Hello\n\n![[Images]]', 'Images.md': '# Fire\n\n![[Campfire.jpg]]' }
    const html = await renderNoteWithEmbeds('![[Outer]]\nAAAA', 'Aaa.md', ['Aaa.md', 'Outer.md', 'Images.md', 'Campfire.jpg'], async (p) => notes[p] ?? null)
    expect(html).toMatch(/<div class="note-embed"><p class="note-embed-title"><a [^>]*>Outer<\/a><\/p><h1>Hello<\/h1>\s*<p><div class="note-embed"><p class="note-embed-title"><a [^>]*>Images<\/a><\/p><h1>Fire<\/h1>\s*<p><img data-file="Campfire.jpg"/)
  })

  it('shows the Note’s own properties as a table at the top', () => {
    expect(renderNote(files['NPCs/Bob the Barkeep.md'], 'NPCs/Bob the Barkeep.md', paths)).toMatch(/^<table class="note-properties"><tbody><tr><th>Role<\/th><td>barkeep<\/td><\/tr>/)
  })
})

describe('Library references in a Note (#327)', () => {
  const library = libraryEntries({
    statBlocks: [{ id: 'goblin', name: 'Goblin', size: 'small', type: 'humanoid', ac: 15, acNote: 'leather armor', hp: 7, hpFormula: '2d6', speed: '30 ft.', actions: [{ name: 'Scimitar', text: 'Melee Weapon Attack: +4 to hit.' }] }],
    spells: [{ id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, text: 'A bright streak flashes.' }],
    lairActions: [{ id: 'crypt', name: 'Haunted Crypt', actions: [{ name: 'Wail', text: 'Each creature must save.' }] }],
    customConditions: [{ name: 'Marked', description: 'Hunted by the cult.' }],
  })
  const note = 'Watch [[@Goblin]] and [[@Owlbear]].\n\n![[@Goblin]]\n\n![[@Fireball]]\n\n![[@Haunted Crypt]]\n\n![[@Marked]]\n\n![[@Owlbear]]'

  it('on the DM View: a reference links its item, an Embed shows its full card, a missing one says "Not in Library"', () => {
    const html = renderNote(note, 'Index.md', paths, { read: () => undefined, library })
    expect(html).toContain('<a href="#" data-library="Stat Block:goblin">Goblin</a>')
    expect(html).toMatch(/<span class="note-missing" title="Not in Library">Owlbear<\/span>/)
    expect(html).toMatch(/Armor Class.*15 \(leather armor\)/s)
    expect(html).toContain('Scimitar')
    expect(html).toContain('A bright streak flashes.')
    expect(html).toContain('Each creature must save.')
    expect(html).toContain('Hunted by the cult.')
    expect(html).toMatch(/Not in Library: @Owlbear/)
  })

  it('in a Handout: Spells and Conditions in full, Stat Blocks and Lair Actions by name only', async () => {
    const html = await renderNoteWithEmbeds(note, 'Index.md', paths, async () => null, { library })
    expect(html).toContain('Goblin')
    expect(html).toContain('Haunted Crypt')
    expect(html).toContain('A bright streak flashes.')
    expect(html).toContain('Hunted by the cult.')
    expect(html).not.toMatch(/Armor Class|Hit Points|15|leather|2d6|Scimitar|Wail|Each creature|Not in Library|Owlbear \(|data-library/)
  })

  it('in a Handout with Show HP and AC: a Stat Block adds its AC and HP, nothing more', async () => {
    const html = await renderNoteWithEmbeds(note, 'Index.md', paths, async () => null, { library, stats: true })
    expect(html).toContain('Armor Class 15')
    expect(html).toContain('Hit Points 7')
    expect(html).not.toMatch(/leather|2d6|Scimitar|30 ft|Wail|Each creature/)
  })

  describe('of a Spell (#488)', () => {
    const spells = [{ id: 'ward', name: 'Ember Ward', level: 1, castingTime: '1 reaction', range: '60 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true, source: 'Homebrew', text: 'Embers & ash.' }, { id: 'hum', name: 'Hum' }]
    const withSpells = libraryEntries({ statBlocks: [], spells, lairActions: [], customConditions: [] })

    it('shows its details on the DM View, and no empty ones', () => {
      const html = renderNote('![[@Ember Ward]]', 'Index.md', paths, { read: () => undefined, library: withSpells })
      for (const part of ['Ember Ward', '1st level · No area', 'Homebrew', 'Embers &amp; ash.']) expect(html).toContain(part)
      for (const [label, value] of [['Casting time', '1 reaction'], ['Range', '60 ft'], ['Save', 'Dex'], ['Duration', 'Up to 1 minute · Concentration']]) expect(html).toContain(`<dt>${label}</dt><dd>${value}</dd>`)
      expect(renderNote('![[@Hum]]', 'Index.md', paths, { read: () => undefined, library: withSpells })).not.toMatch(/<d[lt]|Casting time/)
    })

    it('shows them in a Handout too, in what a Handout keeps: no list of terms', async () => {
      const html = await renderNoteWithEmbeds('![[@Ember Ward]]\n\n![[@Hum]]', 'Index.md', paths, async () => null, { library: withSpells })
      expect(html).toContain('<h4>Ember Ward</h4><p><em>1st level</em></p><p><strong>Casting time</strong> 1 reaction<br><strong>Range</strong> 60 ft<br><strong>Save</strong> Dex<br><strong>Duration</strong> Up to 1 minute · Concentration</p><p>Embers &amp; ash.</p>')
      // That a Spell has nothing to place is the DM's to know.
      expect(html).toContain('<h4>Hum</h4></div>')
      expect(html).not.toMatch(/<d[ltd]\b|Homebrew/)
    })
  })
})
