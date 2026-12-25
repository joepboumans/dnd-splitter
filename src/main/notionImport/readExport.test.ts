import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, strToU8, zipSync, type Zippable } from 'fflate'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotesStore } from '../notesStore'
import { importNotionExport } from './index'
import { readExport } from './readExport'

// These tests work the disk, which can take over the usual 5 s when the whole machine is busy.
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 })

/** The size of every file read in one go: such a read blocks the app, and fails over 2 GiB. */
const wholeReads = vi.hoisted((): number[] => [])
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const readFileSync = (...args: Parameters<typeof fs.readFileSync>) => {
    const read = fs.readFileSync(...args)
    wholeReads.push(read.length)
    return read
  }
  return { ...fs, readFileSync }
})

const UUID = '0b8f1c2e-1111-4222-8333-444455556666'
const A = 'a'.repeat(32)
const B = 'b'.repeat(32)

/**
 * Both made by Python's zipfile, which shares no code with ours: a part with `Campaign <A>.md` ("# Campaign") and
 * `Campaign <A>/map.png` ("PNG"), stored in an outer zip.
 */
// Written to a pipe, so no file's size stands before it, only after it ("data descriptors").
const STREAMED =
  'UEsDBBQACAAAAAAAIVoAAAAAAAAAAAAAAAA2AAAARXhwb3J0LTBiOGYxYzJlLTExMTEtNDIyMi04MzMzLTQ0NDQ1NTU1NjY2Ni1QYXJ0LTEuemlwUEsDBBQACAAIAAAAIVoAAAAAAAAAAAAAAABYAAAARXhwb3J0LTBiOGYxYzJlLTExMTEtNDIyMi04MzMzLTQ0NDQ1NTU1NjY2Ni9DYW1wYWlnbiBhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYS5tZFNWcE7MLUjMTM8DAFBLBwjk/VBGDAAAAAoAAABQSwMEFAAIAAgAAAAhWgAAAAAAAAAAAAAAAF0AAABFeHBvcnQtMGI4ZjFjMmUtMTExMS00MjIyLTgzMzMtNDQ0NDU1NTU2NjY2L0NhbXBhaWduIGFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhL21hcC5wbmcL8HMHAFBLBwgaQb8VBQAAAAMAAABQSwECFAMUAAgACAAAACFa5P1QRgwAAAAKAAAAWAAAAAAAAAAAAAAAgAEAAAAARXhwb3J0LTBiOGYxYzJlLTExMTEtNDIyMi04MzMzLTQ0NDQ1NTU1NjY2Ni9DYW1wYWlnbiBhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYS5tZFBLAQIUAxQACAAIAAAAIVoaQb8VBQAAAAMAAABdAAAAAAAAAAAAAACAAZIAAABFeHBvcnQtMGI4ZjFjMmUtMTExMS00MjIyLTgzMzMtNDQ0NDU1NTU2NjY2L0NhbXBhaWduIGFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhL21hcC5wbmdQSwUGAAAAAAIAAgARAQAAIgEAAAAAUEsHCPtpQSFJAgAASQIAAFBLAQIUAxQACAAAAAAAIVr7aUEhSQIAAEkCAAA2AAAAAAAAAAAAAACAAQAAAABFeHBvcnQtMGI4ZjFjMmUtMTExMS00MjIyLTgzMzMtNDQ0NDU1NTU2NjY2LVBhcnQtMS56aXBQSwUGAAAAAAEAAQBkAAAArQIAAAAA'
