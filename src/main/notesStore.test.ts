import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NotesStore } from './notesStore'

let folder: string
let trashed: string[]
let store: NotesStore

function put(path: string, text: string) {
  mkdirSync(dirname(join(folder, path)), { recursive: true })
  writeFileSync(join(folder, path), text)
}
const text = (path: string) => readFileSync(join(folder, path), 'utf8')

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'dnd-splitter-notes-'))
  trashed = []
  store = new NotesStore(folder, async (path) => void trashed.push(path))
})
afterEach(() => rmSync(folder, { recursive: true, force: true }))

describe('the Notes folder', () => {
  it('lists every file and folder, sorted, leaving out hidden ones like .obsidian', () => {
    put('Session 1.md', '')
    put('NPCs/Bob.md', '')
    put('maps/cave.png', '')
    put('.obsidian/app.json', '{}')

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

  it('trashes a Note through the system Trash', async () => {
    put('Old.md', '')

    await store.trash('Old.md')

    expect(trashed).toEqual([join(folder, 'Old.md')])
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
