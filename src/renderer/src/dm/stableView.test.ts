import { describe, expect, it } from 'vitest'
import { keepViewInPlace } from './stableView'

describe('keeping the Map in place when the canvas changes size', () => {
  it('moves the Map up by the Tracker Bar height when the bar pushes the canvas down', () => {
    expect(keepViewInPlace({ x: 40, y: 25 }, { left: 48, top: 44 }, { left: 48, top: 90 })).toEqual({ x: 40, y: -21 })
  })

  it('moves the Map left by the Library drawer width when the drawer pushes the canvas right', () => {
    expect(keepViewInPlace({ x: 40, y: 25 }, { left: 48, top: 44 }, { left: 428, top: 44 })).toEqual({ x: -340, y: 25 })
  })

  it('leaves the Map where it is when only the far edges move, as on a window resize or a wider right panel', () => {
    expect(keepViewInPlace({ x: 40, y: 25 }, { left: 48, top: 44 }, { left: 48, top: 44 })).toEqual({ x: 40, y: 25 })
  })
})
