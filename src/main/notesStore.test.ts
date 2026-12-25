import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotesStore } from './notesStore'

let folder: string
let store: NotesStore

function put(path: string, text: string) {
  mkdirSync(dirname(join(folder, path)), { recursive: true })
  writeFileSync(join(folder, path), text)
}
const text = (path: string) => readFileSync(join(folder, path), 'utf8')

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-'))
  store = new NotesStore(folder)
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe('the Notes folder', () => {
  it('lists every file and folder, sorted, leaving out hidden ones like .obsidian and .trash', () => {
    put('Session 1.md', '')
    put('NPCs/Bob.md', '')
    put('maps/cave.png', '')
    put('.obsidian/app.json', '{}')
    put('.trash/Old.md', '')

    expect(store.list()).toEqual([
      { path: 'maps', folder: true },
      { path: 'maps/cave.png', folder: false },
      { path: 'NPCs', folder: true },
      { path: 'NPCs/Bob.md', folder: false },
      { path: 'Session 1.md', folder: false },
    ])
  })

  it('reads and writes a Note', () => {
    put('Loot.md', 'gold')
    expect(store.read('Loot.md')).toBe('gold')

    store.write('Loot.md', 'gold, a +1 dagger')

    expect(text('Loot.md')).toBe('gold, a +1 dagger')
  })

  it('leaves no temporary file behind when a Note cannot be written', () => {
    // Nothing can be renamed over a folder; on Windows a read-only Note fails the same way.
    store.createFolder('Loot.md')

    expect(() => store.write('Loot.md', 'gold')).toThrow()

    expect(readdirSync(folder)).toEqual(['Loot.md'])
  })

  it('creates a Note and a folder, refusing ones that already exist', () => {
    store.createFolder('NPCs')
    store.createNote('NPCs/Bob.md')

    expect(text('NPCs/Bob.md')).toBe('')
    expect(() => store.createNote('NPCs/Bob.md')).toThrow(/already/)
    expect(() => store.createFolder('NPCs')).toThrow(/already/)
  })

  it('refuses any path outside the Notes folder', () => {
    writeFileSync(join(dirname(folder), 'outside.md'), 'secret')

    for (const call of [
      () => store.read('../outside.md'),
      () => store.read(join(dirname(folder), 'outside.md')),
      () => store.write('../escape.md', 'x'),
      () => store.createNote('a/../../escape.md'),
      () => store.move('../outside.md', 'in.md'),
      () => store.trash(''),
    ]) {
      expect(call).toThrow(/outside the Notes folder/)
    }
    expect(existsSync(join(dirname(folder), 'escape.md'))).toBe(false)
  })

  it('takes a name that only starts with two dots, like ..draft.md', () => {
    store.createNote('..draft.md', 'idea')
    store.createNote('NPCs/..old/Bob.md')

    expect(store.read('..draft.md')).toBe('idea')
    expect(text('NPCs/..old/Bob.md')).toBe('')
  })

  it('deletes a Note or folder into .trash at the Notes folder root, and moving it back undoes that with its links intact', () => {
    put('NPCs/Bob.md', '# Bob')
    put('Session 1.md', 'Met [[Bob]].')

    expect(store.trash('NPCs/Bob.md')).toBe('.trash/Bob.md')
    expect(text('.trash/Bob.md')).toBe('# Bob')
    expect(existsSync(join(folder, 'NPCs/Bob.md'))).toBe(false)
    expect(text('Session 1.md')).toBe('Met [[Bob]].')

    store.move('.trash/Bob.md', 'NPCs/Bob.md')
    expect(text('NPCs/Bob.md')).toBe('# Bob')
    expect(text('Session 1.md')).toBe('Met [[Bob]].')

    expect(store.trash('NPCs')).toBe('.trash/NPCs')
    expect(text('.trash/NPCs/Bob.md')).toBe('# Bob')
  })

  it('gives a deleted item a free name when .trash already holds one by that name', () => {
    put('Old.md', 'first')
    put('a/Old.md', 'second')
    put('b/Old.md', 'third')
    put('Maps/x.png', '')
    put('c/Maps/y.png', '')

    expect(store.trash('Old.md')).toBe('.trash/Old.md')
    expect(store.trash('a/Old.md')).toBe('.trash/Old 1.md')
    expect(store.trash('b/Old.md')).toBe('.trash/Old 2.md')
    expect(store.trash('Maps')).toBe('.trash/Maps')
    expect(store.trash('c/Maps')).toBe('.trash/Maps 1')
    expect(text('.trash/Old 1.md')).toBe('second')
  })
})

