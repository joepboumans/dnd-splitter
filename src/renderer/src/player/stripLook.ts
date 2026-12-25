// How a Turn Order Strip card looks (ADR-0039): the colour of its side and of the name on it, the size of a raised
// name, its health part, the health flash (ADR-0027) and its Conditions (ADR-0032). Pure, so the Strip's DOM code only has to apply them.
import { DEFAULT_PC_COLOUR, type HealthDescription } from '../../../core/combat'
import { fiveELabel } from '../../../core/conditions'
import { INK } from '../render/edgedLine'
import { conditionPicture, type ConditionPicture } from '../render/conditionIcons'
import { stripCards, type StripCard } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripConditionView, TurnOrderStripView } from '../../../core/types'
import { CARD_DEPTH_IN, CARD_WIDTH_IN } from './stripLayout'

/** Text height on a card, in inches at Table Scale. */
export const TEXT_IN = 0.17

/**
 * How large the parts of a card are, in heights of its text (an icon's and a chip's in heights of their own). The Strip's
 * styles are written with these, and what fits on a card is worked out from them.
 */
export const SIZES = {
  /** What is free above and below the name, upright and turned; `side` is free beside all that is on a card. */
  name: { above: 0.2, under: 0.1, turnedAbove: 0.1, turnedUnder: 0.04, side: 0.45, lineHeight: 1.2, raisedLineHeight: 1.15 },
  /** ◎ on its disc, and what is free between it and the name, beside it or above it. */
  disc: { size: 1.1, beside: 0.25, above: 0.1 },
  /** The part below the name: the dark line above a health part, what is free above and at the end of all it holds, and above icons or chips. */
  below: { line: 0.1, above: 0.08, turnedAbove: 0.03, end: 0.15, row: 0.12, turnedRow: 0.04 },
  /** A health word; the last two are of its own text. */
  health: { text: 0.8, lineHeight: 1.2, turnedUnder: 0.1 },
  /** Written Conditions: many together take no more than `together` text heights. */
  lines: { text: 0.66, together: 3.4, lineHeight: 1.2, gap: 0.02 },
  icon: { height: 1.35, border: 0.07, gap: 0.22, turns: 0.95, beforeTurns: 0.1, afterTurns: 0.2 },
  chip: { height: 1.3, gap: 0.22, side: 0.25, disc: 1, beforeDisc: 0.2 },
} as const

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
 * The picture of a Condition on a card: a built-in game-icons.net path, an uploaded image as it is, or an imageless Custom
 * Condition's first two letters. Written out it stands bare before the name, in the card's text colour (ADR-0032); as one of
 * several on a waiting card, and on a turned one, it is white in a bordered square (ADR-0039).
 */
export type StripConditionIcon = ConditionPicture

/** What a card says of a Condition, "☠ Poisoned · 2" when written out: its icon, its name and its turns left. Nothing else. */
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
  const { height, gap, turns: text, beforeTurns, afterTurns } = SIZES.icon
  // A square, its digits beside the picture, and the gap to the next.
  return turns.reduce((sum, t) => sum + height + gap + (t ? beforeTurns + afterTurns + 0.6 * text * t.length : 0), 0)
}

/** The height of one row of icons and of two, their dark edges and what is free above them included, in heights of their text. */
const ICON_ROW = SIZES.icon.height + SIZES.icon.border + SIZES.below.turnedRow
const ICON_ROWS = ICON_ROW + SIZES.icon.gap + SIZES.icon.height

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

/** How wide a chip is, in heights of its text: digits and letters in Space Mono, ◎ beside them, and its padding. */
export const chipWidth = ({ label, concentrating }: Chip): number => 
  0.62 * label.length + (concentrating ? SIZES.chip.disc + SIZES.chip.beforeDisc : 0) + 2 * SIZES.chip.side

/**
 * How large a waiting Group's chips are drawn, as a share of full size, so that all fit in a `room` that wide and high
 * (in heights of the card's text): on one line, or when that would make them clearly smaller, on two.
 */
export function chipsSize(chips: Chip[], room: { width: number; height: number }): number {
  const { height, gap } = SIZES.chip
  const fits = (size: number, most: number) => {
    let [lines, at] = [1, 0]
    for (const width of chips.map(chipWidth)) {
      if (at > 0 && at + width > room.width / size) [lines, at] = [lines + 1, 0]
      if (width > room.width / size) return false
      at += width + gap
    }
    return lines <= most && (lines * (height + gap) - gap) * size <= room.height
  }
  const largest = (most: number) => {
    for (let percent = 100; percent > 20; percent -= 2) if (fits(percent / 100, most)) return percent / 100
    return 0.2
  }
  const oneLine = largest(1)
  return oneLine >= 0.85 ? oneLine : Math.max(oneLine, largest(2))
}

