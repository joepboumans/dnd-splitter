import { createServer, type Server } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { fivetools } from '../core/converters/fivetools'
import { ensureLibraryFolder, LibraryStore } from './libraryStore'

const goblin = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }
/** The smallest file that looks like a WebP to the store. */
const WEBP = new Uint8Array([...new TextEncoder().encode('RIFF'), 4, 0, 0, 0, ...new TextEncoder().encode('WEBPVP8 ')])
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3])

describe('LibraryStore', () => {
  let folder: string
  let server: Server
  let base: string

  beforeAll(async () => {
    server = createServer((req, res) => {
      if (req.url === '/goblin.png') res.writeHead(200, { 'content-type': 'image/png' }).end(Buffer.from(PNG))
      else res.writeHead(404).end()
    })
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  })
  afterAll(() => new Promise<void>((done) => server.close(() => done())))
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-library-'))
  })
  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  const write = (statBlocks: object[], extra: object = {}) =>
    writeFileSync(join(folder, 'library.json'), JSON.stringify({ schemaVersion: 1, statBlocks, ...extra }))
  const readJson = () => JSON.parse(readFileSync(join(folder, 'library.json'), 'utf8'))

  it('sets up an empty Library in an empty folder, and leaves an existing one alone', () => {
    const fresh = join(folder, 'new')
    ensureLibraryFolder(fresh)
    expect(new LibraryStore(fresh).load()).toEqual({ folder: fresh, error: null, statBlocks: [], entryErrors: [] })

    write([goblin])
    ensureLibraryFolder(folder)
    expect(new LibraryStore(folder).load().statBlocks).toHaveLength(1)
  })

  it('reports an unusable file without throwing', () => {
    writeFileSync(join(folder, 'library.json'), '{')
    expect(new LibraryStore(folder).load()).toMatchObject({ error: expect.stringContaining('not valid JSON'), statBlocks: [] })

    rmSync(join(folder, 'library.json'))
    expect(new LibraryStore(folder).load().error).toContain('Could not read')
  })

  it('tells which images are ready, pending or missing', () => {
    mkdirSync(join(folder, 'images'))
    writeFileSync(join(folder, 'images', 'goblin.webp'), WEBP)
    write([
      { ...goblin, image: 'images/goblin.webp' },
      { ...goblin, id: 'url', image: `${base}/goblin.png` },
      { ...goblin, id: 'local', image: 'art/x.png' },
      { ...goblin, id: 'gone', image: 'images/gone.webp' },
      { ...goblin, id: 'plain' },
    ])

    expect(new LibraryStore(folder).load().statBlocks.map((s) => [s.id, s.imageState])).toEqual([
      ['goblin', 'ready'],
      ['url', 'pending'],
      ['local', 'pending'],
      ['gone', 'missing'],
      ['plain', 'none'],
    ])
  })

  it('downloads a URL image, then stores the prepared WebP and rewrites the entry', async () => {
    write([{ ...goblin, image: `${base}/goblin.png`, source: 'mine' }], { note: 'kept' })
    const store = new LibraryStore(folder)

    expect(await store.imageSource('goblin')).toEqual(PNG)
    store.storePreparedImage('goblin', WEBP)

    expect(readFileSync(join(folder, 'images', 'goblin.webp'))).toEqual(Buffer.from(WEBP))
    expect(readJson()).toEqual({ schemaVersion: 1, note: 'kept', statBlocks: [{ ...goblin, image: 'images/goblin.webp', source: 'mine' }] })
    expect(store.load().statBlocks[0].imageState).toBe('ready')
    expect(store.imageBytes('goblin')).toEqual(WEBP)
  })

  it('reads a local image that still needs preparing', async () => {
    mkdirSync(join(folder, 'art'))
    writeFileSync(join(folder, 'art', 'g.png'), PNG)
    write([{ ...goblin, image: 'art/g.png' }])

    expect(await new LibraryStore(folder).imageSource('goblin')).toEqual(PNG)
  })

  it('fails a dead URL with a clear message and keeps the URL', async () => {
    write([{ ...goblin, image: `${base}/missing.png` }])
    const store = new LibraryStore(folder)

    await expect(store.imageSource('goblin')).rejects.toThrow(/Could not download .* 404/)
    expect(readJson().statBlocks[0].image).toBe(`${base}/missing.png`)
  })

  it('fails an unreachable server', async () => {
    write([{ ...goblin, image: 'http://127.0.0.1:1/goblin.png' }])

    await expect(new LibraryStore(folder).imageSource('goblin')).rejects.toThrow(/Could not download/)
  })

  it('refuses to store anything but WebP', () => {
    write([goblin])

    expect(() => new LibraryStore(folder).storePreparedImage('goblin', PNG)).toThrow('WebP')
    expect(existsSync(join(folder, 'images'))).toBe(false)
  })

  describe('import and export', () => {
    /** A small hand-made 5etools file: a Goblin that clashes with the Library's, a new Wolf, and a broken entry. */
    const fivetoolsFile = JSON.stringify({
      monster: [
        { name: 'Goblin', size: ['S'], ac: [13], hp: { average: 9, formula: '2d6 + 2' }, speed: { walk: 30 } },
        { name: 'Wolf', size: ['M'], ac: [13], hp: { average: 11, formula: '2d8 + 2' }, speed: { walk: 40 }, tokenUrl: 'https://example.com/wolf.png' },
        { name: 'Ghost', size: ['M'], hp: { average: 45 }, speed: { walk: 0 } },
      ],
    })

    it('adds imported Stat Blocks, as copies when the name is taken, and reports what was skipped', () => {
      write([goblin], { note: 'kept' })
      const store = new LibraryStore(folder)

      const report = store.importFile(fivetools, fivetoolsFile)

      expect(report).toEqual({
        added: [
          { index: 0, label: 'Goblin', id: 'goblin-copy', name: 'Goblin (copy)', notes: [] },
          { index: 1, label: 'Wolf', id: 'wolf', name: 'Wolf', notes: [] },
        ],
        skipped: [{ index: 2, label: 'Ghost', reason: 'Has no usable AC' }],
      })
      expect(readJson().note).toBe('kept')
      expect(store.load().statBlocks.map((s) => [s.id, s.name, s.hp, s.imageState])).toEqual([
        ['goblin', 'Goblin', 7, 'none'],
        ['goblin-copy', 'Goblin (copy)', 9, 'none'],
        ['wolf', 'Wolf', 11, 'pending'],
      ])
    })

    it('numbers further copies, also within one file', () => {
      write([goblin, { ...goblin, id: 'goblin-copy', name: 'Goblin (copy)' }])
      const twoGoblins = JSON.stringify({ monster: [0, 1].map(() => ({ name: 'Goblin', size: ['S'], ac: [13], hp: { average: 9 }, speed: { walk: 30 } })) })

      const report = new LibraryStore(folder).importFile(fivetools, twoGoblins)

      expect(report.added.map((a) => [a.id, a.name])).toEqual([
        ['goblin-copy-2', 'Goblin (copy 2)'],
        ['goblin-copy-3', 'Goblin (copy 3)'],
      ])
    })

    it('changes nothing when the import file or the Library is unusable', () => {
      write([goblin])
      const store = new LibraryStore(folder)
      expect(() => store.importFile(fivetools, '{')).toThrow('not valid JSON')

      writeFileSync(join(folder, 'library.json'), '{')
      expect(() => store.importFile(fivetools, fivetoolsFile)).toThrow('not valid JSON')
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe('{')
    })

    it('exports the whole Library or chosen Stat Blocks', () => {
      write([goblin, { ...goblin, id: 'orc', name: 'Orc' }])
      const store = new LibraryStore(folder)
      const names = (text: string) => JSON.parse(text).monster.map((m: { name: string }) => m.name)

      expect(names(store.exportFile(fivetools).text)).toEqual(['Goblin', 'Orc'])
      expect(names(store.exportFile(fivetools, ['orc']).text)).toEqual(['Orc'])
    })
  })
})
