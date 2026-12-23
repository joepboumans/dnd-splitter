import { describe, expect, it } from 'vitest'
import type { CombatantView, TokenView } from '../../../core/types'
import { closeTracker, detailWindowFloats, initialTrackerVisibility, isRowSelected, detailView, openTracker, selectRow, toggleTracker, trackerAfterModel, trackerRows } from './combatTrackerRules'
import { emptySelection, selectAreas, selectPc, selectToken } from './selectTool'

const noTokens = { tokenCount: 0 }
const oneToken = { tokenCount: 1 }

describe('when the Combat Tracker opens and closes', () => {
  it('starts closed on an empty Project', () => {
    expect(trackerAfterModel(initialTrackerVisibility, noTokens).open).toBe(false)
  })

  it('opens by itself when the first Token is placed', () => {
    const before = trackerAfterModel(initialTrackerVisibility, noTokens)
    expect(trackerAfterModel(before, oneToken).open).toBe(true)
  })

  it('stays closed once the DM closed it, however many Tokens are placed', () => {
    const closed = closeTracker()
    expect(trackerAfterModel(closed, { tokenCount: 2 }).open).toBe(false)
  })

  it('T opens a closed Combat Tracker and closes an open one', () => {
    const open = toggleTracker(initialTrackerVisibility)
    expect(open.open).toBe(true)
    const closed = toggleTracker(open)
    expect(closed.open).toBe(false)
    expect(trackerAfterModel(closed, { tokenCount: 2 }).open).toBe(false)
  })

  it('Start combat opens it, even after the DM closed it', () => {
    expect(openTracker()).toEqual({ open: true, closedByDm: false })
  })

  it('stays closed when Combat comes back by Undo of End combat or Redo of Start combat', () => {
    expect(trackerAfterModel(closeTracker(), oneToken).open).toBe(false)
  })
})

const token = (id: string, extra: Partial<TokenView> = {}): TokenView => ({
  id,
  label: id.toUpperCase(),
  colour: '#3a7d44',
  imageId: null,
  centre: { x: 0, y: 0 },
  diameterPx: 70,
  name: id,
  size: 'small',
  hiddenFromPlayers: false,
  visibleToPlayers: true,
  statBlock: { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }, savingThrows: { dex: 6 } },
  hp: { current: 7, max: 7, temp: 0 },
  health: 'Healthy',
  healthHidden: false,
  combatantId: null,
  ...extra,
})

const combatant = (id: string, kind: CombatantView['kind'], extra: Partial<CombatantView> = {}): CombatantView => ({
  id,
  kind,
  name: id,
  initiative: 10,
  tokenId: null,
  mapId: null,
  statBlock: null,
  pcId: null,
  active: false,
  dead: false,
  hp: null,
  health: null,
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

describe('the rows of the Combat Tracker', () => {
  it('outside Combat: one row per Token, then one per PC, with no initiative', () => {
    const model = { tokens: [token('g1'), token('g2')], pcs: [{ id: 'pc-mira', name: 'Mira', colour: null, inCombat: false, sheet: null }], combat: null }
    const { rows, notInCombat } = trackerRows(model)
    expect(rows.map((r) => [r.kind, r.name, r.tokenId, r.pcId, r.initiative])).toEqual([
      ['monster', 'g1', 'g1', null, null],
      ['monster', 'g2', 'g2', null, null],
      ['pc', 'Mira', null, 'pc-mira', null],
    ])
    expect(notInCombat).toEqual([])
  })

  it("shows a monster's AC, HP and six saves from its Token, the proficient ones marked", () => {
    const [row] = trackerRows({ tokens: [token('g1', { hp: { current: 3, max: 7, temp: 2 } })], pcs: [], combat: null }).rows
    expect(row.ac).toBe(15)
    expect(row.hp).toEqual({ current: 3, max: 7, temp: 2 })
    expect(row.saves).toEqual([
      { ability: 'str', bonus: -1, proficient: false },
      { ability: 'dex', bonus: 6, proficient: true },
      { ability: 'con', bonus: 0, proficient: false },
      { ability: 'int', bonus: 0, proficient: false },
      { ability: 'wis', bonus: -1, proficient: false },
      { ability: 'cha', bonus: -1, proficient: false },
    ])
  })

  it('gives a PC no AC, HP or saves, as the app does not know them', () => {
    const [row] = trackerRows({ tokens: [], pcs: [{ id: 'pc-mira', name: 'Mira', colour: null, inCombat: false, sheet: null }], combat: null }).rows
    expect([row.ac, row.hp, row.saves]).toEqual([null, null, null])
  })

  it('during Combat: the turn order with initiatives, then who is not in it', () => {
    const model = {
      tokens: [token('g1', { combatantId: 'c-g1' }), token('g2')],
      pcs: [
        { id: 'pc-mira', name: 'Mira', colour: null, inCombat: true, sheet: null },
        { id: 'pc-bo', name: 'Bo', colour: null, inCombat: false, sheet: null },
      ],
      combat: {
        round: 1,
        groups: [],
        ended: [], concentrationNotices: [],
        combatants: [
          combatant('c-mira', 'pc', { name: 'Mira', pcId: 'pc-mira', initiative: 18, active: true }),
          combatant('lair', 'lair', { name: 'Lair', initiative: 20 }),
          combatant('c-g1', 'monster', { name: 'g1', tokenId: 'g1', initiative: 12, reactionUsed: true }),
        ],
      },
    }
    const { rows, notInCombat } = trackerRows(model)
    expect(rows.map((r) => [r.key, r.initiative, r.active, r.combatant?.id])).toEqual([
      ['pc:pc-mira', 18, true, 'c-mira'],
      ['lair:lair', 20, false, 'lair'],
      ['token:g1', 12, false, 'c-g1'],
    ])
    expect(rows[2].ac).toBe(15)
    expect(notInCombat.map((r) => [r.key, r.initiative, r.combatant])).toEqual([
      ['token:g2', null, null],
      ['pc:pc-bo', null, null],
    ])
  })

  it('during Combat: lists a monster whose Token is on another Map, with its HP from its Combatant and AC and saves from its Stat Block', () => {
    const hp = { current: 4, max: 7, temp: 0 }
    const statBlock = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }, savingThrows: { dex: 6 } }
    const model = {
      tokens: [],
      pcs: [],
      combat: {
        round: 1,
        groups: [],
        ended: [], concentrationNotices: [],
        combatants: [combatant('c-g1', 'monster', { name: 'Goblin 1', tokenId: 'g1', mapId: 'cave', statBlock, hp })],
      },
    }
    const [row] = trackerRows(model).rows
    expect([row.key, row.kind, row.name, row.tokenId, row.combatant?.id, row.hp, row.ac]).toEqual(['token:g1', 'monster', 'Goblin 1', 'g1', 'c-g1', hp, 15])
    expect(row.saves!.map((s) => s.bonus)).toEqual([-1, 6, 0, 0, -1, -1])
  })
})

