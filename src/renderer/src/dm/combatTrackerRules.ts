// The Combat Tracker's rules (ADR-0015): when it is open, what its rows show, and how the detail window sits beside
// it. The components in CombatTracker.tsx and DetailWindow.tsx only draw what these say.
import { sixSaves, type Hp, type Save } from '../../../core/combat'
import type { Dragged, DragRow, Drop } from '../../../core/dragOrder'
import type { CombatantView, Command, DmScreenModel, GroupView, PcView, TokenView } from '../../../core/types'
import { clickToSelect, type ClickModifiers } from './multiSelect'
import { isCombatantSelected, selectCombatant, selectedTokenIds, selectToken, type Selection } from './selectTool'

/** Whether the Combat Tracker is open, and whether the DM closed it, which keeps it closed until they open it again. */
export interface TrackerVisibility {
  open: boolean
  closedByDm: boolean
}

/** What the open/close rules look at in a DM Screen model. */
export interface TrackerModelFacts {
  tokenCount: number
}

export const initialTrackerVisibility: TrackerVisibility = { open: false, closedByDm: false }

/**
 * The Combat Tracker after a new model: it opens by itself once there is a Token, unless the DM closed it. Combat
 * coming back by Undo or Redo does not open it; only Start combat does ({@link openTracker}).
 */
export function trackerAfterModel(state: TrackerVisibility, now: TrackerModelFacts): TrackerVisibility {
  if (!state.open && !state.closedByDm && now.tokenCount > 0) return openTracker()
  return state
}

/** Opens the Combat Tracker: T on a closed one, and Start combat, which opens it even after the DM closed it. */
export function openTracker(): TrackerVisibility {
  return { open: true, closedByDm: false }
}

/** The close button. */
export function closeTracker(): TrackerVisibility {
  return { open: false, closedByDm: true }
}

/** One row of the Combat Tracker: a Token, a PC, or (during Combat) the Lair. */
export interface TrackerRow {
  /** Stable across Combat starting and ending: `token:<id>`, `pc:<id>` or `lair:<combatant id>`. */
  key: string
  kind: CombatantView['kind']
  name: string
  tokenId: string | null
  pcId: string | null
  /** The Token, for a monster row. */
  token: TokenView | null
  /** Its Combatant while it is in the Combat, else null. */
  combatant: CombatantView | null
  /** Shown during Combat only: null outside it and for rows not in the turn order. */
  initiative: number | null
  /** Its turn is being taken. */
  active: boolean
  /** Highlighted as the turn being taken: its own, or its Group's (ADR-0015). */
  inActiveTurn: boolean
  /** The Group it is in during Combat, else null. */
  group: GroupView | null
  /** The first member of its Group, which the Group's header row goes above. */
  firstInGroup: boolean
  dead: boolean
  /** A monster's; null for PCs and the Lair, whose numbers the app does not keep. */
  ac: number | null
  hp: Hp | null
  saves: Save[] | null
  /** A PC row's PC, for its colour (ADR-0027); null for monsters and the Lair. */
  pc: PcView | null
}

/** What the Combat Tracker lists from a DM Screen model. */
export type TrackerModel = Pick<DmScreenModel, 'tokens' | 'pcs' | 'combat'>

/** Where a row stands in the Groups: its Group, whether it opens it, and whether its turn (or its Group's) is on. */
function groupFacts(combatant: CombatantView | null, groups: GroupView[]): Pick<TrackerRow, 'group' | 'firstInGroup' | 'inActiveTurn'> {
  const group = groups.find((g) => g.id === combatant?.groupId) ?? null
  return { group, firstInGroup: !!group && group.memberIds[0] === combatant?.id, inActiveTurn: !!combatant?.active || !!group?.active }
}

/**
 * A row: a monster's (with its Token, or without when the Token is on another Map: then its HP, AC and saves come from
 * its Combatant) or a PC's or the Lair's (`token` null, so no AC, HP or saves).
 */
