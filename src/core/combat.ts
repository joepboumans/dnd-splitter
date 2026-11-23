// Combat rules (ADR-0013): Health Descriptions, HP changes, initiative order and turns. Pure functions; the Session
// keeps the state and the Undo history.
import type { Concentration, ConcentrationNotice } from './concentration'
import type { Condition } from './conditions'
import type { Movement } from './movement'
import { ABILITIES, abilityModifier, type Ability, type StatBlock } from './library'

export interface Save {
  ability: Ability
  bonus: number
  /** The Stat Block lists this save, so it is shown bold. */
  proficient: boolean
}

/** All six saving throws: the Stat Block's listed save, else the ability modifier (a missing score counts as 10). */
export function sixSaves(statBlock: Pick<StatBlock, 'abilities' | 'savingThrows'>): Save[] {
  return ABILITIES.map((ability) => {
    const listed = statBlock.savingThrows?.[ability]
    if (listed !== undefined) return { ability, bonus: listed, proficient: true }
    return { ability, bonus: abilityModifier(statBlock.abilities?.[ability] ?? 10), proficient: false }
  })
}

/** The Dex modifier that breaks initiative ties: from the Stat Block's Dex score, 0 without one. */
export function dexModifier(statBlock: Pick<StatBlock, 'abilities'>): number {
  return abilityModifier(statBlock.abilities?.dex ?? 10)
}

/**
 * What a monster adds to its d20 initiative roll: the Stat Block's own initiative bonus when it has one (2024 stat
 * blocks print it, ADR-0015), else its Dex modifier. Ties are still broken by `dexModifier`.
 */
export function initiativeModifier(statBlock: Pick<StatBlock, 'abilities' | 'initiativeBonus'>): number {
  return statBlock.initiativeBonus ?? dexModifier(statBlock)
}

/** A monster Combatant: one Token on the Map, whose HP lives on the Token. */
export interface MonsterCombatant {
  id: string
  kind: 'monster'
  tokenId: string
  /** The Library Stat Block of its Token. */
  statBlockId: string
  initiative: number
  /** Breaks initiative ties between monsters. */
  dexMod: number
  /** Set when the DM hides its Health Description from players. */
  healthHidden?: true
  /** Set when the DM marks it Friendly, an ally of the PCs (ADR-0027). A Group's members are all set or all not. */
  friendly?: true
  /** Set once it has used its reaction; cleared at the start of its turn. */
  reactionUsed?: true
  /** Legendary actions used since its last turn; cleared at the start of its turn. */
  legendaryUsed?: number
  /** The Group it is in (ADR-0015); unset: none. */
  groupId?: string
  /** Set when its Token was placed during Combat and joined by itself (ADR-0015); cleared once the DM changes it. */
  isNew?: true
  /** How far its Token moved in its turn (ADR-0026), or its Group's; unset: not at all. Reset as the turn starts. */
  moved?: Movement
  /** What `moved` was when its turn last started, so Previous turn can bring it back. Unset: nothing. */
  movedBefore?: Movement
}

/** A PC Combatant: a name only (see the Project's PCs); players track their own HP. */
export interface PcCombatant {
  id: string
  kind: 'pc'
  pcId: string
  /** Typed by the DM; null until then, which sorts last. */
  initiative: number | null
  /** Set once it has used its reaction; cleared at the start of its turn. */
  reactionUsed?: true
}

/** A PC's colour on the Turn Order Strip (ADR-0027) until the DM picks one. */
export const DEFAULT_PC_COLOUR = '#3d8bfd'

/** Where the Lair joins the turn order, unless the DM edits it. */
export const LAIR_INITIATIVE = 20
/** The Lair's name in the turn order and on the Turn Order Strip. */
export const LAIR_NAME = 'Lair'

/**
 * The one Lair Combatant (ADR-0013): it lists the lair actions of every NPC in the Combat that has them, plus the
 * Project's own. It joins at initiative 20 and loses ties.
 */
export interface LairCombatant {
  id: string
  kind: 'lair'
  initiative: number
  /** Set once a lair action is used this round; cleared at the start of its turn. */
  used?: true
}

/** A monster, PC or Lair in the turn order. */
export type Combatant = MonsterCombatant | PcCombatant | LairCombatant

/** Who wins a tie on initiative: lower goes first. PCs beat monsters; the Lair (ADR-0013) loses every tie. */
const TIE_RANK: Record<Combatant['kind'], number> = { pc: 0, monster: 1, lair: 2 }

/**
 * What decides who acts first, of a Combatant or a Start combat row (ADR-0016): its initiative (none sorts last), its
 * kind for ties, then its initiative modifier (0 where none is known: a PC's, the Lair's).
 */
export interface InitiativeKey {
  initiative: number | null
  kind: Combatant['kind']
  modifier: number
}

