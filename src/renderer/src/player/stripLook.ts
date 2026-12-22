// How a Turn Order Strip card looks (ADR-0027): the colour of its side, its health fill, the health flash and its
// Condition lines (ADR-0032). Pure, so the Strip's DOM code only has to apply them.
import { DEFAULT_PC_COLOUR, type HealthDescription } from '../../../core/combat'
import { fiveELabel } from '../../../core/conditions'
import { BUILT_IN_ICONS, customLetters } from '../render/conditionIcons'
import { stripCards, type StripCard } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripConditionView, TurnOrderStripView } from '../../../core/types'

/** The top band and border of a card: which side it is on. A PC's is its own colour. */
export const SIDE_COLOURS = { npc: '#b3261e', friendly: '#0f7a3a', lair: '#555555' } as const

/** A monster card's fill: its Health Description's colour. */
export const HEALTH_COLOURS: Record<HealthDescription, string> = {
  Healthy: '#3fb950',
  Hurt: '#e3c341',
  Bloodied: '#f0883e',
  'Looking Rough': '#f85149',
  Dead: '#8b8b8b',
}

const HEALTH_ORDER: HealthDescription[] = ['Healthy', 'Hurt', 'Bloodied', 'Looking Rough', 'Dead']

/** The band and border colour of a card: the PC's colour, red for an NPC, green for a Friendly one, grey for the Lair. */
export function sideColour(card: StripCard): string {
  if (card.kind === 'group') return card.friendly ? SIDE_COLOURS.friendly : SIDE_COLOURS.npc
  const c = card.combatant
  if (c.kind === 'pc') return c.colour ?? DEFAULT_PC_COLOUR
  if (c.kind === 'lair') return SIDE_COLOURS.lair
  return c.friendly ? SIDE_COLOURS.friendly : SIDE_COLOURS.npc
}

/** A card filled with its Health Description's colour, or null for the cream card (PCs, the Lair, a hidden health). */
export function cardFill(c: Pick<StripCombatantView, 'health'>): string | null {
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
export type StripConditionIcon = { kind: 'built-in'; path: string } | { kind: 'upload'; iconId: string } | { kind: 'letters'; letters: string }

/** One Condition line, "☠ Poisoned · 2": its icon, its name and " · N" while it has turns left. Nothing else. */
export interface ConditionLine {
  icon: StripConditionIcon
  name: string
  /** " · N", or "" without turns left. */
  turns: string
}

export function conditionLine(c: StripConditionView): ConditionLine {
  const turns = c.turnsLeft === null ? '' : ` · ${c.turnsLeft}`
  const name = c.kind === '5e' ? fiveELabel(c.condition) : c.name
  const icon: StripConditionIcon = c.icon
    ? { kind: 'upload', iconId: c.icon }
    : c.kind === '5e'
      ? { kind: 'built-in', path: BUILT_IN_ICONS[c.condition].path }
      : { kind: 'letters', letters: customLetters(c.name) }
  return { icon, name, turns }
}
