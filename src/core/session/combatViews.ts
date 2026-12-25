// The Combat views (ADR-0013, ADR-0034): the Combat Tracker, the Turn Order Strip, Conditions and Token marks, built
// from the Project state. They change nothing; Session puts them into its screen models.
import type {
  Calibration,
  CombatantView,
  CombatView,
  ConcentrationNoticeView,
  ConcentrationView,
  ConditionView,
  DisplaySettings,
  EndedView,
  GroupView,
  HealthMark,
  PlayerConditionView,
  PlayerTokenView,
  StripCombatantView,
  StripConditionView,
  StripGroupView,
  TokenConditionMark,
  TurnOrderStripView,
} from '../types'
import { activeCombatant, type Combat, type Combatant, DEFAULT_PC_COLOUR, type HealthDescription, healthDescription, type Hp, LAIR_NAME } from '../combat'
import { type Condition, type ConditionIconTarget, conditionLabel, conditionName, playerCondition } from '../conditions'
import { allMarkers, anyToken, mapOfToken, type SessionContext, statBlockOf, type Token, tokenHp } from './state'
import { type TurnBoundary, turnsLeft } from '../turnExpiry'
import { combatantOfToken, lairGroups, legendaryPerRound, pcById, statBlockOfCombatant } from './combat'
import { concentrationLabel, concentrationOf } from '../concentration'
import { groupMembers, groupSummary } from '../groups'
import { sentTokenView } from './tokens'
import { stripEdgeOf } from '../turnOrderStrip'

/** The uploaded Condition Icon drawn for a target, or null for the built-in icon or the two letters (ADR-0032). */
export type IconOf = (target: ConditionIconTarget) => string | null

function concentrationView(ctx: SessionContext, combat: Combat, combatantId: string): ConcentrationView | null {
  const mark = concentrationOf(combat, combatantId)
  if (!mark) return null
  return { spell: mark.spell ?? null, ends: endsView(ctx, combat, mark.ends), turnsLeft: mark.ends ? turnsLeft(combat, mark.ends) : null }
}

/** When a Condition or Concentration ends, as the DM sees it: with the name of the Combatant whose turn it is. */
function endsView(ctx: SessionContext, combat: Combat, ends: TurnBoundary | undefined): ConditionView['ends'] {
  if (!ends) return null
  return { combatantId: ends.combatantId, combatantName: combatantNameOf(ctx, combat, ends.combatantId), at: ends.at, round: ends.round }
}

function combatantNameOf(ctx: SessionContext, combat: Combat, id: string): string {
  const c = combat.combatants.find((x) => x.id === id)
  return c ? combatantFacts(ctx, c).name : ''
}

function conditionViews(ctx: SessionContext, combat: Combat, combatantId: string): ConditionView[] {
  return conditionsOn(combat, combatantId).map((c) => ({
      id: c.id,
      kind: c.kind,
      name: conditionName(c),
      label: conditionLabel(c),
      ...(c.kind === 'custom' && c.description ? { description: c.description } : {}),
      ends: endsView(ctx, combat, c.ends),
      turnsLeft: c.ends ? turnsLeft(combat, c.ends) : null,
    }))
}

/**
 * What every view of a Combatant starts from: its name (a monster's Token's, a PC's, or "Lair"), and for a monster
 * its Token, HP and Health Description. Dead only for a monster on 0 HP.
 */
function combatantFacts(ctx: SessionContext, c: Combatant): { name: string; token: Token | null; hp: Hp | null; health: HealthDescription | null; dead: boolean } {
  if (c.kind !== 'monster') return { name: c.kind === 'pc' ? pcById(ctx, c.pcId).name : LAIR_NAME, token: null, hp: null, health: null, dead: false }
  const token = anyToken(ctx.prep(), c.tokenId)
  const hp = tokenHp(ctx, token)
  const health = healthDescription(hp)
  return { name: token.name, token, hp, health, dead: health === 'Dead' }
}

/** The 5e and Custom Conditions players see, by Combatant, with their turns left: PCs, and monsters whose Token is among `tokenIds`. */
export function combatConditions(ctx: SessionContext, tokenIds: Set<string>): Record<string, PlayerConditionView[]> {
  const combat = ctx.prep().combat
  const seen: Record<string, PlayerConditionView[]> = {}
  for (const c of combat?.combatants ?? []) {
    if (c.kind === 'monster' && !tokenIds.has(c.tokenId)) continue
    const shown = playerConditionsOn(combat!, c.id).map(({ view }) => view)
    if (shown.length) seen[c.id] = shown
  }
  return seen
}

