// Combat (ADR-0013, ADR-0034): Session hands these Commands here, with its context.
import { characterName } from '../characterSheet'
import { isHexColour } from '../colour'
import { setTracking, trackingAfterImport, withChargesSpent, withPrepared, withRest } from '../sheetTracking'
import { withSpellAnswers } from '../spellAnswers'
import {
  activeCombatant,
  applyHpChange,
  type Combat,
  type Combatant,
  combatantGroup,
  type CombatGroup,
  dexModifier,
  inGivenOrder,
  initiativeModifier,
  LAIR_INITIATIVE,
  type LairCombatant,
  type MonsterCombatant,
  nextTurn,
  type PcCombatant,
  placeByInitiative,
  previousTurn,
  refreshAtTurnStart,
  sortByInitiative,
} from '../combat'
import { boundaryAfter, stepTurnEnds, type TurnBoundary } from '../turnExpiry'
import type { Caster, Command, CommandResult, EffectMarkerInput, GroupSpec, LairView, TurnDuration } from '../types'
import { type Concentration, type ConcentrationNotice, concentrationOf, concentrationSaveDc, oneMarkEach, withoutOffersOf, withoutSaves } from '../concentration'
import { type Condition, conditionIconKey, conditionLabel, type CustomCondition, customConditionKey, fiveELabel, isFiveECondition } from '../conditions'
import { groupMembers, placeAfterGroup, placeGroupByInitiative, rollGroupInitiative, tidyGroups } from '../groups'
import { moveBlock } from '../dragOrder'
import type { StatBlock } from '../library'
import { stepMovement } from '../movement'
import {
  allMarkers,
  anyToken,
  type EffectMarker,
  type LairAction,
  mapOfToken,
  type Pc,
  type SessionContext,
  setOrUnset,
  statBlockOf,
  type Token,
  tokenHp,
} from './state'

export type CombatCommand = Extract<
  Command,
  {
    type:
      | 'startCombat'
      | 'endCombat'
      | 'addToCombat'
      | 'removeCombatant'
      | 'setInitiative'
      | 'moveCombatant'
      | 'moveGroup'
      | 'groupCombatants'
      | 'joinGroup'
      | 'leaveGroup'
      | 'ungroup'
      | 'renameGroup'
      | 'nextTurn'
      | 'previousTurn'
      | 'addCondition'
      | 'removeCondition'
      | 'setConditionDuration'
      | 'setConcentration'
      | 'loseConcentration'
      | 'dismissConcentrationNotice'
      | 'clearConcentration'
      | 'setConcentrationDuration'
      | 'changeHp'
      | 'setHp'
      | 'setHealthHidden'
      | 'addPc'
      | 'renamePc'
      | 'setPcColour'
      | 'setFriendly'
      | 'setGroupFriendly'
      | 'importCharacterSheet'
      | 'rememberSpellAnswers'
      | 'setSpellPrepared'
      | 'setChargesSpent'
      | 'restPc'
      | 'restAllPcs'
      | 'removePc'
      | 'setReactionUsed'
      | 'setLegendaryActionsUsed'
      | 'setLairUsed'
      | 'addLairAction'
      | 'addLairActions'
      | 'updateLairAction'
      | 'removeLairAction'
  }
>

