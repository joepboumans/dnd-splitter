import { describe, expect, it } from 'vitest'
import { CONCENTRATION_WORD, markRings, ringWords } from './concentrationRing'

// A Small Token at 70 Map px a square: r = 35, so its edge ring is 2.8 wide and the Concentration band 9.1.
const r = 35

describe('markRings', () => {
  it('puts the Concentration ring just outside the HP ring on the DM Screen', () => {
    const rings = markRings(r, { hpRing: true, concentrating: true })
    // The HP ring's outer edge is at 41.16; a 1.68 gap, then the 9.1 band.
    expect(rings.concentration?.width).toBeCloseTo(9.1)
    expect(rings.concentration?.at).toBeCloseTo(47.39)
  })

  it('puts the Concentration ring just outside the Token edge on the Table View window', () => {
    const rings = markRings(r, { hpRing: false, concentrating: true })
    // The Token edge's outer side is at 36.4.
    expect(rings.concentration?.at).toBeCloseTo(42.63)
  })

  it('keeps the turn halo where it was without Concentrating', () => {
    const dm = markRings(r, { hpRing: true, concentrating: false })
    expect(dm.concentration).toBeUndefined()
    expect(dm.halo.at).toBeCloseTo(46.2)
    expect(dm.halo.width).toBeCloseTo(4.48)
    expect(markRings(r, { hpRing: false, concentrating: false }).halo.at).toBeCloseTo(40.04)
  })

  it('moves the turn halo out past the Concentration ring, outline included, by the same gap', () => {
    // The band's white outline reaches 52.64; a 1.68 gap, then half the 4.48 halo.
    expect(markRings(r, { hpRing: true, concentrating: true }).halo.at).toBeCloseTo(56.56)
    expect(markRings(r, { hpRing: false, concentrating: true }).halo.at).toBeCloseTo(51.8)
  })

  it('keeps the minimum band width on a small Token', () => {
    expect(markRings(8, { hpRing: false, concentrating: true }).concentration?.width).toBe(5)
  })
})

describe('ringWords', () => {
  // Every 5e size at 70 Map px a square, as Token radii.
  const sizes = { tiny: 17.5, small: 35, medium: 35, large: 70, huge: 105, gargantuan: 140 }
  // Bold capitals are about 0.7 of the font size wide.
  const widthsFor = (fontSize: number) => [...CONCENTRATION_WORD].map(() => fontSize * 0.7)

  for (const [size, radius] of Object.entries(sizes)) {
    it(`keeps each word within its half of the ring on a ${size} Token`, () => {
      const band = markRings(radius, { hpRing: true, concentrating: true }).concentration!
      const letters = ringWords(band.at, widthsFor(band.width * 0.72))
      expect(letters).toHaveLength(2 * CONCENTRATION_WORD.length)
      const words = [letters.slice(0, CONCENTRATION_WORD.length), letters.slice(CONCENTRATION_WORD.length)]
      // The first word is centred on top of the ring, the second underneath; each keeps under 90% of its half.
      words.forEach((word, i) => {
        const centre = i === 0 ? -Math.PI / 2 : Math.PI / 2
        const from = word[0].angle - word[0].arc / 2
        const to = word[word.length - 1].angle + word[word.length - 1].arc / 2
        expect((from + to) / 2).toBeCloseTo(centre)
        expect(to - from).toBeLessThanOrEqual(Math.PI * 0.9 + 1e-9)
        // Letters run clockwise and do not overlap.
        for (let j = 1; j < word.length; j++) expect(word[j].angle - word[j].arc / 2).toBeGreaterThanOrEqual(word[j - 1].angle + word[j - 1].arc / 2 - 1e-9)
      })
    })
  }

  it('writes letters at their own width where the words fit, and squeezes them where they would not', () => {
    // 13 letters 10 wide round a ring of radius 100 take 1.3 rad: they fit.
    expect(ringWords(100, Array(13).fill(10)).every((l) => l.squeeze === 1 && Math.abs(l.arc - 0.1) < 1e-9)).toBe(true)
    // Round a ring of radius 30 they would take 130/30 rad, more than 0.9 of a half turn.
    const squeezed = ringWords(30, Array(13).fill(10))
    expect(squeezed[0].squeeze).toBeCloseTo((Math.PI * 0.9) / (130 / 30))
  })
})
