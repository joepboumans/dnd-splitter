import { describe, expect, it } from 'vitest'
import type { Room } from './freeArea'
import { back, currentNote, forward, openInHistory } from './noteHistory'
import {
  closeDeletedItem,
  closeGoneSheets,
  closeOnLibrarySwitch,
  closedByEsc,
  coveringBoard,
  drawnZ,
  focusItemWindow,
  keepItemWindow,
  lastUsedNote,
  moveInItemWindows,
  openItemWindow,
  placeItemWindow,
  showSavedItem,
  stepItemWindow,
  toggleFullScreen,
  toggleKept,
  topItemWindow,
  viewBoard,
  type ItemWindow,
  type OpenHow,
  type OpenItem,
} from './itemWindowList'

/** A DM View of 1920x1080 without panels: the first window opens at the top right. */
const room: Room = { window: { width: 1920, height: 1080 }, top: 0, panels: [], wishedCorner: { x: 1910, y: 20 } }
const at = { x: 1510, y: 20 }
/** The Vault's place in the stack while it was never open. */
const othersZ = 0
/** The size a new window likes. */
const usual = { width: 400, height: 560 }
const goblin = { kind: 'Stat Block', id: 'g1' } as const
const spell = { kind: 'Spell', id: 'g1' } as const
const sheet = (id: string) => ({ kind: 'Character Sheet', id }) as const
const note = (path: string) => ({ path })
/** Opens each Note in a window that is kept open. */
const kept = (...paths: string[]) => paths.reduce<ItemWindow[]>((ws, p) => openItemWindow(ws, note(p), { room, keep: true, othersZ }), [])
const read = (ws: ItemWindow[], path: string, how: Partial<OpenHow> = {}) => openItemWindow(ws, note(path), { room, othersZ, ...how })
const shown = (ws: ItemWindow[]) => ws.map((w) => w.item?.id ?? currentNote(w.history))
const top = (ws: ItemWindow[]) => shown([topItemWindow(ws, othersZ)!])[0]
const named = (ws: ItemWindow[], path: string) => ws.find((w) => currentNote(w.history) === path)!

