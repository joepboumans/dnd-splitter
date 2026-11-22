import { describe, expect, it } from 'vitest'
import { pickAt, stackPickerKey } from './stackPick'

const token = (id: string) => ({ kind: 'token' as const, id })
const marker = (id: string) => ({ kind: 'marker' as const, id })

describe('what a click picks', () => {
  describe('a plain click', () => {
    it('picks the one Token under it, even over Effect Markers', () => {
      expect(pickAt({ tokens: ['t1'], markers: ['m1', 'm2'] }, false)).toEqual({ pick: token('t1') })
    })

    it('asks with the Stack picker over two Tokens, listing Tokens then Effect Markers, top-most first', () => {
      expect(pickAt({ tokens: ['t2', 't1'], markers: ['m2', 'm1'] }, false)).toEqual({
        picker: [token('t2'), token('t1'), marker('m2'), marker('m1')],
      })
    })

    it('picks the one Effect Marker under it when there is no Token', () => {
      expect(pickAt({ tokens: [], markers: ['m1'] }, false)).toEqual({ pick: marker('m1') })
    })

    it('asks with the Stack picker over two Effect Markers and no Token', () => {
      expect(pickAt({ tokens: [], markers: ['m2', 'm1'] }, false)).toEqual({ picker: [marker('m2'), marker('m1')] })
    })

    it('picks nothing on empty Map', () => {
      expect(pickAt({ tokens: [], markers: [] }, false)).toBeNull()
    })
  })

  describe('an Alt+click', () => {
    it('picks the one Effect Marker under a Token', () => {
      expect(pickAt({ tokens: ['t1'], markers: ['m1'] }, true)).toEqual({ pick: marker('m1') })
    })

    it('asks with the Stack picker over two Effect Markers, listing them before the Tokens', () => {
      expect(pickAt({ tokens: ['t2', 't1'], markers: ['m2', 'm1'] }, true)).toEqual({
        picker: [marker('m2'), marker('m1'), token('t2'), token('t1')],
      })
    })

    it('with no Effect Marker under it is a click on empty Map, even on Tokens', () => {
      expect(pickAt({ tokens: ['t2', 't1'], markers: [] }, true)).toBeNull()
      expect(pickAt({ tokens: [], markers: [] }, true)).toBeNull()
    })
  })
})

describe('the Stack picker keys', () => {
  it('moves the highlighted row down and up with the arrows, wrapping round', () => {
    expect(stackPickerKey('ArrowDown', 0, 3)).toEqual({ highlight: 1 })
    expect(stackPickerKey('ArrowDown', 2, 3)).toEqual({ highlight: 0 })
    expect(stackPickerKey('ArrowUp', 0, 3)).toEqual({ highlight: 2 })
    expect(stackPickerKey('ArrowUp', 2, 3)).toEqual({ highlight: 1 })
  })

  it('picks the highlighted row on Enter', () => {
    expect(stackPickerKey('Enter', 1, 3)).toEqual({ pick: 1 })
  })

  it('closes on Esc, and on Enter with nothing left to pick', () => {
    expect(stackPickerKey('Escape', 1, 3)).toBe('close')
    expect(stackPickerKey('Enter', 0, 0)).toBe('close')
  })

  it('keeps every arrow key to itself, so none moves the selection while it is open', () => {
    expect(stackPickerKey('ArrowLeft', 0, 3)).toBe('keep')
    expect(stackPickerKey('ArrowRight', 0, 3)).toBe('keep')
    expect(stackPickerKey('ArrowDown', 0, 0)).toBe('keep')
  })

  it('leaves other keys to the DM Screen', () => {
    expect(stackPickerKey('n', 0, 3)).toBeNull()
  })
})