// Every size and offset in its Zip64 field, as in a zip over 4 GB.
const ZIP64 =
  'UEsDBC0AAAAAAAAAIVrDGkPi//////////82ABQARXhwb3J0LTBiOGYxYzJlLTExMTEtNDIyMi04MzMzLTQ0NDQ1NTU1NjY2Ni1QYXJ0LTEuemlwAQAQAM0CAAAAAAAAzQIAAAAAAABQSwMELQAAAAgAAAAhWuT9UEb//////////1gAFABFeHBvcnQtMGI4ZjFjMmUtMTExMS00MjIyLTgzMzMtNDQ0NDU1NTU2NjY2L0NhbXBhaWduIGFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhLm1kAQAQAAoAAAAAAAAADAAAAAAAAABTVnBOzC1IzEzPAwBQSwMELQAAAAgAAAAhWhpBvxX//////////10AFABFeHBvcnQtMGI4ZjFjMmUtMTExMS00MjIyLTgzMzMtNDQ0NDU1NTU2NjY2L0NhbXBhaWduIGFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhL21hcC5wbmcBABAAAwAAAAAAAAAFAAAAAAAAAAvwcwcAUEsBAi0DLQAAAAgAAAAhWuT9UEb//////////1gAFAAAAAAAAAAAAIABAAAAAEV4cG9ydC0wYjhmMWMyZS0xMTExLTQyMjItODMzMy00NDQ0NTU1NTY2NjYvQ2FtcGFpZ24gYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWEubWQBABAACgAAAAAAAAAMAAAAAAAAAFBLAQItAy0AAAAIAAAAIVoaQb8V//////////9dABwAAAAAAAAAAACAAf////9FeHBvcnQtMGI4ZjFjMmUtMTExMS00MjIyLTgzMzMtNDQ0NDU1NTU2NjY2L0NhbXBhaWduIGFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhYWFhL21hcC5wbmcBABgAAwAAAAAAAAAFAAAAAAAAAJYAAAAAAAAAUEsGBiwAAAAAAAAALQAtAAAAAAAAAAAAAgAAAAAAAAACAAAAAAAAAEEBAAAAAAAAKgEAAAAAAABQSwYHAAAAAGsCAAAAAAAAAQAAAFBLBQYAAAAAAgACAEEBAAAqAQAAAABQSwECLQMtAAAAAAAAACFawxpD4v//////////NgAUAAAAAAAAAAAAgAEAAAAARXhwb3J0LTBiOGYxYzJlLTExMTEtNDIyMi04MzMzLTQ0NDQ1NTU1NjY2Ni1QYXJ0LTEuemlwAQAQAM0CAAAAAAAAzQIAAAAAAABQSwYGLAAAAAAAAAAtAC0AAAAAAAAAAAABAAAAAAAAAAEAAAAAAAAAeAAAAAAAAAA1AwAAAAAAAFBLBgcAAAAArQMAAAAAAAABAAAAUEsFBgAAAAABAAEAeAAAADUDAAAAAA=='

let around: string
let work: string
let folder: string

const save = (bytes: Uint8Array, name = 'export.zip') => {
  writeFileSync(join(around, name), bytes)
  return join(around, name)
}
const part = (files: Record<string, string | Uint8Array>) =>
  zipSync(Object.fromEntries(Object.entries(files).map(([path, data]) => [`Export-${UUID}/${path}`, typeof data === 'string' ? strToU8(data) : data])))
const partName = (n: number) => `Export-${UUID}-Part-${n}.zip`
/** Bytes that don't compress, the same every run. */
const noise = (length: number) => {
  let x = 1
  return Uint8Array.from({ length }, () => (x = (x * 48271) % 2147483647) & 255)
}

/** The export's files, those that are images and attachments (kept on disk) apart. */
async function read(zipPath: string) {
  const all = await readExport(zipPath, work)
  return {
    entries: Object.fromEntries(all.flatMap((e) => ('bytes' in e ? [[e.path, strFromU8(e.bytes)]] : []))),
    attachments: Object.fromEntries(all.flatMap((e) => ('file' in e ? [[e.path, new Uint8Array(readFileSync(e.file))]] : []))),
  }
}

beforeEach(() => {
  around = mkdtempSync(join(tmpdir(), 'dnd-splitter-notion-read-'))
  work = join(around, 'work')
  folder = join(around, 'Notes')
  mkdirSync(work)
  mkdirSync(folder)
})
afterEach(() => rmSync(around, { recursive: true, force: true }))

