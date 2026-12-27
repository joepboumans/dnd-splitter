import { describe, expect, it } from 'vitest'
import type { AreaEffect } from '../../../../core/areaEffects'
import { effectMarkerView } from '../../../../core/effectMarkers'
import type { StatBlock } from '../../../../core/library'
import type { AreaView, Command, DmViewModel, EffectMarkerView, MapPieceView, Point, RulerView, TokenView } from '../../../../core/types'
import type { PlacingEffect } from '../placeEffect'
import { emptySelection, selectRuler, selectToken, type Selection } from '../selectTool'
import type { MapViewCallbacks, Placing, PointerInput, ToolContext } from './context'
import { createTool } from './index'
import type { Tool } from './rail'

const PPS = 50

function marker(id: string, origin: Point, sizeFt = 10): EffectMarkerView {
  return effectMarkerView({ id, kind: 'sphere', origin, sizeFt, widthFt: 5, rotation: 0, colour: '#ff7a1a', label: '', hiddenFromPlayers: false }, PPS)
}

const room: AreaView = {
  id: 'area-1',
  name: 'Room',
  revealed: false,
  inverse: false,
  shapes: [{ id: 'shape-1', kind: 'rectangle', points: [{ x: 500, y: 500 }, { x: 700, y: 500 }, { x: 700, y: 700 }, { x: 500, y: 700 }] }],
}

function model(over: Partial<DmViewModel> = {}): DmViewModel & { map: NonNullable<DmViewModel['map']> } {
  return {
    projectName: 'Test',
    map: { id: 'map-1', x: 0, y: 0, width: 1000, height: 1000, pieces: [] },
    calibration: { pixelsPerSquare: PPS, offsetX: 0, offsetY: 0 },
    areas: [room],
    tokens: [],
    effectMarkers: [marker('marker-1', { x: 200, y: 200 })],
    tableViewRect: { rotation: 0, mapRect: { x: 0, y: 0, width: 500, height: 300 }, square: { col: 0, row: 0 }, zoom: 1, squaresAcross: 10, squaresDown: 6 },
    tableZoom: { sent: 1, min: 1 / 8, fit: 0.5 },
    display: { diagonalCm: 58, widthPx: 1920, heightPx: 1080 },
    gridOverlay: { dm: true, player: false },
    backdrop: { colour: null, custom: false },
    mapPixelsNeeded: [],
    canUndo: false,
    canRedo: false,
    unsent: { count: 0, nothingSent: false, areaIds: [], removed: 0, tokenIds: [], removedTokens: 0, calibration: false, tableViewRect: false, gridOverlay: false, backdrop: false },
    ...over,
  } as DmViewModel & { map: NonNullable<DmViewModel['map']> }
}

/** A Tool with a fake context that records the commands it dispatches and the callbacks it makes. */
function setUp(tool: Tool, opts: { selection?: Selection; model?: DmViewModel; placing?: Placing; pinning?: string; placingEffect?: PlacingEffect; fogBrushFt?: number; waitFor?: Promise<void> } = {}) {
  const sent: Command[] = []
  const calls: [string, ...unknown[]][] = []
  const callbacks = new Proxy({} as MapViewCallbacks, {
    get: (_target, name: string) => (...args: unknown[]) => calls.push([name, ...args]),
  })
  const ctx: ToolContext = {
    model: () => (opts.model ?? model()) as ReturnType<ToolContext['model']>,
    selection: () => opts.selection ?? emptySelection,
    screenPx: () => 1,
    placing: () => opts.placing ?? null,
    pinning: () => opts.pinning ?? null,
    placingEffect: () => opts.placingEffect ?? null,
    fogBrushFt: () => opts.fogBrushFt ?? 5,
    dispatch: async (command) => {
      sent.push(command)
      await opts.waitFor
      return { ok: true, result: command.type === 'addEffectMarker' ? { createdId: 'marker-9' } : {} }
    },
    callbacks,
    refresh: () => {},
  }
  return { tool: createTool(tool, ctx), sent, calls }
}