describe('renaming and moving', () => {
  it('renames a Note and rewrites the links to it in other Notes', () => {
    put('NPCs/Sildar Hallwinter.md', '# Sildar')
    put('Session 1.md', 'Met [[Sildar Hallwinter#Quest|Sildar]] and [him](NPCs/Sildar%20Hallwinter.md).')
    put('Untouched.md', 'Nothing here')

    store.move('NPCs/Sildar Hallwinter.md', 'NPCs/Sildar.md')

    expect(text('NPCs/Sildar.md')).toBe('# Sildar')
    expect(existsSync(join(folder, 'NPCs/Sildar Hallwinter.md'))).toBe(false)
    expect(text('Session 1.md')).toBe('Met [[Sildar#Quest|Sildar]] and [him](NPCs/Sildar.md).')
  })

  it('moves a folder with its Notes, rewriting links to each and the moved Notes’ own relative links', () => {
    put('NPCs/Bob.md', '[map](../maps/cave.png)')
    put('maps/cave.png', '')
    put('Session 1.md', '[[NPCs/Bob]]')

    store.move('NPCs', 'Towns/Phandalin/NPCs')

    expect(text('Session 1.md')).toBe('[[Towns/Phandalin/NPCs/Bob]]')
    expect(text('Towns/Phandalin/NPCs/Bob.md')).toBe('[map](../../../maps/cave.png)')
  })

  it('refuses to move onto an existing file', () => {
    put('A.md', 'a')
    put('B.md', 'b')

    expect(() => store.move('A.md', 'B.md')).toThrow(/already/)
    expect(text('B.md')).toBe('b')
  })
})

describe('watching the open Note', () => {
  it('tells when the Note changes on disk', async () => {
    put('Open.md', 'v1')
    const changed = vi.fn()
    const stop = store.watch('Open.md', changed)

    writeFileSync(join(folder, 'Open.md'), 'v2 from Obsidian')
    await vi.waitFor(() => expect(changed).toHaveBeenCalledWith('v2 from Obsidian'), { timeout: 3000 })
    stop()
  })
})

describe('Open in Obsidian', () => {
  it("is offered only when the Notes folder is a vault, and opens the Note by its full path", () => {
    put('NPCs/Bob the Barkeep.md', '')
    expect(store.obsidianUri('NPCs/Bob the Barkeep.md')).toBeNull()
    put('.obsidian/app.json', '{}')
    expect(store.obsidianUri('NPCs/Bob the Barkeep.md')).toBe(`obsidian://open?path=${encodeURIComponent(join(folder, 'NPCs/Bob the Barkeep.md'))}`)
    expect(() => store.obsidianUri('../elsewhere.md')).toThrow(/outside/)
  })
})

