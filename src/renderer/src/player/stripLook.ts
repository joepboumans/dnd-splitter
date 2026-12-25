// How a Turn Order Strip card looks (ADR-0039): the colour of its side and of the name on it, its health part, the
// health flash (ADR-0027) and its Condition lines (ADR-0032). Pure, so the Strip's DOM code only has to apply them.
import { DEFAULT_PC_COLOUR, type HealthDescription } from '../../../core/combat'
import { fiveELabel } from '../../../core/conditions'
import { INK } from '../render/edgedLine'
import { conditionPicture, type ConditionPicture } from '../render/conditionIcons'
import { stripCards, type StripCard } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripConditionView, TurnOrderStripView } from '../../../core/types'

/** What a card is filled with: which side it is on. A PC's is its own colour. */
export const SIDE_COLOURS = { npc: '#b3261e', friendly: '#0f7a3a', lair: '#555555' } as const

/** What the health part of a monster's card is filled with: its Health Description's colour. */
export const HEALTH_COLOURS: Record<HealthDescription, string> = {
  Healthy: '#3fb950',
  Hurt: '#e3c341',
  Bloodied: '#f0883e',
  'Looking Rough': '#f85149',
  Dead: '#8b8b8b',
}

const HEALTH_ORDER: HealthDescription[] = ['Healthy', 'Hurt', 'Bloodied', 'Looking Rough', 'Dead']

/** The colour of a card: the PC's colour, red for an NPC, green for a Friendly one, grey for the Lair. */
export function sideColour(card: StripCard): string {
  if (card.kind === 'group') return card.friendly ? SIDE_COLOURS.friendly : SIDE_COLOURS.npc
  const c = card.combatant
  if (c.kind === 'pc') return c.colour ?? DEFAULT_PC_COLOUR
  if (c.kind === 'lair') return SIDE_COLOURS.lair
  return c.friendly ? SIDE_COLOURS.friendly : SIDE_COLOURS.npc
}