describe('selecting a row', () => {
  const model = {
    tokens: [token('g1', { combatantId: 'c-g1' })],
    pcs: [{ id: 'pc-mira', name: 'Mira', colour: null, inCombat: true, sheet: null }],
    combat: {
      round: 1,
      groups: [],
      ended: [], concentrationNotices: [],
      combatants: [
        combatant('c-mira', 'pc', { name: 'Mira', pcId: 'pc-mira' }),
        combatant('lair', 'lair', { name: 'Lair' }),
        combatant('c-g1', 'monster', { name: 'g1', tokenId: 'g1' }),
      ],
    },
  }
  const [mira, lair, g1] = trackerRows(model).rows

  it("selects a monster row's Token, as a click on the Map does", () => {
    expect(selectRow(g1)).toEqual(selectToken('g1'))
    expect(isRowSelected(selectToken('g1'), g1)).toBe(true)
    expect(isRowSelected(selectToken('g1'), mira)).toBe(false)
  })

  it('selects a PC row by its PC and the Lair by its Combatant', () => {
    expect(selectRow(mira)).toEqual(selectPc('pc-mira'))
    expect(isRowSelected(selectPc('pc-mira'), mira)).toBe(true)
    expect(isRowSelected(selectRow(lair), lair)).toBe(true)
    expect(isRowSelected(selectRow(lair), mira)).toBe(false)
  })

  it('opens the detail window on the selected row, with its Combatant during Combat', () => {
    expect(detailView(model, selectToken('g1'))).toEqual({ kind: 'token', token: model.tokens[0], combatant: model.combat.combatants[2] })
    expect(detailView(model, selectPc('pc-mira'))).toEqual({ kind: 'pc', pc: model.pcs[0], combatant: model.combat.combatants[0] })
    expect(detailView(model, selectRow(lair))).toEqual({ kind: 'lair', combatant: model.combat.combatants[1] })
  })

  it('opens the detail window on a Token or PC outside Combat too', () => {
    const outside = { tokens: [token('g1')], pcs: [{ id: 'pc-mira', name: 'Mira', colour: null, inCombat: false, sheet: null }], combat: null }
    expect(detailView(outside, selectToken('g1'))).toEqual({ kind: 'token', token: outside.tokens[0], combatant: null })
    expect(detailView(outside, selectPc('pc-mira'))).toEqual({ kind: 'pc', pc: outside.pcs[0], combatant: null })
  })

  it('keeps the detail window closed with no Token, PC or Lair selected', () => {
    expect(detailView(model, emptySelection)).toBeNull()
    expect(detailView(model, selectAreas(['hall']))).toBeNull()
    expect(detailView(model, selectToken('gone'))).toBeNull()
  })
})

describe('whether the detail window floats over the Map', () => {
  it('docks beside the Map while the Map keeps at least 400 px', () => {
    expect(detailWindowFloats(1000, 400)).toBe(false)
    expect(detailWindowFloats(800, 400)).toBe(false)
  })

  it('floats over the Map when docking would make the Map narrower than 400 px', () => {
    expect(detailWindowFloats(799, 400)).toBe(true)
    expect(detailWindowFloats(500, 300)).toBe(true)
  })
})
