// The Turn Order Strip (ADR-0013, ADR-0014): which physical edge of the Player Display it sits on.
import type { DisplaySettings, StripCombatantView, StripEdge, StripSize, TurnOrderStripView } from './types'

export const STRIP_EDGES: StripEdge[] = ['top', 'right', 'bottom', 'left']

export const STRIP_SIZES: StripSize[] = [1, 1.5, 2, 2.5, 3]

/** The edge the DM picked, else a short edge of the Player Display: the left one, or the top one on a portrait panel. */
export function stripEdgeOf(display: Pick<DisplaySettings, 'widthPx' | 'heightPx' | 'stripEdge'>): StripEdge {
  return display.stripEdge ?? (display.widthPx >= display.heightPx ? 'left' : 'top')
}

const OPPOSITE: Record<StripEdge, StripEdge> = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' }

/** The edge across the Player Display from `edge`. */
export const oppositeEdge = (edge: StripEdge): StripEdge => OPPOSITE[edge]

/** One card of the Turn Order Strip: a Combatant's own, or one for a whole Group (ADR-0015). */
export type StripCard =
  | { kind: 'combatant'; id: string; active: boolean; combatant: StripCombatantView }
  | {
      kind: 'group'
      id: string
      name: string
      /** One of its members is taking its turn. */
      active: boolean
      /** Every member is Dead. */
      dead: boolean
      /** One line each, in turn order. */
      members: StripCombatantView[]
    }

/** The strip's cards in turn order: a Group's members, who always stand together, share one card. */
export function stripCards({ combatants, groups }: Pick<TurnOrderStripView, 'combatants' | 'groups'>): StripCard[] {
  const names = new Map(groups.map((g) => [g.id, g.name]))
  const cards: StripCard[] = []
  for (const c of combatants) {
    const name = c.groupId === null ? undefined : names.get(c.groupId)
    if (name === undefined) {
      cards.push({ kind: 'combatant', id: c.id, active: c.active, combatant: c })
      continue
    }
    const last = cards[cards.length - 1]
    if (last?.kind === 'group' && last.id === c.groupId) last.members.push(c)
    else cards.push({ kind: 'group', id: c.groupId!, name, active: false, dead: false, members: [c] })
  }
  for (const card of cards) {
    if (card.kind !== 'group') continue
    card.active = card.members.some((m) => m.active)
    card.dead = card.members.every((m) => m.dead)
  }
  return cards
}
