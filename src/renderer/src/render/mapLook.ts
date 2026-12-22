/**
 * PROTOTYPE (#352), never merged: how the things drawn on the Map look, tried live on both screens. Three looks on the
 * 13 Map colours of #349, beside today's:
 *  A Recoloured: today's shapes, only the new colours and fonts.
 *  B Inked: every line and disc gets a dark ink edge, so pastels hold on a light Map.
 *  C Forged: shapes carry the meaning too: dark Token bodies with a coloured band, nameplates, a pointed turn ring,
 *    corner brackets for selection, square Condition Icons, hatching inside hidden Areas.
 * Kept in localStorage, which both windows share.
 */
import { Color, Container, Graphics, type Text, type StrokeStyle } from 'pixi.js'
import { DEFAULT_TOKEN_COLOUR } from '../../../core/tokens'
import { NO_DAMAGE_COLOUR } from '../../../core/areaEffects'
import grotesk from '../dm/devPanel/fonts/SpaceGrotesk.woff2?url'
import mono from '../dm/devPanel/fonts/SpaceMono-700.woff2?url'

export const LOOKS = { today: 'Today', a: 'A Recoloured', b: 'B Inked', c: 'C Forged' } as const
export type LookId = keyof typeof LOOKS

/** The 13 Map colours (#349): label, as today, and Default's. */
export const MAP_COLOURS = {
  viewport: ['Table view', '#5ee0ff', '#94e2d5'],
  viewportZoomed: ['Table view, zoomed', '#ffb347', '#fab387'],
  selection: ['Selection, drawing', '#ffd34d', '#cba6f7'],
  revealed: ['Revealed Area', '#55d68a', '#a6e3a1'],
  hidden: ['Hidden Area', '#e0605a', '#f38ba8'],
  path: ['Path', '#7fd4ff', '#89b4fa'],
  turn: ['Turn ring', '#ffc83d', '#f9e2af'],
  ping: ['Ping', '#ff9d1a', '#fab387'],
  placer: ['Placer', '#4070ff', '#89b4fa'],
  token: ['Default Token', DEFAULT_TOKEN_COLOUR, '#f38ba8'],
  marker: ['Default Effect Marker', NO_DAMAGE_COLOUR, '#fab387'],
  iconDisc: ['Condition Icon', '#1c1f26', '#1e1e2e'],
  customDisc: ['Custom Condition', '#4a3a6a', '#574a78'],
} as const
export type MapColour = keyof typeof MAP_COLOURS
export type Palette = Record<MapColour, string>

const paletteAt = (i: 1 | 2) => Object.fromEntries(Object.entries(MAP_COLOURS).map(([k, v]) => [k, v[i]])) as Palette
export const TODAYS_COLOURS = paletteAt(1)
export const DEFAULT_COLOURS = paletteAt(2)

/** The design's darkest colour, for ink edges and nameplates. */
export const INK = 0x11111b

export interface MapLook { look: LookId; colours: Palette }
const KEY = 'mapLook352'
const read = (): MapLook => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (saved && saved.look in LOOKS) return { look: saved.look, colours: { ...DEFAULT_COLOURS, ...saved.colours } }
  } catch { /* a broken value: start over */ }
  return { look: 'c', colours: DEFAULT_COLOURS }
}
let state = read()
const listeners = new Set<() => void>()
export const mapLook = () => state
export const lookId = () => state.look
export const colour = (name: MapColour) => state.colours[name]
export const onMapLook = (f: () => void) => (listeners.add(f), () => void listeners.delete(f))
const changed = () => {
  if (typeof document !== 'undefined') document.documentElement.dataset.mapLook = state.look
  listeners.forEach((f) => f())
}
export function setMapLook(next: Partial<MapLook>) {
  state = { ...state, ...next }
  localStorage.setItem(KEY, JSON.stringify(state))
  changed()
}

/** #349: a Token or marker with exactly the old default colour was not picked, so it follows the Theme. */
export const tokenColour = (c: string) => (c.toLowerCase() === DEFAULT_TOKEN_COLOUR ? colour('token') : c)
export const markerColour = (c: string) => (c.toLowerCase() === NO_DAMAGE_COLOUR ? colour('marker') : c)

const SYSTEM = 'system-ui, sans-serif'
export const labelFont = () => (state.look === 'today' ? SYSTEM : `'Space Grotesk', ${SYSTEM}`)
export const numberFont = () => (state.look === 'today' ? SYSTEM : `'Space Mono', ${SYSTEM}`)
export const inked = () => state.look === 'b' || state.look === 'c'

/** Strokes the path `draw` puts on `g`, first with ink under it in B and C. `edge`: how far the ink shows on each side. */
export function strokeInked(g: Graphics, draw: () => unknown, style: StrokeStyle & { width: number }, edge: number) {
  if (inked()) {
    draw()
    g.stroke({ ...style, color: INK, width: style.width + 2 * edge, alpha: (style.alpha ?? 1) * 0.85 })
    g.beginPath()
  }
  draw()
  g.stroke(style)
}

/** `text` on a dark plate with a coloured edge, centred on its own position (C). */
export function plate(text: Text, edge: string | number, fontSize: number): Container {
  const holder = new Container()
  const w = text.width + fontSize * 0.7
  const h = fontSize * 1.32
  holder.addChild(new Graphics().roundRect(-w / 2, -h / 2, w, h, fontSize * 0.22).fill({ color: INK, alpha: 0.92 }).stroke({ color: edge, width: Math.max(1, fontSize * 0.08) }), text)
  return holder
}

/** A colour as Pixi's number, for tints. */
export const asNumber = (c: string) => new Color(c).toNumber()

export async function startMapLook() {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    state = read()
    changed()
  })
  changed()
  const faces = [new FontFace('Space Grotesk', `url('${grotesk}')`, { weight: '300 700' }), new FontFace('Space Mono', `url('${mono}')`, { weight: '700' })]
  await Promise.all(faces.map(async (f) => document.fonts.add(await f.load()))).then(changed, (e) => console.error('map look fonts', e))
}
