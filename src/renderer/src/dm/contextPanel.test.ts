import { describe, expect, it } from 'vitest'
import type { AreaView, EffectMarkerView, TokenView } from '../../../core/types'
import { aboveHotbar, drawsNewArea, drawTarget, selectedAreas, shapeCommand } from './contextPanel'
import { emptySelection, selectAreas, selectMarker, selectToken } from './selectTool'

const area = (id: string, name: string): AreaView => ({ id, name, revealed: false, inverse: false, shapes: [] })
const hall = area('hall', 'Entrance hall')
const crypt = area('crypt', 'Crypt')
const fireball: EffectMarkerView = {
  id: 'fireball',
  kind: 'sphere',
  origin: { x: 0, y: 0 },
  sizeFt: 20,
  widthFt: 5,
  rotation: 0,
  colour: '#ff7a1a',
  label: 'Fireball',
  hiddenFromPlayers: false,
  radiusPx: 280,
  outline: [],
}
const boss: TokenView = {
  id: 'boss',
  label: 'B',
  colour: '#aa0000',
  imageId: null,
  centre: { x: 0, y: 0 },
  diameterPx: 70,
  name: 'Grukk',
  size: 'medium',
  hiddenFromPlayers: false,
  visibleToPlayers: true,
  statBlock: { id: 'goblin-boss', name: 'Goblin Boss', size: 'small', ac: 17, hp: 21, speed: '30 ft.' },
  hp: { current: 21, max: 21, temp: 0 },
  health: 'Healthy',
  healthHidden: false,
  combatantId: null,
}
const model = { areas: [hall, crypt], effectMarkers: [fireball], tokens: [boss] }

describe('the selected Areas', () => {
  it('are none with nothing, an Effect Marker or a Token selected', () => {
    for (const selection of [emptySelection, selectMarker('fireball'), selectToken('boss')]) expect(selectedAreas(model, selection)).toEqual([])
  })

  it('are one or several, without those that no longer exist', () => {
    expect(selectedAreas(model, selectAreas(['crypt']))).toEqual([crypt])
    expect(selectedAreas(model, selectAreas(['hall', 'crypt']))).toEqual([hall, crypt])
    expect(selectedAreas(model, selectAreas(['gone', 'hall']))).toEqual([hall])
  })
})

describe('what sits right above the Hotbar', () => {
  const marker = { kind: 'marker', marker: fireball }

  it('nothing in the Select tool, whatever else is selected', () => {
    for (const selection of [emptySelection, selectAreas(['hall']), selectToken('boss')]) expect(aboveHotbar(model, selection, 'select')).toBeNull()
  })

  it("the active tool's options in any other tool, also with an Area or a Token selected", () => {
    for (const tool of ['tableViewRect', 'polygon', 'rectangle', 'corners', 'fogBrush', 'sphere', 'cone', 'line', 'cube', 'calibrate', 'pieces', 'token'] as const)
      for (const selection of [emptySelection, selectAreas(['hall']), selectToken('boss')]) expect(aboveHotbar(model, selection, tool)).toEqual({ kind: 'tool', tool })
  })

  it('the Map box of a selected Effect Marker in the Select tool', () => {
    expect(aboveHotbar(model, selectMarker('fireball'), 'select')).toEqual(marker)
    expect(aboveHotbar(model, selectMarker('gone'), 'select')).toBeNull()
  })

  it('the Map box of an Effect Marker selected with another tool in hand, until that marker is gone', () => {
    expect(aboveHotbar(model, selectMarker('fireball'), 'cone', true)).toEqual(marker)
    expect(aboveHotbar(model, selectMarker('gone'), 'cone', true)).toEqual({ kind: 'tool', tool: 'cone' })
  })

  it('the options of a tool without a Hotbar button, which nothing else shows to be in hand, also once an Effect Marker is selected', () => {
    for (const tool of ['pieces', 'calibrate', 'token', 'area'] as const) expect(aboveHotbar(model, selectMarker('fireball'), tool, true)).toEqual({ kind: 'tool', tool })
  })

  it('the options of a tool taken in hand after an Effect Marker was selected', () => {
    for (const tool of ['polygon', 'cone', 'calibrate', 'pieces', 'tableViewRect', 'fogRectangle', 'token', 'area'] as const) expect(aboveHotbar(model, selectMarker('fireball'), tool)).toEqual({ kind: 'tool', tool })
  })
})

describe('the draw target of Polygon and Rectangle', () => {
  it('adds a Shape to the one selected Area', () => {
    expect(drawTarget(model.areas, ['crypt'])).toBe('Adds a Shape to Crypt.')
  })

  it('creates a new Area when no Area, or several, are selected', () => {
    expect(drawTarget(model.areas, [])).toBe('Creates a new Area.')
    expect(drawTarget(model.areas, ['hall', 'crypt'])).toBe('Creates a new Area.')
  })
})

describe('drawsNewArea', () => {
  it('is true unless exactly one existing Area is selected', () => {
    expect(drawsNewArea([hall, crypt], [])).toBe(true)
    expect(drawsNewArea([hall, crypt], ['hall', 'crypt'])).toBe(true)
    expect(drawsNewArea([hall, crypt], ['gone'])).toBe(true)
    expect(drawsNewArea([hall, crypt], ['hall'])).toBe(false)
  })
})

describe('shapeCommand', () => {
  const shape = { kind: 'rectangle' as const, from: { x: 0, y: 0 }, to: { x: 50, y: 50 } }
  const areas = [{ id: 'area-1' }, { id: 'area-2' }]

  it('adds the Shape to the one selected Area', () => {
    expect(shapeCommand(shape, areas, ['area-2'], true)).toEqual({ type: 'addShape', areaId: 'area-2', shape })
  })

  it('otherwise creates the next numbered Area, Inverse if asked', () => {
    expect(shapeCommand(shape, areas, [], true)).toEqual({ type: 'addArea', name: 'Area 3', shapes: [shape], inverse: true })
    expect(shapeCommand(shape, areas, ['area-1', 'area-2'], false)).toMatchObject({ type: 'addArea', inverse: false })
  })
})
