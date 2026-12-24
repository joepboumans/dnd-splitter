// Short and long rests (#439): what comes back on them, for one PC and for all, through the Session.
import { describe, expect, it } from 'vitest'
import type { CharacterSheet, SheetLimitedFeature } from './characterSheet'
import { Session } from './session'
import type { ChargesFor, Rest } from './sheetTracking'

const feature = (name: string, recovery: string | null, uses = '2'): SheetLimitedFeature => ({ name, uses, recovery, sources: [] })

/** An invented PC's sheet with only what has Charges, and one spell to prepare. */
const sheet = (limitedFeatures: SheetLimitedFeature[], slotsBackOnShortRest?: true): CharacterSheet => ({
  pdfPath: 'C:\\Players\\tamsin.pdf',
  importedAt: 1_700_000_000_000,
  sheetVersion: null,
  unreadFields: [],
  data: {
    header: { name: 'Tamsin Reed', classAndLevels: null, level: null, race: null, ac: null, hpMax: null, speed: null, initiative: null, proficiencyBonus: null, passivePerception: null },
    abilities: [],
    skills: [],
    attacks: [],
    classFeatures: null,
    feats: [],
    limitedFeatures,
    actionLines: { actions: [], bonusActions: [], reactions: [] },
    spells: {
      slots: [{ level: 1, total: 4 }, { level: 2, total: 3 }],
      known: [],
      canPrepare: [{ name: 'Bless', level: 1, key: 'bless', time: '1 a', range: '30 ft', save: null, duration: null, description: null }],
      ...(slotsBackOnShortRest && { slotsBackOnShortRest }),
    },
  },
})

/** Adds a PC with this sheet, everything on it spent. */
function spentPc(session: Session, imported: CharacterSheet): string {
  const pcId = session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: imported }).createdId!
  const spend = (of: ChargesFor, spent: number) => session.dispatch({ type: 'setChargesSpent', pcId, of, spent })
  spend({ level: 1 }, 4)
  spend({ level: 2 }, 1)
  for (const { name } of imported.data.limitedFeatures) spend({ feature: name }, 2)
  return pcId
}

const trackingOf = (session: Session, pcId: string) => session.dmModel().pcs.find((p) => p.id === pcId)!.tracking
const slots = { 1: 4, 2: 1 }

function rested(imported: CharacterSheet, rest: Rest) {
  const session = new Session()
  const pcId = spentPc(session, imported)
  session.dispatch({ type: 'restPc', pcId, rest })
  return trackingOf(session, pcId)
}

describe('a rest of one PC', () => {
  it.each(['short rest', 'Short Rest', 'SR', 'sr', '1 use/short  rest'])('a short or long rest restores a feature with recovery %j', (recovery) => {
    expect(rested(sheet([feature('Rally', recovery)]), 'short')).toEqual({ spentSlots: slots })
    expect(rested(sheet([feature('Rally', recovery)]), 'long')).toBeUndefined()
  })

  it.each(['long rest', 'LR', 'LR/SS 1+', 'Long Rest'])('only a long rest restores a feature with recovery %j', (recovery) => {
    expect(rested(sheet([feature('Rally', recovery)]), 'short')).toEqual({ spentSlots: slots, spentCharges: { rally: 2 } })
    expect(rested(sheet([feature('Rally', recovery)]), 'long')).toBeUndefined()
  })

  it.each(['dawn', 'day', '', null, 'SRD', 'ALR', 'short', 'rest'])('no rest restores a feature with recovery %j', (recovery) => {
    expect(rested(sheet([feature('Rally', recovery)]), 'short')).toEqual({ spentSlots: slots, spentCharges: { rally: 2 } })
    expect(rested(sheet([feature('Rally', recovery)]), 'long')).toEqual({ spentCharges: { rally: 2 } })
  })

  it('a short rest restores the spell slots only where the sheet has them all from warlock', () => {
    expect(rested(sheet([], true), 'short')).toBeUndefined()
    expect(rested(sheet([]), 'short')).toEqual({ spentSlots: slots })
    expect(rested(sheet([]), 'long')).toBeUndefined()
  })

  it('leaves prepared spells alone and is one Undo step', () => {
    const session = new Session()
    const pcId = spentPc(session, sheet([feature('Rally', 'SR'), feature('Rage', 'LR')]))
    session.dispatch({ type: 'setSpellPrepared', pcId, spell: 'bless', prepared: true })
    const before = trackingOf(session, pcId)
    session.dispatch({ type: 'restPc', pcId, rest: 'long' })
    expect(trackingOf(session, pcId)).toEqual({ prepared: ['bless'] })
    session.dispatch({ type: 'undo' })
    expect(trackingOf(session, pcId)).toEqual(before)
  })

  it('works during Combat, and leaves the other PCs alone', () => {
    const session = new Session()
    const [tam, bo] = [spentPc(session, sheet([])), spentPc(session, sheet([]))]
    session.dispatch({ type: 'startCombat', tokenIds: [], pcIds: [tam, bo] })
    session.dispatch({ type: 'restPc', pcId: tam, rest: 'long' })
    expect([trackingOf(session, tam), trackingOf(session, bo)]).toEqual([undefined, { spentSlots: slots }])
  })

  it('is refused for a PC that is gone or has no Character Sheet, and for another kind of rest', () => {
    const session = new Session()
    const bare = session.dispatch({ type: 'addPc', name: 'Bo' }).createdId!
    expect(() => session.dispatch({ type: 'restPc', pcId: 'pc-9', rest: 'long' })).toThrow('No PC')
    expect(() => session.dispatch({ type: 'restPc', pcId: bare, rest: 'long' })).toThrow('no Character Sheet')
    const pcId = spentPc(session, sheet([]))
    expect(() => session.dispatch({ type: 'restPc', pcId, rest: 'nap' as Rest })).toThrow('short or long')
  })
})