/** Applies a Combat Command (ADR-0013): the tracker, its Groups, Conditions, Concentration, HP, PCs and lair actions. */
export function applyCombat(ctx: SessionContext, command: CombatCommand): CommandResult {
  switch (command.type) {
    case 'startCombat':
      return startCombat(ctx, command)
    case 'endCombat':
      requireCombat(ctx)
      ctx.prep().combat = null
      for (const map of ctx.prep().maps) delete map.endedMarkers
      return {}
    case 'addToCombat':
      if (command.lair) delete requireCombat(ctx).lairOut
      addToCombat(ctx, requireCombat(ctx), command.tokenIds ?? [], command.pcIds ?? [])
      if (command.lair) joinLair(ctx, requireCombat(ctx))
      tidyGroups(requireCombat(ctx))
      return {}
    case 'removeCombatant': {
      const c = combatantById(ctx, command.combatantId)
      if (c.kind === 'lair') requireCombat(ctx).lairOut = true
      removeCombatant(ctx, c.id)
      return {}
    }
    case 'setInitiative': {
      const combat = requireCombat(ctx)
      const c = combatantById(ctx, command.combatantId)
      if (command.initiative === null ? c.kind !== 'pc' : !Number.isInteger(command.initiative)) throw new Error('Initiative must be a whole number')
      if (c.kind === 'monster' && c.groupId) {
        for (const m of groupMembers(combat.combatants, c.groupId)) m.initiative = command.initiative as number
        combat.combatants = placeGroupByInitiative(combat.combatants, c.groupId)
      } else {
        c.initiative = command.initiative as number
        combat.combatants = placeByInitiative(combat.combatants, c)
      }
      tidyGroups(combat)
      return {}
    }
    case 'moveCombatant': {
      // Lands exactly where it was dropped (ADR-0018): in `groupId`'s Group, or none; left out, it keeps its own.
      const combat = requireCombat(ctx)
      const c = combatantById(ctx, command.combatantId)
      const own = combatantGroup(c)
      const groupId = command.groupId === undefined ? own : command.groupId
      if (groupId !== own) {
        if (c.kind !== 'monster') throw new Error('Only monsters join a Group')
        if (groupId) {
          const group = groupById(ctx, groupId)
          c.initiative = groupMembers(combat.combatants, group.id)[0].initiative
          c.groupId = group.id
        } else delete c.groupId
      }
      combat.combatants = moveBlock(combat.combatants, (x) => x === c, command.toIndex, combatantGroup)
      tidyGroups(combat)
      return {}
    }
    case 'moveGroup': {
      // The whole Group moves as one block, between rows or Groups, keeping its initiative (ADR-0018).
      const combat = requireCombat(ctx)
      const group = groupById(ctx, command.groupId)
      combat.combatants = moveBlock(combat.combatants, (x) => combatantGroup(x) === group.id, command.toIndex, combatantGroup)
      return {}
    }
    case 'groupCombatants':
      return { createdId: groupCombatants(ctx, command.combatantIds) }
    case 'joinGroup': {
      const combat = requireCombat(ctx)
      const group = groupById(ctx, command.groupId)
      const c = combatantById(ctx, command.combatantId)
      if (c.kind !== 'monster') throw new Error('Only monsters join a Group')
      if (c.groupId === group.id) return {}
      const [first] = groupMembers(combat.combatants, group.id)
      c.initiative = first.initiative
      // A Group is Friendly as a whole (ADR-0027): the newcomer follows it.
      setFlag(c, 'friendly', first.kind === 'monster' && !!first.friendly)
      c.groupId = group.id
      combat.combatants = placeAfterGroup(combat.combatants, group.id, c.id)
      tidyGroups(combat)
      return {}
    }
    case 'leaveGroup': {
      const combat = requireCombat(ctx)
      const c = combatantById(ctx, command.combatantId)
      if (c.kind !== 'monster' || !c.groupId) throw new Error('Not in a Group')
      const groupId = c.groupId
      delete c.groupId
      combat.combatants = placeAfterGroup(combat.combatants, groupId, c.id)
      tidyGroups(combat)
      return {}
    }
    case 'ungroup': {
      const combat = requireCombat(ctx)
      const group = groupById(ctx, command.groupId)
      for (const m of groupMembers(combat.combatants, group.id)) delete m.groupId
      tidyGroups(combat)
      return {}
    }
    case 'renameGroup': {
      const group = groupById(ctx, command.groupId)
      const name = command.name.trim()
      if (name) group.name = name
      else delete group.name
      return {}
    }
    case 'nextTurn':
    case 'previousTurn': {
      const combat = requireCombat(ctx)
      const step = command.type === 'nextTurn' ? nextTurn : previousTurn
      const before = combat.activeId
      const leaving = activeCombatant(combat)
      Object.assign(combat, step(combat, (c) => isDead(ctx, c)))
      if (combat.activeId !== before) stepMovement(combat, leaving, activeCombatant(combat), command.type === 'nextTurn')
      // A turn starting gives back its reaction, legendary actions and lair action; stepping back never does.
      if (command.type === 'nextTurn' && combat.activeId !== before) refreshAtTurnStart(activeCombatant(combat))
      stepDurations(ctx, combat, command.type === 'nextTurn')
      return {}
    }
    case 'addCondition':
      return { createdId: addCondition(ctx, command) }
    case 'removeCondition': {
      const combat = requireCombat(ctx)
      conditionById(ctx, command.conditionId)
      combat.conditions = combat.conditions!.filter((c) => c.id !== command.conditionId)
      return {}
    }
    case 'setConditionDuration': {
      const condition = conditionById(ctx, command.conditionId)
      if (command.ends) condition.ends = turnBoundary(ctx, command.ends)
      else delete condition.ends
      return {}
    }
    case 'setConcentration': {
      requireCombat(ctx)
      const combatantId = combatantById(ctx, command.combatantId).id
      return { createdId: markConcentrating(ctx, combatantId, command.spell, command.ends && turnBoundary(ctx, command.ends)) }
    }
    case 'loseConcentration': {
      const notice = noticeById(ctx, command.noticeId)
      if (notice.kind !== 'save') throw new Error('Only a Concentration save can be lost')
      endConcentration(ctx, notice.combatantId)
      return {}
    }
    case 'dismissConcentrationNotice': {
      const combat = requireCombat(ctx)
      noticeById(ctx, command.noticeId)
      setOrUnset(combat, 'concentrationNotices', combat.concentrationNotices!.filter((n) => n.id !== command.noticeId))
      return {}
    }
    case 'clearConcentration': {
      const c = combatantById(ctx, command.combatantId)
      if (!concentrationOf(ctx.prep().combat, c.id)) throw new Error('Not Concentrating')
      endConcentration(ctx, c.id)
      return {}
    }
    case 'setConcentrationDuration': {
      const mark = concentrationOf(ctx.prep().combat, combatantById(ctx, command.combatantId).id)
      if (!mark) throw new Error('Not Concentrating')
      if (command.ends) mark.ends = turnBoundary(ctx, command.ends)
      else delete mark.ends
      return {}
    }
    case 'changeHp': {
      if (!Number.isInteger(command.delta)) throw new Error('Damage and healing must be whole numbers')
      mapOfToken(ctx.prep(), command.tokenId)!.tokenHp[command.tokenId] = applyHpChange(tokenHp(ctx, anyToken(ctx.prep(), command.tokenId)), command.delta)
      afterHpChange(ctx, command.tokenId, -command.delta)
      return {}
    }
    case 'setHp': {
      const hp = { ...tokenHp(ctx, anyToken(ctx.prep(), command.tokenId)), ...command.hp }
      if (![hp.current, hp.max, hp.temp].every((v) => Number.isInteger(v) && v >= 0)) throw new Error('HP must be a whole number, 0 or more')
      if (hp.max < 1) throw new Error('Max HP must be at least 1')
      mapOfToken(ctx.prep(), command.tokenId)!.tokenHp[command.tokenId] = { ...hp, current: Math.min(hp.current, hp.max) }
      afterHpChange(ctx, command.tokenId, 0)
      return {}
    }
    case 'setHealthHidden': {
      const token = anyToken(ctx.prep(), command.tokenId)
      if (command.hidden) token.healthHidden = true
      else delete token.healthHidden
      return {}
    }
    case 'addPc': {
      if (command.initiative != null && !Number.isInteger(command.initiative)) throw new Error('Initiative must be a whole number')
      return { createdId: addPc(ctx, command.name, command.initiative ?? null).id }
    }
    case 'importCharacterSheet': {
      const pc = command.pcId === null ? addPc(ctx, characterName(command.sheet), null) : pcById(ctx, command.pcId)
      pc.sheet = structuredClone(command.sheet)
      if (pc.tracking) setTracking(pc, trackingAfterImport(pc.tracking, pc.sheet.data))
      return command.pcId === null ? { createdId: pc.id } : {}
    }
    case 'rememberSpellAnswers': {
      const pc = pcWithSheet(ctx, command.pcId)
      setTracking(pc, { ...pc.tracking, spellAnswers: withSpellAnswers(pc.sheet.data, pc.tracking?.spellAnswers, command.answers) })
      return {}
    }
    case 'setSpellPrepared': {
      const pc = pcWithSheet(ctx, command.pcId)
      setTracking(pc, withPrepared(pc.sheet.data, pc.tracking, command.spell, command.prepared))
      return {}
    }
    case 'setChargesSpent': {
      const pc = pcWithSheet(ctx, command.pcId)
      setTracking(pc, withChargesSpent(pc.sheet.data, pc.tracking, command.of, command.spent))
      return {}
    }
    case 'restPc': {
      const pc = pcWithSheet(ctx, command.pcId)
      setTracking(pc, withRest(pc.sheet.data, pc.tracking, command.rest))
      return {}
    }
    case 'restAllPcs': {
      if (ctx.prep().combat) throw new Error('All PCs can not rest at once during Combat')
      const pcs = ctx.prep().pcs.filter(hasSheet)
      if (!pcs.length) throw new Error('No PC has a Character Sheet')
      for (const pc of pcs) setTracking(pc, withRest(pc.sheet.data, pc.tracking, command.rest))
      return {}
    }
    case 'renamePc':
      pcById(ctx, command.pcId).name = pcName(command.name)
      return {}
    case 'setPcColour': {
      const pc = pcById(ctx, command.pcId)
      if (command.colour === null) delete pc.colour
      else if (!isHexColour(command.colour)) throw new Error('A PC colour is #rrggbb')
      else pc.colour = command.colour.toLowerCase()
      return {}
    }
    case 'setFriendly': {
      const c = combatantById(ctx, command.combatantId)
      if (c.kind !== 'monster') throw new Error('Only monsters can be marked Friendly')
      // A Group is Friendly as a whole (ADR-0027).
      if (c.groupId) setGroupFriendly(ctx, c.groupId, command.friendly)
      else setFlag(c, 'friendly', command.friendly)
      return {}
    }
    case 'setGroupFriendly':
      setGroupFriendly(ctx, groupById(ctx, command.groupId).id, command.friendly)
      return {}
    case 'removePc': {
      pcById(ctx, command.pcId)
      ctx.prep().pcs = ctx.prep().pcs.filter((p) => p.id !== command.pcId)
      const c = ctx.prep().combat?.combatants.find((x) => x.kind === 'pc' && x.pcId === command.pcId)
      if (c) removeCombatant(ctx, c.id)
      return {}
    }
    case 'setReactionUsed': {
      const c = combatantById(ctx, command.combatantId)
      if (c.kind === 'lair') throw new Error('The Lair has no reaction to tick')
      if (command.used) c.reactionUsed = true
      else delete c.reactionUsed
      return {}
    }
    case 'setLegendaryActionsUsed': {
      const c = combatantById(ctx, command.combatantId)
      const perRound = c.kind === 'monster' ? legendaryPerRound(statBlockOfCombatant(ctx, c)) : null
      if (c.kind !== 'monster' || perRound === null) throw new Error('Only a monster with legendary actions has legendary actions to count')
      if (!Number.isInteger(command.used) || command.used < 0 || command.used > perRound) throw new Error(`Legendary actions used must be 0 to ${perRound}`)
      if (command.used) c.legendaryUsed = command.used
      else delete c.legendaryUsed
      return {}
    }
    case 'setLairUsed': {
      const lair = requireCombat(ctx).combatants.find((c) => c.kind === 'lair')
      if (!lair) throw new Error('There is no Lair in this Combat')
      if (command.used) lair.used = true
      else delete lair.used
      return {}
    }
    case 'addLairAction': {
      const action = { id: ctx.newId('lair-action'), ...lairActionText(command.name, command.text) }
      ctx.prep().lairActions.push(action)
      const { combat } = ctx.prep()
      if (combat) joinLair(ctx, combat)
      return { createdId: action.id }
    }
    case 'addLairActions': {
      const heading = command.heading.trim()
      if (!heading) throw new Error('Lair actions added together need a heading')
      const actions = command.actions.map((a) => ({ id: ctx.newId('lair-action'), ...lairActionText(a.name, a.text), heading }))
      ctx.prep().lairActions.push(...actions)
      const { combat } = ctx.prep()
      if (combat) joinLair(ctx, combat)
      return {}
    }
    case 'updateLairAction': {
      const action = lairActionById(ctx, command.lairActionId)
      Object.assign(action, lairActionText(command.name ?? action.name, command.text ?? action.text))
      return {}
    }
    case 'removeLairAction':
      lairActionById(ctx, command.lairActionId)
      ctx.prep().lairActions = ctx.prep().lairActions.filter((a) => a.id !== command.lairActionId)
      dropEmptyLair(ctx)
      return {}
  }
}