/** How wide each letter of Space Grotesk Bold is, in hundredths of the height of its text. */
const LETTER_WIDTHS: Record<string, number> = Object.fromEntries(
  Object.entries({
    25: ' ', 27: 'I|ijl', 30: "!.:;`',", 40: '()/\\r[]', 46: 't1f-{}', 52: 'sz"', 56: '7EvkL*F', 60: '&2Tcx?Zae58P', 64: '#4CXbdgpq$3JSo+69<=>VY^_hnuy~0AKR',
    68: 'BGHDNUOQ', 78: 'w%', 85: 'm', 90: 'MW', 101: '@',
  }).flatMap(([width, letters]) => [...letters].map((letter) => [letter, Number(width) / 100])),
)
/** How wide a text in Space Grotesk Bold is, in heights of that text; a letter that is not in it, and no accented one, counts as a square. */
const boldWidth = (text: string): number => [...text.normalize('NFD').replace(/\p{M}/gu, '')].reduce((sum, letter) => sum + (LETTER_WIDTHS[letter] ?? 1), 0)

/** The room across a raised card for its name, in heights of the card's text, less a little for rounding. */
const NAME_ROOM = CARD_WIDTH_IN / TEXT_IN - 2 * SIZES.name.side - 0.05
/** What stays free at the bottom of a raised card, its thick outline included. */
const RAISED_FOOT = 0.3
/** What a raised Group's name may take, so that the rows of its members stay large enough to read. */
const GROUP_NAME_HEIGHT = 3.5
/** The largest a raised name is with something below it, and alone on its card, and the smallest for one of absurd length. */
const [LARGER, LARGEST, LEAST] = [1.35, 1.9, 0.5]

/** Whether a card has a name only: no health part, no Conditions and no members. */
export const nameAlone = (card: StripCard): boolean => card.kind === 'combatant' && !card.combatant.health && !card.combatant.conditions.length

/** How high the name of a raised card can be, with ◎ below it or not, in heights of the card's text. */
function raisedNameHeight(card: StripCard): number {
  if (card.kind === 'group') return GROUP_NAME_HEIGHT
  const { name, below, health, lines } = SIZES
  const free = CARD_DEPTH_IN / TEXT_IN - name.above - name.under - RAISED_FOOT
  if (nameAlone(card)) return free
  const { health: described, conditions } = card.combatant
  const word = described ? below.line + health.text * health.lineHeight : 0
  const written = Math.min(lines.text * conditions.length, lines.together) * (lines.lineHeight + lines.gap)
  return free - below.above - word - written
}

/** How a name is written on a card taking its turn. */
export interface RaisedName {
  /** Against the size of a name on a waiting card. */
  size: number
  /** The lines it may take. Only a name of an absurd length needs more, and ends in "…". */
  lines: number
}

/**
 * The name on the card taking its turn (ADR-0039), always whole: larger than on a waiting card, and larger still when it is
 * alone on it. It goes on to a next line between words, and is as much smaller as it takes for its longest word to fit
 * across the card and for all its lines to fit above what else is on it. ◎ stands beside a short name and below any other,
 * so that it takes no room from a word.
 */
export function raisedName(card: StripCard): RaisedName {
  const [name, concentrating] = card.kind === 'group' ? [card.name, false] : [card.combatant.name, card.combatant.concentrating]
  const { size: disc, beside, above } = SIZES.disc
  const height = raisedNameHeight(card)
  const words = name.split(/\s+/).map(boldWidth)
  /** The lines a name that large takes, and how many there is height for. */
  const linesAt = (size: number) => {
    let [lines, at] = [1, 0]
    for (const word of words) {
      if (at > 0 && (at + boldWidth(' ') + word) * size > NAME_ROOM) [lines, at] = [lines + 1, word]
      else at += (at > 0 ? boldWidth(' ') : 0) + word
    }
    const discBelow = concentrating && (lines > 1 || at * size + beside + disc > NAME_ROOM)
    return { lines, most: Math.floor((height - (discBelow ? above + disc : 0)) / (size * SIZES.name.raisedLineHeight)) }
  }
  const largest = nameAlone(card) ? LARGEST : LARGER
  for (let percent = Math.round(largest * 100); percent > LEAST * 100; percent--) {
    const size = percent / 100
    const { lines, most } = linesAt(size)
    if (Math.max(...words) * size <= NAME_ROOM && lines <= most) return { size, lines }
  }
  return { size: LEAST, lines: Math.max(1, linesAt(LEAST).most) }
}