export function combatView(ctx: SessionContext, combat: Combat): CombatView {
  const active = activeCombatant(combat)
  return {
    round: combat.round,
    groups: (combat.groups ?? []).map((g): GroupView => {
      const members = groupMembers(combat.combatants, g.id)
      return { ...groupSummary(g, members, (m) => statBlockOfCombatant(ctx, m).name), active: members.some((m) => m === active), friendly: isFriendlyGroup(members) }
    }),
    combatants: combat.combatants.map((c): CombatantView => {
      const { name, token, hp, health, dead } = combatantFacts(ctx, c)
      const groupId = (c.kind === 'monster' && c.groupId) || null
      const isNew = c.kind === 'monster' && !!c.isNew
      const base = { id: c.id, kind: c.kind, name, initiative: c.initiative, active: c === active, conditions: conditionViews(ctx, combat, c.id), concentrating: concentrationView(ctx, combat, c.id), dead, groupId, isNew }
      if (c.kind !== 'monster' || !token || !hp) {
        const lair = c.kind === 'lair' ? { used: !!c.used, groups: lairGroups(ctx, combat) } : null
        const reactionUsed = c.kind === 'lair' ? null : !!c.reactionUsed
        return { ...base, reactionUsed, legendary: null, tokenId: null, mapId: null, statBlock: null, pcId: c.kind === 'pc' ? c.pcId : null, hp: null, health: null, healthHidden: false, friendly: false, lair }
      }
      const statBlock = statBlockOf(ctx, token)
      const perRound = legendaryPerRound(statBlock)
      return {
        ...base,
        tokenId: token.id,
        mapId: mapOfToken(ctx.prep(), token.id)!.id,
        statBlock: structuredClone(statBlock),
        pcId: null,
        hp: { ...hp },
        health,
        healthHidden: !!token.healthHidden,
        friendly: !!c.friendly,
        reactionUsed: !!c.reactionUsed,
        legendary: perRound === null ? null : { used: c.legendaryUsed ?? 0, perRound },
        lair: null,
      }
    }),
    ended: (combat.endedNotice ?? []).flatMap((id): EndedView[] => {
      const c = combat.endedConditions?.find((x) => x.id === id)
      const on = c && combat.combatants.find((x) => x.id === c.combatantId)
      if (c) return on ? [{ kind: 'condition', label: conditionLabel(c), combatantName: combatantFacts(ctx, on).name }] : []
      const mark = combat.endedConcentration?.find((x) => x.id === id)
      const holder = mark && combat.combatants.find((x) => x.id === mark.combatantId)
      if (mark) return holder ? [{ kind: 'concentration', label: concentrationLabel(mark), combatantName: combatantFacts(ctx, holder).name }] : []
      const m = ctx.prep().maps.flatMap((x) => x.endedMarkers ?? []).find((x) => x.id === id)
      return m ? [{ kind: 'effectMarker', label: m.label || 'Effect Marker' }] : []
    }),
    concentrationNotices: (combat.concentrationNotices ?? []).flatMap((n): ConcentrationNoticeView[] => {
      const combatantName = combatantNameOf(ctx, combat, n.combatantId)
      if (n.kind === 'save') return [{ id: n.id, kind: 'save', combatantName, dc: n.dc }]
      // Effect Markers already removed drop out of the offer, and with none left so does the notice.
      const markers = n.markerIds.flatMap((id) => {
        const m = allMarkers(ctx.prep()).find((x) => x.id === id)
        return m ? [{ id: m.id, label: m.label || 'Effect Marker' }] : []
      })
      return markers.length ? [{ id: n.id, kind: 'markers', combatantName, spell: n.spell ?? null, markers }] : []
    }),
  }
}

/**
 * A Combatant's Condition Icons (ADR-0032), on its Token and its Strip card: its 5e and Custom Conditions as players
 * see them, never a Tag.
 */
export function tokenConditions(ctx: SessionContext, iconOf: IconOf, combatantId: string): TokenConditionMark[] {
  return playerConditionsOn(ctx.prep().combat!, combatantId).map(({ view }) => {
    const icon = iconOf(view)
    return icon ? { ...view, icon } : view
  })
}

/**
 * A Sent Token as players see it, with its marks. While it is a Combatant they are live, since the tracker is
 * (ADR-0013); otherwise its Wounds are as Sent (`sentHp`, #269). Only Tokens players can see get here, at rest or
 * passing on their Path (#245), drawn with their marks under the Fog, so a mark never gives away a hidden or Fogged one.
 */
export function playerTokenWithMarks(ctx: SessionContext, iconOf: IconOf, t: Token, calibration: Calibration, sentHp: Record<string, Hp>): PlayerTokenView {
  const view = sentTokenView(ctx, t, calibration)
  const combatant = combatantOfToken(ctx, t.id)
  if (!combatant) {
    const health = sentHealthMark(ctx, t, sentHp)
    return health ? { ...view, marks: { active: false, health } } : view
  }
  const { token, health } = combatantFacts(ctx, combatant)
  const concentrating = concentrationOf(ctx.prep().combat, combatant.id) ? { concentrating: true as const } : {}
  const conditions = tokenConditions(ctx, iconOf, combatant.id)
  return {
    ...view,
    marks: { active: activeCombatant(ctx.prep().combat!) === combatant, health: token!.healthHidden ? null : healthMark(health), ...concentrating, ...(conditions.length ? { conditions } : {}) },
  }
}

