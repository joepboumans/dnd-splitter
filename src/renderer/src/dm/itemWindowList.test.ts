import { describe, expect, it } from 'vitest'
import { back, currentNote, forward, openInHistory } from './noteHistory'
import {
  closedByEsc,
  focusItemWindow,
  keepItemWindow,
  moveInItemWindows,
  openItemWindow,
  placeItemWindow,
  showSavedItem,
  stepItemWindow,
  toggleKept,
  topItemWindow,
  type ItemWindow,
  type OpenHow,
} from './itemWindowList'

const at = { x: 10, y: 20 }
/** The Vault's place in the stack while it was never open. */
const vaultZ = 0
const goblin = { kind: 'Stat Block', id: 'g1' } as const
const spell = { kind: 'Spell', id: 'g1' } as const
const note = (path: string) => ({ path })
/** Opens each Note in a window that is kept open. */
const kept = (...paths: string[]) => paths.reduce<ItemWindow[]>((ws, p) => openItemWindow(ws, note(p), { at, keep: true, vaultZ }), [])
const read = (ws: ItemWindow[], path: string, how: Partial<OpenHow> = {}) => openItemWindow(ws, note(path), { at, vaultZ, ...how })
const shown = (ws: ItemWindow[]) => ws.map((w) => w.item?.id ?? currentNote(w.history))
const top = (ws: ItemWindow[]) => shown([topItemWindow(ws, vaultZ)!])[0]
const named = (ws: ItemWindow[], path: string) => ws.find((w) => currentNote(w.history) === path)!

describe('what an open replaces', () => {
  it('the next item takes the place, size and top of the Reading window, Notes and Library items alike', () => {
    let ws = read(kept('Map key.md'), 'Cave.md', { at: { x: 300, y: 200 } })
    ws = placeItemWindow(ws, named(ws, 'Cave.md').id, { x: 300, y: 200 }, { width: 500, height: 420 })
    ws = focusItemWindow(ws, named(ws, 'Map key.md').id, vaultZ)
    const cave = named(ws, 'Cave.md').id
    for (const next of [note('Bob.md'), goblin, spell, note('Inn.md')]) {
      ws = openItemWindow(ws, next, { at: { x: 700, y: 600 }, vaultZ })
      expect(ws).toHaveLength(2)
      expect(topItemWindow(ws, vaultZ)).toMatchObject({ kept: false, at: { x: 300, y: 200 }, size: { width: 500, height: 420 } })
    }
    expect(shown(ws)).toEqual(['Map key.md', 'Inn.md'])
    // Another window to the DM View: nothing of the last item stays in it.
    expect(topItemWindow(ws, vaultZ)!.id).not.toBe(cave)
    expect(topItemWindow(ws, vaultZ)!.history.paths).toEqual(['Inn.md'])
  })

  it('never a window that is kept open: the next item opens beside it, in a new Reading window', () => {
    const ws = read(keepItemWindow(read([], 'Cave.md'), 1), 'Bob.md')
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(ws.map((w) => w.kept)).toEqual([true, false])
    expect(ws[1].at).not.toEqual(ws[0].at)
  })

  it('never a window with unsaved edits: it stays, kept open, and the next item opens beside it', () => {
    const cave = read([], 'Cave.md')
    const ws = read(cave, 'Bob.md', { unsaved: new Set([cave[0].id]) })
    expect(ws[0]).toEqual({ ...cave[0], kept: true })
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    // One Reading window at a time: the next one replaces Bob, with Cave saved or not.
    expect(shown(read(ws, 'Inn.md'))).toEqual(['Cave.md', 'Inn.md'])
  })

  it('nothing when the item is opened to be kept open: the Reading window stays the Reading window', () => {
    let ws = read(read([], 'Cave.md'), 'Bob.md', { keep: true })
    expect(ws.map((w) => [currentNote(w.history), w.kept])).toEqual([['Cave.md', false], ['Bob.md', true]])
    ws = read(ws, 'Inn.md')
    expect(shown(ws)).toEqual(['Inn.md', 'Bob.md'])
  })

  it('nothing when the item is already open: its window comes to the front, where it is, at the heading or line asked for', () => {
    let ws = read(kept('Cave.md', 'Bob.md'), 'Inn.md')
    ws = openItemWindow(ws, note('Cave.md'), { at: { x: 500, y: 500 }, vaultZ, target: { name: 'Exits' } })
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md', 'Inn.md'])
    expect(top(ws)).toBe('Cave.md')
    expect(ws[0]).toMatchObject({ at, kept: true, heading: { name: 'Exits' } })
    expect(read(ws, 'Cave.md', { target: { line: 12 } })[0].heading).toEqual({ line: 12 })
    // The same id in another kind is another item.
    ws = openItemWindow(openItemWindow(ws, goblin, { at, keep: true, vaultZ }), spell, { at, keep: true, vaultZ })
    ws = openItemWindow(ws, goblin, { at, vaultZ })
    expect(ws).toHaveLength(5)
    expect(topItemWindow(ws, vaultZ)!.item).toEqual(goblin)
  })

  it('opening the Reading window’s own item to keep it, keeps it', () => {
    expect(read(read([], 'Cave.md'), 'Cave.md', { keep: true })).toMatchObject([{ kept: true }])
  })

  it('brings it to the front anew each time, so its window takes the focus also when it was on top', () => {
    const ws = read([], 'Cave.md')
    expect(read(ws, 'Cave.md')[0].z).toBeGreaterThan(ws[0].z)
  })
})

