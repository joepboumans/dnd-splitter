import { describe, expect, it } from 'vitest'
import { clickToSelect, type MultiSelection } from './multiSelect'

const rows = ['a', 'b', 'c', 'd', 'e']
const plain = { toggle: false, range: false }
const ctrl = { toggle: true, range: false }
const shift = { toggle: false, range: true }
const none: MultiSelection = { keys: [], anchor: null }

describe('Ctrl/Shift-click selection of rows (ADR-0015)', () => {
  it('a plain click selects only that row', () => {
    expect(clickToSelect({ keys: ['a', 'b'], anchor: 'a' }, 'c', rows, plain)).toEqual({ keys: ['c'], anchor: 'c' })
  })

  it('Ctrl-click adds a row, or takes a selected one off, keeping row order', () => {
    const one = clickToSelect(none, 'd', rows, plain)
    const two = clickToSelect(one, 'b', rows, ctrl)
    expect(two).toEqual({ keys: ['b', 'd'], anchor: 'b' })
    expect(clickToSelect(two, 'd', rows, ctrl)).toEqual({ keys: ['b'], anchor: 'd' })
  })

  it('Shift-click selects every row from the last clicked one to this one, either way', () => {
    const one = clickToSelect(none, 'b', rows, plain)
    expect(clickToSelect(one, 'd', rows, shift)).toEqual({ keys: ['b', 'c', 'd'], anchor: 'b' })
    expect(clickToSelect(clickToSelect(one, 'd', rows, shift), 'a', rows, shift)).toEqual({ keys: ['a', 'b'], anchor: 'b' })
  })

  it('Ctrl+Shift-click adds the range to what was selected', () => {
    const picked = clickToSelect(clickToSelect(none, 'a', rows, plain), 'c', rows, ctrl)
    expect(clickToSelect(picked, 'e', rows, { toggle: true, range: true })).toEqual({ keys: ['a', 'c', 'd', 'e'], anchor: 'c' })
  })

  it('Shift-click with no row clicked before selects just that row', () => {
    expect(clickToSelect(none, 'c', rows, shift)).toEqual({ keys: ['c'], anchor: 'c' })
  })

  it('treats a row that is not in the list as a plain click', () => {
    expect(clickToSelect({ keys: ['a'], anchor: 'a' }, 'x', rows, shift)).toEqual({ keys: ['x'], anchor: 'x' })
  })
})
