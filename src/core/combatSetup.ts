// The Start combat screen (ADR-0015, ADR-0016): who takes part, their initiatives (monsters pre-rolled, PCs typed),
// Groups and the Lair, in initiative order, set up before Begin turns it into one `startCombat` command. Pure rules; the
// dialog keeps the state.
import { compareInitiativeKeys, initiativeModifier, insertAfterLast, LAIR_INITIATIVE, LAIR_NAME, LAIR_ORDER_KEY, type InitiativeKey } from './combat'
import { moveBlock, type Drop, type Dragged } from './dragOrder'
import { groupInitiativeModifier, groupMembers, groupsKept, groupSummary, rollGroupInitiative, type GroupSummary } from './groups'
import type { StatBlock } from './library'
import type { Command } from './types'

/** What the screen needs to know of a Token. */
export interface SetupTokenInput {
  id: string
  name: string
  statBlock: Pick<StatBlock, 'name' | 'abilities' | 'initiativeBonus' | 'lairActions'>
  /** Unset: its Stat Block's full HP. */
  hp?: { current: number }
}

export interface CombatSetupInput {
  /** Every Token of the Project, in the order the Combat Tracker lists them. */
  tokens: SetupTokenInput[]
  pcs: { id: string; name: string }[]
  /** How many lair actions the Project itself has; any bring in the Lair. */
  projectLairActions: number
}

export interface SetupRow {
  kind: 'monster' | 'pc' | 'lair'
  /** The Token's or PC's id; `LAIR_ORDER_KEY` for the Lair, which is also how Begin's `order` names it. */
  id: string
  name: string
  takesPart: boolean
  /**
   * A monster's pre-rolled (or typed) initiative; a PC's typed one, null until then; the Lair's 20. A Group member's is
   * its Group's.
   */
  initiative: number | null
  /** A monster's initiative modifier (bonus, else Dex), added to each roll; null for a PC or the Lair. */
  modifier: number | null
  /** Its Stat Block's name, for a Group's default name; null for a PC or the Lair. */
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
  /** Top to bottom, as the screen shows them; a Group's members stand together. The Lair's row is always here. */
  rows: SetupRow[]
  /** The Project has lair actions of its own. */
  projectLair: boolean
  groups: SetupGroup[]
  /** Counts the Groups made, for their ids. */
  groupCount: number
}

/** A Group as the screen shows it. */
export type SetupGroupView = GroupSummary

/** One line of the screen: a Group header, its members just below it, then the rows not in a Group, in row order. */
export type SetupLine = { kind: 'group'; group: SetupGroupView } | { kind: 'row'; row: SetupRow; inGroup: boolean }

type Roll = () => number

/**
 * The screen as it opens: every Token but a Dead one (0 HP, #269), every PC and the Lair takes part, monsters rolled d20 + initiative modifier, PCs
 * empty, sorted highest first (ADR-0016).
 */
export function newCombatSetup(input: CombatSetupInput, rollD20: Roll): CombatSetup {
  const rows: SetupRow[] = [
      ...input.tokens.map((t): SetupRow => {
        const modifier = initiativeModifier(t.statBlock)
        const monster = { kind: 'monster' as const, id: t.id, name: t.name, takesPart: (t.hp?.current ?? 1) > 0, statBlockName: t.statBlock.name }
        return { ...monster, initiative: rollD20() + modifier, modifier, hasLairActions: !!t.statBlock.lairActions?.length, groupId: null }
      }),
      ...input.pcs.map(pcRow),
    { kind: 'lair', id: LAIR_ORDER_KEY, name: LAIR_NAME, takesPart: true, initiative: LAIR_INITIATIVE, modifier: null, statBlockName: null, hasLairActions: false, groupId: null },
  ]
  return {
    rows: [...rows].sort((a, b) => compareBlocks([a], [b])),
    projectLair: input.projectLairActions > 0,
    groups: [],
    groupCount: 0,
  }
}

function pcRow(p: { id: string; name: string }): SetupRow {
  return { kind: 'pc', id: p.id, name: p.name, takesPart: true, initiative: null, modifier: null, statBlockName: null, hasLairActions: false, groupId: null }
}

/**
 * Negative when block `a` (a row alone, or a Group's members) goes above `b`, by `compareInitiativeKeys`: higher
 * initiative (none sorts last), then PCs before monsters (the Lair loses every tie), then the higher initiative
 * modifier (a Group's: its members' average, as it rolled). Zero for a full tie.
 */
function compareBlocks(a: SetupRow[], b: SetupRow[]): number {
  return compareInitiativeKeys(blockKey(a), blockKey(b))
}

function blockKey(block: SetupRow[]): InitiativeKey {
  return { initiative: block[0].initiative, kind: block[0].kind, modifier: blockModifier(block) }
}

function blockModifier(block: SetupRow[]): number {
  return block[0].modifier === null ? 0 : groupInitiativeModifier(modifiers(block))
}

