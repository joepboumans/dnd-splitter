import { describe, expect, it } from 'vitest'
import { back, currentNote, forward, openInHistory } from './noteHistory'
import { closeNoteWindow, focusNoteWindow, moveInNoteWindows, openLibraryWindow, openNoteWindow, stepNoteWindow, topNoteWindow, type NoteWindow } from './noteWindowList'

const at = { x: 10, y: 20 }
const open = (...paths: string[]) => paths.reduce<NoteWindow[]>((ws, p) => openNoteWindow(ws, p, at), [])
const shown = (ws: NoteWindow[]) => ws.map((w) => currentNote(w.history))

describe('the Note windows', () => {
  it('opens one window per Note, where asked, the newest on top', () => {
    const ws = open('Cave.md', 'Bob.md')
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(ws[0].at).toEqual(at)
    expect(currentNote(topNoteWindow(ws)!.history)).toBe('Bob.md')
  })

  it('opens a new window down and to the right of one already where it was asked for, Notes and Library items alike', () => {
    let ws = open('Cave.md', 'Bob.md')
    ws = openLibraryWindow(ws, { kind: 'Spell', id: 'fireball' }, at)
    ws = openNoteWindow(ws, 'Inn.md', { x: 300, y: 300 })
    expect(ws.map((w) => w.at)).toEqual([at, { x: 40, y: 50 }, { x: 70, y: 80 }, { x: 300, y: 300 }])
  })

  it('brings the open window to the top instead of opening a Note twice', () => {
    const ws = openNoteWindow(open('Cave.md', 'Bob.md'), 'Cave.md', { x: 500, y: 500 })
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(ws[0].at).toEqual(at)
    expect(currentNote(topNoteWindow(ws)!.history)).toBe('Cave.md')
    expect(currentNote(topNoteWindow(focusNoteWindow(ws, ws[1].id))!.history)).toBe('Bob.md')
  })

  it('closes one window and keeps the others', () => {
    const ws = open('Cave.md', 'Bob.md', 'Inn.md')
    expect(shown(closeNoteWindow(ws, ws[1].id))).toEqual(['Cave.md', 'Inn.md'])
    expect(closeNoteWindow(ws, ws[0].id).map((w) => w.id)).not.toContain(ws[0].id)
  })

  it('gives each window its own back and forward through the links followed in it', () => {
    let ws = open('Cave.md', 'Bob.md')
    const [cave, bob] = ws.map((w) => w.id)
    ws = stepNoteWindow(ws, cave, (h) => openInHistory(h, 'Inn.md'))
    expect(shown(ws)).toEqual(['Inn.md', 'Bob.md'])
    ws = stepNoteWindow(ws, cave, back)
    expect(shown(ws)).toEqual(['Cave.md', 'Bob.md'])
    expect(shown(stepNoteWindow(ws, cave, forward))).toEqual(['Inn.md', 'Bob.md'])
    expect(stepNoteWindow(ws, bob, back)[1].history).toEqual(ws[1].history)
  })

  it('follows a renamed Note and closes the window of a deleted one', () => {
    const ws = open('NPCs/Bob.md', 'Cave.md')
    expect(shown(moveInNoteWindows(ws, 'NPCs', 'People'))).toEqual(['People/Bob.md', 'Cave.md'])
    expect(shown(moveInNoteWindows(ws, 'Cave.md', '.trash/Cave.md'))).toEqual(['NPCs/Bob.md'])
  })
  it('opens at the heading a link names, also in the window already showing its Note', () => {
    const ws = openNoteWindow([], 'Cave.md', at, 'Exits')
    expect(ws[0].heading).toEqual({ name: 'Exits' })
    expect(openNoteWindow(ws, 'Cave.md', at, 'Loot')[0].heading).toEqual({ name: 'Loot' })
    expect(openNoteWindow([], 'Cave.md', at)[0].heading).toBeUndefined()
    expect(openNoteWindow(ws, 'Cave.md', at, { line: 12 })[0].heading).toEqual({ line: 12 })
  })

  it('opens one window per Library item beside the Note windows, and keeps it when Notes move', () => {
    const goblin = { kind: 'Stat Block', id: 'g1' } as const
    let ws = openLibraryWindow(open('Cave.md'), goblin, at)
    ws = openLibraryWindow(ws, { kind: 'Spell', id: 'g1' }, at)
    expect(ws.map((w) => w.item ?? currentNote(w.history))).toEqual(['Cave.md', goblin, { kind: 'Spell', id: 'g1' }])
    ws = openLibraryWindow(ws, goblin, { x: 500, y: 500 })
    expect(ws).toHaveLength(3)
    expect(ws[1].at).toEqual({ x: 40, y: 50 })
    expect(topNoteWindow(ws)!.item).toEqual(goblin)
    expect(openNoteWindow(ws, 'Cave.md', at)).toHaveLength(3)
    expect(moveInNoteWindows(ws, 'Cave.md', '.trash/Cave.md').map((w) => w.item?.kind)).toEqual(['Stat Block', 'Spell'])
  })
})