function row(key: string, kind: TrackerRow['kind'], name: string, ids: Pick<TrackerRow, 'tokenId' | 'pcId'>, token: TokenView | null, combatant: CombatantView | null, groups: GroupView[] = [], pc: PcView | null = null): TrackerRow {
  const statBlock = token?.statBlock ?? combatant?.statBlock ?? null
  return {
    ...groupFacts(combatant, groups),
    key,
    kind,
    name,
    ...ids,
    token,
    combatant,
    initiative: combatant?.initiative ?? null,
    active: combatant?.active ?? false,
    dead: combatant?.dead ?? false,
    ac: statBlock?.ac ?? null,
    hp: token?.hp ?? combatant?.hp ?? null,
    saves: statBlock ? sixSaves(statBlock) : null,
    pc,
  }
}

function tokenRow(token: TokenView, combatant: CombatantView | null, groups: GroupView[] = []): TrackerRow {
  return row(`token:${token.id}`, 'monster', token.name, { tokenId: token.id, pcId: null }, token, combatant, groups)
}

function otherRow(key: string, kind: TrackerRow['kind'], name: string, pcId: string | null, combatant: CombatantView | null, pc: PcView | null = null): TrackerRow {
  return row(key, kind, name, { tokenId: null, pcId }, null, combatant, [], pc)
}

/**
 * The Combat Tracker's rows (ADR-0015). Outside Combat: every Token in the Project, then the PCs. During Combat: the
 * turn order, then in `notInCombat` the Tokens and PCs that are not in it.
 */
export function trackerRows(model: TrackerModel): { rows: TrackerRow[]; notInCombat: TrackerRow[] } {
  const pcRow = (pc: PcView, combatant: CombatantView | null) => otherRow(`pc:${pc.id}`, 'pc', pc.name, pc.id, combatant, pc)
  const { combat } = model
  if (!combat) return { rows: [...model.tokens.map((t) => tokenRow(t, null)), ...model.pcs.map((p) => pcRow(p, null))], notInCombat: [] }
  const rows = combat.combatants.flatMap((c): TrackerRow[] => {
    if (c.kind === 'lair') return [otherRow(`lair:${c.id}`, 'lair', c.name, null, c)]
    if (c.kind === 'pc') {
      const pc = model.pcs.find((p) => p.id === c.pcId)
      return [pc ? pcRow(pc, c) : otherRow(`pc:${c.pcId}`, 'pc', c.name, c.pcId, c)]
    }
    const token = model.tokens.find((t) => t.id === c.tokenId)
    if (token) return [tokenRow(token, c, combat.groups)]
    // Its Token is on another Map (ADR-0029): still listed, from its Combatant; choosing it opens that Map.
    return c.tokenId ? [row(`token:${c.tokenId}`, 'monster', c.name, { tokenId: c.tokenId, pcId: null }, null, c, combat.groups)] : []
  })
  const notInCombat = [...model.tokens.filter((t) => !t.combatantId).map((t) => tokenRow(t, null)), ...model.pcs.filter((p) => !p.inCombat).map((p) => pcRow(p, null))]
  return { rows, notInCombat }
}

/**
 * A click on a row: selects its Token (as a click on the Map does), its PC, or the Lair. Ctrl/Shift-click on a monster
 * row (ADR-0015) selects several monster rows, from `selection`, over `rows` (in their order), to Group them; the
 * detail window shows the row clicked.
 */
export function selectRow(row: TrackerRow, selection?: Selection, rows: TrackerRow[] = [], modifiers?: ClickModifiers): Selection {
  const single = selectCombatant({ id: row.combatant?.id ?? '', tokenId: row.tokenId, pcId: row.pcId })
  if (!row.tokenId || !selection || !modifiers || (!modifiers.toggle && !modifiers.range)) return single
  const before = { keys: selectedTokenIds(selection), anchor: selection.anchorTokenId ?? selection.tokenId ?? null }
  const order = rows.flatMap((r) => (r.tokenId ? [r.tokenId] : []))
  const { keys, anchor } = clickToSelect(before, row.tokenId, order, modifiers)
  const shown = keys.includes(row.tokenId) || keys.length === 0 ? row.tokenId : keys.at(-1)!
  return { ...selectToken(shown), ...(keys.length > 1 ? { tokenIds: keys } : {}), ...(anchor ? { anchorTokenId: anchor } : {}) }
}