describe('Keep open', () => {
  it('a kept window can be let go: it is then the Reading window, and the one there was is kept', () => {
    let ws = read(kept('Cave.md'), 'Bob.md')
    ws = toggleKept(ws, named(ws, 'Cave.md').id)
    expect(ws.map((w) => w.kept)).toEqual([false, true])
    expect(toggleKept(ws, named(ws, 'Cave.md').id).map((w) => w.kept)).toEqual([true, true])
  })

  it('a double click on the title bar only ever keeps', () => {
    const ws = kept('Cave.md')
    expect(keepItemWindow(ws, ws[0].id).map((w) => w.kept)).toEqual([true])
  })
})

describe('what Esc closes', () => {
  const ws = read(kept('Cave.md', 'Bob.md'), 'Inn.md')

  it('on the Map: the Reading window, also when a kept one is on top, and never a kept one', () => {
    const cave = named(ws, 'Cave.md').id
    expect(closedByEsc(focusItemWindow(ws, cave, vaultZ), null)).toBe(named(ws, 'Inn.md').id)
    expect(closedByEsc(kept('Cave.md', 'Bob.md'), null)).toBeNull()
    expect(closedByEsc([], null)).toBeNull()
  })

  it('inside a window: that window, kept open or not', () => {
    for (const w of ws) expect(closedByEsc(ws, w.id)).toBe(w.id)
  })

  it('with the Vault open, on the Map or in the Vault: the Reading window, then the Vault, then nothing', () => {
    expect(closedByEsc(ws, null, true)).toBe(named(ws, 'Inn.md').id)
    expect(closedByEsc(kept('Cave.md', 'Bob.md'), null, true)).toBe('vault')
    expect(closedByEsc([], null, true)).toBe('vault')
    expect(closedByEsc(kept('Cave.md', 'Bob.md'), null, false)).toBeNull()
    // Inside a window it is still that window's.
    expect(closedByEsc(ws, ws[0].id, true)).toBe(ws[0].id)
  })
})

