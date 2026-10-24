import { describe, expect, it } from 'vitest'
import type { EffectMarkerView } from '../../../core/types'
import { MarkerFades, ViewportTransition } from './transition'

function marker(id: string, label = ''): EffectMarkerView {
  return { id, kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 20, widthFt: 5, rotation: 0, colour: '#ff0000', label, hiddenFromPlayers: false, radiusPx: 100, outline: [] }
}

const shown = (f: MarkerFades) => f.shown().map((s) => ({ id: s.marker.id, label: s.marker.label, alpha: s.alpha }))

describe('Player Viewport transition after a Send', () => {
  it('snaps on the first Send after the screen was black', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 100, y: 200 }, rotation: 90 }, { snap: true })
    expect(t.pose()).toEqual({ centre: { x: 100, y: 200 }, rotation: 90 })
  })

  it('eases position to the new place over about 600 ms', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0 }, { snap: true })
    t.send({ centre: { x: 1000, y: 500 }, rotation: 0 }, { snap: false })
    expect(t.pose().centre).toEqual({ x: 0, y: 0 })
    t.tick(300)
    // Halfway in time is halfway in place for a symmetric ease-in-out.
    expect(t.pose().centre.x).toBeCloseTo(500)
    expect(t.pose().centre.y).toBeCloseTo(250)
    t.tick(150)
    expect(t.pose().centre.x).toBeGreaterThan(500)
    expect(t.pose().centre.x).toBeLessThan(1000)
    t.tick(150)
    expect(t.pose()).toEqual({ centre: { x: 1000, y: 500 }, rotation: 0 })
    expect(t.running).toBe(false)
  })

  it('turns the shorter way round: 270° to 0° turns 90° forward, not 270° back', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 270 }, { snap: true })
    t.send({ centre: { x: 0, y: 0 }, rotation: 0 }, { snap: false })
    t.tick(300)
    expect(t.pose().rotation).toBeCloseTo(315)
    t.tick(300)
    // Lands on the same orientation as 0°.
    expect(((t.pose().rotation % 360) + 360) % 360).toBeCloseTo(0)
  })

  it('turns 0° to 270° the short way, backwards by 90°', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0 }, { snap: true })
    t.send({ centre: { x: 0, y: 0 }, rotation: 270 }, { snap: false })
    t.tick(300)
    expect(t.pose().rotation).toBeCloseTo(-45)
  })

  it('starts a Send during a running transition from the current animated state, without a jump', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 0 }, { snap: true })
    t.send({ centre: { x: 1000, y: 0 }, rotation: 90 }, { snap: false })
    t.tick(300)
    const midway = t.pose()
    t.send({ centre: { x: 0, y: 1000 }, rotation: 0 }, { snap: false })
    expect(t.pose()).toEqual(midway)
    t.tick(600)
    expect(t.pose()).toEqual({ centre: { x: 0, y: 1000 }, rotation: 0 })
  })
})

describe('Player Viewport transition when the same state arrives again', () => {
  it('keeps a running transition on course when the unchanged target arrives again', () => {
    const t = new ViewportTransition()
    t.send({ centre: { x: 0, y: 0 }, rotation: 270 }, { snap: true })
    t.send({ centre: { x: 1000, y: 0 }, rotation: 0 }, { snap: false })
    t.tick(300)
    t.send({ centre: { x: 1000, y: 0 }, rotation: 0 }, { snap: false })
    t.tick(300)
    expect(t.running).toBe(false)
    expect(t.pose().centre).toEqual({ x: 1000, y: 0 })
  })
})

describe('Effect Markers after a Send', () => {
  it('shows markers at once on the first Send after the screen was black', () => {
    const f = new MarkerFades()
    f.send([marker('a')], { snap: true })
    expect(shown(f)).toEqual([{ id: 'a', label: '', alpha: 1 }])
  })

  it('fades newly shown markers in', () => {
    const f = new MarkerFades()
    f.send([marker('a')], { snap: true })
    f.send([marker('a'), marker('b')], { snap: false })
    expect(shown(f)).toEqual([{ id: 'a', label: '', alpha: 1 }, { id: 'b', label: '', alpha: 0 }])
    f.tick(300)
    expect(f.shown()[1].alpha).toBeCloseTo(0.5)
    f.tick(300)
    expect(f.shown()[1].alpha).toBe(1)
  })

  it('fades removed markers out, then drops them', () => {
    const f = new MarkerFades()
    f.send([marker('a', 'Fireball'), marker('b')], { snap: true })
    f.send([marker('b')], { snap: false })
    expect(shown(f)).toEqual([{ id: 'b', label: '', alpha: 1 }, { id: 'a', label: 'Fireball', alpha: 1 }])
    f.tick(300)
    expect(f.shown()[1].alpha).toBeCloseTo(0.5)
    f.tick(300)
    expect(shown(f)).toEqual([{ id: 'b', label: '', alpha: 1 }])
  })

  it('updates changed markers in place without fading', () => {
    const f = new MarkerFades()
    f.send([marker('a', 'old')], { snap: true })
    f.send([marker('a', 'new')], { snap: false })
    expect(shown(f)).toEqual([{ id: 'a', label: 'new', alpha: 1 }])
  })

  it('fades a marker back in from where it was if it returns while fading out', () => {
    const f = new MarkerFades()
    f.send([marker('a')], { snap: true })
    f.send([], { snap: false })
    f.tick(150)
    f.send([marker('a')], { snap: false })
    expect(f.shown()[0].alpha).toBeCloseTo(0.75)
    f.tick(150)
    expect(f.shown()[0].alpha).toBe(1)
  })
})
