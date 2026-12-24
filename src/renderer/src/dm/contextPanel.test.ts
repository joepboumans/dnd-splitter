import { describe, expect, it } from 'vitest'
import type { AreaView, CombatantView, EffectMarkerView, TokenView } from '../../../core/types'
import { drawsNewArea, drawTarget, panelView, shapeCommand } from './contextPanel'
import { emptySelection, selectAreas, selectCombatant, selectMarker, selectToken } from './selectTool'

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

describe('what the right panel shows', () => {
  it('the Areas and Effect Markers lists in the Select tool with nothing selected', () => {
    expect(panelView(model, emptySelection, 'select')).toEqual({ kind: 'lists' })
  })

  it('one selected Area, ahead of the tool options', () => {
    for (const tool of ['select', 'polygon', 'rectangle', 'corners', 'cone'] as const) {
      expect(panelView(model, selectAreas(['crypt']), tool)).toEqual({ kind: 'area', area: crypt })
    }
  })

  it('several selected Areas', () => {
    expect(panelView(model, selectAreas(['hall', 'crypt']), 'select')).toEqual({ kind: 'areas', areas: [hall, crypt] })
  })

  it('what it shows with nothing selected for a selected Effect Marker, which the Map box edits', () => {
    expect(panelView(model, selectMarker('fireball'), 'select')).toEqual({ kind: 'lists' })
    expect(panelView(model, selectMarker('fireball'), 'sphere')).toEqual({ kind: 'tool', tool: 'sphere' })
  })

  it('the lists for a selected Token, whose details are in the detail window beside the Combat Tracker', () => {
    expect(panelView(model, selectToken('boss'), 'select')).toEqual({ kind: 'lists' })
  })

  it('the Place Token options while placing, even with a Token selected', () => {
    expect(panelView(model, selectToken('boss'), 'token')).toEqual({ kind: 'tool', tool: 'token' })
  })

  it('Calibrate and Table View rectangle options even with a selection, as those tools never act on it', () => {
    const selection = { areaIds: ['hall'], markerId: 'fireball' }
    expect(panelView(model, selection, 'calibrate')).toEqual({ kind: 'tool', tool: 'calibrate' })
    expect(panelView(model, selection, 'tableViewRect')).toEqual({ kind: 'tool', tool: 'tableViewRect' })
  })

  it('ignores selected ids that no longer exist', () => {
    expect(panelView(model, selectAreas(['gone', 'hall']), 'select')).toEqual({ kind: 'area', area: hall })
    expect(panelView(model, { areaIds: ['gone'], markerId: 'gone' }, 'select')).toEqual({ kind: 'lists' })
  })

  it("the active tool's options when nothing is selected in any other tool", () => {
    for (const tool of ['tableViewRect', 'polygon', 'rectangle', 'corners', 'sphere', 'cone', 'line', 'cube', 'calibrate'] as const) {
      expect(panelView(model, emptySelection, tool)).toEqual({ kind: 'tool', tool })
    }
  })
})

describe('what the right panel shows during Combat', () => {
  const combatant = (id: string, kind: CombatantView['kind'], tokenId: string | null): CombatantView => ({
    id,
    kind,
    name: id,
    initiative: 10,
    tokenId,
    mapId: null,
    statBlock: null,
    pcId: kind === 'pc' ? id : null,
    active: false,
    dead: false,
    hp: null,
    health: null,
    healthHidden: false,
  friendly: false,
    reactionUsed: null,
    legendary: null,
    lair: null,
    conditions: [],
    concentrating: null,
    groupId: null,
    isNew: false,
  })
  const grukk = combatant('c-grukk', 'monster', 'boss')
  const mira = combatant('c-mira', 'pc', null)
  const lair = combatant('c-lair', 'lair', null)
  const minion: TokenView = { ...boss, id: 'minion', name: 'Snik' }
  const fighting = {
    ...model,
    tokens: [{ ...boss, combatantId: 'c-grukk' }, minion],
    combat: { round: 1, groups: [], combatants: [grukk, mira, lair], ended: [], concentrationNotices: [] },
  }

  it('the lists with nothing selected: the turn order is in the Combat Tracker, not the right panel', () => {
    expect(panelView(fighting, emptySelection, 'select')).toEqual({ kind: 'lists' })
  })

  it('the lists for a selected Token, PC or the Lair: they open the detail window instead', () => {
    for (const selection of [selectToken('boss'), selectToken('minion'), selectCombatant(mira), selectCombatant(lair)]) {
      expect(panelView(fighting, selection, 'select')).toEqual({ kind: 'lists' })
    }
  })

  it('a selected Area, and tool options, as outside Combat', () => {
    expect(panelView(fighting, selectAreas(['hall']), 'select')).toEqual({ kind: 'area', area: hall })
    expect(panelView(fighting, selectMarker('fireball'), 'select')).toEqual({ kind: 'lists' })
    expect(panelView(fighting, emptySelection, 'polygon')).toEqual({ kind: 'tool', tool: 'polygon' })
    expect(panelView(fighting, selectToken('boss'), 'token')).toEqual({ kind: 'tool', tool: 'token' })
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
