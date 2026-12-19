import { describe, expect, it } from 'vitest'
import { dropFolder, movedInto, pushUndo, type UndoStep } from './noteFiles'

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
  const step = (label: string): UndoStep => ({ label, undo: async () => {} })

  it('takes back the newest action first', () => {
    const stack = pushUndo(pushUndo([], step('Created Bob')), step('Moved Bob'))
    expect(stack.at(-1)?.label).toBe('Moved Bob')
    expect(stack.map((s) => s.label)).toEqual(['Created Bob', 'Moved Bob'])
  })

  it('keeps the last 20 actions', () => {
    let stack: UndoStep[] = []
    for (let i = 1; i <= 25; i++) stack = pushUndo(stack, step(`#${i}`))
    expect(stack).toHaveLength(20)
    expect(stack[0].label).toBe('#6')
    expect(stack.at(-1)?.label).toBe('#25')
  })
})
