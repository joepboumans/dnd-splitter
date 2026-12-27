import { describe, expect, it } from 'vitest'
import type { Room } from './freeArea'
import { back, currentNote, forward, openInHistory } from './noteHistory'
import {
  closedByEsc,
  focusItemWindow,
  keepItemWindow,
  moveInItemWindows,
  moveItemWindow,
  openItemWindow,
  resizeItemWindow,
  showSavedItem,
  stepItemWindow as stepIn,
  toggleKept,
  topItemWindow,
  type ItemWindow,
  type NoteTarget,
  type OpenHow,
} from './itemWindowList'

/** A DM View of 1920x1080 without panels: the first window opens at the top right. */
const room: Room = { window: { width: 1920, height: 1080 }, panels: [], wishedCorner: { x: 1910, y: 20 } }
const at = { x: 1510, y: 20 }
const goblin = { kind: 'Stat Block', id: 'g1' } as const
const spell = { kind: 'Spell', id: 'g1' } as const
const note = (path: string) => ({ path })
/** Opens each Note in a window that is kept open. */
const kept = (...paths: string[]) => paths.reduce<ItemWindow[]>((ws, p) => openItemWindow(ws, note(p), { room, keep: true }), [])
const read = (ws: ItemWindow[], path: string, how: Partial<OpenHow> = {}) => openItemWindow(ws, note(path), { room, ...how })
const stepItemWindow = (ws: ItemWindow[], id: number, step: Parameters<typeof stepIn>[2], target?: NoteTarget) => stepIn(ws, id, step, room.window, target)
const shown = (ws: ItemWindow[]) => ws.map((w) => w.item?.id ?? currentNote(w.history))
const top = (ws: ItemWindow[]) => shown([topItemWindow(ws)!])[0]
const named = (ws: ItemWindow[], path: string) => ws.find((w) => currentNote(w.history) === path)!

