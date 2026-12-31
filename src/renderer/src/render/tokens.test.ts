// What the Token layer holds on the graphics card, without a screen: a stand-in for the canvas, on which nothing is seen.
import { DOMAdapter, type Container, type ICanvas } from 'pixi.js'
import { afterAll, describe, expect, it, vi } from 'vitest'
import type { DmTokenMarks } from '../../../core/types'
import type { DrawnToken, TokenLayer as Layer } from './tokens'

const context = {
  measureText: (text: string) => ({ width: 20 * text.length, actualBoundingBoxAscent: 24, actualBoundingBoxDescent: 8 }),
  getShaderPrecisionFormat: () => ({ precision: 23 }),
  strokeText() {},
  fillText() {},
}
class CanvasStandIn {
  constructor(readonly width: number, readonly height: number) {}
  getContext = () => context
}

// The layer's modules reach for the preload bridge on `window` when they load.
vi.stubGlobal('window', { devicePixelRatio: 1 })
vi.stubGlobal('OffscreenCanvas', CanvasStandIn)
const adapter = DOMAdapter.get()
DOMAdapter.set({ ...adapter, createCanvas: (width = 1, height = 1) => new CanvasStandIn(width, height) as unknown as ICanvas })
afterAll(() => DOMAdapter.set(adapter))
const { TokenLayer } = await import('./tokens')
const { SmoothShapes } = await import('./smoothShapes')
const { Writing } = await import('./tokenText')

const marks: DmTokenMarks = { active: false, health: null, hp: { current: 5, max: 10, temp: 0 }, concentrating: true, conditions: [] }
const GOBLIN: DrawnToken = { id: 'a', label: 'G1', colour: '#3366ff', imageId: null, centre: { x: 100, y: 100 }, diameterPx: 64, marks }

const parts = (c: Container): Container[] => [c, ...c.children.flatMap(parts)]
/** The shapes and the pictures of text a layer draws with, and whether each is still held. */
function held(layer: Layer) {
  const all = [layer.view, layer.shapes, layer.selectedTurnsLeft].flatMap(parts)
  const shapes = all.flatMap((c) => (c instanceof SmoothShapes ? [c.geometry] : []))
  const texts = all.flatMap((c) => (c instanceof Writing ? [c.texture] : []))
  return { shapes: () => shapes.map((g) => !!g.buffers), texts: () => texts.map((t) => !t.destroyed) }
}

describe('a Token layer that is closed', () => {
  it('frees the shapes and the text of its Tokens, also those that are not on the screen', () => {
    const layer = new TokenLayer()
    layer.draw([GOBLIN], 0, { square: 64, size: 0 })
    const { shapes, texts } = held(layer)
    // In white too, for what Effect Markers leave out, and the letters round the Concentration ring.
    expect(shapes()).toEqual([true, true])
    expect(texts()).toHaveLength(1 + 2 * 'CONCENTRATION'.length)
    layer.destroy()
    expect(shapes()).toEqual([false, false])
    expect(new Set(texts())).toEqual(new Set([false]))
  })

  it('leaves the shapes that another layer shows as well', () => {
    const [closed, open] = [new TokenLayer(), new TokenLayer()]
    for (const layer of [closed, open]) layer.draw([GOBLIN], 0, { square: 64, size: 0 })
    const { shapes, texts } = held(open)
    closed.destroy()
    expect(new Set([...shapes(), ...texts()])).toEqual(new Set([true]))
    open.destroy()
    expect(new Set([...shapes(), ...texts()])).toEqual(new Set([false]))
  })
})
