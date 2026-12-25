import { describe, expect, it } from 'vitest'
import type { AreaView, CombatantView, EffectMarkerView, TokenView } from '../../../core/types'
import { aboveHotbar, drawsNewArea, drawTarget, panelView, shapeCommand } from './contextPanel'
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
  it('the Areas and Effect Markers lists with nothing selected', () => {
    expect(panelView(model, emptySelection)).toEqual({ kind: 'lists' })
  })

  it('one selected Area, or several', () => {
    expect(panelView(model, selectAreas(['crypt']))).toEqual({ kind: 'area', area: crypt })
    expect(panelView(model, selectAreas(['hall', 'crypt']))).toEqual({ kind: 'areas', areas: [hall, crypt] })
  })

  it('the lists for a selected Effect Marker or Token, which show elsewhere', () => {
    expect(panelView(model, selectMarker('fireball'))).toEqual({ kind: 'lists' })
    expect(panelView(model, selectToken('boss'))).toEqual({ kind: 'lists' })
  })

  it('ignores selected ids that no longer exist', () => {
    expect(panelView(model, selectAreas(['gone', 'hall']))).toEqual({ kind: 'area', area: hall })
    expect(panelView(model, { areaIds: ['gone'], markerId: 'gone' })).toEqual({ kind: 'lists' })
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

  it('the options of a tool taken in hand after an Effect Marker was selected', () => {
    for (const tool of ['polygon', 'cone', 'calibrate', 'pieces', 'tableViewRect', 'fogRectangle', 'token', 'area'] as const) expect(aboveHotbar(model, selectMarker('fireball'), tool)).toEqual({ kind: 'tool', tool })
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
    expect(panelView(fighting, emptySelection)).toEqual({ kind: 'lists' })
  })

  it('the lists for a selected Token, PC or the Lair: they open the detail window instead', () => {
    for (const selection of [selectToken('boss'), selectToken('minion'), selectCombatant(mira), selectCombatant(lair)]) {
      expect(panelView(fighting, selection)).toEqual({ kind: 'lists' })
    }
  })

  it('a selected Area, as outside Combat', () => {
    expect(panelView(fighting, selectAreas(['hall']))).toEqual({ kind: 'area', area: hall })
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
