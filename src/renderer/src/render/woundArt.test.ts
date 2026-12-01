// The Wounds art (GLOSSARY): each folder needs three or more pieces, so no two Tokens wear the same Wounds.
import { describe, expect, it } from 'vitest'
import { woundArtFiles } from './woundArt'

describe('the Wounds art folders', () => {
  it.each(['scratch', 'blood', 'crack'] as const)('%s holds at least 3 PNGs, used in name order', (layer) => {
    const files = woundArtFiles()[layer]
    expect(files.length).toBeGreaterThanOrEqual(3)
    expect(files.every((f) => f.name.endsWith('.png') && f.url)).toBe(true)
    const names = files.map((f) => f.name)
    expect(names).toEqual([...names].sort())
  })
})