/** The rows as blocks: each Group's members together at its first member's place, every other row alone. */
function blocks(rows: SetupRow[]): SetupRow[][] {
  const out: SetupRow[][] = []
  const shown = new Set<string>()
  for (const r of rows) {
    if (!r.groupId) out.push([r])
    else if (!shown.has(r.groupId)) {
      shown.add(r.groupId)
      out.push(groupMembers(rows, r.groupId))
    }
  }
  return out
}

/**
 * Moves row `id` (with its Group, when it is in one) to its place by initiative: just below the last block that goes
 * above it or ties with it. Every other row keeps its place (ADR-0016), so the dialog calls this when the DM leaves
 * the row's box, not on each keystroke.
 */
export function placeSetupRow(setup: CombatSetup, id: string): CombatSetup {
  const { groupId } = row(setup, id)
  const all = blocks(setup.rows)
  const moved = all.find((b) => b.some((r) => r.id === id) || (groupId !== null && b[0].groupId === groupId))!
  const rest = all.filter((b) => b !== moved)
  return { ...setup, rows: insertAfterLast(rest, [moved], (b) => compareBlocks(b, moved) <= 0).flat() }
}

/**
 * The DM leaves row `id`'s initiative box (Tab, Enter or a click elsewhere), which held `initiativeOnEntering` when it
 * got focus: the row moves to its place (`placeSetupRow`) only if its initiative changed since, so passing through a
 * box keeps a dragged order (ADR-0016).
 */
export function leaveSetupBox(setup: CombatSetup, id: string, initiativeOnEntering: number | null): CombatSetup {
  return row(setup, id).initiative === initiativeOnEntering ? setup : placeSetupRow(setup, id)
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
  const kept = groupsKept(setup.groups, setup.rows)
  if (kept.length === setup.groups.length) return setup
  const keptIds = new Set(kept.map((g) => g.id))
  return { ...setup, groups: kept, rows: setup.rows.map((r) => (r.groupId && !keptIds.has(r.groupId) ? { ...r, groupId: null } : r)) }
}

/**
 * A PC just added to the Project from this screen's Add PC box (ADR-0016): it takes part, with no initiative yet, so it
 * goes below every row that has one.
 */
export function addSetupPc(setup: CombatSetup, pc: { id: string; name: string }): CombatSetup {
  if (setup.rows.some((r) => r.id === pc.id)) throw new Error(`${pc.name} is already on the list`)
  return placeSetupRow({ ...setup, rows: [...setup.rows, pcRow(pc)] }, pc.id)
}

/** Ticks or unticks "takes part". An unticked monster leaves its Group. */
export function setTakesPart(setup: CombatSetup, id: string, takesPart: boolean): CombatSetup {
  row(setup, id)
  return tidy({ ...setup, rows: setup.rows.map((r) => (r.id === id ? { ...r, takesPart, groupId: takesPart ? r.groupId : null } : r)) })
}

/**
 * The DM types an initiative; null (a cleared box) only for a PC. A Group member's sets the whole Group's. The row
 * stays where it is until `placeSetupRow`. The Lair's stays 20.
 */
export function setSetupInitiative(setup: CombatSetup, id: string, initiative: number | null): CombatSetup {
  const r = row(setup, id)
  if (r.kind === 'lair') throw new Error(`The Lair joins at initiative ${LAIR_INITIATIVE}`)
  if (initiative === null ? r.kind !== 'pc' : !Number.isInteger(initiative)) throw new Error('Initiative must be a whole number')
  return withRowOrGroup(setup, id, { initiative })
}

/**
 * Rolls a monster's initiative again; a Group member's rolls its Group's once, as a new Group does. The row (or Group)
 * moves to its new place at once: there is no box to leave.
 */
export function rerollSetup(setup: CombatSetup, id: string, rollD20: Roll): CombatSetup {
  const r = row(setup, id)
  if (r.modifier === null) throw new Error('Only a monster is rolled')
  const members = r.groupId ? groupMembers(setup.rows, r.groupId) : [r]
  return placeSetupRow(withRowOrGroup(setup, id, { initiative: rollGroupInitiative(modifiers(members), rollD20) }), id)
}

function modifiers(members: SetupRow[]): number[] {
  return members.map((m) => m.modifier ?? 0)
}

/**
 * Joins two or more ticked monsters into a new Group, taking them out of any Group they were in. It rolls once: d20 +
 * the average of their initiative modifiers, rounded up (ADR-0015). The Group goes to its place by that roll, as one
 * block; the Groups its members left keep theirs.
 */
