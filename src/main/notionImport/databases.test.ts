import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { parseFrontMatter } from '../../core/noteEmbeds'
import { parseLinks, resolveLink } from '../../core/noteLinks'
import { readTable } from '../../core/noteTables'
import { NotesStore } from '../notesStore'
import { importNotionExport } from './index'
import { noteHash } from './stamp'

// These tests work the disk, which can take over the usual 5 s when the whole machine is busy.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

const id = (digit: string) => digit.repeat(32)
const enc = encodeURIComponent
const TOP = `Campaign ${id('a')}`
const LOOT = `Loot ${id('b')}`

let around: string
let folder: string
let store: NotesStore

beforeEach(() => {
  around = mkdtempSync(join(tmpdir(), 'dnd-splitter-notion-db-'))
  folder = join(around, 'Notes')
  mkdirSync(folder)
  store = new NotesStore(folder)
})
afterEach(() => rmSync(around, { recursive: true, force: true }))

/** Imports an export with a Campaign page (`top`) and `files`, whose paths start under its folder. */
async function imported(files: Record<string, string>, top = '# Campaign') {
  const all = { [`${TOP}.md`]: top, ...Object.fromEntries(Object.entries(files).map(([path, t]) => [`${TOP}/${path}`, t])) }
  return importFiles(all)
}
async function importFiles(files: Record<string, string>) {
  const zip = join(around, 'export.zip')
  writeFileSync(zip, zipSync(Object.fromEntries(Object.entries(files).map(([path, t]) => [path, strToU8(t)]))))
  const step = await importNotionExport(store, zip)
  if (!('summary' in step)) throw new Error('asks about a Note')
  return step.summary
}
const text = (path: string) => readFileSync(join(folder, path), 'utf8')
const body = (path: string) => text(path).slice(parseFrontMatter(text(path))!.bodyStart)
const notes = () => store.list().filter((e) => !e.folder).map((e) => e.path)
/** A Note's front matter without the three keys the import itself needs. */
const properties = (path: string) => Object.fromEntries(parseFrontMatter(text(path))!.properties.slice(3).map((p) => [p.key, p.value]))
/** The cells of the Note's table as the app reads them, header first. */
const cells = (path: string) => readTable(text(path), text(path).indexOf('\n|') + 1)!.rows.map((r) => r.map((c) => c.text))
/** What each link in the Note opens in the app. */
const opens = (path: string) => parseLinks(text(path)).map((l) => resolveLink(l, path, notes()))
const LOOT_NOTE = 'Campaign/Campaign/Loot.md'