/** How much light a `#rrggbb` colour gives off, 0 to 1, as WCAG measures it. */
function luminance(colour: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(colour.slice(i, i + 2), 16) / 255
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** The colour of a name on its card's `side` colour: near-black or white, whichever has the most contrast. */
export function nameColour(side: string): string {
  const on = luminance(side) + 0.05
  return 1.05 / on >= on / (luminance(INK) + 0.05) ? '#ffffff' : INK
}

/** What fills the health part of a card, or null for a card without one (PCs, the Lair, a hidden Health Description). */
export function healthFill(c: Pick<StripCombatantView, 'health'>): string | null {
  return c.health ? HEALTH_COLOURS[c.health] : null
}

export type HealthFlash = 'flash-worse' | 'flash-better'

/**
 * The cards whose Health Description changed from `previous` to `next` (a Group's card when one of its members did),
 * by card id: red when it got worse, green when better. Nothing on the first draw (`previous` null), for a card
 * players just met, or when a Health Description is hidden or shown.
 */
export function healthFlashes(previous: TurnOrderStripView | null, next: TurnOrderStripView): Map<string, HealthFlash> {
  const flashes = new Map<string, HealthFlash>()
  if (!previous) return flashes
  const before = new Map(previous.combatants.map((c) => [c.id, c.health]))
  for (const card of stripCards(next)) {
    const members = card.kind === 'group' ? card.members : [card.combatant]
    for (const m of members) {
      const was = before.get(m.id)
      if (!was || !m.health || was === m.health) continue
      const flash = HEALTH_ORDER.indexOf(m.health) > HEALTH_ORDER.indexOf(was) ? 'flash-worse' : 'flash-better'
      // One worse member is the news, even if another got better.
      if (flashes.get(card.id) !== 'flash-worse') flashes.set(card.id, flash)
    }
  }
  return flashes
}

/**
 * A Condition's icon on a card (ADR-0032), bare at text height: a built-in game-icons.net path drawn in the card's text
 * colour, an uploaded image as it is, or an imageless Custom Condition's first two letters, underlined.
 */
export type StripConditionIcon = ConditionPicture

/** One Condition line, "☠ Poisoned · 2": its icon, its name and its turns left. Nothing else. */
export interface ConditionLine {
  icon: StripConditionIcon
  name: string
  /** The number of turns left, or "" without any. */
  turns: string
}

export function conditionLine(c: StripConditionView): ConditionLine {
  const turns = c.turnsLeft === null ? '' : String(c.turnsLeft)
  const name = c.kind === '5e' ? fiveELabel(c.condition) : c.name
  return { icon: conditionPicture(c), name, turns }
}

/**
 * How a card shows its `count` Conditions (ADR-0039): the one taking its turn writes them all out, so players learn what
 * the icons mean; a waiting one writes one and shows more as square icons, so that they fit below its name. With its text
 * `turned` a waiting card has icons only.
 */
export function conditionsShown(count: number, { raised, turned }: { raised: boolean; turned: boolean }): 'lines' | 'icons' {
  return raised || (count < 2 && !turned) ? 'lines' : 'icons'
}

/** How wide a row of square Condition Icons is, in heights of their text, given each one's turns left as text. */
export function iconsWidth(turns: string[]): number {
  // As drawn by the Strip's styles: a square, its digits beside the picture, and the gap to the next.
  return turns.reduce((sum, t) => sum + 1.57 + (t ? 0.3 + 0.57 * t.length : 0), 0)
}

/** The height of one row of icons and of two, their edges and what is kept free above them included, in heights of their text. */
const [ICON_ROW, ICON_ROWS] = [1.46, 3.05]

/**
 * How large the square icons of a waiting card's Conditions are drawn, as a share of full size, so that all fit in a
 * `room` that wide (in heights of the card's text), given each one's turns left as text: on one row, or when that would
 * make them too small, on two. A turned card has only so much `height` for the rows.
 */
export function iconsSize(turns: string[], room: number, height = Infinity): number {
  const wide = iconsWidth(turns)
  const oneRow = Math.min(1, room / wide)
  if (oneRow >= 0.6) return Math.min(oneRow, height / ICON_ROW)
  // Rows do not break evenly, so two hold less than twice as much.
  const twoRows = Math.max(0.4, Math.min(0.55, (1.6 * room) / wide))
  return Math.max(Math.min(oneRow, height / ICON_ROW), Math.min(twoRows, height / ICON_ROWS))
}

/** What a member's chip on a Group's card holds: its label, and ◎ while Concentrating. */
export interface Chip {
  label: string
  concentrating?: true
}

/**
 * What the chips of a Group's members say, from their Token Labels: "1", "2" when only the number tells G1 and G2
 * apart, so that it can be large, and else the whole Token Label.
 */
export function chipLabels(names: string[]): string[] {
  const parts = names.map((name) => /^(\D*)(\d+)$/.exec(name))
  const same = parts.every((p) => p && p[1] === parts[0]![1])
  return same ? parts.map((p) => p![2]) : names
}

/** A chip as the Strip's styles draw it, in heights of its text: its height, and the gap to the next one. */
const [CHIP_HEIGHT, CHIP_GAP] = [1.3, 0.22]

/** How wide a chip is, in heights of its text: digits and letters in Space Mono, ◎ beside them, and its padding. */
export const chipWidth = ({ label, concentrating }: Chip): number => 0.62 * label.length + (concentrating ? 1.2 : 0) + 0.5

/**
 * How large a waiting Group's chips are drawn, as a share of full size, so that all fit in a `room` that wide and high
 * (in heights of the card's text): on one line, or when that would make them clearly smaller, on two.
 */
export function chipsSize(chips: Chip[], room: { width: number; height: number }): number {
  const fits = (size: number, most: number) => {
    let [lines, at] = [1, 0]
    for (const width of chips.map(chipWidth)) {
      if (at > 0 && at + width > room.width / size) [lines, at] = [lines + 1, 0]
      if (width > room.width / size) return false
      at += width + CHIP_GAP
    }
    return lines <= most && (lines * (CHIP_HEIGHT + CHIP_GAP) - CHIP_GAP) * size <= room.height
  }
  const largest = (most: number) => {
    for (let percent = 100; percent > 20; percent -= 2) if (fits(percent / 100, most)) return percent / 100
    return 0.2
  }
  const oneLine = largest(1)
  return oneLine >= 0.85 ? oneLine : Math.max(oneLine, largest(2))
}

/** The room for a name across a card and what ◎ beside it takes of that, in heights of a waiting card's text. */
const [NAME_ROOM, DISC_ROOM] = [6.3, 1.35]
/** The most a bold word is wide, in heights of its text: an M or W is much wider than other letters. */
const wordWidth = (word: string): number => [...word].reduce((sum, letter) => sum + (/[mw]/i.test(letter) ? 0.95 : /\p{Lu}/u.test(letter) ? 0.7 : 0.61), 0)
/** The smallest name on a raised card, when ◎ leaves too little room for its longest word. */
const LEAST_BESIDE_DISC = 0.7

/**
 * How large the name on a card is, against one on a waiting card: larger on the card taking its turn, and larger still
 * when it is `alone`, with nothing below it. A raised card's name goes on to a second line between words, so it is only
 * smaller for a word that would not fit on a line, also beside ◎ while `concentrating`. A `group`'s rows need the height, so a long name
 * of one is no larger.
 */
export function nameSize(name: string, { raised, alone, group = false, concentrating = false }: { raised: boolean; alone: boolean; group?: boolean; concentrating?: boolean }): number {
  if (!raised || (group && name.length > 18)) return 1
  const widest = Math.max(...name.split(/\s+/).map(wordWidth))
  const room = NAME_ROOM - (concentrating ? DISC_ROOM : 0)
  return Math.max(concentrating ? LEAST_BESIDE_DISC : 1, Math.min(alone ? 1.9 : 1.35, room / widest))
}
