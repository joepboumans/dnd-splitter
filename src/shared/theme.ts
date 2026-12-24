/**
 * Themes (#177, #182, ADR-0037): the colours of the DM View's own controls and of what both screens draw on the Map, one
 * per role; on the DM View each is a CSS variable too. A device setting kept in settings.json, never in a Project.
 * Meaning colours (health, damage types, PC and side colours, Concentration), picked colours, the Grid, the Ruler, the
 * Fog and the Backdrop are not Theme roles.
 */

/** What both screens draw on the Map; drawing code asks for one with `mapColour` (render/mapColours.ts). */
export const MAP_ROLES = [
  'map-table-view', 'map-table-view-zoomed', 'map-selection', 'map-area-revealed', 'map-area-hidden', 'map-path', 'map-turn',
  'map-ping', 'map-placer', 'map-token', 'map-marker', 'map-condition', 'map-custom-condition',
] as const
export type MapRole = (typeof MAP_ROLES)[number]

export const THEME_ROLES = [
  'bg', 'panel', 'panel-2', 'line', 'text', 'muted', 'accent', 'accent-ink', 'danger', 'gold', 'amber',
  'input-bg', 'primary', 'primary-line', 'danger-text', 'danger-line', 'toast-bg', 'toast-text', 'banner',
  'accent-soft', 'selected-bg', 'notice-bg', 'chip', 'heading', 'rule', 'shadow', 'backdrop',
  ...MAP_ROLES,
] as const
export type ThemeRole = (typeof THEME_ROLES)[number]

/** The roles the Theme editor shows up front; "On the Map" folds open to the Map's, "All colours" to the rest. */
export const MAIN_ROLES: readonly ThemeRole[] = ['bg', 'panel', 'text', 'accent']

/** What the Theme editor calls each role: where its colour shows. */
export const ROLE_NAMES: Record<ThemeRole, string> = {
  bg: 'Background', panel: 'Panel', 'panel-2': 'Buttons', line: 'Borders', text: 'Text', muted: 'Quiet text',
  accent: 'Accent', 'accent-ink': 'Text on the accent', danger: 'Danger', gold: 'Selected and legendary', amber: 'Warnings',
  'input-bg': 'Input fields', primary: 'Main buttons', 'primary-line': 'Main button borders', 'danger-text': 'Danger buttons and errors',
  'danger-line': 'Danger button borders', 'toast-bg': 'Messages', 'toast-text': 'Text in messages', banner: 'Turn box',
  'accent-soft': 'Accent background', 'selected-bg': 'Selected rows', 'notice-bg': 'Notices', chip: 'Tags', heading: 'Headings',
  rule: 'Lines under headings', shadow: 'Shadows', backdrop: 'Dimming behind dialogs',
  'map-table-view': 'Table View rectangle', 'map-table-view-zoomed': 'Table View rectangle, zoomed',
  'map-selection': 'Selection and shapes being drawn', 'map-area-revealed': 'Revealed Area outline', 'map-area-hidden': 'Hidden Area outline',
  'map-path': 'Path', 'map-turn': 'Turn ring', 'map-ping': 'Ping', 'map-placer': 'Placer', 'map-token': 'Default Token',
  'map-marker': 'Default Effect Marker', 'map-condition': 'Condition Icon background', 'map-custom-condition': 'Custom Condition background',
}

export type ThemeMode = 'light' | 'dark'

export interface Theme {
  name: string
  mode: ThemeMode
  colours: Record<ThemeRole, string>
}

/** The Theme in use and the DM's own Themes. */
export interface Appearance {
  themeName: string
  custom: Theme[]
}

/** The colours of what is drawn on the Map in every Theme but Default, as they were before Themes had them. */
const MAP_COLOURS_BEFORE_THEMES: Record<MapRole, string> = {
  'map-table-view': '#5ee0ff', 'map-table-view-zoomed': '#ffb347', 'map-selection': '#ffd34d', 'map-area-revealed': '#55d68a',
  'map-area-hidden': '#e0605a', 'map-path': '#7fd4ff', 'map-turn': '#ffc83d', 'map-ping': '#ff9d1a', 'map-placer': '#4070ff',
  'map-token': '#b33a3a', 'map-marker': '#ff7a1a', 'map-condition': '#1c1f26', 'map-custom-condition': '#4a3a6a',
}

