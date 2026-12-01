// The built-in Condition Icons (ADR-0032): one game-icons.net symbol per 5e condition, credited, and the two letters an
// imageless Custom Condition shows.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FIVE_E_CONDITIONS } from '../../../core/conditions'
import { BUILT_IN_ICONS, customLetters } from './conditionIcons'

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