export function requireCombat(ctx: SessionContext): Combat {
  const { combat } = ctx.prep()
  if (!combat) throw new Error('Start combat first')
  return combat
}

function groupById(ctx: SessionContext, id: string): CombatGroup {
  const group = requireCombat(ctx).groups?.find((g) => g.id === id)
  if (!group) throw new Error(`No Group with id ${id}`)
  return group
}

/**
 * Makes a Group (ADR-0015) of monster Combatants, taking them out of their old Groups: one roll of d20 + the average
 * of their initiative modifiers, and they go together in the turn order, in the order they had. Returns its id.
 */
function groupCombatants(ctx: SessionContext, combatantIds: string[]): string {
  const combat = requireCombat(ctx)
  const picked = new Set([...new Set(combatantIds)].map((id) => combatantById(ctx, id)))
  if (picked.size < 2) throw new Error('A Group needs two or more Combatants')
  const members = combat.combatants.filter((c) => picked.has(c))
  if (!members.every((c): c is MonsterCombatant => c.kind === 'monster')) throw new Error('Only monsters can be grouped')
  const group: CombatGroup = { id: ctx.newId('group') }
  const initiative = rollGroupInitiative(members.map((m) => initiativeModifier(statBlockOfCombatant(ctx, m))), ctx.rollD20)
  // A Group is Friendly as a whole (ADR-0027): its members follow the first picked.
  const friendly = !!(combatantById(ctx, combatantIds[0]) as MonsterCombatant).friendly
  for (const m of members) {
    m.groupId = group.id
    m.initiative = initiative
    setFlag(m, 'friendly', friendly)
  }
  combat.groups = [...(combat.groups ?? []), group]
  combat.combatants = placeGroupByInitiative(combat.combatants, group.id)
  tidyGroups(combat)
  return group.id
}

