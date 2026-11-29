import { describe, expect, it } from 'vitest'
import { toolHelp } from './help'
import { RAIL_GROUPS } from './tools/rail'

describe('the help overlay’s tool list', () => {
  it('lists each rail tool by its shortcut, in rail order, with the Effect Marker tools as one M row', () => {
    expect(toolHelp().map((row) => [row.keys, row.action])).toEqual([
      ['S', 'Select (default)'],
      ['V', 'Player Viewport'],
      ['W', 'Path'],
      ['P', 'Polygon'],
      ['B', 'Rectangle'],
      ['E', 'Edit corners'],
      ['F', 'Fog tool; each press switches Fog rectangle ↔ Fog brush'],
      ['K', 'Ping'],
      ['M', 'Effect Marker tools; each press cycles Sphere → Cone → Line → Cube'],
      ['I', 'Map Pieces'],
      ['C', 'Calibrate'],
    ])
  })

  it('gives every tool on the rail a row, so a new tool shows up without editing the help', () => {
    const keys = new Set(toolHelp().map((row) => row.keys))
    for (const tool of RAIL_GROUPS.flat()) expect(keys).toContain(tool.key.toUpperCase())
  })
})