describe('reading a Notion export', () => {
  it('reads pages and database tables, and puts every other file on disk instead of in memory', async () => {
    const image = noise(700_000)
    const zip = save(
      zipSync({
        [partName(1)]: part({ [`Top ${A}.md`]: '# Top', [`Top ${A}/Foes ${B}_all.csv`]: 'Name', [`Top ${A}/readme.md`]: 'an attached file', 'index.html': '<ul>' }),
        [partName(2)]: part({ [`Top ${A}/../../map.png`]: image, [`Top ${A}/empty.txt`]: '' }),
      }),
    )

    const { entries, attachments } = await read(zip)

    expect(entries).toEqual({ [`Top ${A}.md`]: '# Top', [`Top ${A}/Foes ${B}_all.csv`]: 'Name' })
    expect(Object.keys(attachments)).toEqual([`Top ${A}/readme.md`, `Top ${A}/../../map.png`, `Top ${A}/empty.txt`])
    expect(Buffer.compare(attachments[`Top ${A}/../../map.png`], image)).toBe(0)
    expect(attachments[`Top ${A}/empty.txt`]).toHaveLength(0)
    // On disk under names of our own, whatever path the zip holds.
    expect(readdirSync(around).sort()).toEqual(['Notes', 'export.zip', 'work'])
  })

  it.each([
    ['compressed parts', 6],
    ['stored parts', 0],
  ] as const)('reads %s, and leaves a zip attached to a page as it is', async (_what, level) => {
    const attached = part({ 'inside.md': 'x' })
    const files: Zippable = { [partName(1)]: [part({ [`Top ${A}.md`]: '# Top', [`Top ${A}/more.zip`]: attached }), { level }] }

    const { entries, attachments } = await read(save(zipSync(files)))

    expect(Object.keys(entries)).toEqual([`Top ${A}.md`])
    expect(attachments[`Top ${A}/more.zip`]).toEqual(attached)
  })

  it.each([
    ['a zip written as a stream, whose sizes come after its files', STREAMED],
    ['a Zip64 zip, as one over 4 GB is', ZIP64],
  ])('reads %s', async (_what, base64) => {
    const { entries, attachments } = await read(save(Buffer.from(base64, 'base64')))

    expect(entries).toEqual({ [`Campaign ${A}.md`]: '# Campaign' })
    expect(attachments).toEqual({ [`Campaign ${A}/map.png`]: new Uint8Array(strToU8('PNG')) })
  })

  it('reads the parts beside a picked part too, when the outer zip was already unpacked', async () => {
    const first = save(part({ [`Top ${A}.md`]: '# Top' }), partName(1))
    save(part({ [`Top ${A}/Bob ${B}.md`]: '# Bob' }), partName(2))
    save(part({ 'other.md': '' }), partName(1).replace('0b8f1c2e', '99999999'))

    expect(Object.keys((await read(first)).entries).sort()).toEqual([`Top ${A}.md`, `Top ${A}/Bob ${B}.md`])
  })
})

describe('an export with a part missing', () => {
  const inside = (...numbers: number[]) => save(zipSync(Object.fromEntries(numbers.map((n) => [partName(n), part({ [`Top ${A}/Page ${String(n).repeat(32)}.md`]: 'x' })]))))
  const beside = (...numbers: number[]) => numbers.map((n) => save(part({ [`Top ${A}/Page ${String(n).repeat(32)}.md`]: 'x' }), partName(n)))[0]

  it.each([
    ['in the zip, a gap', () => inside(1, 3), 2],
    ['in the zip, no first part', () => inside(2, 3), 1],
    ['next to the picked part, a gap', () => beside(4, 1, 2), 3],
    ['next to the picked part, no first part', () => beside(2), 1],
  ])('is refused, naming the part, and writes nothing: %s', async (_what, zip, missing) => {
    await expect(importNotionExport(new NotesStore(folder), zip(), { work })).rejects.toThrow(new RegExp(`Part ${missing} of this export is missing.*nothing was imported`))

    expect(readdirSync(folder)).toEqual([])
    expect(existsSync(work)).toBe(false)
  })
})

