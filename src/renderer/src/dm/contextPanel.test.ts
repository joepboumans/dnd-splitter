import { describe, expect, it } from 'vitest'
import { drawTarget, panelView } from './contextPanel'

const model = { areas: [{ id: 'hall' }, { id: 'crypt' }], effectMarkers: [{ id: 'fireball' }] }
const nothing = { areaIds: [], markerId: null }

describe('what the right panel shows', () => {
  it('the Areas and Effect Markers lists in the Select tool with nothing selected', () => {
    expect(panelView(model, nothing, 'select')).toEqual({ kind: 'lists' })
  })

  it('one selected Area, ahead of the tool options', () => {
    for (const tool of ['select', 'polygon', 'rectangle', 'corners', 'cone'] as const) {
      expect(panelView(model, { areaIds: ['crypt'], markerId: null }, tool)).toEqual({ kind: 'area', area: { id: 'crypt' } })
    }
  })

  it('several selected Areas', () => {
    expect(panelView(model, { areaIds: ['hall', 'crypt'], markerId: null }, 'select')).toEqual({ kind: 'areas', areas: [{ id: 'hall' }, { id: 'crypt' }] })
  })

  it('the selected Effect Marker', () => {
    expect(panelView(model, { areaIds: [], markerId: 'fireball' }, 'select')).toEqual({ kind: 'marker', marker: { id: 'fireball' } })
    expect(panelView(model, { areaIds: [], markerId: 'fireball' }, 'sphere')).toEqual({ kind: 'marker', marker: { id: 'fireball' } })
  })

  it('Calibrate and Player Viewport options even with a selection, as those tools never act on it', () => {
    const selection = { areaIds: ['hall'], markerId: 'fireball' }
    expect(panelView(model, selection, 'calibrate')).toEqual({ kind: 'tool', tool: 'calibrate' })
    expect(panelView(model, selection, 'viewport')).toEqual({ kind: 'tool', tool: 'viewport' })
  })

  it('ignores selected ids that no longer exist', () => {
    expect(panelView(model, { areaIds: ['gone', 'hall'], markerId: null }, 'select')).toEqual({ kind: 'area', area: { id: 'hall' } })
    expect(panelView(model, { areaIds: ['gone'], markerId: 'gone' }, 'select')).toEqual({ kind: 'lists' })
  })

  it("the active tool's options when nothing is selected in any other tool", () => {
    for (const tool of ['viewport', 'polygon', 'rectangle', 'corners', 'sphere', 'cone', 'line', 'cube', 'calibrate'] as const) {
      expect(panelView(model, nothing, tool)).toEqual({ kind: 'tool', tool })
    }
  })
})

describe('the draw target of Polygon and Rectangle', () => {
  const areas = [{ id: 'hall', name: 'Entrance hall' }, { id: 'crypt', name: 'Crypt' }]

  it('adds a Shape to the one selected Area', () => {
    expect(drawTarget(areas, ['crypt'])).toBe('Adds a Shape to Crypt.')
  })

  it('creates a new Area when no Area, or several, are selected', () => {
    expect(drawTarget(areas, [])).toBe('Creates a new Area.')
    expect(drawTarget(areas, ['hall', 'crypt'])).toBe('Creates a new Area.')
  })
})