describe('what an open replaces', () => {
  it('the next item takes the place, size and top of the Reading window, Notes and Library items alike', () => {
    let ws = read(kept('Map key.md'), 'Cave.md')
    ws = placeItemWindow(ws, named(ws, 'Cave.md').id, { x: 300, y: 200 }, { width: 500, height: 420 })
    ws = focusItemWindow(ws, named(ws, 'Map key.md').id, othersZ)
    const cave = named(ws, 'Cave.md').id
    for (const next of [note('Bob.md'), goblin, spell, note('Inn.md')]) {
      ws = openItemWindow(ws, next, { room, othersZ })
      expect(ws).toHaveLength(2)
      expect(topItemWindow(ws, othersZ)).toMatchObject({ kept: false, at: { x: 300, y: 200 }, size: { width: 500, height: 420 } })
    }
    expect(shown(ws)).toEqual(['Map key.md', 'Inn.md'])
    // Another window to the DM View: nothing of the last item stays in it.
    expect(topItemWindow(ws, othersZ)!.id).not.toBe(cave)
    expect(topItemWindow(ws, othersZ)!.history.paths).toEqual(['Inn.md'])
  })

  it('a Note that replaces a Note goes on from the Notes read there, for Back; what was ahead of it is gone', () => {
    let ws = read(read(read([], 'Cave.md'), 'Bob.md'), 'Inn.md')
    expect(ws).toMatchObject([{ history: { paths: ['Cave.md', 'Bob.md', 'Inn.md'], at: 2 } }])
    ws = read(stepItemWindow(ws, ws[0].id, back, othersZ), 'Lila.md')
    expect(ws).toMatchObject([{ history: { paths: ['Cave.md', 'Bob.md', 'Lila.md'], at: 2 } }])
    // One in a new window has only its own, and leaves the other's as it was.
    ws = read(ws, 'Inn.md', { unsaved: new Set([ws[0].id]) })
    expect(ws.map((w) => w.history.paths)).toEqual([['Cave.md', 'Bob.md', 'Lila.md'], ['Inn.md']])
    expect(read(ws, 'Map key.md', { keep: true })[2].history.paths).toEqual(['Map key.md'])
  })

  it('a quiet open leaves the focus alone, also when its window was open; the next time it comes to the front it takes it', () => {
    let ws = read([], 'Cave.md', { quiet: true })
    expect(ws[0].quiet).toBe(true)
    expect(read(ws, 'Cave.md')[0].quiet).toBe(false)
    ws = read(read(ws, 'Cave.md'), 'Cave.md', { quiet: true, keep: true })
    expect(ws).toMatchObject([{ quiet: true, kept: true }])
    expect(focusItemWindow(ws, ws[0].id, ws[0].z + 1)[0].quiet).toBe(false)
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
    ws = openItemWindow(ws, note('Cave.md'), { room, othersZ, target: { name: 'Exits' } })
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md', 'Inn.md'])
    expect(top(ws)).toBe('Cave.md')
    expect(ws[0]).toMatchObject({ at, kept: true, heading: { name: 'Exits' } })
    expect(read(ws, 'Cave.md', { target: { line: 12 } })[0].heading).toEqual({ line: 12 })
    // The same id in another kind is another item.
    ws = openItemWindow(openItemWindow(ws, goblin, { room, keep: true, othersZ }), spell, { room, keep: true, othersZ })
    ws = openItemWindow(ws, goblin, { room, othersZ })
    expect(ws).toHaveLength(5)
    expect(topItemWindow(ws, othersZ)!.item).toEqual(goblin)
  })

  it('a place outside a DM View that got smaller stays as the DM left it; a new window opens clear of where that one is drawn (#395)', () => {
    const small: Room = { ...room, window: { width: 1280, height: 800 }, top: 66, wishedCorner: { x: 1270, y: 68 } }
    const cave = placeItemWindow(read([], 'Cave.md'), 1, { x: 1500, y: 20 }, usual)
    // The next item in the Reading window, and Cave itself opened again.
    for (const name of ['Inn.md', 'Cave.md']) expect(read(cave, name, { room: small })).toMatchObject([{ at: { x: 1500, y: 20 }, size: usual }])
    // Drawn from x 880, against the right edge.
    expect(read(cave, 'Inn.md', { room: small, keep: true })[1]).toMatchObject({ at: { x: 470, y: 68 }, size: usual })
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
    expect(closedByEsc(focusItemWindow(ws, cave, othersZ), null)).toBe(named(ws, 'Inn.md').id)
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
  it('a new window opens in a free spot beside the others, at its largest while there is room, and in the place of one that closed (#395)', () => {
    const ws = openItemWindow(kept('Cave.md', 'Bob.md'), spell, { room, keep: true, othersZ })
    expect(ws.map((w) => [w.at, w.size])).toEqual([1510, 1100, 690].map((x) => [{ x, y: 20 }, usual]))
    const bob = ws[1]
    expect(topItemWindow(read(ws.filter((w) => w !== bob), 'Inn.md'), othersZ)!).toMatchObject({ at: bob.at, size: bob.size })
    // Where the DM moved a window to is what counts.
    expect(read(placeItemWindow(kept('Cave.md'), 1, { x: 10, y: 500 }, usual), 'Inn.md')[1].at).toEqual(at)
  })

  it('the one last used is on top', () => {
    const ws = kept('Cave.md', 'Bob.md')
    expect(top(ws)).toBe('Bob.md')
    expect(top(focusItemWindow(ws, ws[0].id, othersZ))).toBe('Cave.md')
  })

  it('goes above the Vault when it is used after it: the top window, an opened, replaced or followed one', () => {
    const othersZ = 40
    const ws = read(kept('Cave.md', 'Bob.md'), 'Inn.md')
    const above = (after: ItemWindow[], path: string) => expect(named(after, path).z).toBeGreaterThan(othersZ)
    above(focusItemWindow(ws, named(ws, 'Inn.md').id, othersZ), 'Inn.md')
    above(focusItemWindow(ws, named(ws, 'Cave.md').id, othersZ), 'Cave.md')
    above(read(ws, 'New.md', { othersZ }), 'New.md')
    above(read(ws, 'Bob.md', { othersZ }), 'Bob.md')
    above(stepItemWindow(ws, named(ws, 'Inn.md').id, (h) => openInHistory(h, 'Bob.md'), othersZ), 'Bob.md')
    // One already above it stays where it is.
    const used = focusItemWindow(ws, named(ws, 'Cave.md').id, othersZ)
    expect(focusItemWindow(used, named(used, 'Cave.md').id, othersZ)).toBe(used)
  })

  it('gives each window its own back and forward through the links followed in it', () => {
    let ws = kept('Cave.md', 'Bob.md')
    const [cave, bob] = ws.map((w) => w.id)
    ws = stepItemWindow(ws, cave, (h) => openInHistory(h, 'Inn.md'), othersZ, { name: 'Rooms' })
    expect(shown(ws)).toEqual(['Inn.md', 'Bob.md'])
    expect(ws[0].heading).toEqual({ name: 'Rooms' })
    ws = stepItemWindow(ws, cave, back, othersZ)
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(ws[0].heading).toBeUndefined()
    expect(shown(stepItemWindow(ws, cave, forward, othersZ))).toEqual(['Inn.md', 'Bob.md'])
    expect(stepItemWindow(ws, bob, back, othersZ)[1].history).toEqual(ws[1].history)
  })

  it('a link, or Back, to a Note open in another window brings that window to the front instead', () => {
    let ws = kept('Cave.md', 'Bob.md')
    ws = stepItemWindow(focusItemWindow(ws, 1, othersZ), 1, (h) => openInHistory(h, 'Bob.md'), othersZ, { name: 'Debts' })
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(top(ws)).toBe('Bob.md')
    expect(ws[1].heading).toEqual({ name: 'Debts' })
    ws = stepItemWindow(ws, 1, (h) => openInHistory(h, 'Inn.md'), othersZ)
    ws = read(ws, 'Cave.md')
    expect(shown(stepItemWindow(ws, 1, back, othersZ))).toEqual(['Inn.md', 'Bob.md', 'Cave.md'])
  })

  it('Back and Forward go past a Note open in another window to the next one, so they are never stuck on it', () => {
    let ws = kept('Cave.md')
    for (const path of ['Bob.md', 'Inn.md']) ws = stepItemWindow(ws, 1, (h) => openInHistory(h, path), othersZ)
    ws = read(ws, 'Bob.md', { keep: true })
    ws = stepItemWindow(ws, 1, back, othersZ)
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(shown(stepItemWindow(ws, 1, forward, othersZ))).toEqual(['Inn.md', 'Bob.md'])
    // With only that one left to go back to, its window comes to the front.
    const end = read(stepItemWindow(kept('Bob.md'), 1, (h) => openInHistory(h, 'Inn.md'), othersZ), 'Bob.md', { keep: true })
    expect(top(stepItemWindow(focusItemWindow(end, 1, othersZ), 1, back, othersZ))).toBe('Bob.md')
  })

  it('a window whose Note is deleted goes back to the nearest earlier Note no other window shows, else closes', () => {
    /** Each window went from its first Note to its last. */
    const walked = (...walks: string[][]) =>
      walks.reduce<ItemWindow[]>((ws, [first, ...rest]) => {
        const opened = read(ws, first, { keep: true })
        const { id } = topItemWindow(opened, othersZ)!
        return rest.reduce((now, path) => stepItemWindow(now, id, (h) => openInHistory(h, path), othersZ), opened)
      }, [])
    const deleted = (ws: ItemWindow[], path: string) => shown(moveInItemWindows(ws, path, `.trash/${path}`))
    expect(deleted(walked(['Bob.md', 'Cave.md']), 'Cave.md')).toEqual(['Bob.md'])
    expect(deleted(walked(['Inn.md', 'Bob.md', 'Cave.md'], ['Bob.md']), 'Cave.md')).toEqual(['Inn.md', 'Bob.md'])
    expect(deleted(walked(['Bob.md', 'Cave.md'], ['Bob.md']), 'Cave.md')).toEqual(['Bob.md'])
    // Two windows that lose their Notes with one folder do not both go back to the same one.
    expect(deleted(walked(['Bob.md', 'Old/Cave.md'], ['Bob.md', 'Old/Inn.md']), 'Old')).toEqual(['Bob.md'])
  })

  it('a Library item saved under another id stays in its window', () => {
    const ws = openItemWindow(kept('Cave.md'), spell, { room, othersZ })
    const after = showSavedItem(ws, 2, 'copy-1')
    expect(after[1]).toEqual({ ...ws[1], item: { kind: 'Spell', id: 'copy-1' } })
    expect(after[0]).toBe(ws[0])
  })

  it('follows a renamed Note and closes the window of a deleted one, never a Library item’s', () => {
    const ws = openItemWindow(kept('NPCs/Bob.md', 'Cave.md'), goblin, { room, othersZ })
    expect(shown(moveInItemWindows(ws, 'NPCs', 'People'))).toEqual(['People/Bob.md', 'Cave.md', 'g1'])
    expect(shown(moveInItemWindows(ws, 'Cave.md', '.trash/Cave.md'))).toEqual(['NPCs/Bob.md', 'g1'])
  })
})

describe('the Note marked in the Notes tree', () => {
  it('is that of the Item window with a Note last used, also behind the Vault or a Library item', () => {
    expect(lastUsedNote([])).toBeNull()
    let ws = kept('Bob.md', 'Lila.md')
    expect(lastUsedNote(ws)).toBe('Lila.md')
    ws = focusItemWindow(ws, named(ws, 'Bob.md').id, 50)
    expect(lastUsedNote(ws)).toBe('Bob.md')
    ws = openItemWindow(ws, goblin, { room, othersZ, keep: true })
    expect(lastUsedNote(ws)).toBe('Bob.md')
    expect(lastUsedNote(ws.filter((w) => w.item))).toBeNull()
  })
})

describe('a window with a Character Sheet', () => {
  const both = () => [sheet('bran'), sheet('aria'), goblin].reduce<ItemWindow[]>((ws, what) => openItemWindow(ws, what, { room, keep: true, othersZ }), kept('Cave.md'))

  it('is one per PC, that comes to the front when it is opened again', () => {
    const ws = both()
    expect(shown(ws)).toEqual(['Cave.md', 'bran', 'aria', 'g1'])
    const again = openItemWindow(ws, sheet('bran'), { room, keep: true, othersZ })
    expect(shown(again)).toEqual(shown(ws))
    expect(top(again)).toBe('bran')
  })

  it('closes once its PC, or the sheet on it, is gone; no other window does', () => {
    const ws = both()
    expect(shown(closeGoneSheets(ws, ['aria']))).toEqual(['Cave.md', 'aria', 'g1'])
    expect(shown(closeGoneSheets(ws, []))).toEqual(['Cave.md', 'g1'])
    // The same list when there is nothing to close, so that nothing is drawn again.
    expect(closeGoneSheets(ws, ['aria', 'bran', 'cid'])).toBe(ws)
  })
})

describe('a window with a new item, which is not in the Library yet (#398)', () => {
  const made = { kind: 'Stat Block', id: null } as const
  const open = (ws: ItemWindow[], what: OpenItem, how: Partial<OpenHow> = {}) => openItemWindow(ws, what, { room, othersZ, ...how })

  it('is one per kind: asking for another brings it to the front, with what was typed', () => {
    const ws = open(open([], made), { kind: 'Spell', id: null }, { keep: true })
    expect(ws).toHaveLength(2)
    expect(open(ws, made)).toHaveLength(2)
    expect(topItemWindow(open(ws, made), othersZ)?.item).toEqual(made)
  })

  it('makes room for the next item while it is untouched, and never once something was typed', () => {
    const ws = open([], made)
    expect(shown(open(ws, goblin))).toEqual(['g1'])
    const edited = open(ws, goblin, { unsaved: new Set([ws[0].id]) })
    expect(edited.map((w) => w.item)).toEqual([made, goblin])
    expect(edited[0].kept).toBe(true)
  })

  it('shows the item once it is saved, where it was', () => {
    const ws = open([], made)
    expect(showSavedItem(ws, ws[0].id, 'bugbear')).toEqual([{ ...ws[0], item: { kind: 'Stat Block', id: 'bugbear' } }])
  })
})

describe('the windows of Library items that go', () => {
  const keep = (...items: OpenItem[]) => items.reduce<ItemWindow[]>((ws, what) => openItemWindow(ws, what, { room, keep: true, othersZ }), [])

  it('the one of a deleted item closes, and no other', () => {
    expect(shown(closeDeletedItem(keep(goblin, spell, note('Cave.md')), goblin))).toEqual(['g1', 'Cave.md'])
  })

  it('with another Library, those of new items close: they were for the one that went', () => {
    const ws = keep({ kind: 'Spell', id: null }, goblin, note('Cave.md'), sheet('pc'))
    expect(shown(closeOnLibrarySwitch(ws))).toEqual(['g1', 'Cave.md', 'pc'])
  })
})

describe('the window of a Story Board (#524)', () => {
  const board = 'Story/The salt road.canvas'

  it('is always kept open and leaves the Reading window alone, whether the DM asked to keep it or not', () => {
    for (const keep of [false, true]) {
      const cave = read([], 'Cave.md')
      const ws = read(cave, board, { keep })
      expect(ws[0]).toEqual(cave[0])
      expect(ws[1].kept).toBe(true)
      // And the next Note takes the Reading window's place, not the board's.
      expect(shown(read(ws, 'Bob.md'))).toEqual(['Bob.md', board])
    }
  })

  it('leaves a Reading window with unsaved edits as it is too', () => {
    const cave = read([], 'Cave.md')
    expect(read(cave, board, { unsaved: new Set([cave[0].id]) })[0]).toEqual(cave[0])
  })

  it('comes to the front when it is open already, instead of opening twice', () => {
    const ws = read(read([], board), 'Cave.md')
    expect(top(ws)).toBe('Cave.md')
    const again = read(ws, board)
    expect(again).toHaveLength(2)
    expect(top(again)).toBe(board)
  })

  it('opens large, also over the windows that are there, and another item still finds a free spot beside it', () => {
    const ws = read(kept('Cave.md', 'Bob.md'), board)
    expect(named(ws, board)).toMatchObject({ at: { x: 10, y: 10 }, size: { width: 1267, height: 1060 } })
    expect(named(read(read([], board), 'Cave.md'), 'Cave.md')).toMatchObject({ at, size: usual })
  })
})

describe('a Story Board in full screen (#530)', () => {
  const [board, other] = ['Story/The salt road.canvas', 'Chapter 1.canvas']
  const full = (ws: ItemWindow[], path: string) => toggleFullScreen(ws, named(ws, path).id)
  /** The windows as they are drawn, from the bottom up. */
  const drawn = (ws: ItemWindow[]) => shown([...ws].sort((a, b) => drawnZ(a) - drawnZ(b)))

  it('lies under every other window, also once it is used, and is back in its place among them after', () => {
    let ws = full(read(read([], board), 'Cave.md'), board)
    expect(coveringBoard(ws)).toBe(named(ws, board))
    expect(drawn(ws)).toEqual([board, 'Cave.md'])
    ws = focusItemWindow(ws, named(ws, board).id, othersZ)
    expect(drawn(ws)).toEqual([board, 'Cave.md'])
    // Under the Vault too, which was never open here.
    expect(drawnZ(named(ws, board))).toBeLessThan(othersZ)
    ws = full(ws, board)
    expect(coveringBoard(ws)).toBeUndefined()
    expect(drawn(ws)).toEqual(['Cave.md', board])
    expect(named(ws, board)).toMatchObject({ at: { x: 10, y: 10 }, size: { width: 1267, height: 1060 } })
  })

  it('of two, the one used last covers the other, which stays as it is', () => {
    const ws = full(full(read(read([], board), other), board), other)
    expect(drawn(ws)).toEqual([board, other])
    expect(coveringBoard(ws)).toBe(named(ws, other))
    expect(coveringBoard(read(ws, board))).toMatchObject({ id: named(ws, board).id })
    expect(coveringBoard(full(ws, other))).toBe(named(ws, board))
  })

  it('Esc from elsewhere closes the Reading window and the Vault over it first, then leaves it', () => {
    const ws = full(read(read([], board), 'Cave.md'), board)
    const { id } = named(ws, board)
    expect(closedByEsc(ws, null, true)).toBe(named(ws, 'Cave.md').id)
    const alone = ws.filter((w) => w.id === id)
    expect(closedByEsc(alone, null, true)).toBe('vault')
    expect(closedByEsc(alone, null, false)).toBe(id)
    expect(closedByEsc(full(alone, board), null, false)).toBeNull()
  })

  it('the spot and zoom it is left at are kept with its window; the same ones change nothing', () => {
    const ws = read([], board)
    const view = { x: 1, y: 2, zoom: 0.5 }
    const moved = viewBoard(ws, ws[0].id, view)
    expect(moved[0].view).toEqual(view)
    expect(viewBoard(moved, ws[0].id, { ...view })).toBe(moved)
  })
})
