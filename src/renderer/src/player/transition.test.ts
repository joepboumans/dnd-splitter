import { describe, expect, it } from 'vitest'
import type { EffectMarkerView, PlayerScreenModel } from '../../../core/types'
import { MarkerFades, snapsOnReceive, ViewportTransition } from './transition'

function marker(id: string, label = ''): EffectMarkerView {
  return { id, kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 20, widthFt: 5, rotation: 0, colour: '#ff0000', label, hiddenFromPlayers: false, radiusPx: 100, outline: [] }
}

const shown = (f: MarkerFades) => f.shown().map((s) => ({ id: s.marker.id, label: s.marker.label, alpha: s.alpha }))

describe('Player Viewport transition after a Send', () => {
  it('snaps on the first Send after the screen was black', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 100, y: 200 }, rotation: 90, zoom: 1 }, { snap: true })
    expect(t.pose()).toEqual({ centre: { x: 100, y: 200 }, rotation: 90, zoom: 1 })
  })

  it('eases position to the new place over about 600 ms', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 1000, y: 500 }, rotation: 0, zoom: 1 }, { snap: false })
    expect(t.pose().centre).toEqual({ x: 0, y: 0 })
    t.tick(300)
    // Halfway in time is halfway in place for a symmetric ease-in-out.
    expect(t.pose().centre.x).toBeCloseTo(500)
    expect(t.pose().centre.y).toBeCloseTo(250)
    t.tick(150)
    expect(t.pose().centre.x).toBeGreaterThan(500)
    expect(t.pose().centre.x).toBeLessThan(1000)
    t.tick(150)
    expect(t.pose()).toEqual({ centre: { x: 1000, y: 500 }, rotation: 0, zoom: 1 })
    expect(t.running).toBe(false)
  })

  it('turns the shorter way round: 270° to 0° turns 90° forward, not 270° back', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 270, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: false })
    t.tick(300)
    expect(t.pose().rotation).toBeCloseTo(315)
    t.tick(300)
    // Lands on the same orientation as 0°.
    expect(((t.pose().rotation % 360) + 360) % 360).toBeCloseTo(0)
  })

  it('turns 0° to 270° the short way, backwards by 90°', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 0, y: 0 }, rotation: 270, zoom: 1 }, { snap: false })
    t.tick(300)
    expect(t.pose().rotation).toBeCloseTo(-45)
  })

  it('starts a Send during a running transition from the current animated state, without a jump', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 1000, y: 0 }, rotation: 90, zoom: 1 }, { snap: false })
    t.tick(300)
    const midway = t.pose()
    t.send({ centre: { x: 0, y: 1000 }, rotation: 0, zoom: 1 }, { snap: false })
    expect(t.pose()).toEqual(midway)
    t.tick(600)
    expect(t.pose()).toEqual({ centre: { x: 0, y: 1000 }, rotation: 0, zoom: 1 })
  })

  it('eases the Player Zoom evenly on a log scale: halfway from ¼× to 1× is ½×', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 / 4 }, { snap: true })
    t.send({ centre: { x: 0, y: 0 }, rotation: 0, zoom: 1 }, { snap: false })
    expect(t.running).toBe(true)
    t.tick(300)
    expect(t.pose().zoom).toBeCloseTo(1 / 2)
    t.tick(300)
    expect(t.pose().zoom).toBe(1)
  })
})

describe('Player Viewport transition when the same state arrives again', () => {
  it('keeps a running transition on course when the unchanged target arrives again', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 270, zoom: 1 }, { snap: true })
    t.send({ centre: { x: 1000, y: 0 }, rotation: 0, zoom: 1 }, { snap: false })
    t.tick(300)
    t.send({ centre: { x: 1000, y: 0 }, rotation: 0, zoom: 1 }, { snap: false })
    t.tick(300)
    expect(t.running).toBe(false)
    expect(t.pose().centre).toEqual({ x: 1000, y: 0 })
  })
})

