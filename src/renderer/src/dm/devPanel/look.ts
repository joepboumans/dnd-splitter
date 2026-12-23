/**
 * PROTOTYPE (#348), development runs only: the look being tried, laid over the app without touching styles.css or the
 * saved Theme. Colours, fonts and variants are a style sheet of their own; radii, spacing, text size and shadows are
 * live because every px value in the app's style sheets is rewritten, in memory, to read a CSS variable.
 */
import { useEffect, useSyncExternalStore } from 'react'
import { READY_MADE_THEMES, THEME_ROLES, type Theme, type ThemeRole } from '../../../../shared/theme'
import commissioner from './fonts/Commissioner.woff2?url'
import grotesk from './fonts/SpaceGrotesk.woff2?url'
import mono400 from './fonts/SpaceMono-400.woff2?url'
import mono700 from './fonts/SpaceMono-700.woff2?url'

/** Corner radii by what they are on today: `from` are the px values in styles.css that belong to the group. */
export const RADII = {
  chips: { label: 'Chips, rows', from: [3, 4], today: 4 },
  controls: { label: 'Buttons, fields', from: [5, 6], today: 6 },
  menus: { label: 'Menus, cards', from: [8], today: 8 },
  windows: { label: 'Windows, boxes', from: [10], today: 10 },
} as const
export type RadiusGroup = keyof typeof RADII

export const FONT_ROLES = { ui: 'Interface', headings: 'Headings', notes: 'Notes text', numbers: 'Numbers' } as const
export type FontRole = keyof typeof FONT_ROLES
export const FONTS = ['Commissioner', 'Space Grotesk', 'Space Mono', 'system-ui', 'Georgia', 'monospace']

/** Only what differs from the app as it is; `null` theme = the app's own Theme. */
export interface Look {
  theme: Theme | null
  fonts: Partial<Record<FontRole, string>>
  radii: Partial<Record<RadiusGroup, number>>
  /** Factors on today's values. */
  spacing: number
  text: number
  shadows: number
  variants: Record<string, string>
}

export const TODAY: Look = { theme: null, fonts: {}, radii: {}, spacing: 1, text: 1, shadows: 1, variants: {} }

/** The Stitch design's values, from its DESIGN.md; the roles it has no colour for are the charting session's guesses. */
export const TABLETOP_FORGE: Look = {
  ...TODAY,
  theme: {
    name: 'Tabletop Forge',
    mode: 'dark',
    colours: {
      bg: '#11111b', panel: '#181825', 'panel-2': '#313244', line: '#45475a', text: '#cdd6f4', muted: '#bac2de',
      accent: '#cba6f7', 'accent-ink': '#11111b', danger: '#f38ba8', gold: '#f9e2af', amber: '#fab387',
      'input-bg': '#11111b', primary: '#574a78', 'primary-line': '#cba6f7', 'danger-text': '#f38ba8', 'danger-line': '#7d4a5e',
      'toast-bg': '#4b2b3a', 'toast-text': '#f5d5de', banner: '#1e1e2e', 'accent-soft': '#3a3352', 'selected-bg': '#3a3740',
      'notice-bg': '#4a4336', chip: '#45475a', heading: '#f9e2af', rule: '#585b70', shadow: 'rgba(0, 0, 0, 0.48)', backdrop: 'rgba(17, 17, 27, 0.7)',
    },
  },
  fonts: { ui: 'Commissioner', headings: 'Space Grotesk', notes: 'Commissioner', numbers: 'Space Mono' },
  radii: { chips: 4, controls: 4, menus: 8, windows: 12 },
  shadows: 1.5,
}

export const PRESETS: Record<string, Look> = {
  'Tabletop Forge': TABLETOP_FORGE,
  ...Object.fromEntries(READY_MADE_THEMES.map((theme) => [theme.name, { ...TODAY, theme }])),
}

// ---- the store: survives a reload (sessionStorage), not a restart

const KEY = 'devPanel'
interface State { look: Look; open: boolean; showToday: boolean }
const saved = import.meta.env.DEV ? sessionStorage.getItem(KEY) : null
// PROTOTYPE (#352): starts in the new style, so the Map is judged beside it.
let state: State = { look: { ...TABLETOP_FORGE, variants: { Layout: 'Mix', Windows: 'Both', Combat: 'Fold', 'Note window': 'Page' } }, open: false, showToday: false, ...(saved ? JSON.parse(saved) : {}) }
let variants: Record<string, readonly string[]> = {}
const listeners = new Set<() => void>()
const subscribe = (f: () => void) => (listeners.add(f), () => void listeners.delete(f))
const changed = () => listeners.forEach((f) => f())

export function setState(next: Partial<State>) {
  state = { ...state, ...next }
  if (import.meta.env.DEV) sessionStorage.setItem(KEY, JSON.stringify(state))
  apply()
  changed()
}
export const getState = () => state
export const edit = (next: Partial<Look>) => setState({ look: { ...state.look, ...next }, showToday: false })
export const useDevState = () => useSyncExternalStore(subscribe, () => state)
export const useRegisteredVariants = () => useSyncExternalStore(subscribe, () => variants)

const chosen = (name: string, options: readonly string[]) =>
  !state.showToday && options.includes(state.look.variants[name]) ? state.look.variants[name] : options[0]

/**
 * Registers a choice between layouts and returns the one picked in the panel; the first option is today's. Call it in
 * the component whose layout varies: `const rail = useVariant('Tool Rail', ['Docked', 'Floating'])`. For a variant that
 * is only CSS, select on the attribute it puts on <html>: `[data-tool-rail='Floating'] .rail { … }`.
 */