/** The Wounds players see on a Token from its HP in `hps` (else its Stat Block's), or null when hidden or Healthy. */
export function sentHealthMark(ctx: SessionContext, t: Token, hps: Record<string, Hp>): HealthMark | null {
  if (t.healthHidden) return null
  const full = statBlockOf(ctx, t).hp
  return healthMark(healthDescription(hps[t.id] ?? { current: full, max: full, temp: 0 }))
}

/**
 * The Turn Order Strip players see (ADR-0013): live, but only with Combatants whose Token is among `tokens` (Sent and
 * seen by players), drawn as Sent. Health Descriptions and Conditions are live; initiative is never shown.
 */
export function stripView(ctx: SessionContext, iconOf: IconOf, display: DisplaySettings, combat: Combat, sentTokens: Token[]): TurnOrderStripView {
  const sent = new Map(sentTokens.map((t) => [t.id, t]))
  const shown = new Set(combat.shownIds ?? [])
  const active = activeCombatant(combat)
  const seen = combat.combatants.filter((c) => c.kind !== 'monster' || shown.has(c.id))
  // Drawn as Sent, like the Map: a monster by the Token Label players last saw.
  const names = new Map(seen.map((c) => [c.id, c.kind === 'monster' ? (sent.get(c.tokenId)?.label ?? anyToken(ctx.prep(), c.tokenId).label) : combatantFacts(ctx, c).name]))
  const groupOf = (id: string) => {
    const c = combat.combatants.find((x) => x.id === id)
    return (c?.kind === 'monster' && c.groupId) || null
  }
  const combatants = seen.map((c): StripCombatantView => {
    const facts = combatantFacts(ctx, c)
    const groupId = groupOf(c.id)
    const concentrating = concentrationOf(ctx.prep().combat, c.id) ? { concentrating: true as const } : {}
    // With the icon each is drawn with, as on its Token (ADR-0032); when and on whose turn it ends stay the DM's.
    const conditions: StripConditionView[] = tokenConditions(ctx, iconOf, c.id)
    const healthHidden = facts.token?.healthHidden === true
    // Dead is a Health Description too, so a hidden one keeps it from players.
    const base = { id: c.id, kind: c.kind, name: names.get(c.id)!, active: c === active, conditions, ...concentrating, dead: facts.dead && !healthHidden, groupId }
    if (c.kind === 'pc') return { ...base, health: null, friendly: false, colour: pcById(ctx, c.pcId).colour ?? DEFAULT_PC_COLOUR }
    if (c.kind === 'lair') return { ...base, health: null, friendly: false }
    return { ...base, health: healthHidden ? null : facts.health, friendly: !!c.friendly }
  })
  const groups = (combat.groups ?? []).flatMap((g): StripGroupView[] => {
    const seen = groupMembers(combat.combatants, g.id).filter((m) => shown.has(m.id))
    if (!seen.length) return []
    // A default name only from the members players have seen, so it never gives away one they have not.
    return [{ id: g.id, name: groupSummary(g, seen, (m) => statBlockOfCombatant(ctx, m).name).name, friendly: isFriendlyGroup(groupMembers(combat.combatants, g.id)) }]
  })
  return { round: combat.round, edge: stripEdgeOf(display), flipped: display.stripFlipped === true, size: display.stripSize ?? 1, combatants, groups }
}

/** The Conditions on a Combatant that players may see, each as they see it with its turns left, and when it ends. */
function playerConditionsOn(combat: Combat, combatantId: string): { view: PlayerConditionView; ends: TurnBoundary | undefined }[] {
  return conditionsOn(combat, combatantId).flatMap((k) => {
    const p = playerCondition(k)
    return p ? [{ view: { ...p, turnsLeft: k.ends ? turnsLeft(combat, k.ends) : null }, ends: k.ends }] : []
  })
}

/** The Conditions on one Combatant, in the order added. */
function conditionsOn(combat: Combat, combatantId: string): Condition[] {
  return (combat.conditions ?? []).filter((c) => c.combatantId === combatantId)
}

/** A Group is Friendly as a whole (ADR-0027): its members are all marked or all not, so its first one says. */
function isFriendlyGroup(members: Combatant[]): boolean {
  const first = members[0]
  return first?.kind === 'monster' && !!first.friendly
}

/** The Health Description a Token shows as Wounds: none while Healthy. */
export function healthMark(health: HealthDescription | null): HealthMark | null {
  return health === null || health === 'Healthy' ? null : health
}