describe('the Item windows', () => {
  it('a new window goes down and to the right of one already where it was asked for', () => {
    let ws = kept('Cave.md', 'Bob.md')
    ws = openItemWindow(ws, spell, { at, keep: true, vaultZ })
    ws = read(ws, 'Inn.md', { at: { x: 300, y: 300 } })
    expect(ws.map((w) => w.at)).toEqual([at, { x: 40, y: 50 }, { x: 70, y: 80 }, { x: 300, y: 300 }])
  })

  it('the one last used is on top', () => {
    const ws = kept('Cave.md', 'Bob.md')
    expect(top(ws)).toBe('Bob.md')
    expect(top(focusItemWindow(ws, ws[0].id, vaultZ))).toBe('Cave.md')
  })

  it('goes above the Vault when it is used after it: the top window, an opened, replaced or followed one', () => {
    const vaultZ = 40
    const ws = read(kept('Cave.md', 'Bob.md'), 'Inn.md')
    const above = (after: ItemWindow[], path: string) => expect(named(after, path).z).toBeGreaterThan(vaultZ)
    above(focusItemWindow(ws, named(ws, 'Inn.md').id, vaultZ), 'Inn.md')
    above(focusItemWindow(ws, named(ws, 'Cave.md').id, vaultZ), 'Cave.md')
    above(read(ws, 'New.md', { vaultZ }), 'New.md')
    above(read(ws, 'Bob.md', { vaultZ }), 'Bob.md')
    above(stepItemWindow(ws, named(ws, 'Inn.md').id, (h) => openInHistory(h, 'Bob.md'), vaultZ), 'Bob.md')
    // One already above it stays where it is.
    const used = focusItemWindow(ws, named(ws, 'Cave.md').id, vaultZ)
    expect(focusItemWindow(used, named(used, 'Cave.md').id, vaultZ)).toBe(used)
  })

  it('gives each window its own back and forward through the links followed in it', () => {
    let ws = kept('Cave.md', 'Bob.md')
    const [cave, bob] = ws.map((w) => w.id)
    ws = stepItemWindow(ws, cave, (h) => openInHistory(h, 'Inn.md'), vaultZ, { name: 'Rooms' })
    expect(shown(ws)).toEqual(['Inn.md', 'Bob.md'])
    expect(ws[0].heading).toEqual({ name: 'Rooms' })
    ws = stepItemWindow(ws, cave, back, vaultZ)
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(ws[0].heading).toBeUndefined()
    expect(shown(stepItemWindow(ws, cave, forward, vaultZ))).toEqual(['Inn.md', 'Bob.md'])
    expect(stepItemWindow(ws, bob, back, vaultZ)[1].history).toEqual(ws[1].history)
  })

  it('a link, or Back, to a Note open in another window brings that window to the front instead', () => {
    let ws = kept('Cave.md', 'Bob.md')
    ws = stepItemWindow(focusItemWindow(ws, 1, vaultZ), 1, (h) => openInHistory(h, 'Bob.md'), vaultZ, { name: 'Debts' })
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(top(ws)).toBe('Bob.md')
    expect(ws[1].heading).toEqual({ name: 'Debts' })
    ws = stepItemWindow(ws, 1, (h) => openInHistory(h, 'Inn.md'), vaultZ)
    ws = read(ws, 'Cave.md')
    expect(shown(stepItemWindow(ws, 1, back, vaultZ))).toEqual(['Inn.md', 'Bob.md', 'Cave.md'])
  })

  it('Back and Forward go past a Note open in another window to the next one, so they are never stuck on it', () => {
    let ws = kept('Cave.md')
    for (const path of ['Bob.md', 'Inn.md']) ws = stepItemWindow(ws, 1, (h) => openInHistory(h, path), vaultZ)
    ws = read(ws, 'Bob.md', { keep: true })
    ws = stepItemWindow(ws, 1, back, vaultZ)
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(shown(stepItemWindow(ws, 1, forward, vaultZ))).toEqual(['Inn.md', 'Bob.md'])
    // With only that one left to go back to, its window comes to the front.
    const end = read(stepItemWindow(kept('Bob.md'), 1, (h) => openInHistory(h, 'Inn.md'), vaultZ), 'Bob.md', { keep: true })
    expect(top(stepItemWindow(focusItemWindow(end, 1, vaultZ), 1, back, vaultZ))).toBe('Bob.md')
  })

  it('a window whose Note is deleted goes back to the nearest earlier Note no other window shows, else closes', () => {
    /** Each window went from its first Note to its last. */
    const walked = (...walks: string[][]) =>
      walks.reduce<ItemWindow[]>((ws, [first, ...rest]) => {
        const opened = read(ws, first, { keep: true })
        const { id } = topItemWindow(opened, vaultZ)!
        return rest.reduce((now, path) => stepItemWindow(now, id, (h) => openInHistory(h, path), vaultZ), opened)
      }, [])
    const deleted = (ws: ItemWindow[], path: string) => shown(moveInItemWindows(ws, path, `.trash/${path}`))
    expect(deleted(walked(['Bob.md', 'Cave.md']), 'Cave.md')).toEqual(['Bob.md'])
    expect(deleted(walked(['Inn.md', 'Bob.md', 'Cave.md'], ['Bob.md']), 'Cave.md')).toEqual(['Inn.md', 'Bob.md'])
    expect(deleted(walked(['Bob.md', 'Cave.md'], ['Bob.md']), 'Cave.md')).toEqual(['Bob.md'])
    // Two windows that lose their Notes with one folder do not both go back to the same one.
    expect(deleted(walked(['Bob.md', 'Old/Cave.md'], ['Bob.md', 'Old/Inn.md']), 'Old')).toEqual(['Bob.md'])
  })

  it('a Library item saved under another id stays in its window', () => {
    const ws = openItemWindow(kept('Cave.md'), spell, { at, vaultZ })
    const after = showSavedItem(ws, 2, 'copy-1')
    expect(after[1]).toEqual({ ...ws[1], item: { kind: 'Spell', id: 'copy-1' } })
    expect(after[0]).toBe(ws[0])
  })

  it('follows a renamed Note and closes the window of a deleted one, never a Library item’s', () => {
    const ws = openItemWindow(kept('NPCs/Bob.md', 'Cave.md'), goblin, { at, vaultZ })
    expect(shown(moveInItemWindows(ws, 'NPCs', 'People'))).toEqual(['People/Bob.md', 'Cave.md', 'g1'])
    expect(shown(moveInItemWindows(ws, 'Cave.md', '.trash/Cave.md'))).toEqual(['NPCs/Bob.md', 'g1'])
  })
})