export function groupSetupRows(setup: CombatSetup, ids: string[], rollD20: Roll): CombatSetup {
  const members = [...new Set(ids)].map((id) => row(setup, id))
  if (members.some((m) => m.kind !== 'monster')) throw new Error('Only monsters go in a Group')
  if (members.some((m) => !m.takesPart)) throw new Error('Only monsters that take part go in a Group')
  if (members.length < 2) throw new Error('A Group needs two or more monsters')
  const groupCount = setup.groupCount + 1
  const group: SetupGroup = { id: `setup-group-${groupCount}` }
  const initiative = rollGroupInitiative(modifiers(members), rollD20)
  const memberIds = new Set(members.map((m) => m.id))
  const grouped = tidy({
    ...setup,
    groupCount,
    groups: [...setup.groups, group],
    rows: setup.rows.map((r) => (memberIds.has(r.id) ? { ...r, groupId: group.id, initiative } : r)),
  })
  return placeSetupRow(grouped, members[0].id)
}

/** The rows the screen shows, top to bottom, for the drag rule (`planDrag`, ADR-0018). */
export function setupDragRows(setup: CombatSetup): SetupRow[] {
  return setupLines(setup).flatMap((l) => (l.kind === 'row' ? [l.row] : []))
}

/**
 * Drops a dragged row or Group where its gap was (ADR-0018), `drop` counted over `setupDragRows`: only the order changes,
 * never an initiative, except that a monster landing in a Group takes the Group's. A member landing outside its Group
 * leaves it there. A Group moves as one block.
 */
export function dropSetupRow(setup: CombatSetup, dragged: Dragged, drop: Drop): CombatSetup {
  const moved = 'rowId' in dragged ? (r: SetupRow) => r.id === dragged.rowId : (r: SetupRow) => r.groupId === dragged.groupId
  // Anchored to the shown row just above the gap (at the top: just below), so a row the screen hides (the Lair, until
  // it joins) never ends up between a Group's members.
  const shown = setupDragRows(setup).filter((r) => !moved(r))
  const after = drop.toIndex > 0 ? (shown[drop.toIndex - 1]?.id ?? null) : null
  const first = shown[0]?.id ?? null
  let rows = setup.rows
  if ('rowId' in dragged) {
    const r = row(setup, dragged.rowId)
    if (drop.groupId !== r.groupId) {
      if (drop.groupId && r.kind !== 'monster') throw new Error('Only monsters join a Group')
      const initiative = drop.groupId ? groupMembers(rows, drop.groupId)[0].initiative : r.initiative
      rows = rows.map((x) => (x.id === r.id ? { ...x, groupId: drop.groupId, initiative } : x))
    }
  }
  const rest = rows.filter((r) => !moved(r))
  const toIndex = after !== null ? rest.findIndex((r) => r.id === after) + 1 : first !== null ? rest.findIndex((r) => r.id === first) : 0
  return tidy({ ...setup, rows: moveBlock(rows, moved, toIndex, (r) => r.groupId) })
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
  return groupSummary(group, groupMembers(setup.rows, group.id), (m) => m.statBlockName ?? m.name)
}

/**
 * The screen's lines, top to bottom: each Group's header at its first member's place, with its members below it. The
 * Lair's row only while `setupLairShown`.
 */
export function setupLines(setup: CombatSetup): SetupLine[] {
  const lairShown = setupLairShown(setup)
  return blocks(setup.rows).flatMap((block): SetupLine[] => {
    const { groupId } = block[0]
    if (block[0].kind === 'lair' && !lairShown) return []
    if (!groupId) return [{ kind: 'row', row: block[0], inGroup: false }]
    const group = groupView(setup, setup.groups.find((g) => g.id === groupId)!)
    return [{ kind: 'group', group }, ...block.map((m): SetupLine => ({ kind: 'row', row: m, inGroup: true }))]
  })
}

/** The Lair's row shows when the Lair would join: a ticked Token or the Project brings lair actions. */
export function setupLairShown(setup: CombatSetup): boolean {
  return setup.projectLair || setup.rows.some((r) => r.takesPart && r.hasLairActions)
}

/** How many ticked PCs have no initiative yet; Begin still works, and they sort last in the tracker (ADR-0016). */
export function setupPcsWithoutInitiative(setup: CombatSetup): number {
  return setup.rows.filter((r) => r.kind === 'pc' && r.takesPart && r.initiative === null).length
}

/**
 * What Begin dispatches: the ticked Tokens and PCs with their initiatives, the Groups and the Lair, and `order`: the
 * ticked rows top to bottom as the screen shows them (the Lair's as `LAIR_ORDER_KEY`, while it joins), so Combat starts in the
 * order the DM dragged them into (ADR-0016).
 */
export function startCombatCommand(setup: CombatSetup): Extract<Command, { type: 'startCombat' }> {
  const ticked = setup.rows.filter((r) => r.takesPart)
  const alone = ticked.filter((r) => !r.groupId)
  const initiatives: Record<string, number> = {}
  for (const r of alone) if (r.kind !== 'lair' && r.initiative !== null) initiatives[r.id] = r.initiative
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
    lair: row(setup, LAIR_ORDER_KEY).takesPart,
    order: setupLines(setup).flatMap((l) => (l.kind === 'row' && l.row.takesPart ? [l.row.id] : [])),
  }
}
