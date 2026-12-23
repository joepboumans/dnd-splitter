import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseFrontMatter } from '../../core/noteEmbeds'
import { parseLinks, resolveLink } from '../../core/noteLinks'
import { NotesStore } from '../notesStore'
import { convertPage } from './convertPage'
import { importNotionExport as run } from './index'
import { linkTargets } from './linkTargets'
import { noteHash } from './stamp'

// These tests work the disk, which can take over the usual 5 s when the whole machine is busy.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const UUID = '0b8f1c2e-1111-4222-8333-444455556666'
/** A page's 32-hex id, easy to tell apart: `id('a')` is `aaaa…`. */
const id = (digit: string) => digit.repeat(32)

let around: string
let folder: string
let store: NotesStore

type Files = Record<string, string>
/** Imports into a folder without earlier Notes, so there is nothing to ask. */
async function importNotionExport(...args: Parameters<typeof run>) {
  const step = await run(...args)
  if (!('summary' in step)) throw new Error('asks about a Note')
  return step.summary
}
const zipped = (files: Files) => zipSync(Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])))
/** Notion's download: a zip that holds one zip per part, each with everything under `Export-<uuid>/`. */
function notionZip(...parts: Files[]): string {
  const inner = parts.map((files, i) => [`Export-${UUID}-Part-${i + 1}.zip`, zipped(Object.fromEntries(Object.entries(files).map(([path, text]) => [`Export-${UUID}/${path}`, text])))] as const)
  return save(zipSync(Object.fromEntries(inner)))
}
function save(bytes: Uint8Array, name = 'export.zip'): string {
  writeFileSync(join(around, name), bytes)
  return join(around, name)
}
function put(path: string, text: string) {
  mkdirSync(dirname(join(folder, path)), { recursive: true })
  writeFileSync(join(folder, path), text)
}
const body = (path: string) => text(path).slice(parseFrontMatter(text(path))!.bodyStart)
const text = (path: string) => readFileSync(join(folder, path), 'utf8')
const notes = () => store.list().filter((e) => !e.folder).map((e) => e.path)
const property = (path: string, key: string) => parseFrontMatter(text(path))?.properties.find((p) => p.key === key)?.value

beforeEach(() => {
  around = mkdtempSync(join(tmpdir(), 'dnd-splitter-notion-'))
  folder = join(around, 'Notes')
  mkdirSync(folder)
  store = new NotesStore(folder)
})
afterEach(() => rmSync(around, { recursive: true, force: true }))

