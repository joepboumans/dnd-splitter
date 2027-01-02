import { describe, expect, it } from 'vitest'
import { featureTemplateId, type FeatureTemplate } from '../../../core/libraryFeatureTemplates'
import type { LibraryEntry } from '../../../core/libraryRefs'
import type { SavedItemWindow, WindowArrangement } from '../../../core/windowArrangement'
import type { Room } from './freeArea'
import { currentNote } from './noteHistory'
import { focusItemWindow, libraryItems, openItemWindow, placeItemWindow, showSavedItem, toggleFullScreen, topItemWindow, viewBoard, type ItemWindow } from './itemWindowList'
import { arrangementOf, bringBackLibraryItems, bringBackNotes, nameLibraryItems, NO_FLOATING, openedArrangement, setNotesAside, stackTop, withMoved, withWindows, type Floating } from './savedWindows'

/** A DM View of 1920x1080 without panels. */
const room: Room = { window: { width: 1920, height: 1080 }, top: 0, panels: [], wishedCorner: { x: 1910, y: 20 } }
const box = (x: number) => ({ x, y: 80, width: 400, height: 500 })
const note = (path: string, kept = true): SavedItemWindow => ({ item: { path }, box: box(100), kept })
const goblin: SavedItemWindow = { item: { kind: 'Stat Block', id: 'goblin', name: 'Goblin' }, box: box(300), kept: true }
const sheet: SavedItemWindow = { item: { kind: 'Character Sheet', id: 'pc-1' }, box: box(500), kept: true }
const saved = (windows: SavedItemWindow[], above = 0): WindowArrangement => ({ vault: { open: true, folded: true, section: 'Spell', box: { x: 9, y: 70, width: 330, height: 560 }, above }, windows, closedBoards: [] })
const statBlock = (id: string, name: string) => ({ kind: 'Stat Block', id, name }) as LibraryEntry
const goblins = [statBlock('goblin', 'Goblin')]

const open = (windows: SavedItemWindow[], { above = 0, pcs = ['pc-1'], now = NO_FLOATING }: { above?: number; pcs?: string[]; now?: Floating } = {}) => openedArrangement(now, saved(windows, above), pcs)
/** What shows, from the bottom of the stack up; `Vault` for the Vault window. */
const stack = ({ windows, vault }: Floating) =>
  [...windows.map((w) => ({ name: w.item?.id ?? currentNote(w.history)!, z: w.z })), { name: 'Vault', z: vault.z }].sort((a, b) => a.z - b.z).map((w) => w.name)
/** Opens a Note as the DM does. */
const read = (now: Floating, path: string, keep = false): Floating => ({ ...now, windows: openItemWindow(now.windows, { path }, { room, keep, othersZ: stackTop(now) }) })