/** The Theme of a first start, and the one in use when the chosen Theme is gone (#417). styles.css repeats its colours. */
export const DEFAULT: Theme = {
  name: 'Default',
  mode: 'dark',
  colours: {
    bg: '#11111b', panel: '#181825', 'panel-2': '#313244', line: '#45475a', text: '#cdd6f4', muted: '#bac2de',
    accent: '#cba6f7', 'accent-ink': '#11111b', danger: '#f38ba8', gold: '#f9e2af', amber: '#fab387',
    'input-bg': '#11111b', primary: '#574a78', 'primary-line': '#cba6f7', 'danger-text': '#f38ba8', 'danger-line': '#7d4a5e',
    'toast-bg': '#4b2b3a', 'toast-text': '#f5d5de', banner: '#1e1e2e', 'accent-soft': '#3a3352', 'selected-bg': '#3a3740',
    'notice-bg': '#4a4336', chip: '#45475a', heading: '#f9e2af', rule: '#585b70', shadow: 'rgba(0, 0, 0, 0.48)', backdrop: 'rgba(17, 17, 27, 0.7)',
    'map-table-view': '#94e2d5', 'map-table-view-zoomed': '#fab387', 'map-selection': '#cba6f7', 'map-area-revealed': '#a6e3a1',
    'map-area-hidden': '#f38ba8', 'map-path': '#89b4fa', 'map-turn': '#f9e2af', 'map-ping': '#fab387', 'map-placer': '#89b4fa',
    'map-token': '#f38ba8', 'map-marker': '#fab387', 'map-condition': '#1e1e2e', 'map-custom-condition': '#574a78',
  },
}

/** Also what fills the roles a Theme file lacks, so older files look as they did. */
export const DARK: Theme = {
  name: 'Dark',
  mode: 'dark',
  colours: {
    bg: '#15171c', panel: '#1d2027', 'panel-2': '#252932', line: '#333845', text: '#e6e8ee', muted: '#8d93a3',
    accent: '#5ee0ff', 'accent-ink': '#062530', danger: '#e0605a', gold: '#ffd34d', amber: '#ffb347',
    'input-bg': '#111318', primary: '#2a6f80', 'primary-line': '#3a8fa3', 'danger-text': '#ffb4ae', 'danger-line': '#6e3431',
    'toast-bg': '#5a2422', 'toast-text': '#ffe1de', banner: '#13252d', 'accent-soft': '#16303a', 'selected-bg': '#2b2a20',
    'notice-bg': '#4a3b12', chip: '#2b3040', heading: '#e8907c', rule: '#8a3a2e', shadow: 'rgba(0, 0, 0, 0.5)', backdrop: '#000a',
    ...MAP_COLOURS_BEFORE_THEMES,
  },
}

export const READY_MADE_THEMES: Theme[] = [
  DEFAULT,
  DARK,
  {
    name: 'Light',
    mode: 'light',
    colours: {
      bg: '#f4f5f8', panel: '#ffffff', 'panel-2': '#e9ecf1', line: '#c3c9d4', text: '#1b1e24', muted: '#575d6b',
      accent: '#0a6c85', 'accent-ink': '#ffffff', danger: '#b3261e', gold: '#805a00', amber: '#8f4c00',
      'input-bg': '#ffffff', primary: '#cfe8ef', 'primary-line': '#0a6c85', 'danger-text': '#a1261e', 'danger-line': '#e3a19c',
      'toast-bg': '#fbe3e1', 'toast-text': '#6b1410', banner: '#dff1f6', 'accent-soft': '#cdeaf2', 'selected-bg': '#fbf1d0',
      'notice-bg': '#fbecc0', chip: '#dde1e8', heading: '#9c3b22', rule: '#c98a78', shadow: 'rgba(0, 0, 0, 0.2)', backdrop: 'rgba(0, 0, 0, 0.35)',
      ...MAP_COLOURS_BEFORE_THEMES,
    },
  },
  {
    name: 'Parchment',
    mode: 'light',
    colours: {
      bg: '#efe4cc', panel: '#f7efdc', 'panel-2': '#e8dabb', line: '#c8b48c', text: '#2b2116', muted: '#62523c',
      accent: '#7a3b12', 'accent-ink': '#fff8ea', danger: '#a12818', gold: '#6e5100', amber: '#7f4400',
      'input-bg': '#fffaf0', primary: '#e2cfa5', 'primary-line': '#7a3b12', 'danger-text': '#952215', 'danger-line': '#d49a8c',
      'toast-bg': '#f3d6cc', 'toast-text': '#5e1508', banner: '#e9d7b0', 'accent-soft': '#e4cfa6', 'selected-bg': '#f1e2b6',
      'notice-bg': '#efd99a', chip: '#e0d1b0', heading: '#8a2f14', rule: '#b07a5a', shadow: 'rgba(60, 40, 10, 0.25)', backdrop: 'rgba(40, 25, 5, 0.4)',
      ...MAP_COLOURS_BEFORE_THEMES,
    },
  },
  {
    name: 'High contrast',
    mode: 'dark',
    colours: {
      bg: '#000000', panel: '#000000', 'panel-2': '#1a1a1a', line: '#ffffff', text: '#ffffff', muted: '#d0d0d0',
      accent: '#00e5ff', 'accent-ink': '#000000', danger: '#ff6b6b', gold: '#ffe600', amber: '#ffb000',
      'input-bg': '#000000', primary: '#003f4d', 'primary-line': '#00e5ff', 'danger-text': '#ffb4ae', 'danger-line': '#ff6b6b',
      'toast-bg': '#5a0000', 'toast-text': '#ffffff', banner: '#002a33', 'accent-soft': '#003a47', 'selected-bg': '#333000',
      'notice-bg': '#3d3000', chip: '#262626', heading: '#ffa98f', rule: '#ff7a5c', shadow: 'rgba(0, 0, 0, 0.8)', backdrop: 'rgba(0, 0, 0, 0.8)',
      ...MAP_COLOURS_BEFORE_THEMES,
    },
  },
]

