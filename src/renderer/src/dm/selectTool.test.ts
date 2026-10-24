import { describe, expect, it } from 'vitest'
import { clickArea, doubleClickArea } from './selectTool'

const nothing = { areaIds: [], markerId: null }

describe('Select tool', () => {
  it('a click on an Area selects only that Area', () => {
    expect(clickArea({ areaIds: ['a', 'b'], markerId: 'm' }, 'c', false)).toEqual({ areaIds: ['c'], markerId: null })
  })

  it('a Shift-click adds an Area to the selection, and removes it again', () => {
    const one = clickArea(nothing, 'a', true)
    const two = clickArea(one, 'b', true)
    expect(two.areaIds).toEqual(['a', 'b'])
    expect(clickArea(two, 'a', true).areaIds).toEqual(['b'])
  })

  it('a double-click reveals a hidden Area and leaves it selected', () => {
    const result = doubleClickArea({ areaIds: ['a'], markerId: null }, { id: 'a', revealed: false })
    expect(result.command).toEqual({ type: 'setRevealed', areaIds: ['a'], revealed: true })
    expect(result.selection.areaIds).toEqual(['a'])
  })

  it('a double-click hides a revealed Area', () => {
    expect(doubleClickArea(nothing, { id: 'a', revealed: true }).command).toEqual({ type: 'setRevealed', areaIds: ['a'], revealed: false })
  })

  it('a double-click toggles only the double-clicked Area when several are selected, keeping the selection', () => {
    const result = doubleClickArea({ areaIds: ['a', 'b'], markerId: null }, { id: 'b', revealed: false })
    expect(result.command).toEqual({ type: 'setRevealed', areaIds: ['b'], revealed: true })
    expect(result.selection.areaIds).toEqual(['a', 'b'])
  })

  it('a double-click selects the Area if it was not selected', () => {
    expect(doubleClickArea(nothing, { id: 'a', revealed: false }).selection).toEqual({ areaIds: ['a'], markerId: null })
  })
})
