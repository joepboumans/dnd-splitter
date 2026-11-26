import { describe, expect, it } from 'vitest'
import { DARK, READY_MADE_THEMES, readThemeFile, themeFile, uniqueThemeName, usableAppearance } from './theme'

describe('reading a Theme file', () => {
  it('loads an exported Theme as it was', () => {
    const theme = { name: 'Parchment night', mode: 'dark' as const, colours: { ...DARK.colours, bg: '#000000', accent: '#ff8800' } }
    expect(readThemeFile(themeFile(theme))).toEqual({ ok: true, theme })
  })

  it('gives roles missing from the file Dark’s colour and ignores roles it does not know', () => {
    const file = JSON.stringify({ format: 'dnd-splitter-theme', version: 1, name: 'Old', mode: 'light', colours: { bg: '#fff', glow: '#123456' } })
    const read = readThemeFile(file)
    expect(read).toEqual({ ok: true, theme: { name: 'Old', mode: 'light', colours: { ...DARK.colours, bg: '#fff' } } })
  })

  it('rejects a file that is not a Theme', () => {
    expect(readThemeFile('not json')).toEqual({ ok: false, error: 'This file is not a Theme.' })
    expect(readThemeFile(JSON.stringify({ format: 'dnd-splitter-library', name: 'x', colours: {} }))).toEqual({ ok: false, error: 'This file is not a Theme.' })
  })

  it('rejects a colour that is not a plain CSS colour, so no other CSS gets in', () => {
    const file = (bg: string) => JSON.stringify({ format: 'dnd-splitter-theme', version: 1, name: 'x', mode: 'dark', colours: { bg } })
    for (const bad of ['red; background: url(https://evil)', 'url(x)', '#12', 'var(--accent)', 42])
      expect(readThemeFile(file(bad as string))).toEqual({ ok: false, error: 'This Theme has a colour that is not a valid colour: bg.' })
    for (const good of ['#abc', '#aabbccdd', 'rgb(1, 2, 3)', 'rgba(0, 0, 0, 0.5)']) expect(readThemeFile(file(good)).ok).toBe(true)
  })
})

describe('naming an imported or copied Theme', () => {
  it('adds " (2)", then " (3)", when the name is taken', () => {
    expect(uniqueThemeName('Mine', ['Dark'])).toBe('Mine')
    expect(uniqueThemeName('Dark', ['Dark'])).toBe('Dark (2)')
    expect(uniqueThemeName('Dark', ['Dark', 'Dark (2)'])).toBe('Dark (3)')
  })
})

describe('the Appearance kept in settings', () => {
  it('is Dark with no custom Themes when nothing was saved', () => {
    expect(usableAppearance(undefined)).toEqual({ themeName: 'Dark', custom: [] })
  })

  it('falls back to Dark when the chosen Theme is gone, and drops unusable custom Themes', () => {
    const good = { name: 'Mine', mode: 'dark', colours: { ...DARK.colours, bg: '#010203' } }
    const saved = { themeName: 'Deleted', custom: [good, { name: 'Bad', mode: 'dark', colours: { bg: 'url(x)' } }, 'junk'] }
    expect(usableAppearance(saved)).toEqual({ themeName: 'Dark', custom: [good] })
    expect(usableAppearance({ ...saved, themeName: 'Mine' }).themeName).toBe('Mine')
    expect(usableAppearance({ themeName: 'Light', custom: [] }).themeName).toBe('Light')
  })
})

/** WCAG relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('ready-made Themes', () => {
  it('are Dark, Light, Parchment and High contrast, Dark being today’s colours', () => {
    expect(READY_MADE_THEMES.map((t) => t.name)).toEqual(['Dark', 'Light', 'Parchment', 'High contrast'])
    expect(DARK.colours).toMatchObject({ bg: '#15171c', panel: '#1d2027', text: '#e6e8ee', accent: '#5ee0ff', 'input-bg': '#111318' })
  })

  // Text roles on the background roles they are drawn on: WCAG AA (4.5:1) in every ready-made Theme.
  const pairs = [
    ['text', 'bg'], ['text', 'panel'], ['text', 'panel-2'], ['text', 'input-bg'], ['text', 'primary'], ['text', 'banner'],
    ['text', 'accent-soft'], ['text', 'selected-bg'], ['text', 'notice-bg'], ['muted', 'bg'], ['muted', 'panel'], ['muted', 'panel-2'],
    ['accent-ink', 'accent'], ['accent-ink', 'gold'], ['danger-text', 'panel-2'], ['toast-text', 'toast-bg'], ['heading', 'panel'],
    ['accent', 'panel'], ['gold', 'panel'], ['amber', 'panel'], ['danger', 'panel'],
  ] as const
  for (const theme of READY_MADE_THEMES)
    it(`${theme.name} keeps text readable`, () => {
      for (const [text, on] of pairs) expect({ text, on, readable: contrast(theme.colours[text], theme.colours[on]) >= 4.5 }).toEqual({ text, on, readable: true })
    })
})