/**
 * Negative when `a` acts before `b`: higher initiative, then PCs before monsters, then the higher initiative modifier.
 * Zero for a full tie.
 */
export function compareInitiativeKeys(a: InitiativeKey, b: InitiativeKey): number {
  const ai = a.initiative ?? -Infinity
  const bi = b.initiative ?? -Infinity
  if (ai !== bi) return bi - ai
  if (a.kind !== b.kind) return TIE_RANK[a.kind] - TIE_RANK[b.kind]
  return b.modifier - a.modifier
}

/**
 * Negative when `a` acts before `b` (`compareInitiativeKeys`), a monster's Dex modifier breaking ties (a PC's is not
 * known). Zero for a full tie, so a stable sort keeps the order given.
 */
export function compareInitiative(a: Combatant, b: Combatant): number {
  return compareInitiativeKeys(initiativeKey(a), initiativeKey(b))
}

function initiativeKey(c: Combatant): InitiativeKey {
  return { initiative: c.initiative, kind: c.kind, modifier: c.kind === 'monster' ? c.dexMod : 0 }
}

/**
 * `rest` with `moved` put in just after the last entry `goesAbove` holds for, or at the top when it holds for none:
 * how a placed Combatant, Group or Start combat row leaves everyone else in their order.
 */
export function insertAfterLast<T>(rest: T[], moved: T[], goesAbove: (item: T) => boolean): T[] {
  let at = 0
  rest.forEach((item, i) => {
    if (goesAbove(item)) at = i + 1
  })
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)]
}

/** The Combatants in initiative order; full ties keep the order given. */
export function sortByInitiative<C extends Combatant>(combatants: C[]): C[] {
  return [...combatants].sort(compareInitiative)
}

/**
 * The turn order with `combatant` (new, or with an edited initiative) put back by its initiative: just after the
 * last Combatant that acts before it. The rest keep their order, even where the DM dragged them out of initiative
 * order.
 */
export function placeByInitiative<C extends Combatant>(order: C[], combatant: C): C[] {
  const rest = order.filter((c) => c.id !== combatant.id)
  return insertAfterLast(rest, [combatant], (c) => compareInitiative(c, combatant) <= 0)
}

/** How `order` names the Lair Combatant, beside Token and PC ids (the `startCombat` command's `order`). */
export const LAIR_ORDER_KEY = 'lair'

/**
 * The Combatants in `order` (Token ids, PC ids and {@link LAIR_ORDER_KEY}), as the Start combat screen showed them
 * (ADR-0016); those it leaves out are then placed by initiative.
 */
export function inGivenOrder<C extends Combatant>(combatants: C[], order: string[]): C[] {
  const key = (c: C) => (c.kind === 'monster' ? c.tokenId : c.kind === 'pc' ? c.pcId : LAIR_ORDER_KEY)
  const at = new Map(order.map((k, i) => [k, i]))
  const listed = combatants.filter((c) => at.has(key(c))).sort((a, b) => at.get(key(a))! - at.get(key(b))!)
  return combatants.filter((c) => !at.has(key(c))).reduce((out, c) => placeByInitiative(out, c), listed)
}

/**
 * Monster Combatants the DM joined by hand (ADR-0015): one initiative roll, one card on the Turn Order Strip, but each
 * member still takes its own turn. Its members are the monster Combatants with its `groupId`; they stand together in
 * the turn order and share one initiative. Groups end with Combat.
 */
export interface CombatGroup {
  id: string
  /** The name the DM gave it; unset: named after its members' Stat Blocks (`defaultGroupName`). */
  name?: string
}

/** A Combat in progress: the turn order, whose turn it is and the Round. */
export interface Combat {
  /** Counted from 1 when Combat starts. */
  round: number
  /** The Combatant whose turn it is; null with nobody in the turn order. */
  activeId: string | null
  /** In turn order. */
  combatants: Combatant[]
  /**
   * The DM left the Lair out (unticked at Begin, or took it out): Tokens with lair actions joining later do not bring it
   * in, only the DM's own Add to combat of the Lair does (ADR-0015). Unset: the Lair joins by itself.
   */
  lairOut?: true
  /** The Groups (ADR-0015), in the order made. Unset: none. */
  groups?: CombatGroup[]
  /** Conditions on the Combatants, in the order added. Unset: none. */
  conditions?: Condition[]
  /** Conditions whose duration ran out, kept so Previous turn can bring them back. Unset: none. */
  endedConditions?: Condition[]
  /** The Concentrating marks, at most one per Combatant, in the order set. Unset: none. */
  concentration?: Concentration[]
  /** Concentrating marks whose duration ran out, kept so Previous turn can bring them back. Unset: none. */
  endedConcentration?: Concentration[]
  /** The DM's Concentration notices (saves to make, Effect Markers offered for removal), oldest first. Unset: none. */
  concentrationNotices?: ConcentrationNotice[]
  /**
   * The ids of the Conditions, Concentrating marks and Effect Markers whose duration ran out on the last Next turn, for
   * the tracker's notice (instantaneous Effect Markers go without one). Unset: none.
   */
  endedNotice?: string[]
  /**
   * The monster Combatants whose card players have seen on the Turn Order Strip (ADR-0015): once its Token was Sent
   * where players could see it, a card stays until End combat, so a card vanishing never gives away where the monster
   * went. Unset: none.
   */
  shownIds?: string[]
}