describe('Effect Markers fading on the Player Screen', () => {
  it('shows markers at once with the first Map shown after the screen was black', () => {
    const f = new MarkerFades()
    f.update([marker('a')], { snap: true })
    expect(shown(f)).toEqual([{ id: 'a', label: '', alpha: 1 }])
  })

  it('fades newly shown markers in over 200 ms', () => {
    const f = new MarkerFades()
    f.update([marker('a')], { snap: true })
    f.update([marker('a'), marker('b')], { snap: false })
    expect(shown(f)).toEqual([{ id: 'a', label: '', alpha: 1 }, { id: 'b', label: '', alpha: 0 }])
    f.tick(100)
    expect(f.shown()[1].alpha).toBeCloseTo(0.5)
    f.tick(100)
    expect(f.shown()[1].alpha).toBe(1)
  })

  it('fades hidden or deleted markers out over 200 ms, then drops them', () => {
    const f = new MarkerFades()
    f.update([marker('a', 'Fireball'), marker('b')], { snap: true })
    f.update([marker('b')], { snap: false })
    expect(shown(f)).toEqual([{ id: 'b', label: '', alpha: 1 }, { id: 'a', label: 'Fireball', alpha: 1 }])
    f.tick(100)
    expect(f.shown()[1].alpha).toBeCloseTo(0.5)
    f.tick(100)
    expect(shown(f)).toEqual([{ id: 'b', label: '', alpha: 1 }])
  })

  it('moves, rotates and resizes markers in place with no easing', () => {
    const f = new MarkerFades()
    f.update([marker('a', 'old')], { snap: true })
    const moved = { ...marker('a', 'new'), origin: { x: 500, y: 300 }, rotation: 90, sizeFt: 40, radiusPx: 200 }
    f.update([moved], { snap: false })
    expect(f.running).toBe(false)
    expect(f.shown()).toEqual([{ marker: moved, alpha: 1 }])
  })

  it('fades a marker back in from where it was if it returns while fading out', () => {
    const f = new MarkerFades()
    f.update([marker('a')], { snap: true })
    f.update([], { snap: false })
    f.tick(50)
    f.update([marker('a')], { snap: false })
    expect(f.shown()[0].alpha).toBeCloseTo(0.75)
    f.tick(50)
    expect(f.shown()[0].alpha).toBe(1)
  })
})

function model(imageId: string, display: Partial<PlayerScreenModel['display']> = {}): PlayerScreenModel {
  return {
    map: { id: imageId, x: 0, y: 0, width: 1000, height: 800, pieces: [] },
    calibration: { pixelsPerSquare: 70, offsetX: 0, offsetY: 0 },
    viewport: { mapRect: { x: 0, y: 0, width: 500, height: 300 }, rotation: 0, square: { col: 0, row: 0 }, squaresAcross: 10, squaresDown: 6, zoom: 1 },
    display: { diagonalCm: 58, widthPx: 1920, heightPx: 1080, squarePx: 40, scale: 0.5, ...display },
    areas: [],
    tokens: [],
    effectMarkers: [],
    gridOverlay: false,
    backdropColour: null,
    combat: null,
    combatConditions: {},
  }
}

describe('snap or ease when a Player Screen model arrives', () => {
  it('eases a later Send of the same Map with the same Player Display', () => {
    expect(snapsOnReceive(model('a'), model('a'))).toBe(false)
  })

  it('snaps on the first Send after the screen was black', () => {
    expect(snapsOnReceive(null, model('a'))).toBe(true)
  })

  it('snaps on the first Send after opening a Project that uses the same Map image', () => {
    // Opening a Project blacks the Player Screen out first, so the next Send arrives on a black screen.
    const beforeOpen = model('a')
    const blackedOut = null
    expect(snapsOnReceive(beforeOpen, blackedOut)).toBe(true)
    expect(snapsOnReceive(blackedOut, model('a'))).toBe(true)
  })

  it('snaps when the Map changes', () => {
    expect(snapsOnReceive(model('a'), model('b'))).toBe(true)
  })

  it('snaps when any Player Display setting changes, as those apply at once', () => {
    for (const change of [{ diagonalCm: 60 }, { widthPx: 2560 }, { heightPx: 1440 }, { squarePx: 41 }, { scale: 0.6 }]) {
      expect(snapsOnReceive(model('a'), model('a', change))).toBe(true)
    }
  })
})