describe('what an open replaces', () => {
  it('the next item takes the place, size and top of the Reading window, Notes and Library items alike', () => {
    let ws = read(kept('Map key.md'), 'Cave.md')
    ws = moveItemWindow(ws, named(ws, 'Cave.md').id, { x: 300, y: 200 })
    ws = resizeItemWindow(ws, named(ws, 'Cave.md').id, { width: 500, height: 420 })
    ws = focusItemWindow(ws, named(ws, 'Map key.md').id)
    const cave = named(ws, 'Cave.md').id
    for (const next of [note('Bob.md'), goblin, spell, note('Inn.md')]) {
      ws = openItemWindow(ws, next, { room })
      expect(ws).toHaveLength(2)
      expect(topItemWindow(ws)).toMatchObject({ kept: false, at: { x: 300, y: 200 }, size: { width: 500, height: 420 } })
    }
    expect(shown(ws)).toEqual(['Map key.md', 'Inn.md'])
    // Another window to the DM View: nothing of the last item stays in it.
    expect(topItemWindow(ws)!.id).not.toBe(cave)
    expect(topItemWindow(ws)!.history.paths).toEqual(['Inn.md'])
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
    ws = openItemWindow(ws, note('Cave.md'), { room, target: { name: 'Exits' } })
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md', 'Inn.md'])
    expect(top(ws)).toBe('Cave.md')
    expect(ws[0]).toMatchObject({ at, kept: true, heading: { name: 'Exits' } })
    expect(read(ws, 'Cave.md', { target: { line: 12 } })[0].heading).toEqual({ line: 12 })
    // The same id in another kind is another item.
    ws = openItemWindow(openItemWindow(ws, goblin, { room, keep: true }), spell, { room, keep: true })
    ws = openItemWindow(ws, goblin, { room })
    expect(ws).toHaveLength(5)
    expect(topItemWindow(ws)!.item).toEqual(goblin)
  })

  describe('in or from a window the DM dragged partly off the DM View (#395)', () => {
    const usual = { width: 400, height: 560 }
    /** Cave in the Reading window at a place and size, beside Bob in one that is kept open. */
    const caveAt = (place: { x: number; y: number }, size = usual) => {
      const ws = read(kept('Bob.md'), 'Cave.md')
      const { id } = named(ws, 'Cave.md')
      return resizeItemWindow(moveItemWindow(ws, id, place), id, size)
    }
    const placed = (ws: ItemWindow[]) => ({ at: topItemWindow(ws)!.at, size: topItemWindow(ws)!.size })

    it.each([
      ['from the left', { x: -120, y: 300 }, { x: 0, y: 300 }],
      ['from the top right corner', { x: 1800, y: -20 }, { x: 1520, y: 0 }],
      ['from the bottom', { x: 700, y: 1000 }, { x: 700, y: 520 }],
      ['not at all when it is whole, against the edges', { x: 1520, y: 520 }, { x: 1520, y: 520 }],
    ])('it moves the least it must to be whole in view: %s', (_, from, to) => {
      const ws = caveAt(from)
      expect(placed(ws).at).toEqual(from)
      // The next item in the Reading window, and Cave itself opened again.
      expect(placed(read(ws, 'Inn.md'))).toEqual({ at: to, size: usual })
      expect(placed(read(ws, 'Cave.md'))).toEqual({ at: to, size: usual })
    })

    it('one larger than the DM View gets as small as that, and keeps its other side', () => {
      const ws = caveAt({ x: 100, y: 50 }, { width: 600, height: 1200 })
      expect(placed(read(ws, 'Inn.md'))).toEqual({ at: { x: 100, y: 0 }, size: { width: 600, height: 1080 } })
    })

    it('a link to its Note brings it into view too; a click on the window leaves it where it is', () => {
      const ws = focusItemWindow(caveAt({ x: -120, y: 300 }), 1)
      expect(placed(stepItemWindow(ws, 1, (h) => openInHistory(h, 'Cave.md')))).toEqual({ at: { x: 0, y: 300 }, size: usual })
      expect(placed(focusItemWindow(ws, 2)).at).toEqual({ x: -120, y: 300 })
    })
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
    expect(closedByEsc(focusItemWindow(ws, cave), null)).toBe(named(ws, 'Inn.md').id)
    expect(closedByEsc(kept('Cave.md', 'Bob.md'), null)).toBeNull()
    expect(closedByEsc([], null)).toBeNull()
  })

  it('inside a window: that window, kept open or not', () => {
    for (const w of ws) expect(closedByEsc(ws, w.id)).toBe(w.id)
  })
})

