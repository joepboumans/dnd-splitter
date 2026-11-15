// The Combat Tracker's rules (ADR-0015): when it is open, what its rows show, and how the detail window sits beside
// it. The components in CombatTracker.tsx and DetailWindow.tsx only draw what these say.
import { sixSaves, type Hp, type Save } from '../../../core/combat'
import type { CombatantView, DmScreenModel, PcView, TokenView } from '../../../core/types'
import { isCombatantSelected, selectCombatant, type Selection } from './selectTool'

/** Whether the Combat Tracker is open, and whether the DM closed it, which keeps it closed until they open it again. */
export interface TrackerVisibility {
  open: boolean
  closedByDm: boolean
}

/** What the open/close rules look at in a DM Screen model. */
export interface TrackerModelFacts {
  tokenCount: number
  inCombat: boolean
}

export const initialTrackerVisibility: TrackerVisibility = { open: false, closedByDm: false }

/**
 * The Combat Tracker after a new model (`before` is the last one, null for the first): Combat starting always opens
 * it; otherwise it opens by itself once there is a Token, unless the DM closed it.
 */
export function trackerAfterModel(state: TrackerVisibility, before: TrackerModelFacts | null, now: TrackerModelFacts): TrackerVisibility {
  if (now.inCombat && !before?.inCombat) return { open: true, closedByDm: false }
  if (!state.open && !state.closedByDm && now.tokenCount > 0) return { open: true, closedByDm: false }
  return state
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
  active: boolean
  dead: boolean
  /** A monster's; null for PCs and the Lair, whose numbers the app does not keep. */
  ac: number | null
  hp: Hp | null
  saves: Save[] | null
}

/** What the Combat Tracker lists from a DM Screen model. */
export type TrackerModel = Pick<DmScreenModel, 'tokens' | 'pcs' | 'combat'>

function tokenRow(token: TokenView, combatant: CombatantView | null): TrackerRow {
  return {
    key: `token:${token.id}`,
    kind: 'monster',
    name: token.name,
    tokenId: token.id,
    pcId: null,
    token,
    combatant,
    initiative: combatant?.initiative ?? null,
    active: combatant?.active ?? false,
    dead: combatant?.dead ?? false,
    ac: token.statBlock.ac,
    hp: token.hp,
    saves: sixSaves(token.statBlock),
  }
}

function otherRow(key: string, kind: TrackerRow['kind'], name: string, pcId: string | null, combatant: CombatantView | null): TrackerRow {
  return {
    key,
    kind,
    name,
    tokenId: null,
    pcId,
    token: null,
    combatant,
    initiative: combatant?.initiative ?? null,
    active: combatant?.active ?? false,
    dead: combatant?.dead ?? false,
    ac: null,
    hp: null,
    saves: null,
  }
}

/**
 * The Combat Tracker's rows (ADR-0015). Outside Combat: every Token in the Project, then the PCs. During Combat: the
 * turn order, then in `notInCombat` the Tokens and PCs that are not in it.
 */
export function trackerRows(model: TrackerModel): { rows: TrackerRow[]; notInCombat: TrackerRow[] } {
  const pcRow = (pc: PcView, combatant: CombatantView | null) => otherRow(`pc:${pc.id}`, 'pc', pc.name, pc.id, combatant)
  const { combat } = model
  if (!combat) return { rows: [...model.tokens.map((t) => tokenRow(t, null)), ...model.pcs.map((p) => pcRow(p, null))], notInCombat: [] }
  const rows = combat.combatants.flatMap((c): TrackerRow[] => {
    if (c.kind === 'lair') return [otherRow(`lair:${c.id}`, 'lair', c.name, null, c)]
    if (c.kind === 'pc') {
      const pc = model.pcs.find((p) => p.id === c.pcId)
      return [pc ? pcRow(pc, c) : otherRow(`pc:${c.pcId}`, 'pc', c.name, c.pcId, c)]
    }
    const token = model.tokens.find((t) => t.id === c.tokenId)
    return token ? [tokenRow(token, c)] : []
  })
  const notInCombat = [...model.tokens.filter((t) => !t.combatantId).map((t) => tokenRow(t, null)), ...model.pcs.filter((p) => !p.inCombat).map((p) => pcRow(p, null))]
  return { rows, notInCombat }
}

/**
 * A click on a row: selects its Token (as a click on the Map does), its PC, or the Lair. One row at a time for now;
 * Groups (ADR-0015) will add Ctrl/Shift-click for several.
 */
export function selectRow(row: TrackerRow): Selection {
  return selectCombatant({ id: row.combatant?.id ?? '', tokenId: row.tokenId, pcId: row.pcId })
}

/** Whether a row is the selected one: its Token, its PC, or the Lair Combatant selected. */
export function isRowSelected(selection: Selection, row: TrackerRow): boolean {
  return isCombatantSelected(selection, { id: row.combatant?.id ?? '', tokenId: row.tokenId, pcId: row.pcId })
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
  return state.open ? closeTracker() : { open: true, closedByDm: false }
}