describe('adding a dropped or pasted file (#326)', () => {
  const bytes = (s: string) => new TextEncoder().encode(s)

  it('saves it in the folder under its own name, or with a number when the name is taken, never overwriting', () => {
    put('maps/map.png', 'old')
    put('maps/map 1.png', 'older')

    expect(store.addFile('maps', 'map.png', bytes('new'))).toBe('maps/map 2.png')
    expect(store.addFile('', 'handout.pdf', bytes('pdf'))).toBe('handout.pdf')
    expect(text('maps/map.png')).toBe('old')
    expect(text('maps/map 1.png')).toBe('older')
    expect(text('maps/map 2.png')).toBe('new')
    expect(text('handout.pdf')).toBe('pdf')
  })

  it('saves it under a name its link works with, numbered after the fix when that is taken (#333)', () => {
    put('maps/Map (21x29).png', 'old')

    expect(store.addFile('maps', 'Map [21x29].png', bytes('new'))).toBe('maps/Map (21x29) 1.png')
    expect(store.addFile('', 'Note #2 ^a|b.pdf', bytes('pdf'))).toBe('Note 2 ab.pdf')
    expect(text('maps/Map (21x29).png')).toBe('old')
    expect(text('maps/Map (21x29) 1.png')).toBe('new')
  })

  it('copies files picked on the computer into a folder under free names, never overwriting (#331)', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-'))
    try {
      writeFileSync(join(outside, 'map.png'), 'picked map')
      writeFileSync(join(outside, 'Letter.pdf'), 'picked letter')
      put('maps/map.png', 'old')

      expect(await store.copyFiles('maps', [join(outside, 'map.png'), join(outside, 'Letter.pdf')])).toEqual({ added: ['maps/map 1.png', 'maps/Letter.pdf'], failed: [] })
      expect(text('maps/map.png')).toBe('old')
      expect(text('maps/map 1.png')).toBe('picked map')
      expect(text('maps/Letter.pdf')).toBe('picked letter')
      expect((await store.copyFiles('..', [join(outside, 'map.png')])).failed).toEqual([expect.stringMatching(/^map\.png: .*outside/)])
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('keeps and reports the files it copied when a later one fails (#331)', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'dnd-splitter-picked-'))
    try {
      writeFileSync(join(outside, 'map.png'), 'picked map')
      writeFileSync(join(outside, 'Letter.pdf'), 'picked letter')

      const r = await store.copyFiles('', [join(outside, 'map.png'), join(outside, 'gone.pdf'), join(outside, 'Letter.pdf')])
      expect(r.added).toEqual(['map.png', 'Letter.pdf'])
      expect(r.failed).toEqual([expect.stringMatching(/^gone\.pdf: /)])
      expect(text('map.png')).toBe('picked map')
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('refuses a folder outside the Notes folder, or a name that is a path', () => {
    for (const call of [
      () => store.addFile('..', 'x.png', bytes('x')),
      () => store.addFile(dirname(folder), 'x.png', bytes('x')),
      () => store.addFile('', '../x.png', bytes('x')),
      () => store.addFile('', '..', bytes('x')),
      () => store.addFile('maps', 'sub/x.png', bytes('x')),
    ]) {
      expect(call).toThrow()
    }
    expect(existsSync(join(dirname(folder), 'x.png'))).toBe(false)
  })

  it('opens only files inside the Notes folder', () => {
    put('handout.pdf', 'pdf')
    expect(store.openablePath('handout.pdf')).toBe(realpathSync(join(folder, 'handout.pdf')))
    expect(() => store.openablePath('../elsewhere.pdf')).toThrow(/outside/)
  })

  it('opens documents and media, never a program, script or shortcut', () => {
    for (const name of ['Map.PDF', 'notes.txt', 'song.mp3', 'clip.mp4', 'loot.xlsx', 'pack.zip', 'cave.webp']) {
      put(name, 'x')
      expect(() => store.openablePath(name)).not.toThrow()
    }
    for (const name of ['payload.exe', 'run.bat', 'x.cmd', 'x.ps1', 'x.vbs', 'x.js', 'x.msi', 'x.scr', 'x.lnk', 'x.url', 'x.hta', 'x.jar', 'x.reg', 'x.sh', 'noext']) {
      put(name, 'x')
      expect(() => store.openablePath(name)).toThrow("This kind of file can't be opened from a Note")
    }
  })

  it('refuses a symlink in the folder that points outside it, for opening, adding and writing', () => {
    const outside = mkdtempSync(join(tmpdir(), 'dnd-splitter-outside-'))
    try {
      writeFileSync(join(outside, 'secret.pdf'), 'x')
      // A junction: Windows lets any account make one, a symlink needs Developer Mode. Elsewhere the type is ignored.
      symlinkSync(outside, join(folder, 'link'), 'junction')
      expect(() => store.openablePath('link/secret.pdf')).toThrow(/outside/)
      expect(() => store.addFile('link', 'x.pdf', bytes('x'))).toThrow(/outside/)
      expect(() => store.createNote('link/New/Note.md', 'x')).toThrow(/outside/)
      expect(() => store.write('link/secret.pdf', 'y')).toThrow(/outside/)
      expect(readdirSync(outside)).toEqual(['secret.pdf'])
      expect(readFileSync(join(outside, 'secret.pdf'), 'utf8')).toBe('x')
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })
})