/** A pointer input at a Map point; the screen point is the same at the fake context's 1:1 zoom. */
const at = (x: number, y: number, shift = false, alt = false): PointerInput => ({ map: { x, y }, screen: { x, y }, shift, alt })
/** The same with Alt held. */
const altAt = (x: number, y: number, shift = false): PointerInput => at(x, y, shift, true)
/** Lets dispatched commands' promises settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('Polygon', () => {
  it('adds snapped corners and finishes on the first corner once there are three', () => {
    const { tool, calls } = setUp('polygon')
    for (const [x, y] of [[4, 3], [98, 2], [102, 96]]) tool.press(at(x, y))
    expect(tool.busy()).toBe(true)
    tool.press(at(3, -4))
    expect(calls).toEqual([['onShapeDrawn', { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] }]])
    expect(tool.busy()).toBe(false)
  })

  it('will not finish with fewer than three corners, and ignores a click on the last corner', () => {
    const { tool, calls } = setUp('polygon')
    tool.press(at(0, 0))
    tool.press(at(100, 0))
    tool.press(at(101, 1))
    expect(tool.finish!()).toBe(false)
    expect(calls).toEqual([])
    expect(tool.preview().dots.filter((d) => d.style === 'solid')).toHaveLength(2)
  })

  it('places a Shift-clicked corner where it was clicked, Off-Grid', () => {
    const { tool, calls } = setUp('polygon')
    tool.press(at(4, 3))
    tool.press(at(123, 7, true))
    tool.press(at(102, 96))
    expect(tool.finish!()).toBe(true)
    expect(calls).toEqual([
      ['onShapeDrawn', { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 123, y: 7, offGrid: true }, { x: 100, y: 100 }] }],
    ])
  })

  it('finishes on a click near an Off-Grid first corner', () => {
    const { tool, calls } = setUp('polygon')
    tool.press(at(13, 17, true))
    tool.press(at(100, 0))
    tool.press(at(100, 100))
    tool.press(at(16, 20, true))
    expect(calls).toHaveLength(1)
    expect(tool.busy()).toBe(false)
  })

  it('right-click takes back the last corner', () => {
    const { tool, calls } = setUp('polygon')
    tool.press(at(0, 0))
    tool.press(at(100, 0))
    tool.press(at(300, 300))
    expect(tool.takeBack!()).toBe(true)
    tool.press(at(100, 100))
    tool.finish!()
    expect(calls).toEqual([['onShapeDrawn', { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] }]])
    expect(tool.takeBack!()).toBe(false)
  })

  it('keeps its corners when the pointer is lost, but not on Esc', () => {
    const { tool } = setUp('polygon')
    tool.press(at(0, 0))
    tool.endDrag!()
    expect(tool.busy()).toBe(true)
    tool.cancel()
    expect(tool.busy()).toBe(false)
  })
})

describe('Rectangle', () => {
  it('draws a Shape from a drag across Squares, with a Squares label', () => {
    const { tool, calls } = setUp('rectangle')
    tool.press(at(2, 2))
    tool.move(at(98, 52))
    expect(tool.preview().label?.text).toBe('2 × 1')
    tool.release(at(98, 52))
    expect(calls).toEqual([['onShapeDrawn', { kind: 'rectangle', from: { x: 2, y: 2 }, to: { x: 98, y: 52 } }]])
  })

  it('draws nothing when the drag has no width or no height', () => {
    const { tool, calls } = setUp('rectangle')
    tool.press(at(0, 0))
    tool.move(at(140, 10))
    tool.release(at(140, 10))
    expect(calls).toEqual([])
  })
})

describe('Fog tool (ADR-0030)', () => {
  it('Fog rectangle clears a Grid-snapped rectangle, with a Squares label', () => {
    const { tool, sent } = setUp('fogRectangle')
    tool.press(at(4, 2))
    tool.move(at(148, 52))
    expect(tool.preview().label?.text).toBe('3 × 1')
    tool.release(at(148, 52))
    expect(sent).toEqual([{ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'rectangle', x: 0, y: 0, width: 150, height: 50 } }])
  })

  it('Shift+drag fogs back, and the outline shows it while Shift is held', () => {
    const { tool, sent } = setUp('fogRectangle')
    tool.move(at(10, 10, true))
    expect(tool.preview().fogBack).toBe(true)
    tool.move(at(10, 10))
    expect(tool.preview().fogBack).toBeUndefined()
    tool.press(at(98, 2, true))
    tool.move(at(2, 98, true))
    tool.release(at(2, 98, true))
    expect(sent).toEqual([{ type: 'addClearingStroke', stroke: { op: 'fog', kind: 'rectangle', x: 0, y: 0, width: 100, height: 100 } }])
  })

  it('Fog rectangle clears nothing for a drag with no width', () => {
    const { tool, sent } = setUp('fogRectangle')
    tool.press(at(0, 0))
    tool.move(at(140, 10))
    tool.release(at(140, 10))
    expect(sent).toEqual([])
  })

  it('Fog brush paints along the drag, Off-Grid, at the brush size, and shows the brush outline', () => {
    const { tool, sent } = setUp('fogBrush', { fogBrushFt: 7.5 })
    tool.move(at(103, 107))
    expect(tool.preview().lines).toEqual([{ points: [{ x: 103, y: 107 }], closed: true, radius: 75 }])
    tool.press(at(103, 107))
    tool.move(at(203, 107))
    tool.move(at(303, 207))
    expect(tool.draftClearing?.()).toEqual({ op: 'clear', kind: 'brush', points: [{ x: 103, y: 107 }, { x: 203, y: 107 }, { x: 303, y: 207 }], radius: 75 })
    tool.release(at(303, 207))
    expect(sent).toEqual([{ type: 'addClearingStroke', stroke: { op: 'clear', kind: 'brush', points: [{ x: 103, y: 107 }, { x: 203, y: 107 }, { x: 303, y: 207 }], radius: 75 } }])
    expect(tool.draftClearing?.()).toBeNull()
  })

  it('a click with the Fog brush stamps one circle of its size', () => {
    const { tool, sent } = setUp('fogBrush')
    tool.press(at(120, 130, true))
    tool.move(at(121, 131, true))
    tool.release(at(121, 131, true))
    expect(sent).toEqual([{ type: 'addClearingStroke', stroke: { op: 'fog', kind: 'circle', centre: { x: 120, y: 130 }, radius: 50 } }])
  })
})

describe('Table View rectangle', () => {
  it('moves only when the drag reaches another whole Square at Table Scale', () => {
    const { tool, sent } = setUp('tableViewRect')
    expect(tool.press(at(100, 100))).toBe(true)
    tool.move(at(120, 100))
    expect(sent).toEqual([])
    tool.move(at(130, 100))
    expect(sent).toEqual([{ type: 'moveTableViewRect', topLeft: { x: 30, y: 0 } }])
  })

  it('leaves presses and the wheel outside the Table View rectangle to the DM view', () => {
    const { tool, sent } = setUp('tableViewRect')
    expect(tool.press(at(800, 800))).toBe(false)
    expect(tool.wheel!({ x: 800, y: 800 }, { x: 0, y: 100 }, false)).toBe(false)
    expect(tool.wheel!({ x: 100, y: 100 }, { x: 0, y: 100 }, false)).toBe(true)
    // How far one wheel step zooms is tableZoom's business (wheelZoom); here it only has to zoom out.
    expect(sent).toEqual([{ type: 'zoomTableViewRect', zoom: expect.any(Number) }])
    expect((sent[0] as { zoom: number }).zoom).toBeLessThan(1)
  })
})

describe('Edit corners', () => {
  it('drags a corner of a selected Area only', () => {
    const notSelected = setUp('corners')
    expect(notSelected.tool.press(at(700, 500))).toBe(false)

    const { tool, sent } = setUp('corners', { selection: { areaIds: ['area-1'], markerId: null } })
    expect(tool.press(at(703, 497))).toBe(true)
    tool.move(at(760, 440))
    tool.release(at(760, 440))
    expect(sent).toEqual([{ type: 'moveShapeCorner', areaId: 'area-1', shapeId: 'shape-1', cornerIndex: 1, to: { x: 750, y: 450 } }])
  })

  it('a click on a corner, without a drag, commits nothing', () => {
    const { tool, sent } = setUp('corners', { selection: { areaIds: ['area-1'], markerId: null } })
    expect(tool.press(at(703, 497))).toBe(true)
    tool.move(at(705, 499))
    tool.release(at(705, 499))
    expect(sent).toEqual([])
    expect(tool.busy()).toBe(false)
  })

  it('Shift-drag previews and commits the corner Off-Grid', () => {
    const { tool, sent } = setUp('corners', { selection: { areaIds: ['area-1'], markerId: null } })
    tool.press(at(703, 497))
    tool.move(at(760, 440, true))
    expect(tool.preview().dots.filter((d) => d.style === 'faint').map((d) => d.at)).toEqual([{ x: 757, y: 443 }])
    tool.release(at(760, 440, true))
    expect(sent).toEqual([{ type: 'moveShapeCorner', areaId: 'area-1', shapeId: 'shape-1', cornerIndex: 1, to: { x: 757, y: 443 }, offGrid: true }])
  })

  it('letting go of Shift mid-drag previews and commits the corner snapped', () => {
    const { tool, sent } = setUp('corners', { selection: { areaIds: ['area-1'], markerId: null } })
    tool.press(at(703, 497))
    tool.move(at(760, 440, true))
    tool.move(at(760, 440))
    expect(tool.preview().dots.filter((d) => d.style === 'faint').map((d) => d.at)).toEqual([{ x: 750, y: 450 }])
    tool.release(at(760, 440))
    expect(sent).toEqual([{ type: 'moveShapeCorner', areaId: 'area-1', shapeId: 'shape-1', cornerIndex: 1, to: { x: 750, y: 450 } }])
  })
  it('letting go of Shift before release, with no move after, commits the corner snapped', () => {
    const { tool, sent } = setUp('corners', { selection: { areaIds: ['area-1'], markerId: null } })
    tool.press(at(703, 497))
    tool.move(at(760, 440, true))
    tool.release(at(760, 440))
    expect(sent).toEqual([{ type: 'moveShapeCorner', areaId: 'area-1', shapeId: 'shape-1', cornerIndex: 1, to: { x: 750, y: 450 } }])
  })

  it('holding Shift at release, after a move without it, commits the corner Off-Grid', () => {
    const { tool, sent } = setUp('corners', { selection: { areaIds: ['area-1'], markerId: null } })
    tool.press(at(703, 497))
    tool.move(at(760, 440))
    tool.release(at(760, 440, true))
    expect(sent).toEqual([{ type: 'moveShapeCorner', areaId: 'area-1', shapeId: 'shape-1', cornerIndex: 1, to: { x: 757, y: 443 }, offGrid: true }])
  })
})

describe('Effect Marker Tools', () => {
  it('a click places the default size', async () => {
    const { tool, sent, calls } = setUp('cone')
    tool.press(at(102, 98))
    tool.release(at(102, 98))
    await settle()
    expect(sent).toEqual([{ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 100, y: 100 }, sizeFt: 15, rotation: 0, widthFt: 5 } }])
    expect(calls).toEqual([['onMarkerPlaced', 'marker-9', false]])
  })

  it('keeps the tool when Alt is held at release, after a click or a drag', async () => {
    const { tool, calls } = setUp('sphere')
    tool.press(at(100, 100))
    tool.release(altAt(100, 100))
    tool.press(altAt(100, 100))
    tool.move(altAt(300, 100))
    tool.release(altAt(300, 100, true))
    tool.press(altAt(400, 100))
    tool.move(altAt(600, 100))
    tool.release(at(600, 100))
    await settle()
    expect(calls).toEqual([
      ['onMarkerPlaced', 'marker-9', true],
      ['onMarkerPlaced', 'marker-9', true],
      ['onMarkerPlaced', 'marker-9', false],
    ])
  })

  it('players watch a drag-out, which is committed on release', async () => {
    const { tool, sent } = setUp('sphere')
    tool.press(at(100, 100))
    tool.move(at(300, 100))
    const shown = { kind: 'sphere', origin: { x: 100, y: 100 }, sizeFt: 20, rotation: 0, widthFt: 5 }
    expect(sent).toEqual([{ type: 'showInProgressEffectMarker', inProgress: { marker: shown } }])
    tool.release(at(300, 100))
    await settle()
    expect(sent.at(-1)).toEqual({ type: 'addEffectMarker', marker: shown })
  })

  it('a click near a Square centre places the Origin there', async () => {
    const { tool, sent } = setUp('sphere')
    tool.press(at(129, 72))
    tool.release(at(129, 72))
    await settle()
    expect(sent).toEqual([{ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 125, y: 75 }, sizeFt: 20, rotation: 0, widthFt: 5 } }])
  })

  it('a drag-out from near a Square edge midpoint shows players the Origin there', () => {
    const { tool, sent } = setUp('line')
    tool.press(at(102, 122))
    tool.move(at(402, 122))
    expect(sent).toEqual([{ type: 'showInProgressEffectMarker', inProgress: { marker: { kind: 'line', origin: { x: 100, y: 125 }, sizeFt: 30, rotation: 0, widthFt: 5 } } }])
  })

  it('Shift places the Origin Off-Grid', async () => {
    const { tool, sent } = setUp('cone')
    tool.press(at(102, 98, true))
    tool.release(at(102, 98, true))
    await settle()
    expect(sent).toEqual([{ type: 'addEffectMarker', marker: { kind: 'cone', origin: { x: 102, y: 98 }, offGrid: true, sizeFt: 15, rotation: 0, widthFt: 5 } }])
  })

  it('Esc mid-drag puts it back for players and commits nothing', () => {
    const { tool, sent } = setUp('sphere')
    tool.press(at(100, 100))
    tool.move(at(300, 100))
    tool.cancel()
    tool.release(at(300, 100))
    expect(sent.map((c) => c.type)).toEqual(['showInProgressEffectMarker', 'showInProgressEffectMarker'])
    expect(sent.at(-1)).toEqual({ type: 'showInProgressEffectMarker', inProgress: null })
  })
})

describe('Select', () => {
  it('selects and moves an Effect Marker, snapped to the Grid', async () => {
    const { tool, sent, calls } = setUp('select')
    expect(tool.press(at(205, 205))).toBe(true)
    tool.move(at(262, 205))
    tool.release(at(262, 205))
    await settle()
    expect(calls).toEqual([['onMarkerSelect', 'marker-1']])
    expect(sent.at(-1)).toEqual({ type: 'updateEffectMarker', markerId: 'marker-1', changes: { origin: { x: 250, y: 200 } } })
  })

  it('moves an Effect Marker to the nearest half-Square point, and players watch it there', async () => {
    const { tool, sent } = setUp('select')
    tool.press(at(205, 205))
    tool.move(at(232, 228))
    expect(sent.at(-1)).toEqual({ type: 'showInProgressEffectMarker', inProgress: { markerId: 'marker-1', changes: { origin: { x: 225, y: 225 } } } })
    tool.release(at(232, 228))
    await settle()
    expect(sent.at(-1)).toEqual({ type: 'updateEffectMarker', markerId: 'marker-1', changes: { origin: { x: 225, y: 225 } } })
  })

  it('moves an Effect Marker Off-Grid with Shift', async () => {
    const { tool, sent } = setUp('select')
    tool.press(at(205, 205))
    tool.move(at(262, 211, true))
    tool.release(at(262, 211, true))
    await settle()
    expect(sent.at(-1)).toEqual({ type: 'updateEffectMarker', markerId: 'marker-1', changes: { origin: { x: 257, y: 206 }, offGrid: true } })
  })

  it('letting go of Shift before release, with no move after, commits the Effect Marker snapped', async () => {
    const { tool, sent } = setUp('select')
    tool.press(at(205, 205))
    tool.move(at(262, 211, true))
    tool.release(at(262, 211))
    await settle()
    expect(sent.at(-1)).toEqual({ type: 'updateEffectMarker', markerId: 'marker-1', changes: { origin: { x: 250, y: 200 } } })
  })

  it('a click on an Off-Grid marker selects it without snapping it', async () => {
    const { tool, sent } = setUp('select', { model: model({ effectMarkers: [marker('marker-1', { x: 213, y: 207 })] }) })
    tool.press(at(214, 208))
    tool.move(at(215, 209))
    tool.release(at(215, 209))
    await settle()
    expect(sent.filter((c) => c.type === 'updateEffectMarker')).toEqual([])
  })

  it('a drag back to where the marker started commits nothing', async () => {
    const { tool, sent } = setUp('select')
    tool.press(at(205, 205))
    tool.move(at(305, 205))
    tool.move(at(210, 205))
    tool.release(at(210, 205))
    await settle()
    expect(sent.some((c) => c.type === 'updateEffectMarker')).toBe(false)
  })

  it('leaves the empty Map to the DM view, and a click there selects an Area or nothing', () => {
    const { tool, calls } = setUp('select')
    expect(tool.press(at(600, 600))).toBe(false)
    tool.click!(at(600, 600, true))
    tool.click!(at(900, 100))
    expect(calls).toEqual([
      ['onAreaClick', 'area-1', true],
      ['onEmptyClick', false],
    ])
  })

  it('resizes the selected marker by its handle rather than moving it', async () => {
    const { tool, sent } = setUp('select', { selection: { areaIds: [], markerId: 'marker-1' } })
    // A 10 ft sphere at (200, 200) has its handle 100 px to the right.
    expect(tool.press(at(300, 200))).toBe(true)
    tool.move(at(400, 200))
    tool.release(at(400, 200))
    await settle()
    expect(sent.at(-1)).toEqual({ type: 'updateEffectMarker', markerId: 'marker-1', changes: { sizeFt: 20 } })
  })
})

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }

function token(id: string, centre: Point, diameterPx = PPS): TokenView {
  return {
    id,
    label: 'G1',
    colour: '#5b8c3a',
    imageId: null,
    centre,
    diameterPx,
    name: 'Goblin 1',
    size: 'small',
    hiddenFromPlayers: false,
    visibleToPlayers: true,
    statBlock: goblin,
    hp: { current: 7, max: 7, temp: 0 },
    health: 'Healthy',
    healthHidden: false,
    combatantId: null,
  }
}

describe('Place Token', () => {
  const art = new Uint8Array([1, 2, 3])

  it('places a Token of the picked Stat Block on every click, Off-Grid with Shift', () => {
    const { tool, sent } = setUp('token', { placing: { statBlock: goblin, tokenImage: art } })
    tool.click!(at(120, 130))
    tool.click!(at(320, 130, true))

    expect(sent).toEqual([
      { type: 'addToken', statBlock: goblin, tokenImage: art, at: { x: 120, y: 130 } },
      { type: 'addToken', statBlock: goblin, tokenImage: art, at: { x: 320, y: 130 }, offGrid: true },
    ])
  })

  it('previews the Token where it would land: snapped to the Square centre, or under the pointer with Shift', () => {
    const { tool } = setUp('token', { placing: { statBlock: { ...goblin, size: 'large' } } })
    tool.move(at(120, 130))
    expect(tool.preview().lines).toEqual([{ points: [{ x: 100, y: 150 }], closed: true, radius: 50 }])
    tool.move(at(120, 130, true))
    expect(tool.preview().lines).toEqual([{ points: [{ x: 120, y: 130 }], closed: true, radius: 50 }])
  })

  it('does nothing without a picked Stat Block, and lets the DM pan by dragging', () => {
    const { tool, sent } = setUp('token')
    tool.click!(at(120, 130))
    expect(sent).toEqual([])
    expect(tool.press(at(120, 130))).toBe(false)
  })
})

describe('Pin on Map', () => {
  it('pins the picked Note where the DM clicks, once, and names it at the pointer until then', async () => {
    const { tool, sent, calls } = setUp('notePin', { pinning: 'NPCs/Bob.md' })
    tool.move(at(120, 130))
    expect(tool.preview().label).toEqual({ text: 'Pin Bob here', at: { x: 120, y: 130 } })
    tool.click!(at(120, 130))
    tool.click!(at(320, 130))
    await settle()
    expect(sent).toEqual([{ type: 'addNotePin', path: 'NPCs/Bob.md', x: 120, y: 130 }])
    expect(calls).toEqual([['onNotePinned']])
  })

  it('does nothing without a picked Note, and lets the DM pan by dragging', () => {
    const { tool, sent } = setUp('notePin')
    tool.move(at(120, 130))
    tool.click!(at(120, 130))
    expect(sent).toEqual([])
    expect(tool.preview().label).toBeNull()
    expect(tool.press(at(120, 130))).toBe(false)
  })
})

describe('Place Area', () => {
  const fireball: AreaEffect = { label: 'Fireball', kind: 'sphere', sizeFt: 20, colour: '#e8452c', damageType: 'fire', durationRounds: null }
  const breath: AreaEffect = { label: 'Fire Breath', kind: 'cone', sizeFt: 15, colour: '#e8452c', damageType: 'fire', durationRounds: null }
  const withCaster = () => model({ tokens: [token('token-1', { x: 125, y: 125 })] })

  it('shows players a sphere following the mouse, snapped, and drops it on a click', async () => {
    const { tool, sent, calls } = setUp('area', { model: withCaster(), placingEffect: { effect: fireball, casterTokenId: 'token-1' } })
    tool.move(at(310, 290))
    tool.click!(at(310, 290))
    await settle()

    const shape = { kind: 'sphere', origin: { x: 300, y: 300 }, sizeFt: 20, rotation: 0, label: 'Fireball', damageType: 'fire' }
    expect(sent).toEqual([
      // Its duration only counts once it is placed.
      { type: 'showInProgressEffectMarker', inProgress: { marker: shape } },
      { type: 'addEffectMarker', marker: { ...shape, duration: 'instantaneous' } },
    ])
    expect(calls).toEqual([['onAreaPlaced', 'marker-9']])
  })

  it('starts a cone at the edge of its caster and points it at the mouse', () => {
    const { tool, sent } = setUp('area', { model: withCaster(), placingEffect: { effect: breath, casterTokenId: 'token-1' } })
    tool.move(at(125, 400))

    expect(sent).toEqual([
      { type: 'showInProgressEffectMarker', inProgress: { marker: expect.objectContaining({ kind: 'cone', origin: { x: 125, y: 150 }, offGrid: true, rotation: 90 }) } },
    ])
  })

  it('puts a cone or line without a caster at the mouse', () => {
    const line: AreaEffect = { ...breath, label: 'Lightning Bolt', kind: 'line', widthFt: 5 }
    for (const effect of [breath, line]) {
      const { tool, sent } = setUp('area', { model: withCaster(), selection: selectToken('token-1'), placingEffect: { effect, casterTokenId: null, casterPcId: 'pc-1' } })
      tool.move(at(310, 290))
      expect(sent).toEqual([{ type: 'showInProgressEffectMarker', inProgress: { marker: expect.objectContaining({ kind: effect.kind, origin: { x: 300, y: 300 }, rotation: 0 }) } }])
    }
  })

  it('names the PC that casts a concentration Spell from its sheet once it is placed (#442)', async () => {
    const web: AreaEffect = { label: 'Web', kind: 'cube', sizeFt: 20, colour: null, durationRounds: 600, concentration: {} }
    const { tool, sent } = setUp('area', { model: withCaster(), selection: selectToken('token-1'), placingEffect: { effect: web, casterTokenId: null, casterPcId: 'pc-1' } })
    tool.move(at(310, 290))
    tool.click!(at(310, 290))
    await settle()
    const shape = { kind: 'cube', origin: { x: 300, y: 300 }, sizeFt: 20, rotation: 0, label: 'Web' }
    expect(sent).toEqual([
      { type: 'showInProgressEffectMarker', inProgress: { marker: shape } },
      { type: 'addEffectMarker', marker: { ...shape, duration: { rounds: 600, pcId: 'pc-1' }, concentration: { pcId: 'pc-1' } } },
    ])
  })

  it('ignores the mouse once clicked, so no second placer shows and a double-click places one marker', async () => {
    const { tool, sent } = setUp('area', { model: withCaster(), placingEffect: { effect: fireball, casterTokenId: 'token-1' } })
    tool.move(at(300, 300))
    expect(tool.draggedMarker!()).toMatchObject({ marker: { kind: 'sphere', origin: { x: 300, y: 300 } } })
    tool.click!(at(300, 300))
    tool.move(at(400, 300))
    tool.click!(at(400, 300))
    expect(tool.draggedMarker!()).toBeNull()
    await settle()
    tool.move(at(500, 300))

    expect(sent.map((c) => c.type)).toEqual(['showInProgressEffectMarker', 'addEffectMarker'])
  })

  it('stops showing players the marker on Esc, and lets the DM pan by dragging', () => {
    const { tool, sent } = setUp('area', { model: withCaster(), placingEffect: { effect: fireball, casterTokenId: 'token-1' } })
    expect(tool.press(at(120, 130))).toBe(false)
    tool.move(at(300, 300))
    tool.cancel()

    expect(sent.at(-1)).toEqual({ type: 'showInProgressEffectMarker', inProgress: null })
  })
})

describe('Select: Tokens', () => {
  it('selects a Token on press and moves it by dragging, snapped to the Square centre', async () => {
    const { tool, sent, calls } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 })] }) })
    expect(tool.press(at(130, 120))).toBe(true)
    expect(calls).toEqual([['onTokenSelect', 'token-1']])
    tool.move(at(240, 230))
    expect(tool.preview().lines).toEqual([{ points: [{ x: 225, y: 225 }], closed: true, radius: 25 }])
    tool.release(at(240, 230))
    await settle()
    expect(sent).toEqual([{ type: 'moveToken', tokenId: 'token-1', to: { x: 235, y: 235 } }])
    expect(calls).toEqual([['onTokenSelect', 'token-1']])
  })

  it('says a Token was clicked once it is let go without a drag, selected already or not', () => {
    const { tool, calls } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 })] }), selection: selectToken('token-1') })
    tool.press(at(130, 120))
    expect(calls).toEqual([['onTokenSelect', 'token-1']])
    tool.release(at(131, 121))
    expect(calls).toEqual([['onTokenSelect', 'token-1'], ['onTokenClick', 'token-1']])
  })

  it('moves a Token Off-Grid when Shift is held at release', async () => {
    const { tool, sent } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 })] }) })
    tool.press(at(130, 120))
    tool.move(at(240, 230))
    tool.release(at(240, 230, true))
    await settle()
    expect(sent).toEqual([{ type: 'moveToken', tokenId: 'token-1', to: { x: 235, y: 235 }, offGrid: true }])
  })

  it('leaves a Token where it is after a click without a drag', async () => {
    const { tool, sent } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 })] }) })
    tool.press(at(130, 120))
    tool.release(at(131, 121))
    await settle()
    expect(sent).toEqual([])
  })

  it('a right-click on a Token selects it and opens its menu there, the top-most one of a crowd', () => {
    const { tool, calls } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 }), token('token-2', { x: 135, y: 125 })] }) })
    expect(tool.contextMenu?.(at(130, 120))).toBe(true)
    expect(calls).toEqual([
      ['onTokenSelect', 'token-2'],
      ['onTokenMenu', 'token-2', { x: 130, y: 120 }],
    ])
  })

  it('a right-click off every Token opens no menu', () => {
    const { tool, calls } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 })] }) })
    expect(tool.contextMenu?.(at(400, 400))).toBe(false)
    expect(calls).toEqual([])
  })
})

describe('Select: a crowd of Tokens and Effect Markers', () => {
  const stacked = () => model({ tokens: [token('token-1', { x: 125, y: 125 }), token('token-2', { x: 135, y: 125 })], effectMarkers: [marker('marker-1', { x: 100, y: 100 })] })

  it('a click on two Tokens selects nothing yet and opens the Stack picker, top-most first', () => {
    const { tool, calls } = setUp('select', { model: stacked() })
    expect(tool.press(at(130, 125))).toBe(true)
    expect(calls).toEqual([])
    tool.release(at(131, 126))
    expect(calls).toEqual([
      ['onStackPicker', [{ kind: 'token', id: 'token-2' }, { kind: 'token', id: 'token-1' }, { kind: 'marker', id: 'marker-1' }], { x: 131, y: 126 }],
    ])
  })

  it('a drag on two Tokens moves and selects the top-most one', async () => {
    const { tool, sent, calls } = setUp('select', { model: stacked() })
    tool.press(at(130, 125))
    tool.move(at(240, 230))
    tool.release(at(240, 230))
    await settle()
    expect(calls).toEqual([['onTokenSelect', 'token-2']])
    // Dragged 110 px right and 105 down from its centre; the Session snaps it.
    expect(sent).toEqual([{ type: 'moveToken', tokenId: 'token-2', to: { x: 245, y: 230 } }])
  })

  it('Alt+click on a Token over an Effect Marker selects the marker, and Alt+drag moves it', async () => {
    const { tool, sent, calls } = setUp('select', { model: stacked() })
    expect(tool.press(altAt(130, 125))).toBe(true)
    expect(calls).toEqual([['onMarkerSelect', 'marker-1']])
    tool.move(altAt(180, 125))
    tool.release(altAt(180, 125))
    await settle()
    // Its Origin dragged 50 px right, onto the next Grid corner.
    expect(sent.at(-1)).toEqual({ type: 'updateEffectMarker', markerId: 'marker-1', changes: { origin: { x: 150, y: 100 } } })
  })

  it('Alt+click on Tokens with no Effect Marker under them is a click on empty Map', () => {
    const { tool, calls } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 })], effectMarkers: [] }) })
    expect(tool.press(altAt(130, 125))).toBe(false)
    tool.click!(altAt(130, 125))
    expect(calls).toEqual([['onEmptyClick', false]])
  })

  it('a click on two Effect Markers and no Token opens the Stack picker', () => {
    const markers = [marker('marker-1', { x: 200, y: 200 }), marker('marker-2', { x: 210, y: 200 })]
    const { tool, calls } = setUp('select', { model: model({ effectMarkers: markers }) })
    tool.press(at(205, 205))
    tool.release(at(205, 205))
    expect(calls).toEqual([['onStackPicker', [{ kind: 'marker', id: 'marker-2' }, { kind: 'marker', id: 'marker-1' }], { x: 205, y: 205 }]])
  })

  it('a click on one Token over Effect Markers selects it on press and opens no Stack picker', () => {
    const { tool, calls } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 })], effectMarkers: [marker('marker-1', { x: 125, y: 125 })] }) })
    tool.press(at(130, 125))
    tool.release(at(130, 125))
    expect(calls).toEqual([['onTokenSelect', 'token-1'], ['onTokenClick', 'token-1']])
  })
})

describe('Calibrate', () => {
  it('keeps the last two clicks and shows the Grid', () => {
    const { tool, calls } = setUp('calibrate')
    for (const x of [10, 20, 30]) tool.press(at(x, 0))
    expect(calls.at(-1)).toEqual(['onCalibrationPoints', [{ x: 20, y: 0 }, { x: 30, y: 0 }]])
    expect(tool.preview().crosses).toHaveLength(2)
    expect(tool.showsGrid).toBe(true)
  })
})

describe('Map Pieces', () => {
  /** A Map Piece covering `bounds`, at Grid intersection (col, row). */
  function piece(id: string, col: number, row: number, bounds: { x: number; y: number; width: number; height: number }): MapPieceView {
    const calibration = { pixelsPerSquare: PPS, offsetX: 0, offsetY: 0 }
    return { id, name: id, imageId: `img-${id}`, mime: 'image/png', imageWidth: bounds.width, imageHeight: bounds.height, calibration, col, row, rotation: 0, origin: { x: bounds.x, y: bounds.y }, scale: 1, bounds }
  }
  const crypt = piece('crypt', 0, 0, { x: 0, y: 0, width: 1000, height: 1000 })
  const tower = piece('tower', 20, 0, { x: 1000, y: 0, width: 400, height: 600 })
  const withPieces = model({ map: { id: 'map-1', x: 0, y: 0, width: 1400, height: 1000, pieces: [crypt, tower] } })

  it('selects the front Map Piece under the pointer and moves it by whole Squares, once, on release', async () => {
    const { tool, sent, calls } = setUp('pieces', { model: withPieces })
    expect(tool.press(at(1100, 100))).toBe(true)
    expect(calls).toEqual([['onMapPieceSelect', 'tower']])

    tool.move(at(1150, 80))
    tool.move(at(1230, 60))
    expect(sent).toEqual([])
    // 130 px right and 40 px up is 3 Squares right and 1 up; the preview shows where it lands.
    expect(tool.preview().lines).toEqual([
      { points: [{ x: 1150, y: -50 }, { x: 1550, y: -50 }, { x: 1550, y: 550 }, { x: 1150, y: 550 }], closed: true },
    ])

    tool.release(at(1230, 60))
    await settle()
    expect(sent).toEqual([{ type: 'moveMapPiece', mapPieceId: 'tower', col: 23, row: -1 }])
    expect(tool.busy()).toBe(false)
  })

  it('moves nothing when released on the Squares it started on', () => {
    const { tool, sent } = setUp('pieces', { model: withPieces })
    tool.press(at(500, 500))
    tool.move(at(510, 490))
    tool.release(at(510, 490))
    expect(sent).toEqual([])
  })

  it('pans the view from outside every Map Piece', () => {
    const { tool, calls } = setUp('pieces', { model: withPieces })
    expect(tool.press(at(1200, 900))).toBe(false)
    expect(calls).toEqual([])
  })

  it('a right-click turns the front Map Piece under the pointer 90° clockwise and selects it', async () => {
    const { tool, sent, calls } = setUp('pieces', { model: withPieces })
    expect(tool.contextMenu!(at(1100, 100))).toBe(true)
    await settle()
    expect(calls).toEqual([['onMapPieceSelect', 'tower']])
    expect(sent).toEqual([{ type: 'turnMapPiece', mapPieceId: 'tower', rotation: 90 }])
  })

  it('a right-click outside every Map Piece turns nothing', () => {
    const { tool, sent, calls } = setUp('pieces', { model: withPieces })
    expect(tool.contextMenu!(at(1200, 900))).toBe(false)
    expect(sent).toEqual([])
    expect(calls).toEqual([])
  })

  it('a right-click during a drag turns the preview at once; the release moves and turns in one command', async () => {
    const { tool, sent } = setUp('pieces', { model: withPieces })
    tool.press(at(1100, 100))
    tool.move(at(1200, 100))
    tool.turnDragged!()
    expect(sent).toEqual([])
    // The 8 × 12 Square tower turned about its middle (1200, 300) is 12 × 8, then 2 Squares to the right.
    expect(tool.preview().lines).toEqual([
      { points: [{ x: 1000, y: 100 }, { x: 1600, y: 100 }, { x: 1600, y: 500 }, { x: 1000, y: 500 }], closed: true },
    ])
    expect(tool.preview().label?.text).toBe('90°')

    tool.move(at(1250, 100))
    tool.release(at(1250, 100))
    await settle()
    // Turned 90°, the image's top-left corner is the top-right one on the Map: 1650, 100.
    expect(sent).toEqual([{ type: 'moveMapPiece', mapPieceId: 'tower', col: 33, row: 2, rotation: 90 }])
  })

  it('a right-click before the pressed Map Piece has moved still turns it on release', async () => {
    const { tool, sent } = setUp('pieces', { model: withPieces })
    tool.press(at(1100, 100))
    tool.turnDragged!()
    tool.release(at(1100, 100))
    await settle()
    expect(sent).toEqual([{ type: 'moveMapPiece', mapPieceId: 'tower', col: 30, row: 2, rotation: 90 }])
  })

  it('four turns in one drag put the Map Piece back as it was', () => {
    const { tool, sent } = setUp('pieces', { model: withPieces })
    tool.press(at(1100, 100))
    for (let i = 0; i < 4; i++) tool.turnDragged!()
    tool.release(at(1100, 100))
    expect(sent).toEqual([])
  })

  it('Escape during a drag drops the move and the turn', () => {
    const { tool, sent } = setUp('pieces', { model: withPieces })
    tool.press(at(1100, 100))
    tool.move(at(1200, 100))
    tool.turnDragged!()
    tool.cancel()
    expect(tool.preview().lines).toEqual([])
    tool.release(at(1200, 100))
    expect(sent).toEqual([])
  })
})