function combatantById(ctx: SessionContext, id: string): Combatant {
  const c = requireCombat(ctx).combatants.find((x) => x.id === id)
  if (!c) throw new Error(`No Combatant with id ${id}`)
  return c
}

/** The monster Combatant of a Token, while it is in the Combat. */
export function combatantOfToken(ctx: SessionContext, tokenId: string): MonsterCombatant | undefined {
  return ctx.prep().combat?.combatants.find((c): c is MonsterCombatant => c.kind === 'monster' && c.tokenId === tokenId)
}

/** The Combatant of a caster, if it is in the Combat. */
export function combatantOfCaster(ctx: SessionContext, caster: Caster): MonsterCombatant | PcCombatant | undefined {
  if ('tokenId' in caster) return combatantOfToken(ctx, caster.tokenId)
  return ctx.prep().combat?.combatants.find((c): c is PcCombatant => c.kind === 'pc' && c.pcId === caster.pcId)
}

function lairActionById(ctx: SessionContext, id: string): LairAction {
  const action = ctx.prep().lairActions.find((a) => a.id === id)
  if (!action) throw new Error(`No lair action with id ${id}`)
  return action
}

export function pcById(ctx: SessionContext, id: string): Pc {
  const pc = ctx.prep().pcs.find((p) => p.id === id)
  if (!pc) throw new Error(`No PC with id ${id}`)
  return pc
}

