// The Start combat screen (ADR-0015): who takes part, their initiatives (monsters pre-rolled, PCs typed), Groups and the
// Lair, set up before Begin turns it into one `startCombat` command. Pure rules; the dialog keeps the state.
import { initiativeModifier } from './combat'
import { defaultGroupName, groupInitiativeModifier } from './groups'
import type { StatBlock } from './library'
import type { Command } from './types'

/** What the screen needs to know of a Token. */
export interface SetupTokenInput {
  id: string
  name: string
  statBlock: Pick<StatBlock, 'name' | 'abilities' | 'initiativeBonus' | 'lairActions'>
}

export interface CombatSetupInput {
  /** Every Token of the Project, in the order the Combat Tracker lists them. */
  tokens: SetupTokenInput[]
  pcs: { id: string; name: string }[]
  /** How many lair actions the Project itself has; any bring in the Lair. */
  projectLairActions: number
}

export interface SetupRow {
  kind: 'monster' | 'pc'
  /** The Token's or PC's id. */
  id: string
  name: string
  takesPart: boolean
  /** A monster's pre-rolled (or typed) initiative; a PC's typed one, null until then. A Group member's is its Group's. */
  initiative: number | null
  /** A monster's initiative modifier (bonus, else Dex), added to each roll; null for a PC. */
  modifier: number | null
  /** Its Stat Block's name, for a Group's default name; null for a PC. */
  statBlockName: string | null
  /** Its Stat Block has lair actions, so it brings in the Lair. */
  hasLairActions: boolean
  /** The Group it is in on this screen; null: none. Monsters only. */
  groupId: string | null
}

/** A Group made on this screen; its members are the rows with its id, and share one initiative. */
export interface SetupGroup {
  id: string
  /** Set once the DM renames it. */
  name?: string
}

export interface CombatSetup {
  rows: SetupRow[]
  /** The Lair checkbox; it only counts while `setupLairShown`. */
  lair: boolean
  /** The Project has lair actions of its own. */
  projectLair: boolean
  groups: SetupGroup[]
  /** Counts the Groups made, for their ids. */
  groupCount: number
}

/** A Group as the screen shows it. */
export interface SetupGroupView {
  id: string
  name: string
  defaultName: string
  initiative: number
  memberIds: string[]
}

/** One line of the screen: a Group header, its members just below it, then the rows not in a Group, in row order. */
export type SetupLine = { kind: 'group'; group: SetupGroupView } | { kind: 'row'; row: SetupRow; inGroup: boolean }

type Roll = () => number

/** The screen as it opens: every Token and PC takes part, monsters rolled d20 + initiative modifier, PCs empty. */
export function newCombatSetup(input: CombatSetupInput, rollD20: Roll): CombatSetup {
  return {
    rows: [
      ...input.tokens.map((t): SetupRow => {
        const modifier = initiativeModifier(t.statBlock)
        const monster = { kind: 'monster' as const, id: t.id, name: t.name, takesPart: true, statBlockName: t.statBlock.name }
        return { ...monster, initiative: rollD20() + modifier, modifier, hasLairActions: !!t.statBlock.lairActions?.length, groupId: null }
      }),
      ...input.pcs.map((p): SetupRow => ({ kind: 'pc', id: p.id, name: p.name, takesPart: true, initiative: null, modifier: null, statBlockName: null, hasLairActions: false, groupId: null })),
    ],
    lair: true,
    projectLair: input.projectLairActions > 0,
    groups: [],
    groupCount: 0,
  }
}

function row(setup: CombatSetup, id: string): SetupRow {
  const r = setup.rows.find((x) => x.id === id)
  if (!r) throw new Error(`No row for ${id}`)
  return r
}

/** Sets `change` on the row, or on every member of its Group when it is in one. */
function withRowOrGroup(setup: CombatSetup, id: string, change: Partial<SetupRow>): CombatSetup {
  const { groupId } = row(setup, id)
  return { ...setup, rows: setup.rows.map((r) => (r.id === id || (groupId && r.groupId === groupId) ? { ...r, ...change } : r)) }
}

/** Ends the Groups left with fewer than two members; their last member keeps the initiative. */
function tidy(setup: CombatSetup): CombatSetup {
  const ended = setup.groups.filter((g) => setup.rows.filter((r) => r.groupId === g.id).length < 2).map((g) => g.id)
  if (ended.length === 0) return setup
  return {
    ...setup,
    groups: setup.groups.filter((g) => !ended.includes(g.id)),
    rows: setup.rows.map((r) => (r.groupId && ended.includes(r.groupId) ? { ...r, groupId: null } : r)),
  }
}

/** Ticks or unticks "takes part". An unticked monster leaves its Group. */
export function setTakesPart(setup: CombatSetup, id: string, takesPart: boolean): CombatSetup {
  row(setup, id)
  return tidy({ ...setup, rows: setup.rows.map((r) => (r.id === id ? { ...r, takesPart, groupId: takesPart ? r.groupId : null } : r)) })
}

/** The DM types an initiative; null (a cleared box) only for a PC. A Group member's sets the whole Group's. */
export function setSetupInitiative(setup: CombatSetup, id: string, initiative: number | null): CombatSetup {
  const r = row(setup, id)
  if (initiative === null ? r.kind !== 'pc' : !Number.isInteger(initiative)) throw new Error('Initiative must be a whole number')
  return withRowOrGroup(setup, id, { initiative })
}