describe('importing a Notion database', () => {
  it('makes a table Note of all properties, each name linking its row’s Note, and ignores the current view', async () => {
    const summary = await imported({
      [`${LOOT}.csv`]: '\uFEFFName\nSword\n',
      [`${LOOT}_all.csv`]: '\uFEFFName,Price,Owner\r\nSword,15 gp,Bob\r\nRope,1 gp,\r\n',
      [`${LOOT}/Sword ${id('c')}.md`]: '# Sword\n\nPrice: 15 gp\nOwner: Bob\n\nSharp.',
      [`${LOOT}/Rope ${id('d')}.md`]: '# Rope\n\nPrice: 1 gp',
    })

    expect(summary).toMatchObject({ folder: 'Campaign', added: 4 })
    expect(notes().sort()).toEqual(['Campaign/Campaign.md', LOOT_NOTE, 'Campaign/Campaign/Loot/Rope.md', 'Campaign/Campaign/Loot/Sword.md'])
    expect(body(LOOT_NOTE)).toBe('# Loot\n\n| Name | Price | Owner |\n| --- | --- | --- |\n| [[Sword]] | 15 gp | Bob |\n| [[Rope]] | 1 gp |  |\n')
    expect(opens(LOOT_NOTE)).toEqual(['Campaign/Campaign/Loot/Sword.md', 'Campaign/Campaign/Loot/Rope.md'])
  })

  it('stamps the table Note as a page’s, though the export has no page for it', async () => {
    await imported({ [`${LOOT}_all.csv`]: 'Name\nSword' })

    expect(text(LOOT_NOTE)).toMatch(/^---\nnotion-id: b{32}\nnotion-hash: [0-9a-f]{32}\nnotion-source: [0-9a-f]{16}\n---\n/)
    expect(noteHash(text(LOOT_NOTE))).toBe(parseFrontMatter(text(LOOT_NOTE))!.properties[1].value)
    expect(cells(LOOT_NOTE)).toEqual([['Name'], ['Sword']])
  })

  it('puts the table under the text of the database’s page when the export does have one', async () => {
    await imported({ [`${LOOT}.md`]: '# Loot\n\nAll of it.\n', [`${LOOT}_all.csv`]: 'Name\nSword' })

    expect(body(LOOT_NOTE)).toBe('# Loot\n\nAll of it.\n\n| Name |\n| --- |\n| Sword |\n')
  })

  it('takes the current view when the export has no other table, and reads an export of only a database', async () => {
    expect(await importFiles({ [`${LOOT}.csv`]: 'Name\nSword' })).toMatchObject({ folder: 'Loot', added: 1 })

    expect(cells('Loot/Loot.md')).toEqual([['Name'], ['Sword']])
  })

  it('makes a Note of a database without columns or rows', async () => {
    await imported({ [`${LOOT}_all.csv`]: '', [`Empty ${id('c')}_all.csv`]: '\uFEFFName,Tags' })

    expect(body(LOOT_NOTE)).toBe('# Loot\n')
    expect(cells('Campaign/Campaign/Empty.md')).toEqual([['Name', 'Tags']])
  })

  it('links rows that share a name each to its own Note, told apart by their properties', async () => {
    await imported({
      [`${LOOT}_all.csv`]: 'Name,HP,Lair\nGoblin,7,\nGoblin,12,Cave\nGoblin,,\nGoblin,7,Mill\nBob,1,',
      [`${LOOT}/Goblin ${id('1')}.md`]: '# Goblin\n\nHP: 7\nLair: Mill\n\nmill',
      [`${LOOT}/Goblin ${id('2')}.md`]: '# Goblin\n\nHP: 12\nLair: Cave\n\ncave',
      [`${LOOT}/Goblin ${id('3')}.md`]: '# Goblin\n\nHP: 7\n\nseven',
      [`${LOOT}/Goblin ${id('4')}.md`]: '# Goblin\n\nHP: twelve is too much\n\nnone',
      [`${LOOT}/Bob ${id('5')}.md`]: '# Bob\n\nHP: 1',
    })

    expect(opens(LOOT_NOTE).slice(0, 5).map((path) => body(path!).split('\n').at(-1))).toEqual(['seven', 'cave', 'none', 'mill', '# Bob'])
    expect(cells(LOOT_NOTE).map((r) => r[0])).toEqual(['Name', '[[Goblin (3)|Goblin]]', '[[Goblin (2)|Goblin]]', '[[Goblin (4)|Goblin]]', '[[Goblin]]', '[[Bob]]'])
  })

  it('finds the name column and a row’s Note by the page’s heading, whatever the file name or column order', async () => {
    await imported({
      [`${LOOT}_all.csv`]: 'Price,Item\n5 gp,"A very, very long: name? "\n1 gp,\n2 gp,No page',
      [`${LOOT}/A very, very lon ${id('1')}.md`]: '# A very, very long: name?\n\nPrice: 5 gp',
      [`${LOOT}/Untitled ${id('2')}.md`]: '# Untitled\n\nPrice: 1 gp',
    })

    expect(cells(LOOT_NOTE)).toEqual([
      ['Price', 'Item'],
      ['5 gp', '[[A very, very lon|A very, very long: name?]]'],
      ['1 gp', '[[Untitled]]'],
      ['2 gp', 'No page'],
    ])
  })

  it('shows a name without its folder, also when the link needs one', async () => {
    await imported({
      [`Sword ${id('9')}.md`]: '',
      [`${LOOT}_all.csv`]: 'Name\nSword\n"@December 1, 2024 "',
      [`${LOOT}/Sword ${id('1')}.md`]: '# Sword',
      [`${LOOT}/@December 1, 2024 ${id('2')}.md`]: '# @December 1, 2024 ',
    })

    expect(cells(LOOT_NOTE).slice(1)).toEqual([['[[Loot/Sword|Sword]]'], ['[[Loot/@December 1, 2024|@December 1, 2024]]']])
    expect(opens(LOOT_NOTE)).toEqual(['Campaign/Campaign/Loot/Sword.md', 'Campaign/Campaign/Loot/@December 1, 2024.md'])
  })

  it('keeps the table whole with quotes, commas, line breaks, | and \\ in cells', async () => {
    await imported({ [`${LOOT}_all.csv`]: 'Name,"A|B, ""C"""\r\n"Rope, 50 ft","one\r\ntwo\n\nthree"\r\n"a|b","x\\|y"\r\n"end\\","say ""hi"""\r\nshort\r\n' })

    expect(body(LOOT_NOTE)).toBe('# Loot\n\n| Name | A\\|B, "C" |\n| --- | --- |\n| Rope, 50 ft | one two three |\n| a\\|b | x\\\\\\|y |\n| end\\ | say "hi" |\n| short |  |\n')
    expect(cells(LOOT_NOTE).map((r) => r.length)).toEqual([2, 2, 2, 2, 2])
  })

  it('makes links to a database links to its table Note', async () => {
    const link = (end: string) => `[Loot](${enc(TOP)}/${enc(LOOT)}${end})`
    await imported({ [`${LOOT}.csv`]: 'Name', [`${LOOT}_all.csv`]: 'Name' }, `${link('.csv')} ${link('_all.csv')} [the hoard](https://www.notion.so/${id('b')}?v=${id('c')})`)

    expect(body('Campaign/Campaign.md')).toBe('[[Loot]] [[Loot]] [[Loot|the hoard]]')
    expect(opens('Campaign/Campaign.md')).toEqual([LOOT_NOTE, LOOT_NOTE, LOOT_NOTE])
  })

  it('makes relations and files in a cell or property links', async () => {
    const bob = `Bob, the (old) ${id('8')}`
    const owner = (up: string) => `Bob, the (old) (${up}${enc(bob)}.md), Ann (https://www.notion.so/Ann-${id('7')}?pvs=21), Gone (${up}Gone%20${id('6')}.md)`
    await imported({
      [`${bob}.md`]: '',
      [`Ann ${id('7')}.md`]: '',
      [`${LOOT}_all.csv`]: `Name,Owner,Picture,Maker,Site\nSword,"${owner('')}",${enc(LOOT)}/${enc(`Sword ${id('1')}`)}/pic.png,${enc(bob)}.md,https://example.com/a`,
      [`${LOOT}/Sword ${id('1')}.md`]: `# Sword\n\nOwner: ${owner('../')}\nPicture: ${enc(`Sword ${id('1')}`)}/pic.png\nSite: https://example.com/a`,
      [`${LOOT}/Sword ${id('1')}/pic.png`]: 'png',
    })

    const links = '[[Bob, the (old)]], [[Ann]], Gone'
    expect(cells(LOOT_NOTE)[1]).toEqual(['[[Sword]]', links, '![[pic.png]]', '[[Bob, the (old)]]', 'https://example.com/a'])
    expect(properties('Campaign/Campaign/Loot/Sword.md')).toEqual({ Owner: links, Picture: '![[pic.png]]', Site: 'https://example.com/a' })
  })
})

