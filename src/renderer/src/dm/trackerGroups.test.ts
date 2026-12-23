import { describe, expect, it } from 'vitest'
import type { CombatantView, GroupView, TokenView } from '../../../core/types'
import { detailView, dropCommand,
  turnOrderDragRows, groupableCombatants, isRowSelected, selectRow, trackerRows } from './combatTrackerRules'
import { pruneSelection, selectPc, selectToken } from './selectTool'

const token = (id: string): TokenView => ({
  id,
  label: id,
  colour: '#00ff00',
  imageId: null,
  centre: { x: 0, y: 0 },
  diameterPx: 100,
  name: id,
  size: 'small',
  hiddenFromPlayers: false,
  visibleToPlayers: true,
  statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' },
  hp: { current: 7, max: 7, temp: 0 },
  health: 'Healthy',
  healthHidden: false,
  combatantId: `c-${id}`,
})

const combatant = (id: string, extra: Partial<CombatantView> = {}): CombatantView => ({
  id: `c-${id}`,
  kind: 'monster',
  name: id,
  initiative: 10,
  tokenId: id,
  mapId: null,
  statBlock: null,
  pcId: null,
  active: false,
  dead: false,
  hp: { current: 7, max: 7, temp: 0 },
  health: 'Healthy',
  healthHidden: false,
  friendly: false,
  reactionUsed: null,
  legendary: null,
  lair: null,
  conditions: [],
  concentrating: null,
  groupId: null,
  isNew: false,
  ...extra,
})

const pack: GroupView = { id: 'G', name: 'Goblins', defaultName: 'Goblins', initiative: 10, memberIds: ['c-g1', 'c-g2'], active: true, friendly: false }

/** Mira (PC), then the Group of g1 and g2 (g2 active), then w1. */
const model = {
  tokens: [token('g1'), token('g2'), token('w1')],
  pcs: [{ id: 'pc-mira', name: 'Mira', colour: null, inCombat: true, sheet: null }],
  combat: {
    round: 1,
    ended: [], concentrationNotices: [],
    groups: [pack],
    combatants: [
      { ...combatant('mira'), kind: 'pc' as const, tokenId: null, pcId: 'pc-mira', name: 'Mira', hp: null, health: null },
      combatant('g1', { groupId: 'G' }),
      combatant('g2', { groupId: 'G', active: true }),
      combatant('w1'),
    ],
  },
}
const { rows } = trackerRows(model)
const [mira, g1, g2, w1] = rows
const plain = { toggle: false, range: false }

describe('Group rows in the Combat Tracker (ADR-0015)', () => {
  it('gives each member row its Group; the first member opens the Group', () => {
    expect(rows.map((r) => [r.key, r.group?.id ?? null, r.firstInGroup])).toEqual([
      ['pc:pc-mira', null, false],
      ['token:g1', 'G', true],
      ['token:g2', 'G', false],
      ['token:w1', null, false],
    ])
  })

  it('highlights every member row during the Group’s turn; only the active member is active', () => {
    expect(rows.map((r) => [r.inActiveTurn, r.active])).toEqual([
      [false, false],
      [true, false],
      [true, true],
      [false, false],
    ])
  })
})

describe('selecting several rows (ADR-0015)', () => {
  it('Ctrl-click adds monster rows to the selection; the detail window shows the row clicked last', () => {
    const one = selectRow(g1, selectToken('w1'), rows, { toggle: true, range: false })
    expect([g1, g2, w1].map((r) => isRowSelected(one, r))).toEqual([true, false, true])
    expect(detailView(model, one)).toMatchObject({ kind: 'token', token: { id: 'g1' } })
    expect(groupableCombatants(model, one)).toEqual(['c-g1', 'c-w1'])
  })

  it('Shift-click selects the monster rows between', () => {
    const range = selectRow(w1, selectRow(g1, selectPc('pc-mira'), rows, plain), rows, { toggle: false, range: true })
    expect(rows.map((r) => isRowSelected(range, r))).toEqual([false, true, true, true])
    expect(groupableCombatants(model, range)).toEqual(['c-g1', 'c-g2', 'c-w1'])
  })

  it('a plain click selects one row again, and one row is nothing to group', () => {
    const one = selectRow(g2, selectRow(g1, selectToken('w1'), rows, { toggle: true, range: false }), rows, plain)
    expect(rows.map((r) => isRowSelected(one, r))).toEqual([false, false, true, false])
    expect(groupableCombatants(model, one)).toEqual([])
  })

  it('a PC row is never part of several', () => {
    const s = selectRow(mira, selectToken('w1'), rows, { toggle: true, range: false })
    expect(s).toEqual(selectPc('pc-mira'))
  })

  it('outside Combat there is nothing to group', () => {
    const outside = { ...model, combat: null }
    const s = selectRow(g1, selectToken('w1'), trackerRows(outside).rows, { toggle: true, range: false })
    expect(groupableCombatants(outside, s)).toEqual([])
  })

  it('drops Tokens that are gone from the selection', () => {
    const s = selectRow(g1, selectToken('w1'), rows, { toggle: true, range: false })
    const pruned = pruneSelection(s, { areas: [], effectMarkers: [], tokens: [{ id: 'g1' }] })
    expect(pruned.tokenIds).toBeUndefined()
    expect(pruned.tokenId).toBe('g1')
  })
})

describe('dragging in the turn order (ADR-0018)', () => {
  it('hands the drag rule each Combatant with its Group', () => {
    expect(turnOrderDragRows(rows)).toEqual([
      { id: 'c-mira', kind: 'pc', groupId: null },
      { id: 'c-g1', kind: 'monster', groupId: 'G' },
      { id: 'c-g2', kind: 'monster', groupId: 'G' },
      { id: 'c-w1', kind: 'monster', groupId: null },
    ])
  })

  it('a dropped row moves into the Group its gap was in, or none', () => {
    expect(dropCommand({ rowId: 'c-w1' }, { toIndex: 1, groupId: 'G' })).toEqual({ type: 'moveCombatant', combatantId: 'c-w1', toIndex: 1, groupId: 'G' })
    expect(dropCommand({ rowId: 'c-g1' }, { toIndex: 3, groupId: null })).toEqual({ type: 'moveCombatant', combatantId: 'c-g1', toIndex: 3, groupId: null })
  })

  it('a dropped Group moves whole', () => {
    expect(dropCommand({ groupId: 'G' }, { toIndex: 2, groupId: null })).toEqual({ type: 'moveGroup', groupId: 'G', toIndex: 2 })
  })
})
