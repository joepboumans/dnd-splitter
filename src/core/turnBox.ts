// The Turn box floating on the Map during Combat: what the DM can do this turn (ADR-0024, ADR-0033). Pure: the DM
// Screen draws it.
import type { StatBlock, StatBlockFeature } from './library'
import type { CombatantView, ConditionView, DmScreenModel, PcView } from './types'

/** One one-line row of a Turn box section. */
export type TurnBoxRow =
  | { kind: 'heading'; label: string }
  | {
      kind: 'feature'
      feature: StatBlockFeature
      /** {@link featureOneLiner} of its text. */
      summary: string
      /** The Token an area it places is cast from; null for a lair action of the place itself. */
      casterTokenId: string | null
      /** A legendary action on its own monster's turn, when it cannot be used. */
      dimmed: boolean
    }
  /** A monster with legendary actions: its name and pips, heading its legendary actions. */
  | { kind: 'legendary'; combatant: CombatantView; dimmed: boolean }

export interface TurnBoxSection {
  title: 'Actions' | 'Traits' | 'Legendary' | 'Lair'
  rows: TurnBoxRow[]
}

export interface TurnBox {
  round: number
  /** The Combatant whose turn it is. */
  active: CombatantView
  /** A monster's Stat Block, for its AC and speed; null for a PC or the Lair. */
  statBlock: Omit<StatBlock, 'image'> | null
  /** The active PC, for the Combat options of its Character Sheet; null for a monster or the Lair. */
  pc: PcView | null
  /**
   * Its Conditions, then other Combatants' that end at the start or end of this turn: those to deal with now, marked
   * `endsThisTurn`.
   */
  conditions: { condition: ConditionView; bearer: CombatantView; endsThisTurn: boolean }[]
  /** The Lair Combatant when the Lair is in the Combat, for its Used this round tick. */
  lair: CombatantView | null
  /** The sections after the Who column, in order; one with nothing in it is left out. */
  sections: TurnBoxSection[]
}

/** The Turn box for the turn being taken, or null outside Combat or with nobody active. */
export function turnBox(model: DmScreenModel): TurnBox | null {
  const combat = model.combat
  const active = combat?.combatants.find((c) => c.active)
  if (!combat || !active) return null
  // From the Combatant, not the open Map's Tokens: its Token may be on another Map (ADR-0029).
  const statBlock = active.statBlock
  const pc = model.pcs.find((p) => p.id === active.pcId) ?? null
  const features = (list: StatBlockFeature[] | undefined, casterTokenId: string | null, dimmed = false): TurnBoxRow[] =>
    (list ?? []).map((feature) => ({ kind: 'feature', feature, summary: featureOneLiner(feature.text), casterTokenId, dimmed }))
  const headed = (label: string, rows: TurnBoxRow[]): TurnBoxRow[] => (rows.length ? [{ kind: 'heading', label }, ...rows] : [])
  const tokenId = active.tokenId
  const sections: TurnBoxSection[] = [
    {
      title: 'Actions',
      rows: [...features(statBlock?.actions, tokenId), ...headed('Bonus actions', features(statBlock?.bonusActions, tokenId)), ...headed('Reactions', features(statBlock?.reactions, tokenId))],
    },
    { title: 'Traits', rows: features(statBlock?.traits, tokenId) },
    {
      // Used at the end of other Combatants' turns, so dimmed on the monster's own.
      title: 'Legendary',
      rows: combat.combatants
        .filter((c) => c.legendary && !c.dead)
        .flatMap((c): TurnBoxRow[] => [
          { kind: 'legendary', combatant: c, dimmed: c.active },
          ...features(c.statBlock?.legendaryActions, c.tokenId, c.active),
        ]),
    },
    {
      title: 'Lair',
      rows: combat.combatants
        .filter((c) => c.kind === 'lair')
        .flatMap((c) => c.lair?.groups ?? [])
        .flatMap((group, _, groups) => {
          const rows = features(group.actions, group.tokenId)
          return groups.length > 1 ? headed(group.name ?? 'This place', rows) : rows
        }),
    },
  ]
  const endsThisTurn = (c: ConditionView) => c.ends?.combatantId === active.id && c.ends.round === combat.round
  const conditions = [
    ...active.conditions.map((condition) => ({ condition, bearer: active, endsThisTurn: endsThisTurn(condition) })),
    ...combat.combatants
      .filter((c) => c !== active)
      .flatMap((bearer) => bearer.conditions.filter(endsThisTurn).map((condition) => ({ condition, bearer, endsThisTurn: true }))),
  ]
  const lair = combat.combatants.find((c) => c.kind === 'lair') ?? null
  return { round: combat.round, active, statBlock, pc, conditions, lair, sections: sections.filter((s) => s.rows.length) }
}

const MAX_FALLBACK = 80

/**
 * A feature in one short line: to-hit, reach or range, damage and save DC, joined by " · ", read from 2014 and 2024
 * stat block wording. Text that has none of those reads as its first sentence, cut short at a word when long.
 */
export function featureOneLiner(text: string): string {
  const toHit = /([+-]\d+) to hit/.exec(text)?.[1] ?? /Attack Roll: ([+-]\d+)/.exec(text)?.[1]
  const reach = /\b((?:reach|range) [\d/]+ ft\.(?: or range [\d/]+ ft\.)?)/.exec(text)?.[1]
  const damage = [...text.matchAll(/(\d+(?: \([^)]*\))?) (\w+) damage/g)].map((m) => `${m[1]} ${m[2]}`)
  const save2014 = /DC (\d+) (\w+) saving throw/i.exec(text)
  const save2024 = /(\w+) Saving Throw: DC (\d+)/.exec(text)
  const dc = save2014 ? `DC ${save2014[1]} ${save2014[2]}` : save2024 ? `DC ${save2024[2]} ${save2024[1]}` : undefined
  const parts = [toHit && `${toHit} to hit`, reach, damage.length ? damage.join(' + ') : undefined, dc].filter((p): p is string => !!p)
  if (parts.length) return parts.join(' · ')
  return firstSentence(text)
}

function firstSentence(text: string): string {
  const sentence = /^.*?[.!?](?=\s|$)/s.exec(text)?.[0] ?? text
  if (sentence.length <= MAX_FALLBACK) return sentence
  const cut = sentence.slice(0, MAX_FALLBACK)
  const space = cut.lastIndexOf(' ')
  return `${space > 0 ? cut.slice(0, space) : cut}…`
}
