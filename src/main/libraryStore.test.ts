import { createServer, type Server } from 'node:http'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AddressInfo } from 'node:net'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { fivetools } from '../core/converters/fivetools'
import { improvedInitiative } from '../core/converters/improvedInitiative'
import { open5e } from '../core/converters/open5e'
import { aboleth, CC_BY, creaturePage, documentRecord, emberImp, recordedOpen5e } from '../core/converters/open5eV2Fixtures'
import { editLibrary, ensureLibraryFolder, LibraryStore, readImageSource, readMarkerTextureSource, readPickedFile } from './libraryStore'
import { conditionIconId } from '../core/conditions'
import { checkMarkerTexture } from '../core/markerTexture'
import { Session } from '../core/session'
import { fakeJpeg, fakePng, fakeWebp } from '../core/testing'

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
    expect(new LibraryStore(fresh).load()).toEqual({ folder: fresh, error: null, statBlocks: [], entryErrors: [], spells: [], spellErrors: [], featureTemplates: [], featureTemplateErrors: [], customConditions: [], fiveEIcons: {}, keptUploads: {}, lairActions: [], lairActionErrors: [] })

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

  describe('writing', () => {
    it('adds Stat Blocks safely: no temporary file is left and unknown fields are kept', () => {
      write([{ ...goblin, source: 'SRD' }], { license: 'CC-BY-4.0' })
      const store = new LibraryStore(folder)

      const result = store.addStatBlocks([{ ...goblin, ac: 12, homebrew: true }, { name: 'Nothing' }])

      expect(result.added).toEqual([{ id: 'goblin-copy', name: 'Goblin (copy)' }])
      expect(result.rejected).toHaveLength(1)
      expect(readJson()).toEqual({
        schemaVersion: 1,
        license: 'CC-BY-4.0',
        statBlocks: [
          { ...goblin, source: 'SRD' },
          { ...goblin, id: 'goblin-copy', name: 'Goblin (copy)', ac: 12, homebrew: true },
        ],
      })
      expect(readdirSync(folder)).toEqual(['library.json'])
      expect(store.load().statBlocks.map((s) => s.name)).toEqual(['Goblin', 'Goblin (copy)'])
    })

    it('edits and deletes a Stat Block, removing its stored Token Image with it', () => {
      mkdirSync(join(folder, 'images'))
      writeFileSync(join(folder, 'images', 'goblin.webp'), WEBP)
      write([{ ...goblin, image: 'images/goblin.webp', homebrew: true }])
      const store = new LibraryStore(folder)

      store.updateStatBlock('goblin', { ...goblin, hp: 12, image: 'images/goblin.webp' })
      expect(readJson().statBlocks).toEqual([{ ...goblin, hp: 12, image: 'images/goblin.webp', homebrew: true }])

      store.deleteStatBlock('goblin')
      expect(readJson().statBlocks).toEqual([])
      expect(existsSync(join(folder, 'images', 'goblin.webp'))).toBe(false)
    })

    it('leaves the file as it was when an edit is invalid', () => {
      write([goblin])
      const before = readFileSync(join(folder, 'library.json'), 'utf8')

      expect(() => new LibraryStore(folder).updateStatBlock('goblin', { ...goblin, hp: -1 })).toThrow('"hp"')
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)
    })

    it('duplicates a Stat Block with its own copy of the Token Image', () => {
      mkdirSync(join(folder, 'images'))
      writeFileSync(join(folder, 'images', 'goblin.webp'), WEBP)
      write([{ ...goblin, image: 'images/goblin.webp' }])
      const store = new LibraryStore(folder)

      const id = store.duplicateStatBlock('goblin')

      expect(id).toBe('goblin-copy')
      expect(readJson().statBlocks[1]).toEqual({ ...goblin, id: 'goblin-copy', name: 'Goblin (copy)', image: 'images/goblin-copy.webp' })
      expect(readFileSync(join(folder, 'images', 'goblin-copy.webp'))).toEqual(Buffer.from(WEBP))
      // Deleting the copy leaves the original's image alone.
      store.deleteStatBlock('goblin-copy')
      expect(existsSync(join(folder, 'images', 'goblin.webp'))).toBe(true)
    })

    it('applies the DM View\'s Library edits, answering with the id only for what it made or changed', () => {
      write([goblin])
      const store = new LibraryStore(folder)

      expect(store.apply({ type: 'duplicateStatBlock', statBlockId: 'goblin' })).toBe('goblin-copy')
      expect(store.apply({ type: 'createSpell', spell: { name: 'Fire Fan', shape: 'cone', size: 15 } })).toBe('fire-fan')
      expect(store.apply({ type: 'deleteStatBlock', statBlockId: 'goblin' })).toBeNull()
      expect(store.apply({ type: 'addCustomCondition', entry: { name: 'Hexed' } })).toBeNull()

      expect(store.load()).toMatchObject({ statBlocks: [{ id: 'goblin-copy' }], spells: [{ id: 'fire-fan' }], customConditions: [{ name: 'Hexed' }] })
      // A message the renderer made up is refused, not guessed at.
      expect(() => store.apply({ type: 'dropTables' } as never)).toThrow('Unknown Library edit: dropTables')
      expect(() => store.apply(null as never)).toThrow('Unknown Library edit: undefined')
    })

    it('adds, edits and deletes Spells safely, keeping the Stat Blocks and unknown fields', () => {
      write([goblin], { spells: [{ id: 'mist', name: 'Mist', shape: 'sphere', size: 20, homebrew: true }] })
      const store = new LibraryStore(folder)

      const id = store.addSpell({ name: 'Fire Fan', shape: 'cone', size: 15, damageType: 'fire' })
      store.updateSpell('mist', { name: 'Thick Mist', shape: 'sphere', size: 30, duration: 'Up to 1 minute' })

      expect(id).toBe('fire-fan')
      expect(readJson()).toEqual({
        schemaVersion: 1,
        statBlocks: [goblin],
        spells: [
          { id: 'mist', name: 'Thick Mist', shape: 'sphere', size: 30, duration: 'Up to 1 minute', homebrew: true },
          { id: 'fire-fan', name: 'Fire Fan', shape: 'cone', size: 15, damageType: 'fire' },
        ],
      })
      expect(readdirSync(folder)).toEqual(['library.json'])

      store.deleteSpell('mist')
      expect(store.load().spells.map((s) => s.name)).toEqual(['Fire Fan'])
    })

    it('leaves the file as it was when a Spell is invalid or its name is taken', () => {
      write([], { spells: [{ id: 'mist', name: 'Mist', shape: 'sphere', size: 20 }] })
      const before = readFileSync(join(folder, 'library.json'), 'utf8')
      const store = new LibraryStore(folder)

      expect(() => store.addSpell({ name: 'mist', shape: 'cube', size: 10 })).toThrow('already called')
      expect(() => store.updateSpell('mist', { name: 'Mist', shape: 'sphere', size: 0 })).toThrow('"size"')
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)
    })

    it('adds, edits and deletes Feature Templates, loading them with their place in the list', () => {
      write([goblin])
      const store = new LibraryStore(folder)
      const bite = { name: 'Bite', section: 'actions', template: 'Hit: {dmg:1d8+str} piercing damage.' }

      store.saveFeatureTemplate(null, bite)
      const claw = store.saveFeatureTemplate(null, { ...bite, name: 'Claw' })
      store.saveFeatureTemplate(claw, { ...bite, name: 'Big Claw' })
      expect(store.load().featureTemplates.map((t) => [t.index, t.name])).toEqual([
        [0, 'Bite'],
        [1, 'Big Claw'],
      ])

      store.deleteFeatureTemplate(store.load().featureTemplates[0].id)
      expect(readJson()).toEqual({ schemaVersion: 1, statBlocks: [goblin], featureTemplates: [{ ...bite, name: 'Big Claw' }] })
      expect(() => store.saveFeatureTemplate(null, { ...bite, template: '{atk}' })).toThrow('needs an ability')
    })
  })

  describe('Custom Conditions (ADR-0025)', () => {
    it('adds, edits and deletes them, and loads them with the Library', () => {
      write([goblin])
      const store = new LibraryStore(folder)
      store.addCustomCondition({ name: 'Hexed', description: 'Cursed' })
      store.addCustomCondition({ name: 'Blessed' })
      store.updateCustomCondition('blessed', '+1d4 to attacks and saves')
      expect(store.load().customConditions).toEqual([{ name: 'Hexed', description: 'Cursed' }, { name: 'Blessed', description: '+1d4 to attacks and saves' }])

      store.deleteCustomCondition('Hexed')
      expect(readJson()).toEqual({ schemaVersion: 1, statBlocks: [goblin], customConditions: [{ name: 'Blessed', description: '+1d4 to attacks and saves' }] })
    })

    it("takes in an opened Project's Custom Conditions, writing only when one is new", () => {
      write([goblin], { customConditions: [{ name: 'Hexed', description: 'Library text' }] })
      const store = new LibraryStore(folder)
      const before = readFileSync(join(folder, 'library.json'), 'utf8')
      const takeIn = (customConditions: object[]) => store.takeInProject({ projectName: 'Crypt', statBlocks: [], lairActions: [], customConditions } as Parameters<LibraryStore['takeInProject']>[0], { tokenImage: () => null })
      takeIn([{ name: 'Hexed', description: 'Project text' }])
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)

      takeIn([{ name: 'Hexed', description: 'Project text' }, { name: 'Marked' }])
      expect(store.load().customConditions).toEqual([{ name: 'Hexed', description: 'Library text' }, { name: 'Marked' }])
    })
  })

  describe('opening a Project (ADR-0036)', () => {
    const zaso = { id: 'zaso', name: 'Zaso Bogheart', size: 'medium' as const, ac: 13, hp: 40, speed: '30 ft.' }
    const small = { ...goblin, size: 'small' as const }
    const ART = fakeWebp(64, 64, 3)
    const images = new Map([['token-image-zaso', WEBP], ['token-image-chief', ART]])
    const tokenImage = (id: string) => images.get(id) ?? null
    const opened = (statBlocks: { statBlock: object; imageId?: string }[], extra: object = {}) =>
      ({ projectName: 'Crypt', statBlocks, lairActions: [], customConditions: [], ...extra }) as Parameters<LibraryStore['takeInProject']>[0]

    it('adds what the Library lacks with its Token Image in one write, and holds the clashes until resolved', () => {
      write([goblin])
      const store = new LibraryStore(folder)

      const intake = store.takeInProject(opened([{ statBlock: zaso, imageId: 'token-image-zaso' }, { statBlock: small }, { statBlock: { ...small, hp: 12 }, imageId: 'token-image-chief' }]), { tokenImage })

      expect([intake.statBlocks, intake.lairActions]).toEqual([1, 0])
      expect(intake.clashes.map((c) => [c.project.name, c.projectImage])).toEqual([['Goblin', ART]])
      expect(store.load().statBlocks.map((s) => [s.name, s.source, s.image, s.imageState])).toEqual([
        ['Goblin', undefined, undefined, 'none'],
        ['Zaso Bogheart', 'Project · Crypt', 'images/token-image-zaso.webp', 'ready'],
      ])

      const id = intake.clashes[0]!.id
      expect(store.resolveClashes({ [id]: 'keepBoth' })).toBe(1)
      expect(store.load().statBlocks.map((s) => [s.name, s.imageState])).toEqual([['Goblin', 'none'], ['Zaso Bogheart', 'ready'], ['Goblin (copy)', 'ready']])
      const after = readFileSync(join(folder, 'library.json'), 'utf8')
      expect(store.resolveClashes({ [id]: 'keepBoth' })).toBe(0)
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(after)
    })

    it('ignores choices for clashes of an earlier open, and applies those of the open it holds', () => {
      write([goblin])
      const store = new LibraryStore(folder)
      const first = store.takeInProject(opened([{ statBlock: { ...small, hp: 12 } }]), { tokenImage })
      const second = store.takeInProject(opened([{ statBlock: { ...small, hp: 20 } }]), { tokenImage })
      const before = readFileSync(join(folder, 'library.json'), 'utf8')

      expect(store.resolveClashes({ [first.clashes[0]!.id]: 'replace' })).toBe(0)
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)
      expect(store.resolveClashes({ [second.clashes[0]!.id]: 'replace', nonsense: 'replace' })).toBe(1)
      expect(store.load().statBlocks.map((s) => [s.name, s.hp])).toEqual([['Goblin', 20]])
    })

    it("shows the Library's image with a clash, and Replace keeps the replaced Stat Block's image file", () => {
      write([{ ...goblin, image: 'images/goblin.webp' }])
      mkdirSync(join(folder, 'images'))
      writeFileSync(join(folder, 'images', 'goblin.webp'), WEBP)
      const store = new LibraryStore(folder)

      const { clashes } = store.takeInProject(opened([{ statBlock: { ...small, hp: 12 }, imageId: 'token-image-chief' }]), { tokenImage })
      expect(clashes[0]!.libraryImage).toEqual(new Uint8Array(WEBP))
      store.resolveClashes({ [clashes[0]!.id]: 'replace' })

      expect(store.load().statBlocks.map((s) => [s.name, s.hp, s.image])).toEqual([['Goblin', 12, 'images/token-image-chief.webp']])
      expect(existsSync(join(folder, 'images', 'goblin.webp'))).toBe(true)
    })

    it("drops a Project Stat Block's own image field: only a Token Image's bytes give it one", () => {
      write([goblin])
      const store = new LibraryStore(folder)

      store.takeInProject(opened([{ statBlock: { ...zaso, image: 'images/goblin.webp' } }, { statBlock: { ...zaso, name: 'Bog Hag', image: 'https://example.com/x.png' } }]), { tokenImage })

      expect(store.load().statBlocks.map((s) => [s.name, s.image ?? null])).toEqual([['Goblin', null], ['Zaso Bogheart', null], ['Bog Hag', null]])
    })

    it('writes nothing when the Project adds nothing', () => {
      write([goblin], { customConditions: [{ name: 'Hexed' }] })
      const store = new LibraryStore(folder)
      const before = readFileSync(join(folder, 'library.json'), 'utf8')

      expect(store.takeInProject(opened([{ statBlock: small }], { customConditions: [{ name: 'Hexed', description: 'Project text' }] }), { tokenImage })).toEqual({ statBlocks: 0, lairActions: 0, clashes: [] })
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)
    })
  })

  describe('Condition Icons (ADR-0032)', () => {
    const HEX = fakeWebp(128, 128, 1)
    const OTHER = fakeWebp(128, 128, 2)
    const iconFiles = () => (existsSync(join(folder, 'condition-icons')) ? readdirSync(join(folder, 'condition-icons')).sort() : [])

    it("stores a Custom Condition's icon and a 5e replacement next to the Token Images, and hands them to the Session", () => {
      write([goblin], { customConditions: [{ name: 'Hexed' }] })
      const store = new LibraryStore(folder)
      store.setConditionIcon({ kind: 'custom', name: 'hexed' }, HEX)
      store.setConditionIcon({ kind: '5e', condition: 'prone' }, OTHER)

      expect(store.load()).toMatchObject({ customConditions: [{ name: 'Hexed', icon: conditionIconId(HEX) }], fiveEIcons: { prone: conditionIconId(OTHER) } })
      expect(iconFiles()).toEqual([`${conditionIconId(HEX)}.webp`, `${conditionIconId(OTHER)}.webp`].sort())
      expect(store.conditionIcons()).toEqual([
        { target: { kind: 'custom', name: 'Hexed' }, image: HEX },
        { target: { kind: '5e', condition: 'prone' }, image: OTHER },
      ])
    })

    it('replaces and removes an icon, deleting its image once nothing uses it', () => {
      write([goblin], { customConditions: [{ name: 'Hexed' }, { name: 'Marked' }] })
      const store = new LibraryStore(folder)
      store.setConditionIcon({ kind: 'custom', name: 'Hexed' }, HEX)
      store.setConditionIcon({ kind: 'custom', name: 'Marked' }, HEX)
      store.setConditionIcon({ kind: 'custom', name: 'Hexed' }, OTHER)
      expect(iconFiles()).toEqual([`${conditionIconId(HEX)}.webp`, `${conditionIconId(OTHER)}.webp`].sort())

      store.setConditionIcon({ kind: 'custom', name: 'Marked' }, null)
      expect(iconFiles()).toEqual([`${conditionIconId(OTHER)}.webp`])
      expect(store.load().customConditions).toEqual([{ name: 'Hexed', icon: conditionIconId(OTHER) }, { name: 'Marked' }])
    })

    it('goes back to the built-in 5e icon', () => {
      write([goblin])
      const store = new LibraryStore(folder)
      store.setConditionIcon({ kind: '5e', condition: 'prone' }, HEX)
      store.setConditionIcon({ kind: '5e', condition: 'prone' }, null)
      expect(store.load().fiveEIcons).toEqual({})
      expect(iconFiles()).toEqual([])
    })

    it("drops a Custom Condition's image when its × takes it off the list", () => {
      write([goblin], { customConditions: [{ name: 'Hexed' }] })
      const store = new LibraryStore(folder)
      store.setConditionIcon({ kind: 'custom', name: 'Hexed' }, HEX)
      store.deleteCustomCondition('Hexed')
      expect(iconFiles()).toEqual([])
    })

    it('refuses an icon for a Custom Condition it does not list, or one that is not WebP', () => {
      write([goblin])
      const store = new LibraryStore(folder)
      expect(() => store.setConditionIcon({ kind: 'custom', name: 'Hexed' }, HEX)).toThrow(/No Custom Condition/)
      expect(() => store.setConditionIcon({ kind: '5e', condition: 'prone' }, PNG)).toThrow(/WebP/)
      expect(iconFiles()).toEqual([])
    })

    it("takes in an opened Project's Custom Condition images the Library lacks, keeping its own where it has one", () => {
      write([goblin], { customConditions: [{ name: 'Hexed', icon: conditionIconId(HEX) }, { name: 'Blessed' }] })
      mkdirSync(join(folder, 'condition-icons'))
      writeFileSync(join(folder, 'condition-icons', `${conditionIconId(HEX)}.webp`), HEX)
      const store = new LibraryStore(folder)
      const project = new Map([[conditionIconId(OTHER), OTHER]])
      store.takeInProject(
        {
          projectName: 'Crypt',
          statBlocks: [],
          lairActions: [],
          customConditions: [
            { name: 'Hexed', icon: conditionIconId(OTHER) },
            { name: 'Blessed', icon: conditionIconId(OTHER) },
            { name: 'Marked', icon: conditionIconId(OTHER) },
          ],
        },
        { tokenImage: () => null, conditionIcon: (id) => project.get(id) ?? null },
      )

      expect(store.load().customConditions).toEqual([
        { name: 'Hexed', icon: conditionIconId(HEX) },
        { name: 'Blessed', icon: conditionIconId(OTHER) },
        { name: 'Marked', icon: conditionIconId(OTHER) },
      ])
      expect(readFileSync(join(folder, 'condition-icons', `${conditionIconId(OTHER)}.webp`))).toEqual(Buffer.from(OTHER))
    })

    it('reads an uploaded source up to 25 MB, and refuses a larger one', () => {
      const small = join(folder, 'hex.png')
      writeFileSync(small, PNG)
      expect(readImageSource(small)).toEqual(PNG)
      const big = join(folder, 'big.png')
      writeFileSync(big, '')
      truncateSync(big, 25 * 1024 * 1024 + 1)
      expect(() => readImageSource(big)).toThrow(/over 25 MB/)
    })
  })

  describe('Marker Textures (#286)', () => {
    const FLAMES = { png: fakePng(192, 16), frames: 3, layout: 'row' as const }
    const EMBERS = { png: fakePng(64, 32), frames: 2, layout: 'column' as const }
    const mist = { id: 'mist', name: 'Mist', shape: 'sphere' as const, size: 20 }
    const files = () => (existsSync(join(folder, 'marker-textures')) ? readdirSync(join(folder, 'marker-textures')).sort() : [])
    const fileOf = (upload: typeof FLAMES | typeof EMBERS) => `${checkMarkerTexture(upload).image}.png`

    it("saves, replaces and resets a damage type's texture, keeping only the images in use", () => {
      write([goblin], { homebrew: 'kept' })
      const store = new LibraryStore(folder)
      expect(store.markerTextures()).toEqual([])

      store.setMarkerTexture('fire', FLAMES)
      store.setMarkerTexture('acid', FLAMES)
      expect(readJson()).toMatchObject({ homebrew: 'kept', markerTextures: { fire: checkMarkerTexture(FLAMES), acid: checkMarkerTexture(FLAMES) } })
      expect(files()).toEqual([fileOf(FLAMES)])

      store.setMarkerTexture('fire', EMBERS)
      // Another app start reads them back from the folder.
      expect(new LibraryStore(folder).markerTextures()).toEqual([
        { target: { damageType: 'acid' }, ...FLAMES },
        { target: { damageType: 'fire' }, ...EMBERS },
      ])

      store.setMarkerTexture('acid', null)
      expect(files()).toEqual([fileOf(EMBERS)])
      store.setMarkerTexture('fire', null)
      expect(readJson().markerTextures).toEqual({ fire: { default: true }, acid: { default: true } })
      expect(store.markerTextures()).toEqual([{ target: { damageType: 'acid' }, default: true }, { target: { damageType: 'fire' }, default: true }])
      expect(files()).toEqual([])
    })

    it("saves, recolours and resets a built-in choice for a damage type, in place of an upload and back (#451)", () => {
      write([goblin], { homebrew: 'kept' })
      const store = new LibraryStore(folder)
      store.setMarkerTexture('thunder', FLAMES)
      store.setMarkerTexture('thunder', { builtIn: 'lightning' })
      expect(readJson()).toMatchObject({ homebrew: 'kept', markerTextures: { thunder: { builtIn: 'lightning' } } })

      store.setMarkerTexture('thunder', { builtIn: 'smoke', colour: '#9a45f0' })
      expect(new LibraryStore(folder).markerTextures()).toEqual([{ target: { damageType: 'thunder' }, builtIn: 'smoke', colour: '#9a45f0' }])
      store.setMarkerTexture('thunder', EMBERS)
      expect(readJson().markerTextures).toEqual({ thunder: checkMarkerTexture(EMBERS) })
      store.setMarkerTexture('thunder', { builtIn: 'fire' })
      store.setMarkerTexture('thunder', null)
      expect(readJson().markerTextures).toEqual({ thunder: { default: true } })

      expect(() => store.setMarkerTexture('thunder', { builtIn: 'sparkles' as 'fire' })).toThrow(/sparkles/)
      expect(readJson().markerTextures).toEqual({ thunder: { default: true } })
    })

    describe('an upload kept while a built-in one is chosen (#447)', () => {
      const flames = checkMarkerTexture(FLAMES)
      const chosen = (store: LibraryStore) => store.markerTexture({ damageType: 'thunder' })

      it('stays through built-in choices, their colours and the default, other clean-ups and a restart, and is chosen again', () => {
        write([])
        const store = new LibraryStore(folder)
        store.setMarkerTexture('thunder', FLAMES)
        expect(store.load().keptUploads).toEqual({})
        for (const texture of [{ builtIn: 'lightning' as const }, { builtIn: 'smoke' as const, colour: '#9a45f0' }, { default: true as const }]) {
          store.setMarkerTexture('thunder', texture)
          expect(readJson().markerTextures).toEqual({ thunder: { ...texture, upload: flames } })
          expect(chosen(store)).toEqual(texture)
          expect(store.load().keptUploads).toEqual({ thunder: flames })
        }
        // Each of these deletes the images nothing names.
        store.setMarkerTexture('acid', EMBERS)
        store.setMarkerTexture('acid', null)
        store.deleteSpell(store.addSpell({ name: 'Mist', shape: 'sphere', size: 20 }, EMBERS))
        expect(files()).toEqual([fileOf(FLAMES)])

        const restarted = new LibraryStore(folder)
        expect(restarted.load().keptUploads).toEqual({ thunder: flames })
        restarted.apply({ type: 'chooseKeptUpload', damageType: 'thunder' })
        expect(readJson().markerTextures.thunder).toEqual(flames)
        expect(chosen(restarted)).toEqual(FLAMES)
        expect(restarted.load().keptUploads).toEqual({})
      })

      it('gives way to a new upload, and goes with Back to default', () => {
        write([])
        const store = new LibraryStore(folder)
        store.setMarkerTexture('thunder', FLAMES)
        store.setMarkerTexture('thunder', { builtIn: 'lightning' })
        store.setMarkerTexture('thunder', EMBERS)
        expect(files()).toEqual([fileOf(EMBERS)])
        store.setMarkerTexture('thunder', { builtIn: 'lightning' })
        expect(store.load().keptUploads).toEqual({ thunder: checkMarkerTexture(EMBERS) })

        store.setMarkerTexture('thunder', null)
        expect(readJson().markerTextures).toEqual({ thunder: { default: true } })
        expect(files()).toEqual([])
        expect(store.load().keptUploads).toEqual({})
        expect(() => store.apply({ type: 'chooseKeptUpload', damageType: 'thunder' })).toThrow(/upload/)
      })

      it('is not offered when its image is missing or its entry wrong, and never stops the Library from loading', () => {
        write([], { markerTextures: { fire: { builtIn: 'smoke', upload: flames }, cold: { builtIn: 'smoke', upload: { ...flames, image: '../x' } }, acid: { builtIn: 'smoke', upload: 'x' } } })
        const store = new LibraryStore(folder)
        expect(store.load()).toMatchObject({ error: null, keptUploads: {} })
        expect(store.markerTexture({ damageType: 'cold' })).toEqual({ builtIn: 'smoke' })
        expect(() => store.apply({ type: 'chooseKeptUpload', damageType: 'fire' })).toThrow()
        expect(readJson().markerTextures.fire).toEqual({ builtIn: 'smoke', upload: flames })
      })

      it('is mended by uploading the same image again, as the app advises, when its file is damaged', () => {
        write([])
        const store = new LibraryStore(folder)
        store.setMarkerTexture('thunder', FLAMES)
        store.setMarkerTexture('thunder', { builtIn: 'smoke' })
        writeFileSync(join(folder, 'marker-textures', fileOf(FLAMES)), 'damaged')
        expect(() => store.chooseKeptUpload('thunder')).toThrow(/upload it again/)

        store.setMarkerTexture('thunder', FLAMES)
        expect(chosen(new LibraryStore(folder))).toEqual(FLAMES)
      })

      it("is not replaced by the open Project's while its own image is missing, or its built-in name unknown", () => {
        for (const entry of [flames, { builtIn: 'from-a-newer-app', upload: flames }]) {
          write([], { markerTextures: { thunder: entry } })
          const store = new LibraryStore(folder)
          const session = new Session()
          session.setMarkerTexture({ damageType: 'thunder' }, EMBERS)
          editLibrary(store, session, { type: 'setMarkerTexture', damageType: 'thunder', texture: { builtIn: 'smoke' } })
          expect(readJson().markerTextures).toEqual({ thunder: { builtIn: 'smoke', upload: flames } })
          expect(files()).toEqual([])

          // Once its image is back, it can be chosen again.
          mkdirSync(join(folder, 'marker-textures'), { recursive: true })
          writeFileSync(join(folder, 'marker-textures', fileOf(FLAMES)), FLAMES.png)
          editLibrary(store, session, { type: 'chooseKeptUpload', damageType: 'thunder' })
          expect(session.dmModel().markerTextures.damageTypes).toEqual({ thunder: flames })
          rmSync(join(folder, 'marker-textures'), { recursive: true })
        }
      })

      it("is drawn again in the open Project, also when it was only the Project's until the DM chose a built-in one", () => {
        write([])
        const session = new Session()
        session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
        session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 500, y: 500 }, sizeFt: 20, damageType: 'thunder' } })
        session.setMarkerTexture({ damageType: 'thunder' }, FLAMES)
        const opened = Session.load(session.save())
        const store = new LibraryStore(folder)
        opened.useLibraryMarkerTextures(store.markerTextures())

        editLibrary(store, opened, { type: 'setMarkerTexture', damageType: 'thunder', texture: { default: true } })
        expect(opened.dmModel().markerTextures.damageTypes).toEqual({})
        editLibrary(store, opened, { type: 'setMarkerTexture', damageType: 'thunder', texture: { builtIn: 'smoke' } })
        expect(opened.dmModel().markerTextures.damageTypes).toEqual({ thunder: { builtIn: 'smoke' } })
        expect(new LibraryStore(folder).load().keptUploads).toEqual({ thunder: flames })
        expect(files()).toEqual([fileOf(FLAMES)])

        const restarted = Session.load(opened.save())
        restarted.useLibraryMarkerTextures(store.markerTextures())
        editLibrary(store, restarted, { type: 'chooseKeptUpload', damageType: 'thunder' })
        expect(restarted.dmModel().markerTextures.damageTypes).toEqual({ thunder: flames })
        expect(restarted.markerTextureBytes(flames.image)).toEqual(FLAMES.png)
      })
    })

    it('ignores a built-in choice written wrong by hand (#451)', () => {
      write([], { markerTextures: { fire: { builtIn: 'sparkles' }, cold: { builtIn: 'smoke', colour: 'grey' }, sparkles: { builtIn: 'fire' } }, spells: [{ ...mist, texture: { builtIn: 'darkness' } }] })
      expect(new LibraryStore(folder).markerTextures()).toEqual([
        { target: { damageType: 'cold' }, builtIn: 'smoke' },
        { target: { spellId: 'mist' }, builtIn: 'darkness' },
      ])
    })

    it("saves a Spell with its own texture, keeps it through an edit, and goes back to its damage type's", () => {
      write([])
      const store = new LibraryStore(folder)
      const id = store.apply({ type: 'createSpell', spell: { name: 'Mist', shape: 'sphere', size: 20 }, texture: FLAMES })!
      const texture = checkMarkerTexture(FLAMES)
      expect(store.load().spells).toEqual([{ ...mist, texture }])
      expect(store.markerTextures()).toEqual([{ target: { spellId: id }, ...FLAMES }])

      store.apply({ type: 'updateSpell', spellId: id, spell: { name: 'Mist', shape: 'sphere', size: 30, texture } })
      expect(store.load().spells).toEqual([{ ...mist, size: 30, texture }])
      store.apply({ type: 'updateSpell', spellId: id, spell: { name: 'Mist', shape: 'sphere', size: 30, texture }, texture: EMBERS })
      expect(files()).toEqual([fileOf(EMBERS)])

      store.apply({ type: 'updateSpell', spellId: id, spell: { name: 'Mist', shape: 'sphere', size: 30, texture: { default: true } } })
      expect(store.load().spells).toEqual([{ ...mist, size: 30 }])
      expect(files()).toEqual([])
    })

    it("saves a Spell's built-in choice and colour, in place of an upload and back, and takes it off again (#452)", () => {
      write([])
      const store = new LibraryStore(folder)
      const spell = { name: 'Mist', shape: 'sphere' as const, size: 20 }
      const smoke = { builtIn: 'smoke' as const, colour: '#9a45f0' }
      const id = store.apply({ type: 'createSpell', spell: { ...spell, texture: smoke } })!
      expect(new LibraryStore(folder).markerTextures()).toEqual([{ target: { spellId: id }, ...smoke }])

      store.apply({ type: 'updateSpell', spellId: id, spell, texture: FLAMES })
      expect(store.load().spells).toEqual([{ ...mist, texture: checkMarkerTexture(FLAMES) }])
      store.apply({ type: 'updateSpell', spellId: id, spell: { ...spell, texture: { builtIn: 'darkness' } } })
      expect(store.load().spells).toEqual([{ ...mist, texture: { builtIn: 'darkness' } }])
      expect(files()).toEqual([])
      store.apply({ type: 'updateSpell', spellId: id, spell: { ...spell, texture: { default: true } } })
      expect(store.load().spells).toEqual([mist])
      expect(store.markerTextures()).toEqual([{ target: { spellId: id }, default: true }])
    })

    it('deletes the image with its Spell, but never a file it did not write', () => {
      write([])
      const store = new LibraryStore(folder)
      const id = store.addSpell({ name: 'Mist', shape: 'sphere', size: 20 }, FLAMES)
      writeFileSync(join(folder, 'marker-textures', 'my-original.png'), PNG)
      store.deleteSpell(id)
      expect(files()).toEqual(['my-original.png'])
    })

    it('keeps the image of a Spell it skipped, so mending the entry by hand brings it back', () => {
      write([], { spells: [{ ...mist, size: 'big', texture: checkMarkerTexture(FLAMES) }] })
      const store = new LibraryStore(folder)
      store.setMarkerTexture('fire', FLAMES)
      store.setMarkerTexture('fire', null)
      expect(files()).toEqual([fileOf(FLAMES)])
    })

    it('refuses what is no sprite sheet, writing nothing', () => {
      write([])
      const before = readFileSync(join(folder, 'library.json'), 'utf8')
      const store = new LibraryStore(folder)
      expect(() => store.setMarkerTexture('fire', { ...FLAMES, png: fakeJpeg(192, 16) })).toThrow(/PNG/)
      expect(() => store.setMarkerTexture('fire', { ...FLAMES, frames: 5 })).toThrow(/evenly/)
      expect(() => store.setMarkerTexture('sparkles' as 'fire', FLAMES)).toThrow(/damage type/)
      expect(() => store.addSpell({ name: 'Mist', shape: 'sphere', size: 20 }, { ...FLAMES, frames: 5 })).toThrow(/evenly/)
      expect(() => store.addSpell({ name: 'Mist', shape: 'sphere' }, FLAMES)).toThrow(/size/)
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)
      expect(files()).toEqual([])
    })

    it('leaves out a texture whose image is missing or not what the file says', () => {
      const texture = checkMarkerTexture(FLAMES)
      write([], { markerTextures: { fire: texture, cold: { ...texture, image: '../library' }, acid: { ...texture, frames: 5 } } })
      const store = new LibraryStore(folder)
      expect(store.markerTextures()).toEqual([])
      mkdirSync(join(folder, 'marker-textures'))
      writeFileSync(join(folder, 'marker-textures', `${texture.image}.png`), FLAMES.png)
      expect(store.markerTextures()).toEqual([{ target: { damageType: 'fire' }, ...FLAMES }])
    })

    describe('in the open Project, after a Library edit', () => {
      const fields = { name: 'Mist', shape: 'sphere' as const, size: 20 }
      const own = { spells: { mist: checkMarkerTexture(FLAMES) }, damageTypes: {} }
      /** A Project with a marker of the Spell "mist" that carries its texture, opened with this Library. */
      const openWith = (store: LibraryStore) => {
        const session = new Session()
        session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
        session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 500, y: 500 }, sizeFt: 20, spellId: 'mist', damageType: 'fire' } })
        session.setMarkerTexture({ spellId: 'mist' }, FLAMES)
        const opened = Session.load(session.save())
        opened.useLibraryMarkerTextures(store.markerTextures())
        return opened
      }
      const kept = (session: Session) => Session.load(session.save()).dmModel().markerTextures

      it("keeps the Project's copy when a Spell the Library has no texture for is edited", () => {
        write([], { spells: [mist] })
        const store = new LibraryStore(folder)
        const session = openWith(store)
        editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, text: 'Thick' } })
        expect(kept(session)).toEqual(own)
      })

      it("keeps the Project's copy when the image of the Library's texture is missing", () => {
        const texture = checkMarkerTexture(FLAMES)
        write([], { spells: [{ ...mist, texture }] })
        const store = new LibraryStore(folder)
        const session = openWith(store)
        editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, texture, text: 'Thick' } })
        expect(kept(session)).toEqual(own)
      })

      it('keeps the texture of a deleted Spell when a new one takes its name', () => {
        write([])
        const store = new LibraryStore(folder)
        store.addSpell(fields, FLAMES)
        const session = openWith(store)
        editLibrary(store, session, { type: 'deleteSpell', spellId: 'mist' })
        expect(editLibrary(store, session, { type: 'createSpell', spell: fields })).toBe('mist')
        expect(kept(session)).toEqual(own)
      })

      it("draws a Spell's new upload, and takes the Project's copy off with it when the DM goes back to its damage type's", () => {
        write([], { spells: [mist] })
        const store = new LibraryStore(folder)
        const session = openWith(store)
        editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: fields, texture: EMBERS })
        expect(kept(session).spells).toEqual({ mist: checkMarkerTexture(EMBERS) })
        editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, texture: { default: true } } })
        expect(kept(session).spells).toEqual({})
      })

      it("draws a Spell's built-in choice, and takes it off, the Project's copy too, when the DM goes back to its damage type's (#452)", () => {
        write([], { spells: [mist] })
        const store = new LibraryStore(folder)
        const session = openWith(store)
        const texture = { builtIn: 'smoke' as const, colour: '#35c94a' }
        editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, texture } })
        expect(kept(session).spells).toEqual({ mist: texture })
        editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, texture: { default: true } } })
        expect(kept(session).spells).toEqual({})
      })

      it("draws a damage type's upload or built-in choice, and takes it off when the DM goes back to the default", () => {
        write([])
        const store = new LibraryStore(folder)
        const session = openWith(store)
        editLibrary(store, session, { type: 'setMarkerTexture', damageType: 'fire', texture: EMBERS })
        expect(session.dmModel().markerTextures.damageTypes).toEqual({ fire: checkMarkerTexture(EMBERS) })
        editLibrary(store, session, { type: 'setMarkerTexture', damageType: 'fire', texture: { builtIn: 'cold', colour: '#35c94a' } })
        expect(session.dmModel().markerTextures.damageTypes).toEqual({ fire: { builtIn: 'cold', colour: '#35c94a' } })
        editLibrary(store, session, { type: 'setMarkerTexture', damageType: 'fire', texture: null })
        expect(session.dmModel().markerTextures).toEqual(own)
      })
    })

    describe('put back to default, with a Project that carries an earlier choice', () => {
      const fields = { name: 'Mist', shape: 'sphere' as const, size: 20 }
      const smoke = { builtIn: 'smoke' as const, colour: '#35c94a' }
      const none = { spells: {}, damageTypes: {} }
      /** An older Project with a marker of the Spell "mist" and one that deals fire, both drawn with their own texture. */
      const older = () => {
        const session = new Session()
        session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
        const marker = { kind: 'sphere' as const, origin: { x: 500, y: 500 }, sizeFt: 20, damageType: 'fire' as const }
        session.dispatch({ type: 'addEffectMarker', marker: { ...marker, spellId: 'mist' } })
        session.dispatch({ type: 'addEffectMarker', marker })
        session.setMarkerTexture({ spellId: 'mist' }, FLAMES)
        session.setMarkerTexture({ damageType: 'fire' }, smoke)
        return session.save()
      }
      const carried = { spells: { mist: checkMarkerTexture(FLAMES) }, damageTypes: { fire: smoke } }
      /** Opens it as a fresh start of the app does. */
      const open = (saved: Uint8Array) => {
        const session = Session.load(saved)
        session.useLibraryMarkerTextures(new LibraryStore(folder).markerTextures())
        return session
      }
      const textures = (session: Session) => session.dmModel().markerTextures

      it('comes from the Project only until the Library has a choice or a default put back', () => {
        write([], { spells: [mist] })
        expect(textures(open(older()))).toEqual(carried)
      })

      it('stays the default for a damage type whose choice, built-in or uploaded, was the Library\'s or only the Project\'s', () => {
        for (const chosen of [smoke, EMBERS, null]) {
          write([], { spells: [mist] })
          const store = new LibraryStore(folder)
          const session = open(older())
          if (chosen) editLibrary(store, session, { type: 'setMarkerTexture', damageType: 'fire', texture: chosen })
          editLibrary(store, session, { type: 'setMarkerTexture', damageType: 'fire', texture: null })
          expect(textures(session).damageTypes).toEqual({})
          expect(textures(open(older()))).toEqual({ ...carried, damageTypes: {} })
          // Another choice ends it.
          editLibrary(store, session, { type: 'setMarkerTexture', damageType: 'fire', texture: { builtIn: 'cold' } })
          expect(textures(open(older())).damageTypes).toEqual({ fire: { builtIn: 'cold' } })
        }
      })

      it('stays From damage type for a Spell the DM put back, also through later edits', () => {
        for (const own of [{ texture: smoke }, { texture: checkMarkerTexture(FLAMES) }]) {
          write([], { spells: [{ ...mist, ...own }] })
          const store = new LibraryStore(folder)
          const session = open(older())
          editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, texture: { default: true } } })
          expect(textures(session).spells).toEqual({})
          expect(store.load().spells).toEqual([mist])
          editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, text: 'Thick' } })
          expect(textures(open(older()))).toEqual({ ...carried, spells: {} })
          editLibrary(store, session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, texture: { builtIn: 'cold' } } })
          expect(textures(open(older())).spells).toEqual({ mist: { builtIn: 'cold' } })
        }
      })

      it("stays From damage type for a Spell whose texture was only the Project's, or that is new, when the DM says so", () => {
        write([], { spells: [mist] })
        const session = open(older())
        editLibrary(new LibraryStore(folder), session, { type: 'updateSpell', spellId: 'mist', spell: { ...fields, texture: { default: true } } })
        expect(textures(session).spells).toEqual({})
        expect(textures(open(older())).spells).toEqual({})

        write([])
        const fresh = open(older())
        editLibrary(new LibraryStore(folder), fresh, { type: 'createSpell', spell: { ...fields, texture: { default: true } } })
        expect(textures(fresh).spells).toEqual({})
        expect(textures(open(older())).spells).toEqual({})
      })

      it('stays away when both were put back', () => {
        write([], { markerTextures: { fire: { default: true } }, spells: [{ ...mist, texture: { default: true } }] })
        expect(textures(open(older()))).toEqual(none)
      })
    })

    it('notes on export that a texture stays behind, and an import back is still the same Spell', () => {
      write([])
      const store = new LibraryStore(folder)
      store.addSpell({ name: 'Mist', shape: 'sphere', size: 20 }, FLAMES)
      const { text, notes } = store.exportFile(fivetools)
      expect(notes).toEqual([{ label: 'Mist', message: 'Its own Marker Texture is left out' }])
      const file = fivetools.importFile(text)
      if (!file.ok) throw new Error(file.error)
      expect(store.importConverted(file.entries).skipped).toMatchObject([{ duplicate: 'already' }])
      expect(store.load().spells).toHaveLength(1)
    })

    it('reads a picked PNG, and refuses another kind of file or one over 25 MB', () => {
      const path = join(folder, 'flames.png')
      writeFileSync(path, FLAMES.png)
      expect(readMarkerTextureSource(path)).toEqual(FLAMES.png)
      writeFileSync(path, fakeWebp(192, 16))
      expect(() => readMarkerTextureSource(path)).toThrow(/PNG/)
      truncateSync(path, 25 * 1024 * 1024 + 1)
      expect(() => readMarkerTextureSource(path)).toThrow(/over 25 MB/)
    })
  })

  describe('import and export', () => {
    /** Imports one file, as picking a single file does, and returns its report. */
    const importOne = (store: LibraryStore, text: string) => {
      const [file] = store.importFiles(fivetools, [{ name: 'monsters.json', text }])
      if (!file!.ok) throw new Error(file!.error)
      return file!.report
    }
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

      const report = importOne(store, fivetoolsFile)

      expect(report).toEqual({
        added: [
          { index: 0, label: 'Goblin', id: 'goblin-copy', name: 'Goblin (copy)', notes: [] },
          { index: 1, label: 'Wolf', id: 'wolf', name: 'Wolf', notes: [] },
        ],
        filledIn: [],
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
      const twoGoblins = JSON.stringify({ monster: [9, 10].map((hp) => ({ name: 'Goblin', size: ['S'], ac: [13], hp: { average: hp }, speed: { walk: 30 } })) })

      const report = importOne(new LibraryStore(folder), twoGoblins)

      expect(report.added.map((a) => [a.id, a.name])).toEqual([
        ['goblin-copy-2', 'Goblin (copy 2)'],
        ['goblin-copy-3', 'Goblin (copy 3)'],
      ])
    })

    it('skips entries identical to what the Library holds and reports them as already there (ADR-0020)', () => {
      write([goblin])
      const store = new LibraryStore(folder)
      importOne(store, fivetoolsFile)
      const before = readJson()

      const report = importOne(store, fivetoolsFile)

      expect(report).toEqual({
        added: [],
        filledIn: [],
        skipped: [
          { index: 0, label: 'Goblin', reason: 'Already in the Library', duplicate: 'already' },
          { index: 1, label: 'Wolf', reason: 'Already in the Library', duplicate: 'already' },
          { index: 2, label: 'Ghost', reason: 'Has no usable AC' },
        ],
      })
      expect(readJson()).toEqual(before)
    })

    it('reports an identical entry that fills in a missing source as "Already in the Library, source added" (ADR-0023)', () => {
      write([goblin])
      const sourced = JSON.stringify({ monster: [{ name: 'Goblin', size: ['S'], ac: [15], hp: { average: 7 }, speed: { walk: 30 }, source: 'MM', page: 166 }] })

      const report = importOne(new LibraryStore(folder), sourced)

      expect(report).toEqual({ added: [], filledIn: [], skipped: [{ index: 0, label: 'Goblin', reason: 'Already in the Library, source added', duplicate: 'sourceAdded' }] })
      expect(readJson().statBlocks).toEqual([{ ...goblin, source: 'MM · p. 166' }])
    })

    describe('several files at once (ADR-0020)', () => {
      const monster = (name: string, hp: number, extra: object = {}) => ({ name, size: ['M'], ac: [12], hp: { average: hp }, speed: { walk: 30 }, ...extra })
      const fiveToolsFile = (...monsters: object[]) => JSON.stringify({ monster: monsters })

      it('adds every file in name order, each file in its own order, and reports per file', () => {
        write([])
        const store = new LibraryStore(folder)

        const report = store.importFiles(fivetools, [
          { name: 'bestiary-mm.json', text: fiveToolsFile(monster('Orc', 15), monster('Ogre', 59)) },
          { name: 'bestiary-ai.json', text: fiveToolsFile(monster('Wolf', 11)) },
          { name: 'bestiary-dmg.json', text: fiveToolsFile(monster('Bat', 1), monster('Ape', 19)) },
        ])

        expect(readJson().statBlocks.map((s: { name: string }) => s.name)).toEqual(['Wolf', 'Bat', 'Ape', 'Orc', 'Ogre'])
        expect(report.map((f) => [f.name, f.ok && f.report.added.map((a) => a.name)])).toEqual([
          ['bestiary-ai.json', ['Wolf']],
          ['bestiary-dmg.json', ['Bat', 'Ape']],
          ['bestiary-mm.json', ['Orc', 'Ogre']],
        ])
      })

      it('reports a file that is not JSON or not this format with its error, and imports the others', () => {
        write([])
        const store = new LibraryStore(folder)

        const report = store.importFiles(fivetools, [
          { name: 'b.json', text: '{' },
          { name: 'a.json', text: fiveToolsFile(monster('Wolf', 11)) },
          { name: 'c.json', text: fiveToolsFile(monster('Orc', 15)) },
        ])

        expect(report[1]).toEqual({ name: 'b.json', ok: false, error: expect.stringContaining('not valid JSON') })
        expect(report.map((f) => f.ok)).toEqual([true, false, true])
        expect(readJson().statBlocks.map((s: { name: string }) => s.name)).toEqual(['Wolf', 'Orc'])
      })

      it('adds nothing when the same file comes in again, also after a Reload stored its images', () => {
        write([])
        const store = new LibraryStore(folder)
        const file = { name: 'bestiary.json', text: fiveToolsFile(monster('Wolf', 11, { tokenUrl: 'https://example.com/wolf.png' }), monster('Orc', 15)) }
        store.importFiles(fivetools, [file])
        store.storePreparedImage('wolf', WEBP)
        const before = readJson()

        const report = store.importFiles(fivetools, [file, { ...file, name: 'bestiary copy.json' }])

        expect(readJson()).toEqual(before)
        for (const f of report) expect(f.ok && f.report).toEqual({
          added: [],
          filledIn: [],
          skipped: [
            { index: 0, label: 'Wolf', reason: 'Already in the Library', duplicate: 'already' },
            { index: 1, label: 'Orc', reason: 'Already in the Library', duplicate: 'already' },
          ],
        })
      })

      it('adds a homebrew Goblin with other stats as a copy, from a file imported in the same go', () => {
        write([])
        const store = new LibraryStore(folder)

        const report = store.importFiles(fivetools, [
          { name: 'homebrew.json', text: fiveToolsFile(monster('Goblin', 20)) },
          { name: 'bestiary.json', text: fiveToolsFile(monster('Goblin', 7)) },
        ])

        expect(report.map((f) => f.ok && f.report.added.map((a) => [a.label, a.name]))).toEqual([[['Goblin', 'Goblin']], [['Goblin', 'Goblin (copy)']]])
        expect(readJson().statBlocks.map((s: { name: string; hp: number }) => [s.name, s.hp])).toEqual([
          ['Goblin', 7],
          ['Goblin (copy)', 20],
        ])
      })

      it('reports a file that could not be read, and imports the others', () => {
        write([])
        writeFileSync(join(folder, 'wolf.json'), fiveToolsFile(monster('Wolf', 11)))

        const report = new LibraryStore(folder).importFiles(fivetools, [join(folder, 'missing.json'), join(folder, 'wolf.json')].map(readPickedFile))

        expect(report).toEqual([
          { name: 'missing.json', ok: false, error: expect.stringContaining('Could not read the file') },
          { name: 'wolf.json', ok: true, report: expect.objectContaining({ added: [expect.objectContaining({ name: 'Wolf' })] }) },
        ])
        expect(readJson().statBlocks.map((s: { name: string }) => s.name)).toEqual(['Wolf'])
      })

      it('changes nothing and throws when the Library is unusable', () => {
        writeFileSync(join(folder, 'library.json'), '{')
        expect(() => new LibraryStore(folder).importFiles(fivetools, [{ name: 'a.json', text: fiveToolsFile(monster('Wolf', 11)) }])).toThrow('not valid JSON')
        expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe('{')
      })
    })

    it('exports the whole Library or chosen Stat Blocks', () => {
      write([goblin, { ...goblin, id: 'orc', name: 'Orc' }])
      const store = new LibraryStore(folder)
      const names = (text: string) => JSON.parse(text).monster.map((m: { name: string }) => m.name)

      expect(names(store.exportFile(fivetools).text)).toEqual(['Goblin', 'Orc'])
      expect(names(store.exportFile(fivetools, ['orc']).text)).toEqual(['Orc'])
    })

    describe('Spells (ADR-0028)', () => {
      const spellFile = JSON.stringify({
        spell: [
          { name: 'Acid Wave', source: 'HB', range: { type: 'line', distance: { type: 'feet', amount: 60 } }, duration: [{ type: 'instant' }], entries: ['A wave of acid, {@damage 6d6} acid damage.'] },
          { name: 'Shield', source: 'XPHB', range: { type: 'point', distance: { type: 'self' } }, duration: [{ type: 'timed', duration: { type: 'round', amount: 1 } }], entries: ['A barrier.'] },
          { name: 'Fireball', source: 'XPHB', page: 274, range: { type: 'point', distance: { type: 'feet', amount: 150 } }, duration: [{ type: 'instant' }], entries: ['A 20-foot-radius Sphere, 8d6 Fire damage.'], damageInflict: ['fire'] },
          { name: 'Cloudkill', source: 'HB', duration: [{ type: 'timed', duration: { type: 'minute', amount: 10 }, concentration: true }], entries: ['A 20-foot-radius sphere of poisonous fog.'] },
        ],
      })

      it('adds the spells as Spells, with or without an area, and reports what is already there', () => {
        write([goblin])
        const store = new LibraryStore(folder)

        const report = importOne(store, spellFile)

        expect(report).toEqual({
          added: [
            { index: 0, label: 'Acid Wave', kind: 'spell', id: 'acid-wave', name: 'Acid Wave', notes: [] },
            { index: 1, label: 'Shield', kind: 'spell', id: 'shield', name: 'Shield', notes: [] },
            { index: 2, label: 'Fireball', kind: 'spell', id: 'fireball', name: 'Fireball', notes: [] },
          ],
          filledIn: [],
          skipped: [{ index: 3, label: 'Cloudkill', kind: 'spell', reason: 'Already in the Library', duplicate: 'already' }],
        })
        expect(store.load().spells).toEqual([
          { id: 'acid-wave', name: 'Acid Wave', range: 'Self (60-ft line)', shape: 'line', size: 60, width: 5, damageType: 'acid', duration: 'Instantaneous', text: 'A wave of acid, 6d6 acid damage.', source: 'HB' },
          { id: 'shield', name: 'Shield', range: 'Self', duration: '1 round', text: 'A barrier.', source: 'XPHB' },
          { id: 'fireball', name: 'Fireball', range: '150 ft', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'A 20-foot-radius Sphere, 8d6 Fire damage.', source: 'XPHB · p. 274' },
        ])
        expect(store.load().statBlocks.map((s) => s.id)).toEqual(['goblin'])
      })

      it('fills in the details of Spells an older version imported, and says which (#488)', () => {
        const old = { id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, width: 5, damageType: 'acid', duration: 'Instantaneous', text: 'A wave of acid, 6d6 acid damage.', source: 'HB' }
        write([], { spells: [old] })
        const store = new LibraryStore(folder)
        const wave = { ...JSON.parse(spellFile).spell[0], level: 3, time: [{ number: 1, unit: 'action' }] }

        const report = importOne(store, JSON.stringify({ spell: [wave] }))

        expect(report).toEqual({ added: [], filledIn: [{ index: 0, label: 'Acid Wave', id: 'acid-wave', filled: ['level', 'castingTime', 'range'] }], skipped: [] })
        expect(store.load().spells).toEqual([{ ...old, level: 3, castingTime: '1 action', range: 'Self (60-ft line)' }])
      })

      const ownSpells = [
        { id: 'acid-wave', name: 'Acid Wave', shape: 'line', size: 60, width: 10, damageType: 'acid', duration: 'Instantaneous', text: 'A 60-foot line that is 10 feet wide.\nIt burns.', source: 'HB' },
        { id: 'mist', name: 'Mist', shape: 'cube', size: 20 },
        { id: 'storm-pillar', name: 'Storm Pillar', shape: 'cylinder', size: 10, damageType: 'lightning', duration: 'Up to 1 minute', concentration: true, text: 'Lightning crackles.' },
        { id: 'frost-fan', name: 'Frost Fan', shape: 'cone', size: 30, damageType: 'cold', duration: 'Until dispelled' },
        { id: 'fireball', name: 'Fireball', shape: 'sphere', size: 40, damageType: 'fire', duration: '1 hour', text: 'A big one.' },
        { id: 'ember-burst', name: 'Ember Burst', level: 3, castingTime: '1 a', range: '150 feet', save: 'Dexterity', shape: 'sphere', size: 20, damageType: 'fire', text: 'Embers fly.' },
        { id: 'guiding-touch', name: 'Guiding Touch', level: 0, castingTime: '1 action', range: 'Touch', duration: 'Conc, 1 min', text: 'It sheds light in a 10-foot radius.' },
        { id: 'hum', name: 'Hum' },
      ]

      it.each([
        ['5etools', fivetools],
        ['Open5e', open5e],
        ['Improved Initiative', improvedInitiative],
      ])('exports Spells next to the Stat Blocks as %s, and importing that file again finds every one already in the Library', (_, converter) => {
        // A Goblin with ability scores, which every format can hold, so the Stat Block comes back the same too.
        const abilities = { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }
        write([{ ...goblin, abilities }], { spells: ownSpells })
        const store = new LibraryStore(folder)
        const before = readJson()

        const [file] = store.importFiles(converter, [{ name: 'library.json', text: store.exportFile(converter).text }])

        if (!file!.ok) throw new Error(file!.error)
        expect(file!.report.added).toEqual([])
        expect(file!.report.skipped.map((s) => [s.label, s.kind, s.reason])).toEqual([
          ['Goblin', undefined, 'Already in the Library'],
          ...ownSpells.map((s) => [s.name, 'spell', 'Already in the Library']),
        ])
        expect(readJson()).toEqual(before)
      })

      it('exports only the chosen Stat Blocks, without Spells, when the DM chooses', () => {
        write([goblin], { spells: ownSpells })
        expect(JSON.parse(new LibraryStore(folder).exportFile(fivetools, ['goblin']).text).spell).toBeUndefined()
      })
    })
  })

  describe('import from Open5e on the web (ADR-0021)', () => {
    const page1 = 'https://api.open5e.com/v2/creatures/?format=json&document__key=srd-2014&limit=100'
    const page2 = `${page1}&page=2`
    const source = 'SRD 5.1 · CC-BY-4.0, via Open5e'
    /** Recorded answers: the document list with the SRD, and the SRD's pages; a test drops page 2 to make it fail. */
    const recorded = (): Record<string, unknown> => ({
      'https://api.open5e.com/v2/documents/?format=json': creaturePage([documentRecord('srd-2014', 'System Reference Document 5.1', 'Wizards of the Coast', [CC_BY])], 1),
      'https://api.open5e.com/v2/creatures/?format=json&document__key=srd-2014&limit=1': creaturePage([aboleth], 325),
      'https://api.open5e.com/v2/spells/?format=json&document__key=srd-2014&limit=1': creaturePage([], 3),
      [page1]: creaturePage([aboleth, { name: 'Broken' }], 3, page2),
      [page2]: creaturePage([emberImp], 3),
      'https://api.open5e.com/v2/spells/?format=json&document__key=srd-2014&limit=100': creaturePage(
        [
          { key: 'srd_acid-wave', name: 'Acid Wave', desc: 'A 60-foot line of acid.', casting_time: 'action', duration: 'instantaneous', concentration: false, damage_types: ['acid'], document: { key: 'srd-2014', name: 'System Reference Document 5.1' } },
          { key: 'srd_shield', name: 'Shield', desc: 'A barrier.', casting_time: 'reaction', duration: '1 round', concentration: false, document: { key: 'srd-2014', name: 'System Reference Document 5.1' } },
          { key: 'srd_fireball', name: 'Fireball', desc: 'Boom.', casting_time: 'action', duration: 'instantaneous', concentration: false, shape_type: 'sphere', shape_size: 20, shape_size_unit: 'feet', damage_types: ['fire'], document: { key: 'srd-2014', name: 'System Reference Document 5.1' } },
        ],
        3,
      ),
    })
    /** A store that has listed the documents, as the dialog does before it offers any. */
    const listedStore = async (responses: Record<string, unknown> = recorded()) => {
      const store = new LibraryStore(folder, recordedOpen5e(responses).fetch)
      await store.open5eDocuments()
      return store
    }
    const statBlocks = () => readJson().statBlocks as { name: string; source?: string; hp: number }[]

    it('adds every creature of the document, each with the source of the listed document, and reports per entry like a file import', async () => {
      write([goblin])
      const store = await listedStore()
      const progress: number[] = []

      const report = await store.importOpen5eDocument('srd-2014', { onProgress: ({ loaded }) => progress.push(loaded) })

      expect(report).toEqual({
        added: [
          { index: 0, label: 'Aboleth', id: 'aboleth', name: 'Aboleth', notes: [] },
          { index: 2, label: 'Ember Imp', id: 'ember-imp', name: 'Ember Imp', notes: [] },
        ],
        filledIn: [],
        skipped: [{ index: 1, label: 'Broken', reason: expect.stringContaining('size') }],
      })
      expect(progress).toEqual([0, 2, 3])
      expect(statBlocks().map((s) => [s.name, s.source])).toEqual([
        ['Goblin', undefined],
        ['Aboleth', source],
        ['Ember Imp', source],
      ])
    })

    it('refuses a document it has not listed, changing nothing', async () => {
      write([goblin])
      const before = readFileSync(join(folder, 'library.json'), 'utf8')

      await expect(new LibraryStore(folder, recordedOpen5e(recorded()).fetch).importOpen5eDocument('srd-2014')).rejects.toThrow('not one Open5e listed')
      await expect((await listedStore()).importOpen5eDocument('tob')).rejects.toThrow('not one Open5e listed')
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)
    })

    it('adds nothing when imported again, and an entry the DM edited comes in as a copy', async () => {
      write([])
      const store = await listedStore()
      await store.importOpen5eDocument('srd-2014')

      const again = await store.importOpen5eDocument('srd-2014')
      expect(again.added).toEqual([])
      expect(again.skipped.map((s) => [s.label, s.reason])).toEqual([
        ['Aboleth', 'Already in the Library'],
        ['Broken', expect.stringContaining('size')],
        ['Ember Imp', 'Already in the Library'],
      ])

      store.updateStatBlock('aboleth', { ...store.load().statBlocks[0], hp: 150 })
      const afterEdit = await store.importOpen5eDocument('srd-2014')
      expect(afterEdit.added.map((a) => a.name)).toEqual(['Aboleth (copy)'])
      expect(statBlocks().map((s) => [s.name, s.hp])).toEqual([
        ['Aboleth', 150],
        ['Ember Imp', 10],
        ['Aboleth (copy)', 135],
      ])
    })

    it('leaves the Library unchanged when a page fails, and a retry then imports the whole document', async () => {
      write([goblin])
      const before = readFileSync(join(folder, 'library.json'), 'utf8')
      const responses = recorded()
      delete responses[page2]
      const store = await listedStore(responses)

      await expect(store.importOpen5eDocument('srd-2014')).rejects.toThrow('Open5e answered 404')
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)

      responses[page2] = recorded()[page2]
      const retry = await store.importOpen5eDocument('srd-2014')
      expect(retry.added.map((a) => a.name)).toEqual(['Aboleth', 'Ember Imp'])
    })

    it('leaves the Library unchanged when cancelled part way', async () => {
      write([goblin])
      const before = readFileSync(join(folder, 'library.json'), 'utf8')
      const cancel = new AbortController()
      const store = await listedStore()

      const download = store.importOpen5eDocument('srd-2014', { signal: cancel.signal, onProgress: ({ loaded }) => loaded > 0 && cancel.abort() })

      await expect(download).rejects.toThrow()
      expect(readFileSync(join(folder, 'library.json'), 'utf8')).toBe(before)
    })

    it('lists the documents through the same fetch', async () => {
      const store = new LibraryStore(folder, recordedOpen5e(recorded()).fetch)

      expect(await store.open5eDocuments()).toEqual([expect.objectContaining({ key: 'srd-2014', creatureCount: 325, spellCount: 3, source })])
    })

    it("adds a document's spells as Spells with the document's source, with or without an area (ADR-0028)", async () => {
      write([goblin])
      const store = await listedStore()

      const report = await store.importOpen5eDocument('srd-2014', {}, 'spells')

      expect(report).toEqual({
        added: [
          { index: 0, label: 'Acid Wave', kind: 'spell', id: 'acid-wave', name: 'Acid Wave', notes: [] },
          { index: 1, label: 'Shield', kind: 'spell', id: 'shield', name: 'Shield', notes: [] },
          { index: 2, label: 'Fireball', kind: 'spell', id: 'fireball', name: 'Fireball', notes: [] },
        ],
        filledIn: [],
        skipped: [],
      })
      expect(readJson().spells).toEqual([
        { id: 'acid-wave', name: 'Acid Wave', castingTime: '1 action', shape: 'line', size: 60, width: 5, damageType: 'acid', duration: 'Instantaneous', text: 'A 60-foot line of acid.', source },
        { id: 'shield', name: 'Shield', castingTime: '1 reaction', duration: '1 round', text: 'A barrier.', source },
        { id: 'fireball', name: 'Fireball', castingTime: '1 action', shape: 'sphere', size: 20, damageType: 'fire', duration: 'Instantaneous', text: 'Boom.', source },
      ])
      expect(statBlocks().map((s) => s.name)).toEqual(['Goblin'])

      // The same document again has nothing to add.
      const before = readJson()
      expect((await store.importOpen5eDocument('srd-2014', {}, 'spells')).skipped.map((s) => s.duplicate)).toEqual(['already', 'already', 'already'])
      expect(readJson()).toEqual(before)
    })
  })
})