describe('importing a Notion export', () => {
  it('makes a Note of each page in a folder named after the top page, sub-pages in a folder beside their parent', async () => {
    const zip = notionZip({
      'index.html': '<ul></ul>',
      [`Campaign ${id('a')}.md`]: '# Campaign\n\nWelcome.',
      [`Campaign ${id('a')}/Goblin King ${id('b')}.md`]: '# Goblin King\n\nRude.',
      [`Campaign ${id('a')}/Goblin King ${id('b')}/Lair ${id('c')}.md`]: '# Lair',
    })

    const summary = await importNotionExport(store, zip)

    expect(summary).toEqual({ folder: 'Campaign', added: 3, updated: 0, conflicts: 0, gone: [] })
    expect(notes().sort()).toEqual(['Campaign/Campaign.md', 'Campaign/Campaign/Goblin King.md', 'Campaign/Campaign/Goblin King/Lair.md'])
    expect(text('Campaign/Campaign/Goblin King.md')).toContain('# Goblin King\n\nRude.')
  })

  it('reads every part of an export as one', async () => {
    const zip = notionZip({ [`Campaign ${id('a')}.md`]: '# Campaign' }, { [`Campaign ${id('a')}/Bob ${id('b')}.md`]: '# Bob' })

    expect(await importNotionExport(store, zip)).toMatchObject({ folder: 'Campaign', added: 2 })
    expect(notes()).toEqual(['Campaign/Campaign/Bob.md', 'Campaign/Campaign.md'])
  })

  it('reads the inner zip on its own, as a browser that unpacks downloads leaves it, and skips what a Mac adds', async () => {
    const zip = save(zipped({ [`Export-${UUID}/Campaign ${id('a')}.md`]: '# Campaign', [`__MACOSX/Export-${UUID}/._Campaign ${id('a')}.md`]: 'x' }))

    await importNotionExport(store, zip)

    expect(notes()).toEqual(['Campaign/Campaign.md'])
  })

  it('names the folder Notion when the export has several top pages', async () => {
    const zip = notionZip({ [`Campaign ${id('a')}.md`]: '', [`Rules ${id('b')}.md`]: '' })

    expect((await importNotionExport(store, zip)).folder).toBe('Notion')
  })

  it('numbers pages with the same title in one folder by id, and keeps each one’s sub-pages with it', async () => {
    const zip = notionZip({
      [`Top ${id('a')}.md`]: '',
      [`Top ${id('a')}/Goblin ${id('d')}.md`]: 'late',
      [`Top ${id('a')}/Goblin ${id('d')}/Loot ${id('e')}.md`]: 'late loot',
      [`Top ${id('a')}/goblin ${id('c')}.md`]: 'middle',
      [`Top ${id('a')}/Goblin ${id('b')}.md`]: 'early',
    })

    await importNotionExport(store, zip)

    // `goblin` counts as the same name: on Windows and macOS it is the same file.
    expect(text('Top/Top/Goblin.md')).toContain('early')
    expect(text('Top/Top/goblin (2).md')).toContain('middle')
    expect(text('Top/Top/Goblin (3).md')).toContain('late')
    expect(text('Top/Top/Goblin (3)/Loot.md')).toContain('late loot')
  })

  it('makes names every computer and a [[link]] can hold', async () => {
    const zip = notionZip({
      [`Top ${id('a')}.md`]: '',
      [`Top ${id('a')}/Night [21x29] #2: why? ${id('b')}.md`]: '',
      [`Top ${id('a')}/The end... ${id('c')}.md`]: '',
      [`Top ${id('a')}/CON ${id('d')}.md`]: '',
      [`Top ${id('a')}/.hidden ${id('e')}.md`]: '',
      [`Top ${id('a')}/${id('f')}.md`]: '',
      [`Top ${id('a')}/Caf%C3%A9 50%25 ${id('1')}.md`]: '',
    })

    await importNotionExport(store, zip)

    expect(readdirSync(join(folder, 'Top/Top')).sort()).toEqual(['CON_.md', 'Café 50%25.md', 'Night (21x29) 2 why.md', 'The end.md', 'Untitled.md', 'hidden.md'])
  })

  it('gives each Note its page id and a hash that shows whether the Note was changed since', async () => {
    await importNotionExport(store, notionZip({ [`Campaign ${id('a')}.md`]: '# Campaign\n\nWelcome.' }))

    const note = text('Campaign/Campaign.md')
    expect(note).toMatch(/^---\nnotion-id: a{32}\nnotion-hash: [0-9a-f]{32}\nnotion-source: [0-9a-f]{16}\n---\n# Campaign\n\nWelcome\.$/)
    const hash = property('Campaign/Campaign.md', 'notion-hash')
    expect(noteHash(note)).toBe(hash)
    expect(noteHash(note.replaceAll('\n', '\r\n'))).toBe(hash)
    expect(noteHash(note.replace('Welcome', 'Go away'))).not.toBe(hash)
    expect(noteHash(note.replace('\n---\n', '\ntags: town\n---\n'))).not.toBe(hash)
  })

  it('writes nothing outside the Notes folder, whatever paths the zip holds', async () => {
    const zip = notionZip({
      [`../../Escape ${id('a')}.md`]: '',
      [`..\\..\\Back ${id('b')}.md`]: '',
      [`/etc/Root ${id('c')}.md`]: '',
      [`C:/Windows/Drive ${id('d')}.md`]: '',
      [`.. ${id('e')}/.. ${id('f')}.md`]: '',
      '../../evil.png': '',
      '..\\..\\evil.exe': '',
    })

    await importNotionExport(store, zip)

    expect(readdirSync(around).sort()).toEqual(['Notes', 'export.zip'])
    expect(readdirSync(folder)).toEqual(['Notion'])
    expect(notes()).toHaveLength(7)
  })

  it('writes nothing through a folder link the DM made in the import’s folder that leads out of the Notes folder', async () => {
    await importNotionExport(store, notionZip({ [`Campaign ${id('a')}.md`]: '# Campaign' }))
    const outside = join(around, 'Elsewhere')
    mkdirSync(outside)
    // A junction: Windows lets any account make one. Elsewhere the type is ignored.
    symlinkSync(outside, join(folder, 'Campaign/Campaign'), 'junction')

    for (const more of [{ [`Campaign ${id('a')}/Bob ${id('b')}.md`]: '# Bob' }, { [`Campaign ${id('a')}.md`]: `![](Campaign%20${id('a')}/map.png)`, [`Campaign ${id('a')}/map.png`]: 'map' }]) {
      await expect(importNotionExport(store, notionZip({ [`Campaign ${id('a')}.md`]: '# Campaign', ...more }))).rejects.toThrow(/outside the Notes folder; nothing was imported/)
    }

    expect(readdirSync(outside)).toEqual([])
  })

  it('refuses when the DM has a folder of that name that is not from Notion, and leaves it as it was', async () => {
    put('Campaign/Campaign.md', 'mine')

    await expect(importNotionExport(store, notionZip({ [`Campaign ${id('a')}.md`]: 'theirs' }))).rejects.toThrow(/already has a “Campaign” that is not from Notion.*nothing was imported/)

    expect(notes()).toEqual(['Campaign/Campaign.md'])
    expect(text('Campaign/Campaign.md')).toBe('mine')
  })

  it('takes back what it wrote when a Note cannot be written', async () => {
    const long = 'x'.repeat(300)
    const zip = notionZip({ [`Top ${id('a')}.md`]: '', [`Top ${id('a')}/Fine ${id('b')}.md`]: '' })
    const create = store.createNote.bind(store)
    store.createNote = (path, body) => create(path.replace('Fine', long), body)

    await expect(importNotionExport(store, zip)).rejects.toThrow()

    expect(readdirSync(folder)).toEqual([])
  })

  it.each([
    ['a file that is not a zip', () => save(strToU8('hello')), /not a zip/],
    ['a damaged part inside the zip', () => save(zipSync({ 'Export-Part-1.zip': strToU8('hello') })), /not a zip/],
    ['a zip with other files', () => save(zipped({ 'Readme.md': '# Hi', 'map.png': 'x' })), /not a Notion “Markdown & CSV” export/],
    ['an HTML export', () => notionZip({ 'index.html': '', [`Campaign ${id('a')}.html`]: '<html>' }), /HTML export.*Markdown & CSV/],
  ])('refuses %s with a clear message and writes nothing', async (_what, zip, message) => {
    await expect(importNotionExport(store, zip())).rejects.toThrow(message)
    expect(readdirSync(folder)).toEqual([])
  })
})

describe('links and files in an imported Note', () => {
  const A = `Campaign ${id('a')}`
  const B = `Bob ${id('b')}`
  /** The body of the top page after importing it with `files`, whose paths start under its folder. */
  async function imported(markdown: string, files: Files = {}) {
    await importNotionExport(store, notionZip({ [`${A}.md`]: markdown, ...Object.fromEntries(Object.entries(files).map(([path, t]) => [`${A}/${path}`, t])) }))
    return body('Campaign/Campaign.md')
  }
  /** What each link in the Note at `path` opens in the app. */
  const opens = (path: string) => parseLinks(text(path)).map((l) => resolveLink(l, path, notes()))
  const enc = encodeURIComponent

  it('makes a link to a page a [[wikilink]] by title, found by id, from any page to any other', async () => {
    const lair = `Lair ${id('c')}`
    const up = `Up: [Campaign](../../${enc(A)}.md), [Bob](../${enc(B)}.md#${id('9')}).`
    expect(await imported(`See [Bob](${enc(A)}/${enc(B)}.md) and [Lair](${enc(A)}/${enc(B)}/${enc(lair)}.md).`, { [`${B}.md`]: '', [`${B}/${lair}.md`]: up })).toBe('See [[Bob]] and [[Lair]].')
    expect(body('Campaign/Campaign/Bob/Lair.md')).toBe('Up: [[Campaign]], [[Bob]].')
  })

  it('keeps link text that is not the title, and finds a page whose title changed since the link was written', async () => {
    expect(await imported(`[the **old** man](x/Robert%20${id('b')}.md), [a [b] | c](${enc(B)}.md), [Bob](${enc(B)}.md)`, { [`${B}.md`]: '' })).toBe('[[Bob|the old man]], [[Bob|a (b) | c]], [[Bob]]')
  })

  it('escapes the | of a link in a table, so the row keeps its columns', async () => {
    expect(await imported(`| Who | What |\n| --- | --- |\n| [him](${enc(B)}.md) | x |`, { [`${B}.md`]: '' })).toBe('| Who | What |\n| --- | --- |\n| [[Bob\\|him]] | x |')
  })

  it('adds the folder to an ambiguous title, also when the other Note is the DM’s own', async () => {
    put('NPCs/Bob.md', 'mine')
    put('Zed.md', 'mine')
    const files = {
      [`Inn ${id('c')}.md`]: '',
      [`Inn ${id('c')}/Goblin ${id('d')}.md`]: '',
      [`Mill ${id('e')}.md`]: '',
      [`Mill ${id('e')}/Goblin ${id('f')}.md`]: '',
      [`${B}.md`]: '',
      [`Zed ${id('1')}.md`]: '',
    }
    const link = (digit: string, title: string) => `[${title}](x%20${id(digit)}.md)`
    expect(await imported([link('d', 'Goblin'), link('f', 'Goblin'), link('b', 'Bob'), link('1', 'Zed')].join(' '), files)).toBe('[[Inn/Goblin]] [[Mill/Goblin]] [[Campaign/Bob]] [[Campaign/Zed]]')
    expect(opens('Campaign/Campaign.md')).toEqual(['Campaign/Campaign/Inn/Goblin.md', 'Campaign/Campaign/Mill/Goblin.md', 'Campaign/Campaign/Bob.md', 'Campaign/Campaign/Zed.md'])
  })

  it('links a page whose title starts with @ as a Note, not as a Library item', async () => {
    await imported(`[@December 1, 2024](%40December%201%2C%202024%20${id('b')}.md)`, { [`@December 1, 2024 ${id('b')}.md`]: '' })

    expect(opens('Campaign/Campaign.md')).toEqual(['Campaign/Campaign/@December 1, 2024.md'])
  })

  it('makes a link whose target is not in the export plain text, and leaves web links and links within the page', async () => {
    const web = '[site](https://example.com/a_(b)?q=[1]) <https://example.com> [mail](mailto:a@example.com) ![pic](https://example.com/x.png) [top](#top) [away](https://www.notion.so/Away-' + id('9') + ')'
    expect(await imported(`[Gone](${enc(A)}/Gone%20${id('9')}.md) [My tasks](${enc(A)}/My%20tasks%20${id('8')}.csv) ![lost.png](${enc(A)}/lost.png)\n${web}`)).toBe(`Gone My tasks lost.png\n${web}`)
  })

  it('makes a page mention written as a Notion web address a [[wikilink]] when that page is in the export', async () => {
    expect(await imported(`[Bob](https://www.notion.so/team/Bob-${id('b')}?pvs=4)`, { [`${B}.md`]: '' })).toBe('[[Bob]]')
  })

  it('reads links with brackets in the text or the address', async () => {
    const night = `Night [1] (old) ${id('b')}`
    const odd = `a) b ${id('c')}`
    expect(await imported(`([Night [1] (old)](${encodeURI(night)}.md)) and [a) b](${encodeURI(odd)}.md), [open [Bob](x%20${id('b')}.md)`, { [`${night}.md`]: '', [`${odd}.md`]: '' })).toBe(
      '([[Night (1) (old)]]) and [[a) b]], [open [[Night (1) (old)|Bob]]',
    )
  })

  it('leaves links and callouts in code as they are', async () => {
    const code = `\`[Bob](${enc(B)}.md)\` \\[Bob](${enc(B)}.md)\n\n\`\`\`html\n<aside>\n[Bob](${enc(B)}.md)\n</aside>\n\`\`\``
    expect(await imported(code, { [`${B}.md`]: '' })).toBe(code)
  })

  it('copies images and attachments into the page’s folder and shows them with ![[file]]', async () => {
    const markdown = `![cat.jpg](${enc(A)}/cat.jpg)\n\n![A **grey** cat](${enc(A)}/cat.jpg)\n\n[rules (v2).pdf](${enc(A)}/rules%20(v2).pdf) [rules (v2)](${enc(A)}/rules%20(v2).pdf)\n\n[![cat](${enc(A)}/cat.jpg)](https://example.com)`
    expect(await imported(markdown, { 'cat.jpg': 'meow', 'rules (v2).pdf': 'rules', 'unlinked.zip': 'zip' })).toBe(
      '![[cat.jpg]]\n\n![[cat.jpg|A grey cat]]\n\n![[rules (v2).pdf]] ![[rules (v2).pdf|rules (v2)]]\n\n[![[cat.jpg]]](https://example.com)',
    )
    expect(text('Campaign/Campaign/cat.jpg')).toBe('meow')
    expect(readdirSync(join(folder, 'Campaign/Campaign')).sort()).toEqual(['cat.jpg', 'rules (v2).pdf', 'unlinked.zip'])
  })

  it('tells files of the same name on two pages apart', async () => {
    const page = (name: string) => `![image.png](${enc(name)}/image.png)`
    await imported(page(A), { 'image.png': 'top', [`${B}.md`]: page(B), [`${B}/image.png`]: 'bob' })

    expect(body('Campaign/Campaign.md')).toBe('![[Campaign/image.png]]')
    expect(body('Campaign/Campaign/Bob.md')).toBe('![[Bob/image.png]]')
    expect(opens('Campaign/Campaign.md')).toEqual(['Campaign/Campaign/image.png'])
    expect(opens('Campaign/Campaign/Bob.md')).toEqual(['Campaign/Campaign/Bob/image.png'])
    expect(text('Campaign/Campaign/Bob/image.png')).toBe('bob')
  })

  it('gives a file with a percent-encoded name its real name, whether or not the link encodes it again', async () => {
    const disk = '%D0%BA%D0%BE%D1%82 1.png'
    expect(await imported(`![](${enc(A)}/${enc(disk)}) ![](${enc(A)}/%D0%BA%D0%BE%D1%82%201.png)`, { [disk]: 'meow' })).toBe('![[кот 1.png]] ![[кот 1.png]]')
    expect(text('Campaign/Campaign/кот 1.png')).toBe('meow')
  })

  it('numbers files whose cleaned names are the same, and copies a CSV file that is no database', async () => {
    const markdown = `![](${enc(A)}/map%231.png) ![](${enc(A)}/map1.png)`
    const files = { 'map#1.png': 'hash', 'map1.png': 'plain', 'prices.csv': 'x' }
    expect(await imported(markdown, files)).toBe('![[map1.png]] ![[map1 (2).png]]')
    expect(text('Campaign/Campaign/map1 (2).png')).toBe('plain')
    expect(readdirSync(join(folder, 'Campaign/Campaign')).sort()).toEqual(['map1 (2).png', 'map1.png', 'prices.csv'])
  })

  it('makes an <aside> a callout with its emoji as the title', async () => {
    const markdown = `Before\n\n<aside>\n💡 Ask [Bob](${enc(B)}.md).\n\n- [ ]  one\n\n</aside>\n\n<aside>\n🧙‍♂️\n\nWizard\n</aside>\nAfter\n\n<aside>\nPlain\n</aside>`
    expect(await imported(markdown, { [`${B}.md`]: '' })).toBe('Before\n\n> [!note] 💡\n> Ask [[Bob]].\n>\n> - [ ]  one\n\n> [!note] 🧙‍♂️\n> Wizard\n\nAfter\n\n> [!note]\n> Plain')
  })

  it('makes callouts inside a list or another callout, and reads one written on a single line', async () => {
    expect(await imported('- item\n    <aside>\n    💡 In\n    </aside>\n\n<aside>\nOuter\n<aside>\n⚠️ Inner\n</aside>\n</aside>\n\n<aside>❤️ One</aside>')).toBe(
      '- item\n    > [!note] 💡\n    > In\n\n> [!note]\n> Outer\n> > [!note] ⚠️\n> > Inner\n\n> [!note] ❤️\n> One',
    )
  })

  it('leaves other HTML, toggles and an unclosed <aside> as exported', async () => {
    const markdown = '<details>\n<summary>More</summary>\n\nHidden\n\n</details>\n\n- Toggle\n    \n    Inside\n\n<aside>\n💡 Never closed\n\nEnd'
    expect(await imported(markdown)).toBe(markdown)
  })

  it('hashes the text as finally written', async () => {
    await imported(`<aside>\n💡 [Bob](${enc(B)}.md)\n</aside>`, { [`${B}.md`]: '' })

    expect(body('Campaign/Campaign.md')).toBe('> [!note] 💡\n> [[Bob]]')
    expect(noteHash(text('Campaign/Campaign.md'))).toBe(property('Campaign/Campaign.md', 'notion-hash'))
  })

  it('links to where the caller says a Note is, as after the DM renamed or moved it', () => {
    const targets = linkTargets({ notes: new Map([[id('b'), 'NPCs/Robert.md']]), files: new Map([['Campaign/cat.jpg', 'Art/Tom.jpg']]), all: ['NPCs/Robert.md', 'Art/Tom.jpg'] })

    expect(convertPage(`[Bob](Campaign/Bob%20${id('b')}.md) ![cat.jpg](Campaign/cat.jpg)`, `Campaign ${id('a')}.md`, targets)).toBe('[[Robert|Bob]] ![[Tom.jpg]]')
  })
})