describe('Path', () => {
  const withGoblin = (centre: Point = { x: 125, y: 125 }) => model({ tokens: [token('token-1', centre)] })
  const selected = { ...emptySelection, tokenId: 'token-1' }

  it('adds a waypoint at the Square centre of each click and moves the Token along them on Enter', async () => {
    const { tool, sent } = setUp('path', { model: withGoblin(), selection: selected })
    expect(tool.press(at(230, 110))).toBe(true)
    tool.release(at(230, 110))
    tool.press(at(260, 240))
    tool.release(at(260, 240))

    expect(tool.busy()).toBe(true)
    expect(tool.finish!()).toBe(true)
    await settle()

    expect(sent).toEqual([{ type: 'moveTokenAlongPath', tokenId: 'token-1', waypoints: [{ x: 225, y: 125 }, { x: 275, y: 225 }] }])
    expect(tool.busy()).toBe(false)
  })

  it('uses free points for an Off-Grid Token', async () => {
    const { tool, sent } = setUp('path', { model: withGoblin({ x: 113, y: 131 }), selection: selected })
    tool.press(at(230, 110))
    tool.finish!()
    await settle()
    expect(sent).toEqual([{ type: 'moveTokenAlongPath', tokenId: 'token-1', waypoints: [{ x: 230, y: 110 }] }])
  })

  it('finishes on a double-click, which adds no extra waypoint', async () => {
    const { tool, sent } = setUp('path', { model: withGoblin(), selection: selected })
    tool.press(at(230, 110))
    tool.press(at(330, 110))
    tool.press(at(330, 110))
    tool.doubleClick!({ x: 330, y: 110 })
    await settle()
    expect(sent).toEqual([{ type: 'moveTokenAlongPath', tokenId: 'token-1', waypoints: [{ x: 225, y: 125 }, { x: 325, y: 125 }] }])
  })

  it('Escape cancels: nothing moves', async () => {
    const { tool, sent } = setUp('path', { model: withGoblin(), selection: selected })
    tool.press(at(230, 110))
    tool.cancel()
    expect(tool.finish!()).toBe(false)
    await settle()
    expect(sent).toEqual([])
  })

  it('undo while drawing takes back the last waypoint', async () => {
    const { tool, sent } = setUp('path', { model: withGoblin(), selection: selected })
    tool.press(at(230, 110))
    tool.press(at(330, 110))
    expect(tool.undoDraft!()).toBe(true)
    tool.finish!()
    await settle()
    expect(sent).toEqual([{ type: 'moveTokenAlongPath', tokenId: 'token-1', waypoints: [{ x: 225, y: 125 }] }])
    expect(tool.undoDraft!()).toBe(false)
  })

  it('previews the Path to the mouse, with a dot at each waypoint before its end, and says which Token is moving where', () => {
    const { tool } = setUp('path', { model: withGoblin(), selection: selected })
    tool.press(at(230, 110))
    tool.move(at(240, 260))

    const points = [{ x: 125, y: 125 }, { x: 225, y: 125 }, { x: 225, y: 275 }]
    expect(tool.preview().lines).toEqual([{ points, closed: false, path: { clear: 25 } }])
    expect(tool.preview().dots).toEqual([{ at: points[1], radius: 4, style: 'solid' }])
    expect(tool.movingToken!()).toEqual({ tokenId: 'token-1', points })
  })

  it('says no Token is moving once the Path is finished and the mouse rests on its end', () => {
    const { tool } = setUp('path', { model: withGoblin(), selection: selected })
    tool.move(at(120, 130))
    expect(tool.movingToken!()).toBeNull()
  })

  it('without one Token selected a click on a Token selects it, and a drag elsewhere pans', () => {
    const { tool, sent, calls } = setUp('path', { model: withGoblin() })
    expect(tool.press(at(120, 130))).toBe(true)
    expect(calls).toEqual([['onTokenSelect', 'token-1']])
    expect(tool.press(at(500, 130))).toBe(false)
    expect(sent).toEqual([])
    expect(tool.busy()).toBe(false)
  })
})