describe('the window arrangement of the Project that opens (#401)', () => {
  it('round-trips: the items, places, sizes, order with the Vault window among them, and which are kept open', () => {
    const arrangement = saved([note('Cave.md'), goblin, sheet, note('Bob.md', false)], 2)
    const back = bringBackLibraryItems(bringBackNotes(open(arrangement.windows, { above: 2 }), ['Bob.md', 'Cave.md']), goblins)

    expect(stack(back)).toEqual(['Cave.md', 'goblin', 'Vault', 'pc-1', 'Bob.md'])
    expect(back.waiting).toEqual([])
    expect(arrangementOf(back)).toEqual(arrangement)
  })

  it('a Character Sheet is there at once; a Note waits for its folder and a Library item for the Library, still saved as they were', () => {
    const arrangement = saved([note('Cave.md'), goblin, sheet])
    const now = open(arrangement.windows)
    expect(stack(now)).toEqual(['Vault', 'pc-1'])
    expect(arrangementOf(now)).toEqual(arrangement)
    expect(stack(bringBackNotes(now, ['Cave.md']))).toEqual(['Vault', 'Cave.md', 'pc-1'])
  })

  it('leaves out what is gone: a Note, a Library item, a Character Sheet', () => {
    const now = bringBackLibraryItems(bringBackNotes(open([note('Cave.md'), note('Bob.md'), goblin, sheet], { pcs: [] }), ['Bob.md']), [statBlock('orc', 'Orc')])
    expect(stack(now)).toEqual(['Vault', 'Bob.md'])
    expect(arrangementOf(now).windows).toEqual([note('Bob.md')])
  })

  it('finds a Library item by its id, then by kind and name, as its id can differ on another computer', () => {
    const at = (entries: LibraryEntry[]) => bringBackLibraryItems(open([goblin]), entries).windows.map((w) => w.item?.id)
    const spell = { kind: 'Spell', id: 'goblin', name: 'Goblin' } as LibraryEntry
    expect(at([statBlock('g2', 'Goblin'), statBlock('goblin', 'Goblin Boss')])).toEqual(['goblin'])
    expect(at([spell, statBlock('g2', 'goblin')])).toEqual(['g2'])
    expect(at([spell])).toEqual([])
  })

  it('saves a Library item with the name it has now', () => {
    const now = nameLibraryItems(bringBackLibraryItems(open([goblin]), goblins), [statBlock('goblin', 'Goblin King')])
    expect(arrangementOf(now).windows[0].item).toEqual({ kind: 'Stat Block', id: 'goblin', name: 'Goblin King' })
  })

  it('saves a Library item the DM opened with its last known name, also in a Library without it', () => {
    const opened = { ...NO_FLOATING, windows: openItemWindow([], { kind: 'Stat Block', id: 'goblin' }, { room, othersZ: 0 }) }
    const named = nameLibraryItems(opened, goblins)
    for (const entries of [[], [statBlock('g2', 'Goblin')]]) {
      const now = nameLibraryItems(named, entries)
      expect(arrangementOf(now).windows[0].item).toEqual({ kind: 'Stat Block', id: 'goblin', name: 'Goblin' })
    }
    expect(nameLibraryItems(named, goblins)).toBe(named)
  })

  it('no window or Vault that comes back takes the focus, and each is new to the screen', () => {
    const before = read(read(NO_FLOATING, 'Old.md', true), 'Older.md', true)
    const now = bringBackLibraryItems(bringBackNotes(open([note('Cave.md'), goblin, sheet], { now: before }), ['Cave.md']), goblins)
    expect(stack(now)).toEqual(['Vault', 'Cave.md', 'goblin', 'pc-1'])
    expect(now.vault.quiet).toBe(true)
    expect(now.windows.every((w) => w.quiet)).toBe(true)
    const ids = [...before.windows, ...now.windows].map((w) => w.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('what the DM opens while windows wait goes on top of them, and is the Reading window from then on', () => {
    let now = read(open([note('Cave.md', false), sheet]), 'Bob.md')
    now = bringBackNotes(now, ['Cave.md', 'Bob.md'])
    expect(stack(now)).toEqual(['Vault', 'Cave.md', 'pc-1', 'Bob.md'])
    expect(now.windows.filter((w) => !w.kept).map((w) => currentNote(w.history))).toEqual(['Bob.md'])
    expect(new Set(now.windows.map((w) => w.id)).size).toBe(3)
    // One window per item, also when the DM opened it before it came back.
    expect(stack(bringBackNotes(read(open([note('Cave.md')]), 'Cave.md'), ['Cave.md']))).toEqual(['Vault', 'Cave.md'])
  })
})

describe('the windows #398 added, in the arrangement (#401)', () => {
  it('leaves out a new item, whose text is not saved, until the DM saves it; the others keep their order with the Vault', () => {
    const two = bringBackNotes(open([note('Cave.md'), note('Bob.md')]), ['Cave.md', 'Bob.md'])
    const making = { ...two, windows: openItemWindow(two.windows, { kind: 'Stat Block', id: null }, { room, othersZ: stackTop(two) }) }
    // A click brings the Vault on top of all three.
    const now = { ...making, vault: { ...making.vault, z: stackTop(making) + 1 } }
    expect(arrangementOf(now)).toEqual({ vault: { ...saved([]).vault, above: 2 }, windows: [note('Cave.md'), note('Bob.md')], closedBoards: [] })

    const id = now.windows.find((w) => w.item)!.id
    const made = nameLibraryItems({ ...now, windows: showSavedItem(now.windows, id, 'bugbear') }, [statBlock('bugbear', 'Bugbear')])
    expect(arrangementOf(made).windows.map((w) => w.item)).toEqual([{ path: 'Cave.md' }, { path: 'Bob.md' }, { kind: 'Stat Block', id: 'bugbear', name: 'Bugbear' }])
    expect(arrangementOf(made).vault.above).toBe(3)
  })

  const libraryWith = (...templates: FeatureTemplate[]) =>
    libraryItems({ statBlocks: [], spells: [], lairActions: [], customConditions: [], featureTemplates: templates.map((t, index) => ({ index, id: featureTemplateId(t), ...t })) })
  const template = (name: string, text: string): FeatureTemplate => ({ name, section: 'actions', template: text })
  const bite = template('Bite', '{atk:str} to hit.')
  const templateWindow = (t: FeatureTemplate, kept = true): SavedItemWindow => ({ item: { kind: 'Feature Template', id: featureTemplateId(t), name: t.name }, box: box(300), kept })
  const texture = (id: string, name: string): SavedItemWindow => ({ item: { kind: 'Marker Texture', id, name }, box: box(500), kept: true })
  /** What the windows of a Project show once the Library with `templates` was read. */
  const shownIn = (windows: SavedItemWindow[], ...templates: FeatureTemplate[]) => arrangementOf(bringBackLibraryItems(open(windows), libraryWith(...templates))).windows

  it('a Feature Template and a Marker Texture come back where they were', () => {
    const windows = [templateWindow(bite), texture('fire', 'Fire')]
    expect(shownIn(windows, template('Claw', 'A claw.'), bite)).toEqual(windows)
  })

  it('a Feature Template comes back after an edit: here, which gives it another id, or elsewhere, by its name', () => {
    const edited = template('Bite', '{atk:dex} to hit.')
    const shown = bringBackLibraryItems(open([templateWindow(bite)]), libraryWith(bite))
    const savedHere = nameLibraryItems({ ...shown, windows: showSavedItem(shown.windows, shown.windows[0].id, featureTemplateId(edited)) }, libraryWith(edited))
    expect(arrangementOf(savedHere).windows).toEqual([templateWindow(edited)])
    expect(shownIn(arrangementOf(savedHere).windows, edited)).toEqual([templateWindow(edited)])

    expect(shownIn([templateWindow(bite)], edited)).toEqual([templateWindow(edited)])
    // By its id first: another one can have the same name.
    expect(shownIn([templateWindow(bite)], edited, bite)).toEqual([templateWindow(bite)])
  })

  it('a renamed or deleted Feature Template and an unknown damage type are left out', () => {
    expect(shownIn([templateWindow(bite), texture('sound', 'Sound'), texture('cold', 'Cold')], template('Big bite', bite.template))).toEqual([texture('cold', 'Cold')])
  })
})

describe('while the Notes folder can’t be found (#401)', () => {
  it('its windows are not shown but stay saved, and come back with the folder in their places', () => {
    const arrangement = saved([note('Cave.md'), goblin, note('Bob.md', false)], 1)
    const shown = bringBackLibraryItems(bringBackNotes(open(arrangement.windows, { above: 1 }), ['Cave.md', 'Bob.md']), goblins)
    const gone = setNotesAside(shown, new Set())
    expect(stack(gone)).toEqual(['Vault', 'goblin'])
    expect(arrangementOf(gone)).toEqual(arrangement)
    expect(stack(bringBackNotes(gone, ['Cave.md', 'Bob.md']))).toEqual(stack(shown))
  })

  it('a Note with unsaved edits stays', () => {
    const shown = bringBackNotes(open([note('Cave.md'), note('Bob.md')]), ['Cave.md', 'Bob.md'])
    const [cave] = shown.windows
    expect(stack(setNotesAside(shown, new Set([cave.id])))).toEqual(['Vault', 'Cave.md'])
    expect(setNotesAside(open([sheet]), new Set()).windows).toHaveLength(1)
  })

  it('a click on a shown window or the Vault window still brings it on top', () => {
    const now = open([sheet, note('Cave.md')], { above: 1 })
    const z = stackTop(now)
    const clicked = { ...now, windows: focusItemWindow(now.windows, now.windows[0].id, z) }
    expect(topItemWindow(clicked.windows, stackTop(clicked))?.item?.id).toBe('pc-1')
    expect(stack(bringBackNotes(clicked, ['Cave.md']))).toEqual(['Vault', 'Cave.md', 'pc-1'])
  })
})

describe('the window of a Story Board in the arrangement (#524)', () => {
  it('comes back kept open, also when a version without Story Boards saved it as the Reading window', () => {
    const back = bringBackNotes(open([note('Chapter 1.canvas', false)]), ['Chapter 1.canvas'])
    expect(back.windows).toMatchObject([{ kept: true, quiet: true }])
    expect(read(back, 'Cave.md').windows).toHaveLength(2)
  })

  it('a file that opens in its own app does not come back as a Note', () => {
    expect(bringBackNotes(open([note('rules.pdf')]), ['rules.pdf'])).toMatchObject({ windows: [], waiting: [] })
  })
})

describe('where a Story Board was left (#530)', () => {
  const [one, two] = ['Chapter 1.canvas', 'Story/Chapter 2.canvas']
  const view = { x: 400, y: -20, zoom: 0.65 }
  const change = (now: Floating, to: (ws: ItemWindow[]) => ItemWindow[]) => withWindows(now, to(now.windows))
  /** Opens a file as the DM does. */
  const show = (now: Floating, path: string) => change(now, (ws) => openItemWindow(ws, { path }, { room, othersZ: stackTop({ ...now, windows: [] }), closed: now.closed }))
  const windowOf = (now: Floating, path: string) => now.windows.find((w) => currentNote(w.history) === path)!
  const close = (now: Floating, path: string) => change(now, (ws) => ws.filter((w) => w !== windowOf(now, path)))
  /** A board at a place, size, spot and zoom the DM gave it. */
  const left = (path: string) => {
    const now = show(NO_FLOATING, path)
    const { id } = windowOf(now, path)
    return change(now, (ws) => viewBoard(placeItemWindow(ws, id, { x: 30, y: 70 }, { width: 900, height: 700 }), id, view))
  }
  const saved1 = { item: { path: one }, box: { x: 30, y: 70, width: 900, height: 700 }, kept: true, view }

  it('opens again as it was closed, each board at its own place, whatever else opened since', () => {
    let now = close(show(left(one), 'Cave.md'), one)
    expect(now.windows.map((w) => currentNote(w.history))).toEqual(['Cave.md'])
    now = show(show(now, two), one)
    expect(windowOf(now, one)).toMatchObject({ at: { x: 30, y: 70 }, size: { width: 900, height: 700 }, view, kept: true })
    expect(windowOf(now, two).at).not.toEqual({ x: 30, y: 70 })
    expect(windowOf(now, two).view).toBeUndefined()
    expect(now.closed).toEqual([])
    // Only a Story Board is remembered.
    expect(close(now, 'Cave.md').closed).toEqual([])
  })

  it('is saved open and closed, and comes back', () => {
    expect(arrangementOf(left(one))).toMatchObject({ windows: [saved1], closedBoards: [] })
    const closed = arrangementOf(close(left(one), one))
    expect(closed).toMatchObject({ windows: [], closedBoards: [saved1] })
    const opened = openedArrangement(NO_FLOATING, closed, [])
    expect(opened.windows).toEqual([])
    expect(arrangementOf(opened)).toEqual(closed)
    expect(windowOf(show(opened, one), one)).toMatchObject({ at: { x: 30, y: 70 }, view })
    expect(bringBackNotes(openedArrangement(NO_FLOATING, arrangementOf(left(one)), []), [one]).windows).toMatchObject([{ view, quiet: true }])
  })

  it('goes along when the board or its folder is renamed or moved, open or closed, and goes when it is deleted', () => {
    const open = withMoved(left(two), 'Story', 'Tale')
    expect(arrangementOf(open).windows).toMatchObject([{ item: { path: 'Tale/Chapter 2.canvas' }, view }])
    const closed = withMoved(close(left(two), two), two, 'Chapter two.canvas')
    expect(arrangementOf(closed).closedBoards).toMatchObject([{ item: { path: 'Chapter two.canvas' }, view }])
    for (const now of [left(one), close(left(one), one)]) expect(withMoved(now, one, `.trash/${one}`)).toMatchObject({ windows: [], closed: [] })
  })

  it('goes when the file is gone from the Notes folder, and not before that was read', () => {
    const closed = close(close(show(left(one), two), one), two)
    expect(closed.closed).toHaveLength(2)
    expect(bringBackNotes(closed, ['Cave.md', two]).closed.map((w) => currentNote(w.history))).toEqual([two])
    // Nothing gone: the same object, which draws and saves nothing.
    expect(bringBackNotes(closed, [two, one])).toBe(closed)
    expect(arrangementOf(setNotesAside(closed, new Set())).closedBoards).toHaveLength(2)
  })

  it('full screen is not saved, and the board is back in its window when the Notes folder was away or it was closed', () => {
    const full = change(left(one), (ws) => toggleFullScreen(ws, ws[0].id))
    expect(full.windows[0].full).toBe(true)
    expect(arrangementOf(full)).toEqual(arrangementOf(left(one)))
    expect(bringBackNotes(setNotesAside(full, new Set()), [one]).windows[0].full).toBeFalsy()
    expect(show(close(full, one), one).windows[0].full).toBeFalsy()
  })

  it('a change that closes no board leaves those that are closed the same object', () => {
    const now = close(left(one), one)
    expect(withWindows(now, [...now.windows]).closed).toBe(now.closed)
    expect(withWindows(now, now.windows)).toBe(now)
  })
})
