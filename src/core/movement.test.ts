import { describe, expect, it } from 'vitest'
import { pathDistance, parseSpeeds } from './movement'

const grid = { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 }
/** A Square centre, by column and row. */
const sq = (col: number, row: number) => ({ x: col * 50 + 25, y: row * 50 + 25 })

describe('the distance rule: 5 ft per Square, every second diagonal 10 ft', () => {
  it('counts 5 ft per Square in a straight line', () => {
    expect(pathDistance([sq(0, 0), sq(4, 0)], grid).feet).toBe(20)
    expect(pathDistance([sq(2, 5), sq(2, 2)], grid).feet).toBe(15)
  })

  it('alternates 5 and 10 ft along diagonals', () => {
    expect(pathDistance([sq(0, 0), sq(1, 1)], grid).feet).toBe(5)
    expect(pathDistance([sq(0, 0), sq(2, 2)], grid).feet).toBe(15)
    expect(pathDistance([sq(0, 0), sq(3, 3)], grid).feet).toBe(20)
    expect(pathDistance([sq(0, 0), sq(4, -4)], grid).feet).toBe(30)
  })

  it('takes the shortest Square route: diagonals first, then straight', () => {
    // 2 diagonals (5 + 10) and 3 straight.
    expect(pathDistance([sq(0, 0), sq(5, 2)], grid).feet).toBe(30)
  })

  it('carries the diagonal parity across the waypoints of one Path', () => {
    // One diagonal (5), a straight Square (5), then another diagonal: the second, so 10.
    const path = [sq(0, 0), sq(1, 1), sq(2, 1), sq(3, 2)]
    expect(pathDistance(path, grid)).toEqual({ feet: 20, diagonals: 2 })
  })

  it('carries the diagonal parity across moves when it is passed in', () => {
    const first = pathDistance([sq(0, 0), sq(1, 1)], grid)
    expect(first).toEqual({ feet: 5, diagonals: 1 })
    expect(pathDistance([sq(1, 1), sq(2, 2)], grid, { diagonals: first.diagonals }).feet).toBe(10)
  })

  it('measures between Square centres whatever the Grid offset', () => {
    const shifted = { pixelsPerSquare: 50, offsetX: 13, offsetY: 7 }
    expect(pathDistance([{ x: 38, y: 32 }, { x: 188, y: 32 }], shifted).feet).toBe(15)
  })

  it('measures an Off-Grid move in Squares, rounded to the nearest 5 ft', () => {
    // 3.4 Squares: 17 ft, rounded to 15.
    expect(pathDistance([{ x: 0, y: 0 }, { x: 170, y: 0 }], grid, { offGrid: true }).feet).toBe(15)
    // 3-4-5 triangle of Squares: 25 ft.
    expect(pathDistance([{ x: 10, y: 10 }, { x: 160, y: 210 }], grid, { offGrid: true })).toEqual({ feet: 25, diagonals: 0 })
    // Two segments are added up before rounding: 1.3 + 1.3 Squares = 13 ft, so 15.
    expect(pathDistance([{ x: 0, y: 0 }, { x: 65, y: 0 }, { x: 130, y: 0 }], grid, { offGrid: true }).feet).toBe(15)
  })

  it('an Off-Grid move leaves the diagonal parity as it was', () => {
    expect(pathDistance([{ x: 0, y: 0 }, { x: 100, y: 100 }], grid, { offGrid: true, diagonals: 1 }).diagonals).toBe(1)
  })

  it('is 0 ft for a Path of one point', () => {
    expect(pathDistance([sq(1, 1)], grid)).toEqual({ feet: 0, diagonals: 0 })
  })
})

describe('speeds from a Stat Block\'s speed text', () => {
  it.each([
    ['5etools', '30 ft., fly 60 ft. (hover), swim 30 ft.', [['Walk', 30], ['Fly', 60], ['Swim', 30]]],
    ['5etools with alternates and an equal speed', '30 ft. (60 ft. in wolf form), burrow 10 ft., climb 30 ft., swim equal to its walking speed', [['Walk', 30], ['Burrow', 10], ['Climb', 30], ['Swim', 30]]],
    ['Open5e', '30 ft., burrow 10 ft., climb 20 ft., fly 60 ft. (hover), swim 40 ft.', [['Walk', 30], ['Burrow', 10], ['Climb', 20], ['Fly', 60], ['Swim', 40]]],
    ['no walking', 'swim 40 ft.', [['Swim', 40]]],
    ['a walking speed of 0', '0 ft., fly 30 ft. (hover)', [['Fly', 30]]],
    ['hand-typed', 'Walk 25ft; Fly 50 feet', [['Walk', 25], ['Fly', 50]]],
    ['a bare number', '40', [['Walk', 40]]],
  ])('reads %s', (_, text, expected) => {
    expect(parseSpeeds(text).map((s) => [s.name, s.feet])).toEqual(expected)
  })

  it.each(['as fast as the wind', '', 'fly very fast'])('gives no speeds for "%s"', (text) => {
    expect(parseSpeeds(text)).toEqual([])
  })
})