function pcWithSheet(ctx: SessionContext, id: string): Pc & Required<Pick<Pc, 'sheet'>> {
  const pc = pcById(ctx, id)
  if (!hasSheet(pc)) throw new Error(`${pc.name} has no Character Sheet`)
  return pc
}

const hasSheet = (pc: Pc): pc is Pc & Required<Pick<Pc, 'sheet'>> => !!pc.sheet

/** A monster Combatant's Stat Block, through its Token. */
export function statBlockOfCombatant(ctx: SessionContext, c: MonsterCombatant): StatBlock {
  return statBlockOf(ctx, anyToken(ctx.prep(), c.tokenId))
}

/** A monster on 0 HP: still on the Map, but its turns are skipped. */
function isDead(ctx: SessionContext, c: Combatant): boolean {
  return c.kind === 'monster' && tokenHp(ctx, anyToken(ctx.prep(), c.tokenId)).current <= 0
}

/** Starts Combat with the given Tokens (else every Token, ADR-0015) and every PC, on the top living turn of Round 1. */
function startCombat(ctx: SessionContext, command: Extract<Command, { type: 'startCombat' }>): CommandResult {
  if (ctx.prep().combat) throw new Error('Combat is already going on; End combat first')
  const groups = command.groups ?? []
  const ids = command.tokenIds ?? ctx.openMap().tokens.map((t) => t.id)
  const combat: Combat = { round: 1, activeId: null, combatants: [], ...(command.lair === false ? { lairOut: true } : {}) }
  ctx.prep().combat = combat
  const pcIds = command.pcIds ?? ctx.prep().pcs.map((p) => p.id)
  addToCombat(ctx, combat, [...ids, ...groups.flatMap((g) => g.tokenIds)], pcIds, { groups, initiatives: command.initiatives })
  // The Project's own lair actions bring in the Lair even when no Token has any; it may take the first turn.
  joinLair(ctx, combat)
  if (command.order) combat.combatants = inGivenOrder(combat.combatants, command.order)
  tidyGroups(combat)
  startFromTop(ctx, combat)
  return {}
}

/**
 * Adds Tokens, each rolling d20 + initiative modifier (bonus, else Dex), and PCs, each placed by initiative. The Tokens
 * of each of `groups` become a Group that rolls once (ADR-0015), and `initiatives` (by Token or PC id) are used instead
 * of rolls. Ones already in the Combat are left out. A Token with lair actions brings in the Lair (`joinLair`).
 */
export function addToCombat(
  ctx: SessionContext,
  combat: Combat,
  tokenIds: string[],
  pcIds: string[],
  { groups = [], initiatives = {} }: { groups?: GroupSpec[]; initiatives?: Record<string, number | null> } = {},
) {
  const tokens = [...new Set(tokenIds)].map((id) => anyToken(ctx.prep(), id))
  const pcs = [...new Set(pcIds)].map((id) => pcById(ctx, id))
  const inCombat = new Set(combat.combatants.flatMap((c) => (c.kind === 'monster' ? [c.tokenId] : c.kind === 'pc' ? [c.pcId] : [])))
  const added: Combatant[] = []
  for (const pc of pcs) {
    if (!inCombat.has(pc.id)) added.push({ id: ctx.newId('combatant'), kind: 'pc', pcId: pc.id, initiative: wholeOrNull(initiatives[pc.id]) } satisfies PcCombatant)
  }
  // Each Group to make, by its Tokens that join now: its id and its one roll, made when its first Token comes.
  const groupOf = new Map<string, { spec: GroupSpec; tokens: Token[]; group?: CombatGroup; initiative?: number }>()
  for (const spec of groups) {
    const entry = { spec, tokens: [...new Set(spec.tokenIds)].filter((id) => !inCombat.has(id)).map((id) => anyToken(ctx.prep(), id)) }
    if (entry.tokens.length < 2) throw new Error('A Group needs two or more Tokens')
    for (const t of entry.tokens) {
      if (groupOf.has(t.id)) throw new Error(`${t.name} is in two Groups`)
      groupOf.set(t.id, entry)
    }
  }
  for (const t of tokens) {
    if (inCombat.has(t.id)) continue
    const statBlock = statBlockOf(ctx, t)
    const dexMod = dexModifier(statBlock)
    const entry = groupOf.get(t.id)
    let groupId: string | undefined
    let initiative: number
    if (entry) {
      if (!entry.group) {
        const name = entry.spec.name?.trim()
        entry.group = { id: ctx.newId('group'), ...(name ? { name } : {}) }
        entry.initiative =
          wholeOrNull(entry.spec.initiative) ?? rollGroupInitiative(entry.tokens.map((m) => initiativeModifier(statBlockOf(ctx, m))), ctx.rollD20)
        combat.groups = [...(combat.groups ?? []), entry.group]
      }
      groupId = entry.group.id
      initiative = entry.initiative!
    } else initiative = wholeOrNull(initiatives[t.id]) ?? ctx.rollD20() + initiativeModifier(statBlock)
    added.push({ id: ctx.newId('combatant'), kind: 'monster', tokenId: t.id, statBlockId: t.statBlockId, initiative, dexMod, ...(groupId ? { groupId } : {}) } satisfies MonsterCombatant)
  }
  if (combat.combatants.length === 0) combat.combatants = sortByInitiative(added)
  else for (const c of added) combat.combatants = placeByInitiative(combat.combatants, c)
  tidyGroups(combat)
  // A Token that brings lair actions brings in the Lair, or extends the one there.
  if (added.some((c) => c.kind === 'monster' && statBlockOfCombatant(ctx, c).lairActions?.length)) joinLair(ctx, combat)
  if (!combat.activeId) startFromTop(ctx, combat)
}

