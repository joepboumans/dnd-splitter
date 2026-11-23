import { describe, expect, it } from 'vitest'
import type { Point } from '../../../core/types'
import { movementReadout, type ReadoutToken } from './movementReadout'

const grid = { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 }
const sq = (col: number, row: number): Point => ({ x: col * 50 + 25, y: row * 50 + 25 })
/** A medium Token on the Grid that walks 30, flies 60 and swims 30. */
const bear = (over: Partial<ReadoutToken> = {}): ReadoutToken => ({ centre: sq(0, 0), size: 'medium', statBlock: { speed: '30 ft., fly 60 ft. (hover), swim 30 ft.' }, ...over })

describe('the movement readout above a Token', () => {
  it('lists its speeds on the first line', () => {
    expect(movementReadout(bear(), null, grid)).toEqual({
      speeds: [
        { text: 'Walk 30', level: 'ok' },
        { text: 'Fly 60', level: 'ok' },
        { text: 'Swim 30', level: 'ok' },
      ],
      moved: null,
    })
  })

  it('outside Combat shows the length of the Path being drawn, turning speeds amber past them and red past double', () => {
    // Seven Squares: 35 ft, past Walk and Swim but not Fly.
    const readout = movementReadout(bear(), [sq(0, 0), sq(7, 0)], grid)!
    expect(readout.moved).toBe('35 ft')
    expect(readout.speeds.map((s) => s.level)).toEqual(['amber', 'ok', 'amber'])
    // 65 ft: past double Walk and Swim, past Fly.
    expect(movementReadout(bear(), [sq(0, 0), sq(13, 0)], grid)!.speeds.map((s) => s.level)).toEqual(['red', 'amber', 'red'])
  })

  it('outside Combat shows the length of an unsent Path when nothing is being drawn', () => {
    expect(movementReadout(bear({ path: [sq(0, 0), sq(1, 1), sq(2, 2)] }), null, grid)!.moved).toBe('15 ft')
  })

  it('in Combat shows the feet moved this turn, plus the move in progress', () => {
    const moved = { feet: 35, diagonals: 1, ownTurn: true }
    expect(movementReadout(bear({ moved }), null, grid)!.moved).toBe('Moved 35 ft')
    // A diagonal after an odd one costs 10.
    const readout = movementReadout(bear({ moved }), [sq(0, 0), sq(1, 1), sq(3, 1)], grid)!
    expect(readout.moved).toBe('Moved 35 ft (+20)')
    expect(readout.speeds.map((s) => s.level)).toEqual(['amber', 'ok', 'amber'])
  })

  it('in Combat outside its own turn shows the move in progress apart, as it does not count, colouring by the turn\'s total', () => {
    const moved = { feet: 25, diagonals: 1, ownTurn: false }
    expect(movementReadout(bear({ moved }), null, grid)!.moved).toBe('Moved 25 ft')
    // Four Squares, which would take it past Walk if they counted.
    const readout = movementReadout(bear({ moved }), [sq(0, 0), sq(4, 0)], grid)!
    expect(readout.moved).toBe('Moved 25 ft · not its turn: 20 ft')
    expect(readout.speeds.map((s) => s.level)).toEqual(['ok', 'ok', 'ok'])
  })

  it('measures an Off-Grid Token\'s move in Squares', () => {
    expect(movementReadout(bear({ centre: { x: 3, y: 7 } }), [{ x: 3, y: 7 }, { x: 173, y: 7 }], grid)!.moved).toBe('15 ft')
  })

  it('shows only what it has: no speeds for unreadable speed text, nothing at all with neither', () => {
    expect(movementReadout(bear({ statBlock: { speed: 'very fast' } }), [sq(0, 0), sq(1, 0)], grid)).toEqual({ speeds: [], moved: '5 ft' })
    expect(movementReadout(bear({ statBlock: { speed: 'very fast' } }), null, grid)).toBeNull()
  })
})
