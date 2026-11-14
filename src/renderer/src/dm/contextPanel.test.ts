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

  it('the selected Effect Marker', () => {
    expect(panelView(model, selectMarker('fireball'), 'select')).toEqual({ kind: 'marker', marker: fireball })
    expect(panelView(model, selectMarker('fireball'), 'sphere')).toEqual({ kind: 'marker', marker: fireball })
  })

  it('the selected Token, with its Stat Block', () => {
    expect(panelView(model, selectToken('boss'), 'select')).toEqual({ kind: 'token', token: boss })
  })

  it('the Place Token options while placing, even with a Token selected', () => {
    expect(panelView(model, selectToken('boss'), 'token')).toEqual({ kind: 'tool', tool: 'token' })
  })

  it('Calibrate and Player Viewport options even with a selection, as those tools never act on it', () => {
    const selection = { areaIds: ['hall'], markerId: 'fireball' }
    expect(panelView(model, selection, 'calibrate')).toEqual({ kind: 'tool', tool: 'calibrate' })
    expect(panelView(model, selection, 'viewport')).toEqual({ kind: 'tool', tool: 'viewport' })
  })

  it('ignores selected ids that no longer exist', () => {
    expect(panelView(model, selectAreas(['gone', 'hall']), 'select')).toEqual({ kind: 'area', area: hall })
    expect(panelView(model, { areaIds: ['gone'], markerId: 'gone' }, 'select')).toEqual({ kind: 'lists' })
  })

  it("the active tool's options when nothing is selected in any other tool", () => {
    for (const tool of ['viewport', 'polygon', 'rectangle', 'corners', 'sphere', 'cone', 'line', 'cube', 'calibrate'] as const) {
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
    pcId: kind === 'pc' ? id : null,
    active: false,
    dead: false,
    hp: null,
    health: null,
    healthHidden: false,
    reactionUsed: null,
    legendary: null,
    lair: null,
    conditions: [],
  })
  const grukk = combatant('c-grukk', 'monster', 'boss')
  const mira = combatant('c-mira', 'pc', null)
  const lair = combatant('c-lair', 'lair', null)
  const minion: TokenView = { ...boss, id: 'minion', name: 'Snik' }
  const fighting = {
    ...model,
    tokens: [{ ...boss, combatantId: 'c-grukk' }, minion],
    combat: { round: 1, grouped: false, combatants: [grukk, mira, lair], ended: [] },
  }

  it('the lists with nothing selected: the turn order is in the Tracker Bar, not the right panel', () => {
    expect(panelView(fighting, emptySelection, 'select')).toEqual({ kind: 'lists' })
  })

  it("the Combatant panel for a selected Token in the turn order, with the Token's Stat Block", () => {
    expect(panelView(fighting, selectToken('boss'), 'select')).toEqual({ kind: 'combatant', combatant: grukk, token: fighting.tokens[0] })
  })

  it('the Combatant panel without a Token for a selected PC or the Lair', () => {
    expect(panelView(fighting, selectCombatant(mira), 'select')).toEqual({ kind: 'combatant', combatant: mira, token: null })
    expect(panelView(fighting, selectCombatant(lair), 'select')).toEqual({ kind: 'combatant', combatant: lair, token: null })
  })

  it('the Token panel, which offers Add to combat, for a selected Token outside the turn order', () => {
    expect(panelView(fighting, selectToken('minion'), 'select')).toEqual({ kind: 'token', token: minion })
  })

  it('the lists when the selected PC is no longer in the turn order', () => {
    expect(panelView(fighting, { areaIds: [], markerId: null, combatantId: 'gone' }, 'select')).toEqual({ kind: 'lists' })
  })

  it('a selected Area or Effect Marker, and tool options, as outside Combat', () => {
    expect(panelView(fighting, selectAreas(['hall']), 'select')).toEqual({ kind: 'area', area: hall })
    expect(panelView(fighting, selectMarker('fireball'), 'select')).toEqual({ kind: 'marker', marker: fireball })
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
