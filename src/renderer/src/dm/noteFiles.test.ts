import { describe, expect, it } from 'vitest'
import { dropFolder, movedInto, rememberStep, takeStep, type UndoLists, type UndoStep } from './noteFiles'

describe('dropping on the Notes tree', () => {
  it('moves into a folder dropped on, the folder of a Note dropped on, or the top level for the empty tree', () => {
    expect(dropFolder({ path: 'Towns/Phandalin', folder: true })).toBe('Towns/Phandalin')
    expect(dropFolder({ path: 'Towns/Phandalin/Inn.md', folder: false })).toBe('Towns/Phandalin')
    expect(dropFolder({ path: 'Session 1.md', folder: false })).toBe('')
    expect(dropFolder(null)).toBe('')
  })

  it('lands the item in that folder under its own name', () => {
    expect(movedInto('Inbox.md', 'Places')).toBe('Places/Inbox.md')
    expect(movedInto('Places/Inbox.md', '')).toBe('Inbox.md')
    expect(movedInto('NPCs', 'Towns/Phandalin')).toBe('Towns/Phandalin/NPCs')
  })

  it('does nothing for a drop where it already is, on itself, or into its own subfolder', () => {
    expect(movedInto('Places/Inbox.md', 'Places')).toBeNull()
    expect(movedInto('Inbox.md', '')).toBeNull()
    expect(movedInto('NPCs', 'NPCs')).toBeNull()
    expect(movedInto('NPCs', 'NPCs/Villains')).toBeNull()
    expect(movedInto('NPCs', 'NPCs and more')).toBe('NPCs and more/NPCs')
  })
})

describe('the file Undo stack', () => {
  const step = (label: string): UndoStep => ({ label, created: 'Bob.md', folder: false })
  const none: UndoLists = new Map()
  const labels = (lists: UndoLists, folder: string) => (lists.get(folder) ?? []).map((s) => s.label)

  it('takes back the newest action first', () => {
    const moved = step('Moved Bob')
    const lists = rememberStep(rememberStep(none, 'C:/Notes', step('Created Bob')), 'C:/Notes', moved)
    expect(labels(lists, 'C:/Notes')).toEqual(['Created Bob', 'Moved Bob'])
    expect(labels(takeStep(lists, 'C:/Notes', moved), 'C:/Notes')).toEqual(['Created Bob'])
  })

  it('keeps each Notes folder its own, also while another is open', () => {
    const lists = rememberStep(rememberStep(none, 'C:/Notes', step('Created Bob')), 'D:/Other', step('Created Inn'))
    expect(labels(lists, 'C:/Notes')).toEqual(['Created Bob'])
    expect(labels(lists, 'D:/Other')).toEqual(['Created Inn'])
  })

  it('keeps the last 20 actions', () => {
    let lists = none
    for (let i = 1; i <= 25; i++) lists = rememberStep(lists, 'C:/Notes', step(`#${i}`))
    const kept = labels(lists, 'C:/Notes')
    expect([kept.length, kept[0], kept.at(-1)]).toEqual([20, '#6', '#25'])
  })
})
