/// <reference types="vite/client" />
// The Condition Icons' built-in art and look (ADR-0032), shared by the Tokens of both screens and the Turn Order
// Strip: one game-icons.net symbol (CC BY 3.0, credited in THIRD_PARTY_NOTICES.md) per 5e condition, each a single
// white path on a 512 x 512 box in `assets/condition-icons/<condition>.svg`.
import { FIVE_E_CONDITIONS, type FiveECondition } from '../../../core/conditions'

/** A built-in icon: its SVG path (512 x 512 box), and the game-icons.net artist and icon name it came from. */
export interface BuiltInIcon {
  path: string
  artist: string
  name: string
}

/** The side of the box a built-in icon's path is drawn in. */
export const BUILT_IN_ICON_BOX = 512

const FILES: Record<string, string> = import.meta.glob('../assets/condition-icons/*.svg', { eager: true, query: '?raw', import: 'default' })

function read(condition: FiveECondition): BuiltInIcon {
  const svg = Object.entries(FILES).find(([path]) => path.endsWith(`/${condition}.svg`))?.[1]
  const path = svg?.match(/<path[^>]* d="([^"]+)"/)?.[1]
  const source = svg?.match(/<!-- "([\w-]+)" by ([\w-]+),/)
  if (!path || !source) throw new Error(`No built-in Condition Icon for ${condition}`)
  return { path, name: source[1], artist: source[2] }
}

/** The built-in icon of each 5e condition. */
export const BUILT_IN_ICONS: Record<FiveECondition, BuiltInIcon> = Object.fromEntries(FIVE_E_CONDITIONS.map((c) => [c, read(c)])) as Record<
  FiveECondition,
  BuiltInIcon
>

/** "He" for Hexed: what a Custom Condition without an image shows. */
export function customLetters(name: string): string {
  const letters = [...name.trim()].slice(0, 2).join('')
  return letters.charAt(0).toUpperCase() + letters.slice(1)
}

/** A built-in icon's disc, the same in every Theme. */
export const ICON_DISC = 0x1c1f26
/** An imageless Custom Condition's disc. */
export const CUSTOM_ICON_DISC = 0x4a3a6a
/** The white border round every icon on a Token, as a share of the icon's diameter. */
export const ICON_BORDER_SHARE = 0.09
/** The turns-left badge: a cream disc with a dark outline and number. */
export const BADGE_FILL = 0xf4f1ea
export const BADGE_INK = 0x15171b
