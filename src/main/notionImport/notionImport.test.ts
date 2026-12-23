import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { parseFrontMatter } from '../../core/noteEmbeds'
import { NotesStore } from '../notesStore'
import { importNotionExport as run } from './index'
import { noteHash } from './stamp'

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
    expect(note).toMatch(/^---\nnotion-id: a{32}\nnotion-hash: [0-9a-f]{32}\n---\n# Campaign\n\nWelcome\.$/)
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
    })

    await importNotionExport(store, zip)

    expect(readdirSync(around).sort()).toEqual(['Notes', 'export.zip'])
    expect(readdirSync(folder)).toEqual(['Notion'])
    expect(notes()).toHaveLength(5)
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