describe('a rest of features that share Charges', () => {
  // 3 in all: the cleric's 1 comes back on a short rest, the rod's 3 at dawn.
  const shared = [feature('Channel Divinity (cleric)', 'short rest', '1'), feature('Channel Divinity (rod)', 'dawn', '3')]
  const after = (spent: number, rests: Rest[], features = shared) => {
    const session = new Session()
    const pcId = session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheet(features) }).createdId!
    session.dispatch({ type: 'setChargesSpent', pcId, of: { feature: 'Channel Divinity' }, spent })
    for (const rest of rests) session.dispatch({ type: 'restPc', pcId, rest })
    return trackingOf(session, pcId)?.spentCharges?.['channel divinity'] ?? 0
  }

  it('leaves at least as many as those that come back then have, however often the PC rests', () => {
    expect(after(3, ['short'])).toBe(2)
    expect(after(3, ['short', 'short', 'long'])).toBe(2)
    expect(after(1, ['short'])).toBe(1)
  })

  it('restores all when the one with the most comes back then', () => {
    const classes = [feature('Channel Divinity (cleric)', 'short rest', '3'), feature('Channel Divinity (paladin)', 'long rest', '1')]
    expect(after(3, ['short'], classes)).toBe(0)
  })

  it('restores nothing for one whose uses are no number', () => {
    expect(after(3, ['short'], [feature('Channel Divinity (cleric)', 'short rest', '∞'), shared[1]])).toBe(3)
  })
})

describe('a rest of all PCs', () => {
  it('restores each by its own sheet, skips PCs without one, and is one Undo step', () => {
    const session = new Session()
    const [tam, bo] = [spentPc(session, sheet([feature('Rally', 'SR')])), spentPc(session, sheet([feature('Rage', 'LR')], true))]
    session.dispatch({ type: 'addPc', name: 'Aria' })
    const before = session.dmModel().pcs
    session.dispatch({ type: 'restAllPcs', rest: 'short' })
    expect([trackingOf(session, tam), trackingOf(session, bo)]).toEqual([{ spentSlots: slots }, { spentCharges: { rage: 2 } }])
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().pcs).toEqual(before)
    session.dispatch({ type: 'restAllPcs', rest: 'long' })
    expect([trackingOf(session, tam), trackingOf(session, bo)]).toEqual([undefined, undefined])
  })

  it('is refused during Combat, and when no PC has a Character Sheet', () => {
    const session = new Session()
    session.dispatch({ type: 'addPc', name: 'Aria' })
    expect(() => session.dispatch({ type: 'restAllPcs', rest: 'long' })).toThrow('No PC has a Character Sheet')
    const pcId = spentPc(session, sheet([]))
    session.dispatch({ type: 'startCombat', tokenIds: [], pcIds: [pcId] })
    expect(() => session.dispatch({ type: 'restAllPcs', rest: 'long' })).toThrow('during Combat')
    expect(trackingOf(session, pcId)).toEqual({ spentSlots: slots })
    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'restAllPcs', rest: 'long' })
    expect(trackingOf(session, pcId)).toBeUndefined()
  })
})

describe('what a sheet says of its spell slots in a saved Project', () => {
  it('stays, so a short rest still restores them', () => {
    const saved = new Session()
    const pcId = spentPc(saved, sheet([], true))
    const session = Session.load(saved.save())
    session.dispatch({ type: 'restPc', pcId, rest: 'short' })
    expect(trackingOf(session, pcId)).toBeUndefined()
  })
})
