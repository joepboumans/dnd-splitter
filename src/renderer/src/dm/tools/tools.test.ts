import { describe, expect, it } from 'vitest'
import { effectMarkerView } from '../../../../core/effectMarkers'
import type { AreaView, Command, DmScreenModel, EffectMarkerView, Point } from '../../../../core/types'
import { emptySelection, type Selection } from '../selectTool'
import type { MapViewCallbacks, PointerInput, ToolContext } from './context'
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

function model(over: Partial<DmScreenModel> = {}): DmScreenModel & { map: NonNullable<DmScreenModel['map']> } {
  return {
    projectName: 'Test',
    map: { imageId: 'map-1', mime: 'image/png', width: 1000, height: 1000 },
    calibration: { pixelsPerSquare: PPS, offsetX: 0, offsetY: 0 },
    areas: [room],
    effectMarkers: [marker('marker-1', { x: 200, y: 200 })],
    viewport: { rotation: 0, mapRect: { x: 0, y: 0, width: 500, height: 300 }, square: { col: 0, row: 0 }, zoom: 1, squaresAcross: 10, squaresDown: 6 },
    playerZoom: { sent: 1, min: 1 / 8, fit: 0.5 },
    display: { diagonalCm: 58, widthPx: 1920, heightPx: 1080 },
    gridOverlay: { dm: true, player: false },
    backdrop: { colour: null, custom: false },
    mapPixelsNeeded: false,
    canUndo: false,
    canRedo: false,
    unsent: { count: 0, nothingSent: false, areaIds: [], removed: 0, calibration: false, playerViewport: false, gridOverlay: false, backdrop: false },
    ...over,
  } as DmScreenModel & { map: NonNullable<DmScreenModel['map']> }
}

/** A Tool with a fake context that records the commands it dispatches and the callbacks it makes. */
function setUp(tool: Tool, opts: { selection?: Selection; model?: DmScreenModel } = {}) {
  const sent: Command[] = []
  const calls: [string, ...unknown[]][] = []
  const callbacks = new Proxy({} as MapViewCallbacks, {
    get: (_target, name: string) => (...args: unknown[]) => calls.push([name, ...args]),
  })
  const ctx: ToolContext = {
    model: () => (opts.model ?? model()) as ReturnType<ToolContext['model']>,
    selection: () => opts.selection ?? emptySelection,
    screenPx: () => 1,
    dispatch: async (command) => {
      sent.push(command)
      return { ok: true, result: command.type === 'addEffectMarker' ? { createdId: 'marker-9' } : {} }
    },
    callbacks,
    refresh: () => {},
  }
  return { tool: createTool(tool, ctx), sent, calls }
}

/** A pointer input at a Map point; the screen point is the same at the fake context's 1:1 zoom. */
const at = (x: number, y: number, shift = false): PointerInput => ({ map: { x, y }, screen: { x, y }, shift })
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

  it('places a Shift-clicked corner where it was clicked, off the Grid', () => {
    const { tool, calls } = setUp('polygon')
    tool.press(at(4, 3))
    tool.press(at(123, 7, true))
    tool.press(at(102, 96))
    expect(tool.finish!()).toBe(true)
    expect(calls).toEqual([
      ['onShapeDrawn', { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 123, y: 7 }, { x: 100, y: 100 }], offGrid: [false, true, false] }],
    ])
  })

  it('finishes on a click near an off-Grid first corner', () => {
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
    expect(tool.secondaryClick!()).toBe(true)
    tool.press(at(100, 100))
    tool.finish!()
    expect(calls).toEqual([['onShapeDrawn', { kind: 'polygon', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }] }]])
    expect(tool.secondaryClick!()).toBe(false)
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

describe('Player Viewport', () => {
  it('moves only when the drag reaches another whole Square at Table Scale', () => {
    const { tool, sent } = setUp('viewport')
    expect(tool.press(at(100, 100))).toBe(true)
    tool.move(at(120, 100))
    expect(sent).toEqual([])
    tool.move(at(130, 100))
    expect(sent).toEqual([{ type: 'movePlayerViewport', topLeft: { x: 30, y: 0 } }])
  })

  it('leaves presses and the wheel outside the Player Viewport to the DM view', () => {
    const { tool, sent } = setUp('viewport')
    expect(tool.press(at(800, 800))).toBe(false)
    expect(tool.wheel!({ x: 800, y: 800 }, { x: 0, y: 100 }, false)).toBe(false)
    expect(tool.wheel!({ x: 100, y: 100 }, { x: 0, y: 100 }, false)).toBe(true)
    // How far one wheel step zooms is playerZoom's business (wheelZoom); here it only has to zoom out.
    expect(sent).toEqual([{ type: 'zoomPlayerViewport', zoom: expect.any(Number) }])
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

  it('Shift-drag previews and commits the corner off the Grid', () => {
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
    expect(calls).toEqual([['onMarkerPlaced', 'marker-9']])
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

  it('Shift places the Origin off the Grid', async () => {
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

  it('moves an Effect Marker off the Grid with Shift', async () => {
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

  it('a click on an off-Grid marker selects it without snapping it', async () => {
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

describe('Calibrate', () => {
  it('keeps the last two clicks and shows the Grid', () => {
    const { tool, calls } = setUp('calibrate')
    for (const x of [10, 20, 30]) tool.press(at(x, 0))
    expect(calls.at(-1)).toEqual(['onCalibrationPoints', [{ x: 20, y: 0 }, { x: 30, y: 0 }]])
    expect(tool.preview().crosses).toHaveLength(2)
    expect(tool.showsGrid).toBe(true)
  })
})
