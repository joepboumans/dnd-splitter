import { describe, expect, it } from 'vitest'
import { arrowMove } from './arrowKeys'
import { emptySelection, selectAreas, selectMarker, selectToken, type Selection } from './selectTool'

const twoTokens: Selection = { areaIds: [], markerId: null, tokenId: 'a', tokenIds: ['a', 'b'] }

describe('which thing an arrow key moves', () => {
  it('in the Table View tool nudges the Table View rectangle, even with something selected', () => {
    expect(arrowMove('ArrowRight', 'tableViewRect', selectToken('t1'))).toEqual({ kind: 'tableViewRect', by: { col: 1, row: 0 } })
  })

  it('else moves the selected Token one Square', () => {
    expect(arrowMove('ArrowUp', 'select', selectToken('t1'))).toEqual({
      kind: 'selection',
      command: { type: 'nudge', tokenIds: ['t1'], markerId: null, by: { col: 0, row: -1 } },
    })
  })

  it('moves all the selected Tokens together, in any tool', () => {
    expect(arrowMove('ArrowLeft', 'polygon', twoTokens)).toEqual({
      kind: 'selection',
      command: { type: 'nudge', tokenIds: ['a', 'b'], markerId: null, by: { col: -1, row: 0 } },
    })
  })

  it('moves the selected Effect Marker', () => {
    expect(arrowMove('ArrowDown', 'sphere', selectMarker('m1'))).toEqual({
      kind: 'selection',
      command: { type: 'nudge', tokenIds: [], markerId: 'm1', by: { col: 0, row: 1 } },
    })
  })

  it('with no Token or Effect Marker selected pans the DM Screen view', () => {
    expect(arrowMove('ArrowRight', 'select', emptySelection)).toEqual({ kind: 'pan', by: { col: 1, row: 0 } })
    expect(arrowMove('ArrowUp', 'select', selectAreas(['area-1']))).toEqual({ kind: 'pan', by: { col: 0, row: -1 } })
  })

  it('leaves other keys alone', () => {
    expect(arrowMove('a', 'select', selectToken('t1'))).toBeNull()
  })
})
