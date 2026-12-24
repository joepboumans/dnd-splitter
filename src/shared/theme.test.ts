import { describe, expect, it } from 'vitest'
import { currentTheme, DARK, DEFAULT, MAP_ROLES, mapColours, movedFromDark, READY_MADE_THEMES, readThemeFile, themeFile, uniqueThemeName, usableAppearance } from './theme'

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
  it('is Default with no custom Themes when nothing was saved', () => {
    expect(usableAppearance(undefined)).toEqual({ themeName: 'Default', custom: [] })
  })

  it('falls back to Default when the chosen Theme is gone, and drops unusable custom Themes', () => {
    const good = { name: 'Mine', mode: 'dark', colours: { ...DARK.colours, bg: '#010203' } }
    const saved = { themeName: 'Deleted', custom: [good, { name: 'Bad', mode: 'dark', colours: { bg: 'url(x)' } }, 'junk'] }
    expect(usableAppearance(saved)).toEqual({ themeName: 'Default', custom: [good] })
    expect(currentTheme({ themeName: 'Deleted', custom: [] }).name).toBe('Default')
    expect(usableAppearance({ ...saved, themeName: 'Mine' }).themeName).toBe('Mine')
    expect(usableAppearance({ themeName: 'Light', custom: [] }).themeName).toBe('Light')
  })

  it('keeps an own Theme named Default from before the ready-made one as "Default (2)", still chosen if it was (#417)', () => {
    const own = (name: string, bg: string) => ({ name, mode: 'dark' as const, colours: { ...DARK.colours, bg } })
    const saved = { themeName: 'Default', custom: [own('Default', '#010203')] }
    expect(usableAppearance(saved)).toEqual({ themeName: 'Default (2)', custom: [own('Default (2)', '#010203')] })
    expect(usableAppearance({ ...saved, themeName: 'Light' })).toEqual({ themeName: 'Light', custom: [own('Default (2)', '#010203')] })
    // The next free name when "Default (2)" is an own Theme too, wherever it is in the list.
    expect(usableAppearance({ themeName: 'Default (2)', custom: [own('Default', '#010203'), own('Default (2)', '#040506')] })).toEqual({
      themeName: 'Default (2)',
      custom: [own('Default (3)', '#010203'), own('Default (2)', '#040506')],
    })
  })

  it('moves from Dark to Default and leaves every other Theme chosen (#417)', () => {
    const mine = { name: 'Mine', mode: 'dark' as const, colours: DARK.colours }
    expect(movedFromDark({ themeName: 'Dark', custom: [mine] })).toEqual({ themeName: 'Default', custom: [mine] })
    for (const themeName of ['Light', 'Parchment', 'High contrast', 'Mine']) expect(movedFromDark({ themeName, custom: [mine] }).themeName).toBe(themeName)
  })
})

// Both columns are the spec's table (#364).
describe('the Map colours (#422)', () => {
  const today = {
    'map-table-view': '#5ee0ff', 'map-table-view-zoomed': '#ffb347', 'map-selection': '#ffd34d', 'map-area-revealed': '#55d68a',
    'map-area-hidden': '#e0605a', 'map-path': '#7fd4ff', 'map-turn': '#ffc83d', 'map-ping': '#ff9d1a', 'map-placer': '#4070ff',
    'map-token': '#b33a3a', 'map-marker': '#ff7a1a', 'map-condition': '#1c1f26', 'map-custom-condition': '#4a3a6a',
  }

  it('are 13, Default’s own and today’s in every other ready-made Theme', () => {
    expect([...MAP_ROLES].sort()).toEqual(Object.keys(today).sort())
    expect(mapColours(DEFAULT)).toEqual({
      'map-table-view': '#94e2d5', 'map-table-view-zoomed': '#fab387', 'map-selection': '#cba6f7', 'map-area-revealed': '#a6e3a1',
      'map-area-hidden': '#f38ba8', 'map-path': '#89b4fa', 'map-turn': '#f9e2af', 'map-ping': '#fab387', 'map-placer': '#89b4fa',
      'map-token': '#f38ba8', 'map-marker': '#fab387', 'map-condition': '#1e1e2e', 'map-custom-condition': '#574a78',
    })
    const others = READY_MADE_THEMES.filter((t) => t !== DEFAULT)
    expect(others).toHaveLength(4)
    for (const theme of others) expect({ name: theme.name, colours: mapColours(theme) }).toEqual({ name: theme.name, colours: today })
  })

  it('are today’s in an own Theme and a Theme file from before them', () => {
    const { bg, panel, text } = DEFAULT.colours
    const old = { name: 'Mine', mode: 'dark', colours: { bg, panel, text } }
    expect(mapColours(currentTheme(usableAppearance({ themeName: 'Mine', custom: [old] })))).toEqual(today)
    const file = readThemeFile(JSON.stringify({ format: 'dnd-splitter-theme', version: 1, ...old }))
    expect(file.ok && mapColours(file.theme)).toEqual(today)
  })

  it('go with a Theme file, and one that is no colour is refused', () => {
    const theme = { ...DEFAULT, name: 'Mine', colours: { ...DEFAULT.colours, 'map-turn': '#010203' } }
    const read = readThemeFile(themeFile(theme))
    expect(read.ok && mapColours(read.theme)).toEqual({ ...mapColours(DEFAULT), 'map-turn': '#010203' })
    expect(readThemeFile(themeFile({ ...theme, colours: { ...theme.colours, 'map-turn': 'gold' } }))).toEqual({
      ok: false,
      error: 'This Theme has a colour that is not a valid colour: map-turn.',
    })
  })

  it('reach the drawing code as #rrggbb, however a Theme file writes them', () => {
    const drawn = (colour: string) => mapColours({ ...DARK, colours: { ...DARK.colours, 'map-path': colour } })['map-path']
    expect(['#ABC', '#abcd', '#A1B2C3', '#a1b2c380', 'rgb(1, 20, 255)', 'rgba(1, 20, 999, 0.5)'].map(drawn)).toEqual(['#aabbcc', '#aabbcc', '#a1b2c3', '#a1b2c3', '#0114ff', '#0114ff'])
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
  it('are Default, Dark, Light, Parchment and High contrast, each of Default and Dark in its own colours', () => {
    expect(READY_MADE_THEMES.map((t) => t.name)).toEqual(['Default', 'Dark', 'Light', 'Parchment', 'High contrast'])
    expect(DEFAULT.colours).toMatchObject({ bg: '#11111b', panel: '#181825', text: '#cdd6f4', accent: '#cba6f7', heading: '#f9e2af' })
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

  it('Default keeps text readable on the rest of the backgrounds the DM View draws it on too (#417)', () => {
    const more = [
      ['muted', 'input-bg'], ['muted', 'banner'], ['muted', 'accent-soft'], ['muted', 'selected-bg'], ['muted', 'notice-bg'], ['muted', 'chip'],
      ['text', 'chip'], ['heading', 'panel-2'], ['heading', 'chip'], ['heading', 'accent-soft'], ['accent-ink', 'heading'], ['accent', 'panel-2'],
      ['accent', 'accent-soft'], ['accent', 'notice-bg'], ['danger', 'panel-2'], ['danger', 'accent-soft'], ['danger-text', 'panel'], ['amber', 'panel-2'],
    ] as const
    const tooFaint = more.filter(([text, on]) => contrast(DEFAULT.colours[text], DEFAULT.colours[on]) < 4.5)
    expect(tooFaint).toEqual([])
  })
})
