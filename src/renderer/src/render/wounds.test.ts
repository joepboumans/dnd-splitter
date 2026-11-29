// Wounds (GLOSSARY): a monster Token's scratches, blood and cracks, built from the art per Token and Health Description.
import { describe, expect, it } from 'vitest'
import { HEALTH_DESCRIPTIONS } from '../../../core/combat'
import { bakeWounds, type RgbaImage, type WoundArt } from './wounds'

/** A stand-in for a drawn texture: opaque diagonal stripes of one colour on transparent. */
function stripes(size: number, rgb: [number, number, number], period: number): RgbaImage {
  const data = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      if ((x + y) % period >= period / 2) continue
      data.set([...rgb, 255], (y * size + x) * 4)
    }
  return { width: size, height: size, data }
}

const art: WoundArt = {
  scratch: [stripes(64, [60, 10, 5], 8), stripes(64, [80, 20, 10], 12), stripes(64, [40, 0, 0], 6)],
  blood: [stripes(64, [150, 10, 10], 10), stripes(64, [120, 8, 8], 14), stripes(64, [170, 20, 20], 9)],
  crack: [stripes(64, [10, 8, 8], 5), stripes(64, [20, 20, 20], 7), stripes(64, [0, 0, 0], 11)],
}

const alphas = (image: RgbaImage | null) => (image ? Array.from(image.data.filter((_, i) => i % 4 === 3)) : [])

describe('bakeWounds', () => {
  it('draws nothing while Healthy', () => {
    expect(bakeWounds('token-1', 'Healthy', 48, art)).toBeNull()
  })

  it('gives the same Token at the same Health Description identical pixels every time', () => {
    const first = bakeWounds('token-1', 'Bloodied', 48, art)!
    const second = bakeWounds('token-1', 'Bloodied', 48, art)!
    expect(first.width).toBe(48)
    expect(first.height).toBe(48)
    expect(alphas(first).some((a) => a > 0)).toBe(true)
    expect(Array.from(second.data)).toEqual(Array.from(first.data))
  })

  it('gives two Tokens different Wounds', () => {
    const a = bakeWounds('token-1', 'Looking Rough', 48, art)!
    const b = bakeWounds('token-2', 'Looking Rough', 48, art)!
    expect(Array.from(b.data)).not.toEqual(Array.from(a.data))
  })

  it('only adds coverage at each Health Description down from Hurt', () => {
    for (const id of ['token-1', 'token-2', 'goblin-7']) {
      let before = alphas(null)
      for (const level of HEALTH_DESCRIPTIONS) {
        const now = alphas(bakeWounds(id, level, 40, art))
        before.forEach((a, i) => expect(now[i]).toBeGreaterThanOrEqual(a))
        if (level !== 'Healthy') expect(now.filter((a) => a > 0).length).toBeGreaterThan(before.filter((a) => a > 0).length)
        before = now
      }
    }
  })

  it('stays inside the Token\'s circle', () => {
    const image = bakeWounds('token-1', 'Dead', 40, art)!
    for (const [x, y] of [[0, 0], [39, 0], [0, 39], [39, 39], [2, 3]]) expect(image.data[(y * 40 + x) * 4 + 3]).toBe(0)
  })

  it('draws no layer whose folder is empty', () => {
    const noBlood = bakeWounds('token-1', 'Bloodied', 40, { ...art, blood: [] })
    const hurt = bakeWounds('token-1', 'Hurt', 40, art)
    // Bloodied opens scratch further than Hurt, so compare against scratch alone at Bloodied's opening via Hurt's colours.
    expect(alphas(noBlood).length).toBe(1600)
    const red = (image: RgbaImage) => Array.from({ length: 1600 }, (_, i) => image.data[i * 4]).some((r) => r >= 120)
    expect(red(hurt!)).toBe(false)
    expect(red(noBlood!)).toBe(false)
    expect(red(bakeWounds('token-1', 'Bloodied', 40, art)!)).toBe(true)
  })
})
