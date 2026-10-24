import { describe, expect, it } from 'vitest'
import { displayLabel, nameDisplays, type PositionedDisplay } from './displayNames'

const at = (id: number, x: number, y: number, width = 1920, height = 1080): PositionedDisplay => ({ id, bounds: { x, y, width, height } })
const names = (displays: PositionedDisplay[]) => nameDisplays(displays).map((d) => `${d.number}:${d.name}#${d.id}`)

describe('nameDisplays', () => {
  it('calls a lone monitor just a monitor', () => {
    expect(names([at(7, 0, 0)])).toEqual(['1:Monitor#7'])
  })

  it('names two side by side Left and Right, numbered left to right', () => {
    expect(names([at(1, 0, 0), at(2, -1920, 0)])).toEqual(['1:Left#2', '2:Right#1'])
  })

  it('names two stacked Top and Bottom', () => {
    expect(names([at(1, 0, 1080), at(2, 0, 0)])).toEqual(['1:Top#2', '2:Bottom#1'])
  })

  it('ignores vertical offsets and size differences between side-by-side monitors', () => {
    expect(names([at(1, 0, 0, 2560, 1440), at(2, 2560, 300, 1920, 1080)])).toEqual(['1:Left#1', '2:Right#2'])
  })

  it('names three in a row Left, Centre and Right', () => {
    expect(names([at(1, 1920, 0), at(2, 0, 0), at(3, 3840, 0)])).toEqual(['1:Left#2', '2:Centre#1', '3:Right#3'])
  })

  it('names four in a row with centre-left and centre-right', () => {
    expect(names([at(1, 0, 0), at(2, 1920, 0), at(3, 3840, 0), at(4, 5760, 0)])).toEqual([
      '1:Left#1',
      '2:Centre-left#2',
      '3:Centre-right#3',
      '4:Right#4',
    ])
  })

  it('names a 2×2 grid by row and column', () => {
    expect(names([at(1, 0, 0), at(2, 1920, 0), at(3, 0, 1080), at(4, 1920, 1080)])).toEqual([
      '1:Top left#1',
      '2:Bottom left#3',
      '3:Top right#2',
      '4:Bottom right#4',
    ])
  })

  it('names a laptop under the middle of three monitors', () => {
    expect(names([at(1, 0, 0), at(2, 1920, 0), at(3, 3840, 0), at(4, 2240, 1080, 1280, 800)])).toEqual([
      '1:Left#1',
      '2:Top centre#2',
      '3:Bottom#4',
      '4:Right#3',
    ])
  })

  it('appends the number when names would collide, as with mirrored monitors', () => {
    expect(names([at(1, 0, 0), at(2, 0, 0)])).toEqual(['1:Monitor 1#1', '2:Monitor 2#2'])
  })

  it('handles no displays', () => {
    expect(nameDisplays([])).toEqual([])
  })
})

describe('displayLabel', () => {
  it('shows number, name and resolution, and marks the DM Screen', () => {
    expect(displayLabel({ number: 2, name: 'Right', width: 1920, height: 1080, dmScreen: false })).toBe('2 · Right · 1920×1080')
    expect(displayLabel({ number: 1, name: 'Left', width: 2560, height: 1440, dmScreen: true })).toBe('1 · Left · 2560×1440 · DM Screen')
  })
})