/** Rolls a monster's initiative again; a Group member's rolls its Group's once, as a new Group does. */
export function rerollSetup(setup: CombatSetup, id: string, rollD20: Roll): CombatSetup {
  const r = row(setup, id)
  if (r.modifier === null) throw new Error('Only a monster is rolled')
  const members = r.groupId ? setup.rows.filter((x) => x.groupId === r.groupId) : [r]
  return withRowOrGroup(setup, id, { initiative: rollD20() + groupOrOwnModifier(members) })
}

function groupOrOwnModifier(members: SetupRow[]): number {
  const mods = members.map((m) => m.modifier ?? 0)
  return mods.length === 1 ? mods[0] : groupInitiativeModifier(mods)
}

/**
 * Joins two or more ticked monsters into a new Group, taking them out of any Group they were in. It rolls once: d20 +
 * the average of their initiative modifiers, rounded up (ADR-0015).
 */
export function groupSetupRows(setup: CombatSetup, ids: string[], rollD20: Roll): CombatSetup {
  const members = [...new Set(ids)].map((id) => row(setup, id))
  if (members.some((m) => m.kind !== 'monster')) throw new Error('Only monsters go in a Group')
  if (members.some((m) => !m.takesPart)) throw new Error('Only monsters that take part go in a Group')
  if (members.length < 2) throw new Error('A Group needs two or more monsters')
  const groupCount = setup.groupCount + 1
  const group: SetupGroup = { id: `setup-group-${groupCount}`}
  const initiative = rollD20() + groupOrOwnModifier(members)
  const memberIds = new Set(members.map((m) => m.id))
  return tidy({
    ...setup,
    groupCount,
    groups: [...setup.groups, group],
    rows: setup.rows.map((r) => (memberIds.has(r.id) ? { ...r, groupId: group.id, initiative } : r)),
  })
}

/** Ends a Group; its members keep its initiative. */
export function ungroupSetup(setup: CombatSetup, groupId: string): CombatSetup {
  return {
    ...setup,
    groups: setup.groups.filter((g) => g.id !== groupId),
    rows: setup.rows.map((r) => (r.groupId === groupId ? { ...r, groupId: null } : r)),
  }
}

/** Names a Group; an empty name goes back to the one made from its Stat Blocks. */
export function renameSetupGroup(setup: CombatSetup, groupId: string, name: string): CombatSetup {
  const trimmed = name.trim()
  return { ...setup, groups: setup.groups.map((g) => (g.id === groupId ? { id: g.id, ...(trimmed ? { name: trimmed } : {}) } : g)) }
}

function groupView(setup: CombatSetup, group: SetupGroup): SetupGroupView {
  const members = setup.rows.filter((r) => r.groupId === group.id)
  const defaultName = defaultGroupName(members.map((m) => m.statBlockName ?? m.name))
  return { id: group.id, name: group.name ?? defaultName, defaultName, initiative: members[0].initiative ?? 0, memberIds: members.map((m) => m.id) }
}

/** The screen's lines: each Group's header at its first member's place, with its members below it. */
export function setupLines(setup: CombatSetup): SetupLine[] {
  const lines: SetupLine[] = []
  const shown = new Set<string>()
  for (const r of setup.rows) {
    if (!r.groupId) lines.push({ kind: 'row', row: r, inGroup: false })
    else if (!shown.has(r.groupId)) {
      shown.add(r.groupId)
      const group = groupView(setup, setup.groups.find((g) => g.id === r.groupId)!)
      lines.push({ kind: 'group', group })
      for (const m of setup.rows.filter((x) => x.groupId === r.groupId)) lines.push({ kind: 'row', row: m, inGroup: true })
    }
  }
  return lines
}

/** The Lair checkbox shows when the Lair would join: a ticked Token or the Project brings lair actions. */
export function setupLairShown(setup: CombatSetup): boolean {
  return setup.projectLair || setup.rows.some((r) => r.takesPart && r.hasLairActions)
}

export function setSetupLair(setup: CombatSetup, lair: boolean): CombatSetup {
  return { ...setup, lair }
}

/** What Begin dispatches: the ticked Tokens and PCs with their initiatives, the Groups and the Lair. */
export function startCombatCommand(setup: CombatSetup): Extract<Command, { type: 'startCombat' }> {
  const ticked = setup.rows.filter((r) => r.takesPart)
  const alone = ticked.filter((r) => !r.groupId)
  const initiatives: Record<string, number> = {}
  for (const r of alone) if (r.initiative !== null) initiatives[r.id] = r.initiative
  const groups = setup.groups.map((g) => {
    const view = groupView(setup, g)
    return { tokenIds: view.memberIds, ...(g.name ? { name: g.name } : {}), initiative: view.initiative }
  })
  return {
    type: 'startCombat',
    tokenIds: alone.filter((r) => r.kind === 'monster').map((r) => r.id),
    pcIds: ticked.filter((r) => r.kind === 'pc').map((r) => r.id),
    groups,
    initiatives,
    lair: setup.lair,
  }
}