describe('the Item windows', () => {
  it('a new window opens in a free spot beside the others, at its largest while there is room, and in the place of one that closed (#395)', () => {
    const ws = openItemWindow(kept('Cave.md', 'Bob.md'), spell, { room, keep: true })
    expect(ws.map((w) => [w.at, w.size])).toEqual([1510, 1100, 690].map((x) => [{ x, y: 20 }, { width: 400, height: 560 }]))
    const bob = ws[1]
    expect(topItemWindow(read(ws.filter((w) => w !== bob), 'Inn.md'))!).toMatchObject({ at: bob.at, size: bob.size })
    // Where the DM moved a window to is what counts.
    expect(read(moveItemWindow(kept('Cave.md'), 1, { x: 10, y: 500 }), 'Inn.md')[1].at).toEqual(at)
  })

  it('the one last used is on top', () => {
    const ws = kept('Cave.md', 'Bob.md')
    expect(top(ws)).toBe('Bob.md')
    expect(top(focusItemWindow(ws, ws[0].id))).toBe('Cave.md')
  })

  it('gives each window its own back and forward through the links followed in it', () => {
    let ws = kept('Cave.md', 'Bob.md')
    const [cave, bob] = ws.map((w) => w.id)
    ws = stepItemWindow(ws, cave, (h) => openInHistory(h, 'Inn.md'), { name: 'Rooms' })
    expect(shown(ws)).toEqual(['Inn.md', 'Bob.md'])
    expect(ws[0].heading).toEqual({ name: 'Rooms' })
    ws = stepItemWindow(ws, cave, back)
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(ws[0].heading).toBeUndefined()
    expect(shown(stepItemWindow(ws, cave, forward))).toEqual(['Inn.md', 'Bob.md'])
    expect(stepItemWindow(ws, bob, back)[1].history).toEqual(ws[1].history)
  })

  it('a link, or Back, to a Note open in another window brings that window to the front instead', () => {
    let ws = kept('Cave.md', 'Bob.md')
    ws = stepItemWindow(focusItemWindow(ws, 1), 1, (h) => openInHistory(h, 'Bob.md'), { name: 'Debts' })
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(top(ws)).toBe('Bob.md')
    expect(ws[1].heading).toEqual({ name: 'Debts' })
    ws = stepItemWindow(ws, 1, (h) => openInHistory(h, 'Inn.md'))
    ws = read(ws, 'Cave.md')
    expect(shown(stepItemWindow(ws, 1, back))).toEqual(['Inn.md', 'Bob.md', 'Cave.md'])
  })

  it('Back and Forward go past a Note open in another window to the next one, so they are never stuck on it', () => {
    let ws = kept('Cave.md')
    for (const path of ['Bob.md', 'Inn.md']) ws = stepItemWindow(ws, 1, (h) => openInHistory(h, path))
    ws = read(ws, 'Bob.md', { keep: true })
    ws = stepItemWindow(ws, 1, back)
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(shown(stepItemWindow(ws, 1, forward))).toEqual(['Inn.md', 'Bob.md'])
    // With only that one left to go back to, its window comes to the front.
    const end = read(stepItemWindow(kept('Bob.md'), 1, (h) => openInHistory(h, 'Inn.md')), 'Bob.md', { keep: true })
    expect(top(stepItemWindow(focusItemWindow(end, 1), 1, back))).toBe('Bob.md')
  })

  it('a window whose Note is deleted goes back to the nearest earlier Note no other window shows, else closes', () => {
    /** Each window went from its first Note to its last. */
    const walked = (...walks: string[][]) =>
      walks.reduce<ItemWindow[]>((ws, [first, ...rest]) => {
        const opened = read(ws, first, { keep: true })
        const { id } = topItemWindow(opened)!
        return rest.reduce((now, path) => stepItemWindow(now, id, (h) => openInHistory(h, path)), opened)
      }, [])
    const deleted = (ws: ItemWindow[], path: string) => shown(moveInItemWindows(ws, path, `.trash/${path}`))
    expect(deleted(walked(['Bob.md', 'Cave.md']), 'Cave.md')).toEqual(['Bob.md'])
    expect(deleted(walked(['Inn.md', 'Bob.md', 'Cave.md'], ['Bob.md']), 'Cave.md')).toEqual(['Inn.md', 'Bob.md'])
    expect(deleted(walked(['Bob.md', 'Cave.md'], ['Bob.md']), 'Cave.md')).toEqual(['Bob.md'])
    // Two windows that lose their Notes with one folder do not both go back to the same one.
    expect(deleted(walked(['Bob.md', 'Old/Cave.md'], ['Bob.md', 'Old/Inn.md']), 'Old')).toEqual(['Bob.md'])
  })

  it('a Library item saved under another id stays in its window', () => {
    const ws = openItemWindow(kept('Cave.md'), spell, { room })
    const after = showSavedItem(ws, 2, 'copy-1')
    expect(after[1]).toEqual({ ...ws[1], item: { kind: 'Spell', id: 'copy-1' } })
    expect(after[0]).toBe(ws[0])
  })

  it('follows a renamed Note and closes the window of a deleted one, never a Library item’s', () => {
    const ws = openItemWindow(kept('NPCs/Bob.md', 'Cave.md'), goblin, { room })
    expect(shown(moveInItemWindows(ws, 'NPCs', 'People'))).toEqual(['People/Bob.md', 'Cave.md', 'g1'])
    expect(shown(moveInItemWindows(ws, 'Cave.md', '.trash/Cave.md'))).toEqual(['NPCs/Bob.md', 'g1'])
  })
})
