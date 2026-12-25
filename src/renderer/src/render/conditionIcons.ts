/// <reference types="vite/client" />
// The Condition Icons' built-in art and look (ADR-0032), shared by the Tokens of both screens and the Turn Order
// Strip: one game-icons.net symbol (CC BY 3.0, credited in THIRD_PARTY_NOTICES.md) per 5e condition, each a single
// white path on a 512 x 512 box in `assets/condition-icons/<condition>.svg`.
import { FIVE_E_CONDITIONS, type FiveECondition } from '../../../core/conditions'
import type { TokenConditionMark } from '../../../core/types'
import type { MapRole } from '../../../shared/theme'
import { INK } from './edgedLine'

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

/** What a Condition Icon shows: the uploaded image, the built-in symbol, or a Custom Condition's two letters. */
export type ConditionPicture = { kind: 'built-in'; path: string } | { kind: 'upload'; iconId: string } | { kind: 'letters'; letters: string }

export function conditionPicture(c: TokenConditionMark): ConditionPicture {
  if (c.icon) return { kind: 'upload', iconId: c.icon }
  return c.kind === '5e' ? { kind: 'built-in', path: BUILT_IN_ICONS[c.condition].path } : { kind: 'letters', letters: customLetters(c.name) }
}

/** The turns-left badge's number and outline. */
export const BADGE_INK = '#15171b'

/** The side of an icon's square without its lines, as a share of the icon's size. */
export const ICON_TILE_SHARE = 0.92

/** A square with rounded corners, centred on the icon. */
interface RoundedSquare {
  side: number
  radius: number
}
/** A line centred on the outline of a rounded square. */
type OutlineLook = RoundedSquare & { width: number; colour: string }

/** One Condition Icon, ready to draw: every length in the unit its size was given in, every place from its centre. */
export interface ConditionIconLook {
  /** The ground, in the Theme's colour for `ground`; an uploaded image is cut to it and fills it. */
  tile: RoundedSquare
  ground: MapRole
  picture: ConditionPicture
  /** The side of a built-in symbol's box, and the height of the two letters. */
  symbolSide: number
  letterHeight: number
  /** Drawn over the picture, the edge first. */
  edge: OutlineLook
  border: OutlineLook
  /**
   * The turns left, at the lower right on a badge that reaches past the square: where icons stand close together, draw
   * the badges after all of them. It is a disc, or for more digits a pill `width` wide with ends of `radius`, centred on
   * `x`, `y`. A number wider than `maxWidth` is drawn smaller. Null without turns left.
   */
  badge: { turns: string; x: number; y: number; width: number; radius: number; fill: string; ink: string; outlineWidth: number; letterHeight: number; maxWidth: number } | null
}

/**
 * How a Condition Icon `d` across looks (#427): a rounded square with a white border and a dark edge, the same in every
 * Theme but for its ground. With both lines it reaches `0.545 * d` from its centre.
 */
export function conditionIconLook(c: TokenConditionMark, d: number): ConditionIconLook {
  const turns = c.turnsLeft === null ? null : String(c.turnsLeft)
  const radius = d * 0.27
  // A pill grows to the left, over its own icon: on the right it would cover the next one's symbol.
  const longer = turns && turns.length > 1 ? radius * 0.5 : 0
  const width = 2 * radius + longer
  return {
    tile: { side: d * ICON_TILE_SHARE, radius: d * 0.2 },
    ground: c.kind === 'custom' && !c.icon ? 'map-custom-condition' : 'map-condition',
    picture: conditionPicture(c),
    symbolSide: d * 0.66,
    letterHeight: d * 0.46,
    edge: { side: d * 1.02, radius: d * 0.25, width: d * 0.07, colour: INK },
    border: { side: d * ICON_TILE_SHARE, radius: d * 0.2, width: d * 0.07, colour: '#ffffff' },
    badge:
      turns === null
        ? null
        : { turns, x: d * 0.36 - longer / 2, y: d * 0.36, width, radius, fill: '#f4f1ea', ink: BADGE_INK, outlineWidth: Math.max(0.4, d * 0.04), letterHeight: radius * 1.45, maxWidth: width * 0.8 },
  }
}