/**
 * The Lair's list (ADR-0013): the lair actions of each Stat Block in the Combat that has them, in turn order,
 * each headed by its name, then the Project's own.
 */
export function lairGroups(ctx: SessionContext, combat: Combat): LairView['groups'] {
  const groups = new Map<string, LairView['groups'][number]>()
  for (const c of combat.combatants) {
    if (c.kind !== 'monster' || groups.has(c.statBlockId)) continue
    const token = anyToken(ctx.prep(), c.tokenId)
    const statBlock = statBlockOf(ctx, token)
    if (statBlock.lairActions?.length) groups.set(c.statBlockId, { name: statBlock.name, tokenId: token.id, actions: structuredClone(statBlock.lairActions) })
  }
  // The Project's own: the typed ones, then each heading of those added from Lair Actions, in the order first added.
  const own = new Map<string | null, LairView['groups'][number]>()
  for (const { name, text, heading } of [...ctx.prep().lairActions].sort((a, b) => Number(!!a.heading) - Number(!!b.heading))) {
    const key = heading ?? null
    if (!own.has(key)) own.set(key, { name: key, tokenId: null, actions: [] })
    own.get(key)!.actions.push({ name, text })
  }
  return [...groups.values(), ...own.values()]
}

/** Adds the one Lair at initiative 20 when it has lair actions to list, is not in the Combat yet and not left out. */
function joinLair(ctx: SessionContext, combat: Combat) {
  if (combat.lairOut || combat.combatants.some((c) => c.kind === 'lair') || lairGroups(ctx, combat).length === 0) return
  const lair: LairCombatant = { id: ctx.newId('combatant'), kind: 'lair', initiative: LAIR_INITIATIVE }
  combat.combatants = placeByInitiative(combat.combatants, lair)
}

/** Takes the Lair out once nothing in the Combat or the Project gives it a lair action. */
function dropEmptyLair(ctx: SessionContext) {
  const combat = ctx.prep().combat
  const lair = combat?.combatants.find((c) => c.kind === 'lair')
  if (combat && lair && lairGroups(ctx, combat).length === 0) removeCombatant(ctx, lair.id)
}

/** Puts the turn on the first Combatant alive, or on nobody when there is none. */
function startFromTop(ctx: SessionContext, combat: Combat) {
  const living = combat.combatants.find((c) => !isDead(ctx, c))
  combat.activeId = living?.id ?? null
}

/** Takes a Combatant out; if it was its turn, the turn moves on to the next living one. */
function removeCombatant(ctx: SessionContext, id: string) {
  const combat = requireCombat(ctx)
  const wasMonster = combat.combatants.some((c) => c.id === id && c.kind === 'monster')
  if (combat.activeId === id) {
    const next = nextTurn(combat, (c) => c.id === id || isDead(ctx, c))
    Object.assign(combat, next.activeId === id ? { activeId: null } : next)
  }
  combat.combatants = combat.combatants.filter((c) => c.id !== id)
  tidyGroups(combat)
  if (!combat.activeId) startFromTop(ctx, combat)
  if (wasMonster) dropEmptyLair(ctx)
  // Its Conditions go with it; durations tied to its turns could never end, so they are dropped.
  for (const key of ['conditions', 'endedConditions'] as const) {
    const kept = (combat[key] ?? []).filter((c) => c.combatantId !== id)
    for (const c of kept) if (c.ends?.combatantId === id) delete c.ends
    setOrUnset(combat, key, kept)
  }
  // So does its Concentrating mark, with its notices.
  for (const key of ['concentration', 'endedConcentration'] as const) {
    const kept = (combat[key] ?? []).filter((m) => m.combatantId !== id)
    for (const m of kept) if (m.ends?.combatantId === id) delete m.ends
    setOrUnset(combat, key, kept)
  }
  setOrUnset(combat, 'concentrationNotices', (combat.concentrationNotices ?? []).filter((n) => n.combatantId !== id))
}

function conditionById(ctx: SessionContext, id: string): Condition {
  const c = requireCombat(ctx).conditions?.find((x) => x.id === id)
  if (!c) throw new Error(`No Condition with id ${id}`)
  return c
}