describe('the properties of a row’s Note', () => {
  /** The Note of the one row of a database with this table and row page. */
  async function row(csv: string, page: string) {
    await imported({ [`${LOOT}_all.csv`]: csv, [`${LOOT}/Sword ${id('1')}.md`]: page })
    return 'Campaign/Campaign/Loot/Sword.md'
  }

  it('go from the lines under its heading to its front matter', async () => {
    const note = await row('Name,Price,Ran today,Full date\nSword,15 gp,No,"December 4, 2024 8:45 AM"', '# Sword\n\nPrice: 15 gp\nRan today: No\nFull date: December 4, 2024 8:45 AM\n\nSharp.\n\nPrice: ask Bob')

    expect(text(note)).toMatch(/^---\nnotion-id: 1{32}\nnotion-hash: [0-9a-f]{32}\nnotion-source: [0-9a-f]{16}\nPrice: 15 gp\nRan today: No\nFull date: December 4, 2024 8:45 AM\n---\n# Sword\n\nSharp\.\n\nPrice: ask Bob$/)
    expect(noteHash(text(note))).toBe(parseFrontMatter(text(note))!.properties[1].value)
  })

  it('leave the page’s own text alone, also when it looks like a property', async () => {
    const page = '# Sword\n\nPrice: too high\nWarning: sharp'
    const note = await row('Name,Price\nSword,', page)

    expect(body(note)).toBe(page)
    expect(properties(note)).toEqual({})
  })

  it('end at the first line that is none of the database’s', async () => {
    const note = await row('Name,Price,Weight\nSword,1 gp,2', '# Sword\n\nPrice: 1 gp\nWarning: sharp\nWeight: 2')

    expect(properties(note)).toEqual({ Price: '1 gp' })
    expect(body(note)).toBe('# Sword\n\nWarning: sharp\nWeight: 2')
  })

  it('take in a value of several lines whole', async () => {
    const note = await row('Name,Story,Price\nSword,"Old.\n\nPrice: high",1 gp', '# Sword\n\nStory: Old.\n\nPrice: high\nPrice: 1 gp\n\nSharp.')

    expect(properties(note)).toEqual({ Story: 'Old. Price: high', Price: '1 gp' })
    expect(body(note)).toBe('# Sword\n\nSharp.')
  })

  it('read back as written, whatever characters they hold', async () => {
    const values: Record<string, string> = { 'Damage: fire': '2d6: "hot" \\ cold', '# No': '[a, b]', '- dash': "'quoted'", Emoji: '🔥 #1', Plain: 'a: b', 'Say "x"': '--- ', Dots: '...' }
    const csv = `Name,${Object.keys(values).map((k) => `"${k.replaceAll('"', '""')}"`).join()}\nSword,${Object.values(values).map((v) => `"${v.replaceAll('"', '""')}"`).join()}`
    const note = await row(csv, `# Sword\n\n${Object.entries(values).map(([k, v]) => `${k}: ${v}`).join('\n')}\n\nSharp.`)

    expect(properties(note)).toEqual({ ...values, 'Say "x"': '---' })
    expect(body(note)).toBe('# Sword\n\nSharp.')
  })

  it('cannot take the place of the import’s own', async () => {
    const note = await row('Name,notion-id,Notion-Hash,notion-source\nSword,mine,x,y', '# Sword\n\nnotion-id: mine\nNotion-Hash: x\nnotion-source: y')

    expect(text(note)).toMatch(/^---\nnotion-id: 1{32}\nnotion-hash: [0-9a-f]{32}\nnotion-source: [0-9a-f]{16}\nnotion-id \(2\): mine\nNotion-Hash \(2\): x\nnotion-source \(2\): y\n---\n/)
    expect(noteHash(text(note))).toBe(parseFrontMatter(text(note))!.properties[1].value)
  })
})
