import { describe, expect, it } from 'vitest'
import { renderNote, renderNoteWithEmbeds } from './noteRender'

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

  it('leaves images in the Notes folder for the drawer to load, by wikilink or Markdown', () => {
    expect(render('![[cave.png]]')).toBe('<p><img data-file="maps/cave.png" alt="cave.png"></p>\n')
    expect(render('![The cave](maps/cave.png)')).toBe('<p><img data-file="maps/cave.png" alt="The cave"></p>\n')
  })

  it('shows raw HTML as text', () => {
    expect(render('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;')
    expect(render('a <b onclick="x">b</b>')).toBe('<p>a &lt;b onclick=&quot;x&quot;&gt;b&lt;/b&gt;</p>\n')
  })
})

describe('rendering a Note: Embeds and properties', () => {
  const files: Record<string, string> = {
    'Index.md': 'Loot: ![[Gilda#Stats]]\n\n![[Bob the Barkeep]]',
    'NPCs/Gilda.md': '# Gilda\nSmith.\n## Stats\nStrong.',
    'NPCs/Bob the Barkeep.md': '---\nRole: barkeep\n---\nPours ale. ![[Bob the Barkeep]]',
  }
  const read = (path: string) => files[path] ?? null

  it('frames the embedded Note or section under its name, without its properties, and stops a loop', async () => {
    const html = await renderNoteWithEmbeds(files['Index.md'], 'Index.md', paths, async (p) => read(p))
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

  it('shows the Note’s own properties as a table at the top', () => {
    expect(renderNote(files['NPCs/Bob the Barkeep.md'], 'NPCs/Bob the Barkeep.md', paths)).toMatch(/^<table class="note-properties"><tbody><tr><th>Role<\/th><td>barkeep<\/td><\/tr>/)
  })
})