describe('importing an export of several parts', () => {
  it('resolves links and images from one part to another', async () => {
    const zip = save(
      zipSync({
        [partName(1)]: part({ [`Top ${A}.md`]: `[Bob](Top%20${A}/Bob%20${B}.md) ![map](Top%20${A}/map.png)` }),
        [partName(2)]: part({ [`Top ${A}/Bob ${B}.md`]: '# Bob' }),
        [partName(3)]: part({ [`Top ${A}/map.png`]: 'PNG' }),
      }),
    )

    expect(await importNotionExport(new NotesStore(folder), zip, { work })).toMatchObject({ summary: { folder: 'Top', added: 2 } })

    expect(readFileSync(join(folder, 'Top/Top.md'), 'utf8')).toContain('[[Bob]] ![[map.png]]')
    expect(readFileSync(join(folder, 'Top/Top/map.png'), 'utf8')).toBe('PNG')
  })
})

describe('importing a damaged export', () => {
  const whole = () =>
    zipSync({
      [partName(1)]: [part({ [`Top ${A}.md`]: '# Top', [`Top ${A}/map.png`]: noise(5000) }), { level: 0 }],
      [partName(2)]: [part({ [`Top ${A}/Bob ${B}.md`]: '# Bob' }), { level: 0 }],
    })
  const flipped = (at: number) => {
    const bytes = whole()
    bytes[at] ^= 0xff
    return bytes
  }

  it.each([
    ['cut off half way', () => whole().slice(0, 3000)],
    // The first part's own ending is then the file's ending.
    ['cut off right after its first part', () => whole().slice(0, Buffer.from(whole()).indexOf(partName(2)) - 30)],
    ['cut off just before its end', () => whole().slice(0, -5)],
    ['with a changed byte in an image', () => flipped(3000)],
  ])('refuses a zip %s, says so, and leaves no Notes and no temporary files', async (_what, bytes) => {
    const zip = save(bytes())

    await expect(importNotionExport(new NotesStore(folder), zip, { work })).rejects.toThrow(/damaged or cut off.*nothing was imported/i)

    expect(readdirSync(folder)).toEqual([])
    expect(existsSync(work)).toBe(false)
  })
})

describe('importing a big attachment', () => {
  it('never reads it whole, first when it copies it, then when it compares it, so its size does not matter', async () => {
    const map = noise(5_000_000)
    const zip = save(part({ [`Top ${A}.md`]: `![](Top%20${A}/map.png)`, [`Top ${A}/map.png`]: map }))
    const store = new NotesStore(folder)
    wholeReads.length = 0

    await importNotionExport(store, zip, { work })
    expect(await importNotionExport(store, zip, { work })).toMatchObject({ summary: { added: 0, updated: 0 } })

    expect(Math.max(0, ...wholeReads)).toBeLessThan(100_000)
    expect(readdirSync(join(folder, 'Top/Top'))).toEqual(['map.png'])
    expect(Buffer.compare(readFileSync(join(folder, 'Top/Top/map.png')), map)).toBe(0)
  })
})

describe('the progress of an import', () => {
  it('climbs from 0 to 1 while other work gets its turn, and cleans up its temporary files', async () => {
    const pages = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`Top ${A}/Page ${i.toString(16).padStart(32, '0')}.md`, `# ${i}`]))
    const zip = save(zipSync({ [partName(1)]: part({ [`Top ${A}.md`]: '# Top', [`Top ${A}/map.png`]: noise(700_000), ...pages }) }))
    const seen: number[] = []
    let turns = 0
    let other = setImmediate(function turn() {
      turns++
      other = setImmediate(turn)
    })

    await importNotionExport(new NotesStore(folder), zip, { work, onProgress: (fraction) => seen.push(fraction) })
    clearImmediate(other)
  console.log("TURNS", turns)

    expect(readFileSync(join(folder, 'Top/Top/map.png'))).toHaveLength(700_000)

    expect(seen[0]).toBe(0)
    expect(seen.at(-1)).toBe(1)
    expect(seen).toEqual([...new Set(seen)].sort((a, b) => a - b))
    expect(seen.length).toBeGreaterThan(10)
    // One message per percent at most, however many files there are.
    expect(seen.length).toBeLessThanOrEqual(101)
    expect(turns).toBeGreaterThan(5)
    expect(existsSync(work)).toBe(false)
  })
})