describe('Select: the Token being dragged', () => {
  it('says which Token is moving where while it is dragged', () => {
    const { tool } = setUp('select', { model: model({ tokens: [token('token-1', { x: 125, y: 125 })] }) })
    tool.press(at(125, 125))
    expect(tool.movingToken!()).toBeNull()
    tool.move(at(330, 225))
    expect(tool.movingToken!()).toEqual({ tokenId: 'token-1', points: [{ x: 125, y: 125 }, { x: 325, y: 225 }] })
  })
})

describe('Ruler', () => {
  /** A Ruler from the Square at (100, 100) to the one 3 Squares right of it: 15 ft. */
  const ruler: RulerView = { a: { x: 125, y: 125 }, b: { x: 275, y: 125 }, feet: 15 }
  const measured = (over: Partial<DmViewModel> = {}) => model({ ruler, effectMarkers: [], ...over })
  const set = (a: RulerView['a'], b: RulerView['b'], dragging?: true) => ({ type: 'setRuler', mapId: 'map-1', ruler: { a, b }, ...(dragging ? { dragging } : {}) })

  it('drags from Square to Square, players watching each change, then is done with the Ruler selected', async () => {
    const { tool, sent, calls } = setUp('ruler')
    expect(tool.press(at(115, 135))).toBe(true)
    tool.move(at(215, 135))
    expect(tool.draggedRuler!()).toEqual({ a: { x: 125, y: 125 }, b: { x: 225, y: 125 }, feet: 10 })
    await settle()
    tool.move(at(230, 130)) // the same Square centre: nothing new to send
    await settle()
    tool.move(at(230, 230))
    await settle()
    tool.release(at(230, 230))
    expect(calls).toEqual([])
    await settle()
    expect(sent).toEqual([set({ x: 125, y: 125 }, { x: 225, y: 125 }, true), set({ x: 125, y: 125 }, { x: 225, y: 225 }, true), set({ x: 125, y: 125 }, { x: 225, y: 225 })])
    expect(calls).toEqual([['onRulerPlaced']])
  })

  it('snaps to a corner and an edge midpoint too', () => {
    const { tool } = setUp('ruler')
    tool.press(at(103, 98))
    tool.move(at(222, 153))
    expect(tool.draggedRuler!()).toEqual({ a: { x: 100, y: 100 }, b: { x: 225, y: 150 }, feet: 15 })
  })

  it('measures Off-Grid while Shift is held', async () => {
    const { tool, sent } = setUp('ruler')
    tool.press(at(110, 140, true))
    tool.move(at(233, 140, true))
    tool.release(at(233, 140, true))
    await settle()
    expect(sent[sent.length - 1]).toEqual(set({ x: 110, y: 140, offGrid: true }, { x: 233, y: 140, offGrid: true }))
  })

  it('places nothing on a click, or a drag that ends at the point it started at, and leaves the Ruler there is', async () => {
    const { tool, sent, calls } = setUp('ruler', { model: measured() })
    tool.press(at(510, 510))
    tool.move(at(512, 511))
    tool.release(at(512, 511))
    expect(sent).toEqual([])
    tool.press(at(510, 510))
    tool.move(at(610, 510))
    tool.move(at(505, 511))
    expect(tool.draggedRuler!()).toBeNull()
    tool.release(at(505, 511))
    await settle()
    expect(sent[sent.length - 1]).toEqual(set(ruler.a, ruler.b))
    expect(calls).toEqual([])
  })

  it('sends one update at a time while dragging, the latest one next, and none after Esc', async () => {
    let answer = () => {}
    const waitFor = new Promise<void>((resolve) => (answer = resolve))
    const { tool, sent } = setUp('ruler', { waitFor })
    tool.press(at(125, 125))
    for (const x of [225, 275, 325]) tool.move(at(x, 125))
    expect(sent).toEqual([set({ x: 125, y: 125 }, { x: 225, y: 125 }, true)])
    tool.cancel()
    answer()
    await settle()
    expect(sent.slice(1)).toEqual([{ type: 'clearRuler' }])
    tool.move(at(425, 125))
    tool.release(at(425, 125))
    await settle()
    expect(sent).toHaveLength(2)
  })

  it('Esc mid-drag puts back the Ruler there was', async () => {
    const { tool, sent } = setUp('select', { model: measured(), selection: selectRuler() })
    tool.press(at(275, 125))
    tool.move(at(375, 125))
    await settle()
    tool.cancel()
    expect(sent[1]).toEqual(set(ruler.a, ruler.b))
    expect(tool.busy()).toBe(false)
  })

  it('stops, and puts nothing back, once another Map opens mid-drag', async () => {
    const opts = { model: measured(), selection: selectRuler() }
    const { tool, sent } = setUp('select', opts)
    tool.press(at(275, 125))
    tool.move(at(375, 125))
    await settle()
    opts.model = model({ map: { ...model().map, id: 'map-2' }, ruler: null })
    tool.modelChanged!()
    tool.move(at(425, 125))
    tool.release(at(425, 125))
    await settle()
    expect(sent).toHaveLength(1)
  })

  it('Select: the selected one is dragged by either end, which snaps, or with Shift goes anywhere', async () => {
    const { tool, sent, calls } = setUp('select', { model: measured(), selection: selectRuler() })
    expect(tool.preview().dots.map((d) => [d.at, d.style])).toEqual([[ruler.a, 'handle'], [ruler.b, 'handle']])
    tool.press(at(277, 125))
    tool.move(at(277, 235))
    expect(tool.preview().dots[1].at).toEqual({ x: 275, y: 225 })
    tool.release(at(277, 235))
    await settle()
    expect(sent[sent.length - 1]).toEqual(set(ruler.a, { x: 275, y: 225 }))
    tool.press(at(125, 125))
    tool.move(at(140, 60, true))
    tool.release(at(140, 60, true))
    await settle()
    expect(sent[sent.length - 1]).toEqual(set({ x: 140, y: 60, offGrid: true }, ruler.b))
    expect(calls).toEqual([])
  })

  it('Select: a click on its line selects it, and dragging the line moves the whole Ruler in half Squares', async () => {
    const { tool, sent, calls } = setUp('select', { model: measured() })
    expect(tool.preview().dots).toEqual([])
    expect(tool.press(at(200, 130))).toBe(true)
    tool.release(at(200, 130))
    expect(calls).toEqual([['onRulerSelect']])
    expect(sent).toEqual([])
    tool.press(at(200, 130))
    tool.move(at(228, 185))
    expect(tool.draggedRuler!()!.feet).toBe(15)
    tool.release(at(228, 185))
    await settle()
    expect(sent[sent.length - 1]).toEqual(set({ x: 150, y: 175 }, { x: 300, y: 175 }))
    tool.press(at(200, 130))
    tool.move(at(210, 130, true))
    tool.release(at(210, 130, true))
    await settle()
    expect(sent[sent.length - 1]).toEqual(set({ x: 135, y: 125, offGrid: true }, { x: 285, y: 125, offGrid: true }))
  })

  it('Select: a Token wins over the Ruler, which wins over an Effect Marker and an Area', async () => {
    const crowd = measured({ tokens: [token('token-1', { x: 125, y: 125 })], effectMarkers: [marker('marker-1', { x: 200, y: 125 })] })
    const { tool, calls, sent } = setUp('select', { model: crowd })
    tool.press(at(125, 125))
    tool.release(at(125, 125))
    tool.press(at(200, 125))
    tool.release(at(200, 125))
    expect(calls).toEqual([['onTokenSelect', 'token-1'], ['onTokenClick', 'token-1'], ['onRulerSelect']])

    // Selected, its end over the Token is still a handle to drag, but a click there picks the Token.
    const again = setUp('select', { model: crowd, selection: selectRuler() })
    again.tool.press(at(125, 125))
    again.tool.release(at(125, 125))
    expect(again.calls).toEqual([['onTokenSelect', 'token-1'], ['onTokenClick', 'token-1']])
    again.tool.press(at(125, 125))
    again.tool.move(at(125, 225))
    again.tool.release(at(125, 225))
    await settle()
    expect(again.sent[again.sent.length - 1]).toEqual(set({ x: 125, y: 225 }, ruler.b))
    expect(sent).toEqual([])
  })

  it('Select: a double-click on it does not reveal the Area under it', () => {
    const { tool, calls } = setUp('select', { model: measured({ ruler: { a: { x: 525, y: 525 }, b: { x: 675, y: 525 }, feet: 15 } }) })
    tool.doubleClick!({ x: 600, y: 525 })
    expect(calls).toEqual([])
  })
})