function addCondition(ctx: SessionContext, command: Extract<Command, { type: 'addCondition' }>): string {
  const combat = requireCombat(ctx)
  const combatantId = combatantById(ctx, command.combatantId).id
  const ends = command.ends && turnBoundary(ctx, command.ends)
  const base = { id: ctx.newId('condition'), combatantId, ...(ends ? { ends } : {}) }
  let condition: Condition
  if (command.condition !== undefined) {
    if (!isFiveECondition(command.condition)) throw new Error(`No 5e condition ${command.condition}`)
    const has = combat.conditions?.some((c) => c.combatantId === combatantId && c.kind === '5e' && c.condition === command.condition)
    if (has) throw new Error(`Already ${fiveELabel(command.condition)}`)
    condition = { ...base, kind: '5e', condition: command.condition }
  } else if (command.custom !== undefined) {
    const name = command.custom.name?.trim()
    if (!name) throw new Error('A Custom Condition needs a name')
    const key = customConditionKey(name)
    const has = combat.conditions?.find((c) => c.combatantId === combatantId && c.kind === 'custom' && customConditionKey(c.name) === key)
    if (has) throw new Error(`Already ${conditionLabel(has)}`)
    const description = command.custom.description?.trim()
    const copy: CustomCondition = { name, ...(description ? { description } : {}) }
    ctx.dropForgottenIcon(conditionIconKey({ kind: 'custom', name }))
    condition = { ...base, kind: 'custom', ...copy }
  } else {
    const tag = command.tag?.trim()
    if (!tag) throw new Error('A tag needs some text')
    condition = { ...base, kind: 'tag', tag }
  }
  combat.conditions = [...(combat.conditions ?? []), condition]
  return condition.id
}

/** Marks every member of a Group Friendly, or not: a Group is Friendly as a whole (ADR-0027). */
function setGroupFriendly(ctx: SessionContext, groupId: string, friendly: boolean) {
  for (const m of groupMembers(requireCombat(ctx).combatants, groupId)) setFlag(m as MonsterCombatant, 'friendly', friendly)
}

/** When a Condition or Effect Marker with this duration, set now, ends. */
export function turnBoundary(ctx: SessionContext, duration: TurnDuration): TurnBoundary {
  if (duration.at !== 'start' && duration.at !== 'end') throw new Error('A duration ends at the start or end of a turn')
  return boundaryAfter(requireCombat(ctx), combatantById(ctx, duration.combatantId).id, duration.at, duration.rounds)
}

function noticeById(ctx: SessionContext, id: string): ConcentrationNotice {
  const notice = requireCombat(ctx).concentrationNotices?.find((n) => n.id === id)
  if (!notice) throw new Error(`No Concentration notice with id ${id}`)
  return notice
}

/**
 * After a Token's HP changed by `damage` (0 or less: none): a Concentrating monster on 0 HP stops Concentrating; one
 * still standing that took damage has a Concentration save to make.
 */
function afterHpChange(ctx: SessionContext, tokenId: string, damage: number) {
  const combatant = combatantOfToken(ctx, tokenId)
  if (!combatant || !concentrationOf(ctx.prep().combat, combatant.id)) return
  const combat = requireCombat(ctx)
  if (tokenHp(ctx, anyToken(ctx.prep(), tokenId)).current <= 0) endConcentration(ctx, combatant.id)
  else if (damage > 0) {
    const notice: ConcentrationNotice = { id: ctx.newId('notice'), kind: 'save', combatantId: combatant.id, dc: concentrationSaveDc(damage) }
    combat.concentrationNotices = [...(combat.concentrationNotices ?? []), notice]
  }
}

/** Marks a Combatant Concentrating, replacing (and so ending) any mark it had; returns the new mark's id. */
function markConcentrating(ctx: SessionContext, combatantId: string, spell: string | undefined, ends: TurnBoundary | undefined): string {
  const combat = requireCombat(ctx)
  const name = spell?.trim()
  const mark: Concentration = { id: ctx.newId('concentration'), combatantId, ...(name ? { spell: name } : {}), ...(ends ? { ends } : {}) }
  endConcentration(ctx, combatantId)
  combat.concentration = [...(combat.concentration ?? []), mark]
  return mark.id
}

/**
 * After placing an Effect Marker from a concentration Spell: in Combat, its caster's Combatant is marked Concentrating
 * on it, and the marker is that Token's or PC's to offer for removal once the mark ends. Outside Combat nothing happens.
 */
export function concentrateOn(ctx: SessionContext, marker: EffectMarker, concentration: EffectMarkerInput['concentration']) {
  const caster = concentration && combatantOfCaster(ctx, concentration)
  if (!concentration || !caster) return
  if (caster.kind === 'pc') marker.casterPcId = caster.pcId
  else marker.casterTokenId = caster.tokenId
  const ends = concentration.rounds ? turnBoundary(ctx, { combatantId: caster.id, at: 'start', rounds: concentration.rounds }) : undefined
  markConcentrating(ctx, caster.id, marker.label, ends)
}

/**
 * Ends a Combatant's Concentrating mark, if it has one: its save notices go, and the Effect Markers its Token or PC cast are
 * offered for removal (nothing is removed by itself).
 */
function endConcentration(ctx: SessionContext, combatantId: string) {
  const combat = requireCombat(ctx)
  const mark = concentrationOf(ctx.prep().combat, combatantId)
  if (!mark) return
  setOrUnset(combat, 'concentration', combat.concentration!.filter((m) => m !== mark))
  offerCastMarkers(ctx, combat, mark)
}

