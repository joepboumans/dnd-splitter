import { describe, expect, it } from 'vitest'
import { pingRings } from './pingRings'

describe('Ping ripples', () => {
  it('starts with one full ring at the target radius', () => {
    expect(pingRings(0, 20)).toEqual([{ radius: 20, alpha: 0.95, width: expect.any(Number) }])
  })

  it('sends out three rings one after another, each spreading, thinning and fading as it goes', () => {
    const early = pingRings(500, 20)
    const later = pingRings(900, 20)
    expect(early).toHaveLength(2)
    expect(later).toHaveLength(3)
    expect(later[0].radius).toBeGreaterThan(early[0].radius)
    expect(later[0].alpha).toBeLessThan(early[0].alpha)
    expect(later[0].width).toBeLessThan(early[0].width)
    // The first ring leads, the third trails.
    expect(later[0].radius).toBeGreaterThan(later[1].radius)
    expect(later[1].radius).toBeGreaterThan(later[2].radius)
  })

  it('a ring reaches four times the target radius as it fades out', () => {
    const rings = pingRings(1562, 20) // the first ring is all but spent
    expect(rings[0].radius).toBeCloseTo(80, 0)
    expect(rings[0].alpha).toBeLessThan(0.01)
  })

  it('scales with the target, so a Large Token gets bigger rings', () => {
    expect(pingRings(700, 40)[0].radius).toBeCloseTo(2 * pingRings(700, 20)[0].radius)
    expect(pingRings(700, 40)[0].width).toBeCloseTo(2 * pingRings(700, 20)[0].width)
  })

  it('is gone by 2.5 s', () => {
    expect(pingRings(2500, 20)).toEqual([])
    expect(pingRings(-1, 20)).toEqual([])
  })
})