export type TurnPosition = Pick<Combat, 'round' | 'activeId'>

/** Where `combatantId`'s turn is in the turn order, or -1 when it is not in it. Each Combatant, Group members too, has its own turn. */
export function turnIndexOf(combat: Pick<Combat, 'combatants'>, combatantId: string | null): number {
  return combat.combatants.findIndex((c) => c.id === combatantId)
}

/** The Combatant whose turn it is; null with nobody in the turn order. */
/** A Combatant's Group (ADR-0015): only a monster is in one. */
export function combatantGroup(c: Combatant): string | null {
  return c.kind === 'monster' ? (c.groupId ?? null) : null
}

export function activeCombatant(combat: Pick<Combat, 'combatants' | 'activeId'>): Combatant | null {
  return combat.combatants.find((c) => c.id === combat.activeId) ?? null
}

/**
 * The turn after the active one, skipping Dead Combatants; past the last turn a new Round starts. A Group's members
 * stand together, so this walks through the Group's living members and then on to the next Combatant (ADR-0015).
 */
export function nextTurn(combat: Combat, isDead: (c: Combatant) => boolean): TurnPosition {
  return stepTurn(combat, isDead, 1)
}

/** Starts a Combatant's turn: its reaction, legendary actions or lair action are its own again (ADR-0013). */
export function refreshAtTurnStart(c: Combatant | null) {
  if (c?.kind === 'monster') {
    delete c.reactionUsed
    delete c.legendaryUsed
  } else if (c?.kind === 'pc') delete c.reactionUsed
  else if (c?.kind === 'lair') delete c.used
}

/** The turn before the active one, skipping Dead ones; before the first turn of Round 1 it stays put. */
export function previousTurn(combat: Combat, isDead: (c: Combatant) => boolean): TurnPosition {
  return stepTurn(combat, isDead, -1)
}

function stepTurn(combat: Combat, isDead: (c: Combatant) => boolean, step: 1 | -1): TurnPosition {
  const order = combat.combatants
  const unchanged = { round: combat.round, activeId: combat.activeId }
  let index = turnIndexOf(combat, combat.activeId)
  let round = combat.round
  for (let tries = 0; tries < order.length; tries++) {
    index += step
    if (index >= order.length) {
      index = 0
      round++
    } else if (index < 0) {
      if (round === 1) return unchanged
      index = order.length - 1
      round--
    }
    if (!isDead(order[index])) return { round, activeId: order[index].id }
  }
  return unchanged
}

/** A monster Token's hit points. Temp HP soaks damage first. */
export interface Hp {
  current: number
  max: number
  temp: number
}

export const HEALTH_DESCRIPTIONS = ['Healthy', 'Hurt', 'Bloodied', 'Looking Rough', 'Dead'] as const
export type HealthDescription = (typeof HEALTH_DESCRIPTIONS)[number]

/**
 * The word players see for a monster's HP: Healthy (90% or more), Hurt (below 90%), Bloodied (50% or less), Looking
 * Rough (20% or less) or Dead (0). Temp HP does not count.
 */
export function healthDescription(hp: Hp): HealthDescription {
  if (hp.current <= 0) return 'Dead'
  // Compared as whole numbers so 9 of 10 is exactly 90%.
  const scaled = hp.current * 100
  if (scaled <= hp.max * 20) return 'Looking Rough'
  if (scaled <= hp.max * 50) return 'Bloodied'
  if (scaled < hp.max * 90) return 'Hurt'
  return 'Healthy'
}

/** HP after `delta`: negative is damage, which temp HP soaks first; positive is healing, up to the max. */
export function applyHpChange(hp: Hp, delta: number): Hp {
  if (delta >= 0) return { ...hp, current: Math.min(hp.max, hp.current + delta) }
  const damage = -delta
  const soaked = Math.min(hp.temp, damage)
  return { ...hp, temp: hp.temp - soaked, current: Math.max(0, hp.current - (damage - soaked)) }
}

/**
 * Reads the HP box the way a DM calls out damage: a plain number or `-5` is 5 damage, only `+5` heals 5. Returns null
 * for anything else, zero included, so a stray Enter changes nothing.
 */
export function parseHpChange(text: string): number | null {
  const match = /^\s*([+-]?)\s*(\d+)\s*$/.exec(text)
  if (!match) return null
  const amount = Number(match[2])
  if (amount === 0) return null
  return match[1] === '+' ? amount : -amount
}