/** After a Combatant's mark ended: drops its save notices and offers the Effect Markers its Token or PC cast, if any. */
export function offerCastMarkers(ctx: SessionContext, combat: Combat, mark: Concentration) {
  const notices = withoutSaves(combat.concentrationNotices ?? [], mark.combatantId)
  const c = combat.combatants.find((x) => x.id === mark.combatantId)
  const cast = (m: EffectMarker) => (c?.kind === 'monster' ? m.casterTokenId === c.tokenId : c?.kind === 'pc' && m.casterPcId === c.pcId)
  const markerIds = allMarkers(ctx.prep()).filter(cast).map((m) => m.id)
  if (markerIds.length) notices.push({ id: ctx.newId('notice'), kind: 'markers', combatantId: mark.combatantId, ...(mark.spell ? { spell: mark.spell } : {}), markerIds, markId: mark.id })
  setOrUnset(combat, 'concentrationNotices', notices)
}

/** Takes out monster Combatants whose Token was deleted (or Reverted away). */
export function dropCombatantsWithoutTokens(ctx: SessionContext) {
  const combat = ctx.prep().combat
  if (!combat) return
  const tokenIds = new Set(ctx.prep().maps.flatMap((m) => m.tokens).map((t) => t.id))
  for (const c of [...combat.combatants]) if (c.kind === 'monster' && !tokenIds.has(c.tokenId)) removeCombatant(ctx, c.id)
}

/** Sets or clears an optional `true` flag, so an unset one is never saved as false. */
function setFlag<T extends object, K extends keyof T>(owner: T, key: K, on: boolean) {
  if (on) owner[key] = true as T[K]
  else delete owner[key]
}

/** How many legendary actions a Stat Block takes per round (3 when left out), or null without legendary actions. */
export function legendaryPerRound(statBlock: Pick<StatBlock, 'legendaryActions' | 'legendaryActionsPerRound'>): number | null {
  return statBlock.legendaryActions?.length ? (statBlock.legendaryActionsPerRound ?? 3) : null
}

/** A whole-number initiative the DM gave, else null. */
function wholeOrNull(n: number | null | undefined): number | null {
  return typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : null
}

function lairActionText(name: string, text: string): { name: string; text: string } {
  if (!name.trim()) throw new Error('A lair action needs a name')
  return { name: name.trim(), text }
}

/** A new PC in the Project, and in the Combat if one is going on, placed by `initiative` (last, with none). */
function addPc(ctx: SessionContext, name: string, initiative: number | null): Pc {
  const pc: Pc = { id: ctx.newId('pc'), name: pcName(name) }
  ctx.prep().pcs.push(pc)
  const { combat } = ctx.prep()
  if (combat) addToCombat(ctx, combat, [], [pc.id], { initiatives: { [pc.id]: initiative } })
  return pc
}

function pcName(name: string): string {
  if (!name.trim()) throw new Error('A PC needs a name')
  return name.trim()
}

/**
 * After Next turn (`forward`), ends the Conditions and removes the Effect Markers whose duration has run out, and
 * names them in the notice; after Previous turn, brings back those that are no longer due and clears the notice.
 */
function stepDurations(ctx: SessionContext, combat: Combat, forward: boolean) {
  const conditions = stepTurnEnds(combat, forward, { live: combat.conditions ?? [], ended: combat.endedConditions ?? [] }, (c) => c.ends)
  // Effect Markers end on every Map: Combat carries across them (ADR-0029).
  const markerSteps = ctx.prep().maps.map((map) => ({ map, step: stepTurnEnds(combat, forward, { live: map.markers, ended: map.endedMarkers ?? [] }, (m) => m.expiry) }))
  const justEndedMarkers = markerSteps.flatMap(({ step }) => step.justEnded)
  const marks = stepTurnEnds(combat, forward, { live: combat.concentration ?? [], ended: combat.endedConcentration ?? [] }, (m) => m.ends)
  setOrUnset(combat, 'conditions', conditions.live)
  setOrUnset(combat, 'endedConditions', conditions.ended)
  // A mark brought back by Previous turn never stands beside one the DM set since: that Combatant keeps the newer one.
  const live = oneMarkEach(marks.live)
  setOrUnset(combat, 'concentration', live)
  setOrUnset(combat, 'endedConcentration', marks.ended.filter((m) => !live.includes(m)))
  for (const mark of marks.justEnded) offerCastMarkers(ctx, combat, mark)
  // A mark brought back takes back the removal offer its ending raised.
  setOrUnset(combat, 'concentrationNotices', withoutOffersOf(combat.concentrationNotices ?? [], live))
  for (const { map, step } of markerSteps) {
    map.markers = step.live
    setOrUnset(map, 'endedMarkers', step.ended)
  }
  // Instantaneous Effect Markers go without a notice.
  const notice = [...conditions.justEnded, ...marks.justEnded, ...justEndedMarkers.filter((m) => !m.expiry?.instantaneous)].map((x) => x.id)
  setOrUnset(combat, 'endedNotice', notice)
  // A drag of a marker that just went is over.
  if (justEndedMarkers.length) ctx.drag.shown = null
}