export function useVariant<T extends string>(name: string, options: readonly T[]): T {
  const key = options.join('|')
  useEffect(() => {
    variants = { ...variants, [name]: key.split('|') }
    apply()
    changed()
    return () => {
      const { [name]: _gone, ...rest } = variants
      variants = rest
      document.documentElement.removeAttribute(attribute(name))
      changed()
    }
  }, [name, key])
  return useSyncExternalStore(subscribe, () => chosen(name, options)) as T
}
const attribute = (name: string) => `data-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`

// ---- laying the look over the app

/** The Theme on screen, read from the page: the app's own while the look has none. */
export function themeOnScreen(): Theme {
  const css = getComputedStyle(document.documentElement)
  return {
    name: 'From the app',
    mode: css.colorScheme === 'light' ? 'light' : 'dark',
    colours: Object.fromEntries(THEME_ROLES.map((r) => [r, css.getPropertyValue(`--${r}`).trim()])) as Record<ThemeRole, string>,
  }
}

const font = (family: string) => (/^(system-ui|monospace)$/.test(family) ? family : `'${family.replace(/['\\;{}]/g, '')}', system-ui, sans-serif`)

const HEADINGS = 'h1, h2, h3, h4, .map-tab-name, .turn-name, .row-name, .tracker-round, .cm-lp-h'
const NUMBERS = "input[type='number'], .stat-block table td, .hp-readout, .row-ac"

function lookCss({ theme, fonts, radii, spacing, text, shadows }: Look): string {
  // !important: the app sets the Theme's colours inline on <html>, again on every status it gets.
  const root = theme ? [...THEME_ROLES.map((r) => `--${r}: ${theme.colours[r]} !important`), `color-scheme: ${theme.mode} !important`] : []
  for (const [group, px] of Object.entries(radii)) root.push(`--dev-radius-${group}: ${px}px`)
  root.push(`--dev-spacing: ${spacing}`, `--dev-text: ${text}`, `--dev-shadows: ${shadows}`)
  const rules = [`:root { ${root.join('; ')} }`]
  if (fonts.ui) rules.push(`:root, .cm-tooltip.note-preview, .cm-tooltip.cm-tooltip-autocomplete, .cm-tooltip.cm-tooltip-autocomplete > ul { font-family: ${font(fonts.ui)} !important }`)
  if (fonts.notes) rules.push(`.note-live .cm-scroller { font-family: ${font(fonts.notes)} !important }`)
  if (fonts.headings) rules.push(`:is(${HEADINGS}) { font-family: ${font(fonts.headings)} !important }`)
  if (fonts.numbers) rules.push(`:is(${NUMBERS}) { font-family: ${font(fonts.numbers)} !important }`)
  return rules.join('\n')
}

const FONT_FACES = [
  ['Commissioner', '100 900', commissioner],
  ['Space Grotesk', '300 700', grotesk],
  ['Space Mono', '400', mono400],
  ['Space Mono', '700', mono700],
].map(([family, weight, url]) => `@font-face { font-family: '${family}'; font-weight: ${weight}; src: url('${url}') format('woff2') }`).join('\n')

const sheet = document.createElement('style')

function apply() {
  if (!sheet.isConnected) return
  const look = state.showToday ? TODAY : state.look
  sheet.textContent = `${FONT_FACES}\n${lookCss(look)}`
  for (const [name, options] of Object.entries(variants)) document.documentElement.setAttribute(attribute(name), chosen(name, options))
}

const PX = /^(\d*\.?\d+)px$/
const BLURRED = /(?<![\d.] |px |[\d.])(-?\d+(?:px)?) (-?\d+(?:px)?) ([1-9]\d?px)/g

/** `value` of `property` with its px reading the panel's variables; null when the panel leaves it alone. */
function live(property: string, value: string): string | null {
  if (property === 'box-shadow') {
    // Offsets and blur of real shadows; rings and accent bars have no blur and stay.
    const next = value.replace(BLURRED, (_, x, y, blur) => [x, y, blur].map((v) => `calc(${parseFloat(v)}px * var(--dev-shadows, 1))`).join(' '))
    return next === value ? null : next
  }
  const px = Number(PX.exec(value)?.[1] ?? 0)
  if (!px) return null
  if (property.endsWith('-radius')) {
    const group = (Object.keys(RADII) as RadiusGroup[]).find((g) => (RADII[g].from as readonly number[]).includes(px))
    return group ? `var(--dev-radius-${group}, ${px}px)` : null
  }
  if (property === 'font-size') return `calc(${px}px * var(--dev-text, 1))`
  if (property.startsWith('padding-') || property.endsWith('-gap')) return `calc(${px}px * var(--dev-spacing, 1))`
  return null
}

function rewrite(rules: CSSRuleList) {
  for (const rule of rules) {
    if (rule instanceof CSSStyleRule)
      for (const property of [...rule.style]) {
        const next = live(property, rule.style.getPropertyValue(property))
        if (next) rule.style.setProperty(property, next, rule.style.getPropertyPriority(property))
      }
    if ('cssRules' in rule) rewrite(rule.cssRules as CSSRuleList)
  }
}

const done = new WeakSet<CSSStyleSheet>()
/** The app's style sheets that are new, or that a save under `npm run dev` just replaced. */
function rewriteSheets() {
  for (const s of document.styleSheets) {
    if (done.has(s) || !(s.ownerNode instanceof HTMLElement) || (import.meta.env.DEV && !s.ownerNode.dataset.viteDevId)) continue
    done.add(s)
    rewrite(s.cssRules)
  }
}

export function startLook() {
  document.body.append(sheet)
  rewriteSheets()
  new MutationObserver(rewriteSheets).observe(document.head, { childList: true, subtree: true, characterData: true })
  apply()
}
