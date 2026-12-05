import { describe, expect, it } from 'vitest'
import { conditionIconLayout } from './conditionIconLayout'

// Without a Square, so only the Token's own size and the screen floor count.
const noSquare = { square: 0, size: 0.4 }
const radius = (p: { x: number; y: number }) => Math.hypot(p.x, p.y)

describe('Condition Icon placement on a Token (#193)', () => {
  it('sizes icons at 0.42 of the Token radius, never under 18 px on screen', () => {
    expect(conditionIconLayout(1, { r: 100, edge: 110, viewScale: 1, ...noSquare }).diameter).toBeCloseTo(42)
    // A Small Token far zoomed out: 18 screen px is 36 Map px at half scale.
    expect(conditionIconLayout(1, { r: 20, edge: 22, viewScale: 0.5, ...noSquare }).diameter).toBeCloseTo(36)
  })

  it('grows icons to the Condition Icon size, a share of a Square (#206)', () => {
    // A Medium Token on 100 px Squares: r 50 gives 21 px; 0.40 of a Square is 40.
    expect(conditionIconLayout(1, { r: 50, edge: 52, viewScale: 1, square: 100, size: 0.4 }).diameter).toBeCloseTo(40)
    expect(conditionIconLayout(1, { r: 50, edge: 52, viewScale: 1, square: 100, size: 0.25 }).diameter).toBeCloseTo(25)
    // A Large Token (r 100) keeps its own 42 at the default.
    expect(conditionIconLayout(1, { r: 100, edge: 110, viewScale: 1, square: 100, size: 0.4 }).diameter).toBeCloseTo(42)
  })

  it('centres icons on the Concentration ring when there is one', () => {
    const { places } = conditionIconLayout(3, { r: 100, edge: 110, ringAt: 140, viewScale: 1, ...noSquare })
    for (const p of places) expect(radius(p)).toBeCloseTo(140)
  })

  it('otherwise sits them just outside the outermost mark', () => {
    const { places, diameter } = conditionIconLayout(1, { r: 100, edge: 110, viewScale: 1, ...noSquare })
    expect(radius(places[0]) - diameter / 2).toBeCloseTo(110)
  })

  it('starts at the top and spreads down both sides alternately, 1.12 icons apart along the arc', () => {
    const { places, diameter } = conditionIconLayout(4, { r: 100, edge: 110, ringAt: 140, viewScale: 1, ...noSquare })
    const angle = (i: number) => Math.atan2(places[i].y, places[i].x)
    const step = (diameter * 1.12) / 140
    expect(places[0].x).toBeCloseTo(0)
    expect(places[0].y).toBeCloseTo(-140)
    // Then right of the top (clockwise on screen), then left, then further right.
    expect(angle(1)).toBeCloseTo(-Math.PI / 2 + step)
    expect(angle(2)).toBeCloseTo(-Math.PI / 2 - step)
    expect(angle(3)).toBeCloseTo(-Math.PI / 2 + 2 * step)
  })

  it('starts a second row 1.05 icons further out once a full circle is used', () => {
    const one = conditionIconLayout(1, { r: 20, edge: 22, viewScale: 1, ...noSquare })
    const R = radius(one.places[0])
    const fit = Math.floor((2 * Math.PI * R) / (one.diameter * 1.12))
    const { places, diameter } = conditionIconLayout(fit + 1, { r: 20, edge: 22, viewScale: 1, ...noSquare })
    for (const p of places.slice(0, fit)) expect(radius(p)).toBeCloseTo(R)
    expect(radius(places[fit])).toBeCloseTo(R + diameter * 1.05)
    expect(places[fit].x).toBeCloseTo(0)
    expect(places[fit].y).toBeLessThan(0)
  })
})