/** Whether a row is selected: its Token (one of several, too), its PC, or the Lair Combatant. */
export function isRowSelected(selection: Selection, row: TrackerRow): boolean {
  if (row.tokenId && selection.tokenIds?.includes(row.tokenId)) return true
  return isCombatantSelected(selection, { id: row.combatant?.id ?? '', tokenId: row.tokenId, pcId: row.pcId })
}

/**
 * The monster Combatants the Group button (G) would join, in turn order: those of the selected Tokens, when two or more
 * are selected during Combat; else none.
 */
export function groupableCombatants(model: TrackerModel, selection: Selection): string[] {
  const tokenIds = new Set(selection.tokenIds ?? [])
  const ids = (model.combat?.combatants ?? []).filter((c) => c.kind === 'monster' && c.tokenId && tokenIds.has(c.tokenId)).map((c) => c.id)
  return ids.length >= 2 ? ids : []
}

/** The turn order's rows for the drag rule (`planDrag`, ADR-0018): each Combatant with its Group. */
export function turnOrderDragRows(rows: TrackerRow[]): DragRow[] {
  return rows.flatMap((r) => (r.combatant ? [{ id: r.combatant.id, kind: r.kind, groupId: r.combatant.groupId }] : []))
}

/**
 * What a drop in the turn order dispatches (ADR-0018): a dragged Group moves as one block; a dragged row lands in the
 * Group its gap was inside, or in none, which takes a member out of its Group.
 */
export function dropCommand(dragged: Dragged, drop: Drop): Command {
  if ('groupId' in dragged) return { type: 'moveGroup', groupId: dragged.groupId, toIndex: drop.toIndex }
  return { type: 'moveCombatant', combatantId: dragged.rowId, toIndex: drop.toIndex, groupId: drop.groupId }
}

/** What the detail window shows: the selected Token, PC or Lair, with its Combatant during Combat. */
export type DetailView =
  | { kind: 'token'; token: TokenView; combatant: CombatantView | null }
  | { kind: 'pc'; pc: PcView; combatant: CombatantView | null }
  | { kind: 'lair'; combatant: CombatantView }

/** The detail window for the selection (ADR-0015), or null to close it: nothing it shows is selected. */
export function detailView(model: TrackerModel, selection: Selection): DetailView | null {
  const combatants = model.combat?.combatants ?? []
  const token = selection.tokenId ? model.tokens.find((t) => t.id === selection.tokenId) : undefined
  if (token) return { kind: 'token', token, combatant: combatants.find((c) => c.tokenId === token.id) ?? null }
  const pc = selection.pcId ? model.pcs.find((p) => p.id === selection.pcId) : undefined
  if (pc) return { kind: 'pc', pc, combatant: combatants.find((c) => c.pcId === pc.id) ?? null }
  const lair = selection.combatantId ? combatants.find((c) => c.id === selection.combatantId && c.kind === 'lair') : undefined
  return lair ? { kind: 'lair', combatant: lair } : null
}

/** The narrowest the Map gets for the detail window; past that the window floats over it. */
export const MIN_MAP_WIDTH = 400

/**
 * Whether the detail window floats over the Map's left edge instead of pushing it: when docking it would leave the Map
 * narrower than {@link MIN_MAP_WIDTH}. `space` is the width the Map and a docked detail window share.
 */
export function detailWindowFloats(space: number, detailWidth: number): boolean {
  return space - detailWidth < MIN_MAP_WIDTH
}

/** T: opens a closed Combat Tracker, closes an open one as its close button does. */
export function toggleTracker(state: TrackerVisibility): TrackerVisibility {
  return state.open ? closeTracker() : openTracker()
}
