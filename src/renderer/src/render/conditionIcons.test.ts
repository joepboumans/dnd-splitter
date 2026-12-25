// The built-in Condition Icons (ADR-0032): one game-icons.net symbol per 5e condition, credited, and the two letters an
// imageless Custom Condition shows.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FIVE_E_CONDITIONS } from '../../../core/conditions'
import { conditionIconLayout } from './conditionIconLayout'
import { BUILT_IN_ICONS, conditionIconLook, customLetters } from './conditionIcons'

describe('built-in Condition Icons', () => {
  it('has one symbol for each of the 15 5e conditions, each credited in THIRD_PARTY_NOTICES.md', () => {
    const notices = readFileSync('THIRD_PARTY_NOTICES.md', 'utf8')
    expect(Object.keys(BUILT_IN_ICONS).sort()).toEqual([...FIVE_E_CONDITIONS].sort())
    for (const condition of FIVE_E_CONDITIONS) {
      const icon = BUILT_IN_ICONS[condition]
      expect(icon.path).toMatch(/^M[\d.\s-]/)
      expect(notices).toContain(`https://game-icons.net/1x1/${icon.artist}/${icon.name}.html`)
    }
  })
})

describe('a Custom Condition without an image', () => {
  it('shows the first two letters of its name', () => {
    expect(customLetters('Hexed')).toBe('He')
    expect(customLetters('  marked by fate')).toBe('Ma')
    expect(customLetters('X')).toBe('X')
  })
})

describe('how a Condition Icon looks, on a Token or a Turn Order Strip card (#427)', () => {
  const prone = { kind: '5e', condition: 'prone', turnsLeft: null } as const
  const hexed = { kind: 'custom', name: 'Hexed', turnsLeft: 3 } as const

  it('shows a 5e condition, a Custom Condition or an upload on its own ground', () => {
    expect(conditionIconLook(prone, 100)).toMatchObject({ ground: 'map-condition', picture: { kind: 'built-in', path: BUILT_IN_ICONS.prone.path }, badge: null })
    expect(conditionIconLook(hexed, 100)).toMatchObject({ ground: 'map-custom-condition', picture: { kind: 'letters', letters: 'He' }, badge: { turns: '3' } })
    expect(conditionIconLook({ ...hexed, icon: 'abc' }, 100)).toMatchObject({ ground: 'map-condition', picture: { kind: 'upload', iconId: 'abc' } })
  })

  it('is a rounded square: white border, then a dark edge that joins it, 109 across for an icon of 100', () => {
    const { tile, border, edge } = conditionIconLook(prone, 100)
    expect(tile.side).toBeCloseTo(92)
    expect(tile.radius).toBeCloseTo(20)
    // How far a line drawn on a square's outline reaches from the icon's centre: inner and outer side.
    const reach = (line: { side: number; width: number }) => [line.side / 2 - line.width / 2, line.side / 2 + line.width / 2]
    expect(border.colour).toBe('#ffffff')
    expect(reach(border)[0]).toBeCloseTo(42.5)
    expect(edge.colour).toBe('#11111b')
    expect(reach(edge)[0]).toBeLessThan(reach(border)[1])
    expect(reach(edge)[1]).toBeCloseTo(54.5)
  })

  it('keeps its shape at any size', () => {
    expect(conditionIconLook(hexed, 50).tile.side).toBeCloseTo(46)
    expect(conditionIconLook(hexed, 50).badge!.radius).toBeCloseTo(13.5)
  })

  it('has a wider, pill-shaped badge for two turns-left digits, which are as tall as one', () => {
    const [one, two] = [3, 12].map((turnsLeft) => conditionIconLook({ ...hexed, turnsLeft }, 100).badge!)
    expect(one.width).toBeCloseTo(54)
    expect(two.width).toBeGreaterThan(one.width * 1.2)
    expect(two.radius).toBeCloseTo(one.radius)
    expect(two.letterHeight).toBeCloseTo(one.letterHeight)
    // Space Mono's figures are 0.612 of the text size wide: both fit without being drawn smaller.
    expect(two.maxWidth).toBeGreaterThan(2 * 0.612 * two.letterHeight)
    expect(two.maxWidth).toBeLessThan(two.width)
  })

  it('covers no more of another icon’s symbol with two turns-left digits than with one', () => {
    /** How much of the others' symbols the badges cover, in whole symbols. */
    const covered = (turnsLeft: number, count: number, round: Parameters<typeof conditionIconLayout>[1]) => {
      const { diameter: d, places } = conditionIconLayout(count, round)
      const { badge, symbolSide } = conditionIconLook({ ...hexed, turnsLeft }, d)
      const { x, y, width, radius } = badge!
      const straight = width / 2 - radius
      let points = 0
      for (const from of places)
        for (const to of places) {
          if (from === to) continue
          for (let i = 0; i <= 40; i++)
            for (let j = 0; j <= 40; j++) {
              // A point of the other icon's symbol, from the badge's middle.
              const at = { x: to.x - from.x - x + symbolSide * (i / 40 - 0.5), y: to.y - from.y - y + symbolSide * (j / 40 - 0.5) }
              if (Math.hypot(Math.max(0, Math.abs(at.x) - straight), at.y) < radius) points++
            }
        }
      return points / 41 ** 2
    }
    // Tiny to Gargantuan Tokens on 70 px Squares: by themselves, with an HP ring, or Concentrating.
    for (const r of [17, 35, 70, 105, 140])
      for (const ring of [{ edge: r }, { edge: r * 1.2 }, { edge: r * 1.2, ringAt: r * 1.3 }])
        for (const count of [2, 5, 9, 15]) {
          const round = { r, ...ring, viewScale: 1, square: 70, size: 0.4 }
          expect(covered(12, count, round), JSON.stringify({ ...round, count })).toBeLessThan(covered(3, count, round) + 0.01)
        }
  })
})