const FORMAT = 'dnd-splitter-theme'

// Only hex and rgb()/rgba() colours: nothing else can reach a CSS variable from a Theme file.
const COLOUR = /^(#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\))$/i

export const isThemeColour = (value: unknown): value is string => typeof value === 'string' && COLOUR.test(value)

/** A Theme colour as `#rrggbb`, without its transparency. */
function opaqueHex(colour: string): string {
  if (!colour.startsWith('#')) return `#${colour.match(/\d+/g)!.slice(0, 3).map((n) => Math.min(255, Number(n)).toString(16).padStart(2, '0')).join('')}`
  const digits = colour.length < 7 ? [...colour.slice(1, 4)].map((d) => d + d).join('') : colour.slice(1, 7)
  return `#${digits.toLowerCase()}`
}

/** What a Theme draws on the Map in, each `#rrggbb`: the form pixi, CSS and a colour field all take. */
export type MapColours = Record<MapRole, string>
export const mapColours = (theme: Theme): MapColours => Object.fromEntries(MAP_ROLES.map((role) => [role, opaqueHex(theme.colours[role])])) as MapColours

/** The file Export writes. */
export function themeFile(theme: Theme): string {
  return JSON.stringify({ format: FORMAT, version: 1, name: theme.name, mode: theme.mode, colours: theme.colours }, null, 2)
}

/** A Theme from parsed JSON: roles it lacks take Dark's colour, unknown roles are ignored. */
function usableTheme(value: unknown): { ok: true; theme: Theme } | { ok: false; error: string } {
  const v = value as Partial<Theme> | null
  if (!v || typeof v !== 'object' || typeof v.name !== 'string' || !v.name.trim() || !v.colours || typeof v.colours !== 'object')
    return { ok: false, error: 'This file is not a Theme.' }
  const colours = { ...DARK.colours }
  for (const role of THEME_ROLES) {
    if (!(role in v.colours)) continue
    const colour = (v.colours as Record<string, unknown>)[role]
    if (!isThemeColour(colour)) return { ok: false, error: `This Theme has a colour that is not a valid colour: ${role}.` }
    colours[role] = colour
  }
  return { ok: true, theme: { name: v.name.trim(), mode: v.mode === 'light' ? 'light' : 'dark', colours } }
}

/** Reads a `.theme.json` file's text. */
export function readThemeFile(text: string): { ok: true; theme: Theme } | { ok: false; error: string } {
  let parsed: { format?: unknown } | null
  try {
    parsed = JSON.parse(text)
  } catch {
    parsed = null
  }
  if (parsed?.format !== FORMAT) return { ok: false, error: 'This file is not a Theme.' }
  return usableTheme(parsed)
}

/** `name`, or `name (2)`, `name (3)`… when it is taken. */
export function uniqueThemeName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name
  let n = 2
  while (taken.includes(`${name} (${n})`)) n++
  return `${name} (${n})`
}

/** Every Theme the DM can pick: the ready-made ones, then their own. */
export const allThemes = (appearance: Appearance): Theme[] => [...READY_MADE_THEMES, ...appearance.custom]

/** The Theme in use; Default when the chosen one is gone. */
export const currentTheme = (appearance: Appearance): Theme => allThemes(appearance).find((t) => t.name === appearance.themeName) ?? DEFAULT

/**
 * The Appearance read back from settings.json: unusable custom Themes are dropped, a missing chosen Theme is Default.
 * An own Theme named "Default", from before the ready-made one, is kept as "Default (2)" and still chosen if it was.
 */
export function usableAppearance(saved: unknown): Appearance {
  const s = (saved ?? {}) as Partial<Appearance>
  const read = (Array.isArray(s.custom) ? s.custom : []).flatMap((value) => {
    const r = usableTheme(value)
    return r.ok ? [r.theme] : []
  })
  const taken = [...READY_MADE_THEMES, ...read].map((t) => t.name)
  const custom: Theme[] = []
  let chosen = s.themeName
  for (const theme of read) {
    if (theme.name === DEFAULT.name) {
      theme.name = uniqueThemeName(DEFAULT.name, taken)
      taken.push(theme.name)
      if (chosen === DEFAULT.name) chosen = theme.name
    }
    if (!READY_MADE_THEMES.concat(custom).some((t) => t.name === theme.name)) custom.push(theme)
  }
  return { themeName: currentTheme({ themeName: chosen ?? '', custom }).name, custom }
}

/** The move to the Default Theme (#417): Dark becomes Default. Settings do it once, so Dark picked later stays. */
export const movedFromDark = (appearance: Appearance): Appearance =>
  appearance.themeName === DARK.name ? { ...appearance, themeName: DEFAULT.name } : appearance
