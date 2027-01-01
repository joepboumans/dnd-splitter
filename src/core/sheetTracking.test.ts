// What the DM tracks on a PC's Character Sheet (#413), through the Session and as the pure rules.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { CharacterSheet, SheetLimitedFeature, SheetSpellSlots } from './characterSheet'
import { combatOptions } from './combatOptions'
import { Session } from './session'
import { chargesOf, type ChargesFor } from './sheetTracking'
import { fakePng } from './testing'

const feature = (name: string, uses: string | null): SheetLimitedFeature => ({ name, uses, recovery: 'long rest', sources: [] })

/** An invented PC's sheet with only what has Charges. */
const sheet = (limitedFeatures: SheetLimitedFeature[] = [feature('Sorcery Points', '30'), feature('Second Wind (1d10+2)', '1')], slots: SheetSpellSlots[] = [{ level: 1, total: 4 }, { level: 2, total: 3 }]): CharacterSheet => ({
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
    spells: { slots, known: [], canPrepare: [] },
  },
})

function withSheet(imported = sheet()) {
  const session = new Session()
  const pcId = session.dispatch({ type: 'addPc', name: 'Tam' }).createdId!
  session.dispatch({ type: 'importCharacterSheet', pcId, sheet: imported })
  return {
    session,
    pcId,
    tracking: () => session.dmModel().pcs.find((p) => p.id === pcId)!.tracking,
    spend: (of: ChargesFor, spent: number) => session.dispatch({ type: 'setChargesSpent', pcId, of, spent }),
    reimport: (next: CharacterSheet) => session.dispatch({ type: 'importCharacterSheet', pcId, sheet: next }),
  }
}

/** The Project saved and opened again, with the PC's tracking changed by hand. */
function reloaded(session: Session, tracking: unknown): Session {
  const files = unzipSync(session.save())
  const json = JSON.parse(strFromU8(files['project.json']))
  json.state.prep.pcs[0].tracking = tracking
  return Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
}

describe('spending Charges (#438)', () => {
  it('starts with none spent, and keeps those of each slot level and feature apart', () => {
    const { tracking, spend } = withSheet()
    expect(tracking()).toBeUndefined()
    spend({ level: 1 }, 3)
    spend({ level: 2 }, 1)
    spend({ feature: 'Second Wind (1d10+2)' }, 1)
    expect(tracking()).toEqual({ spentSlots: { 1: 3, 2: 1 }, spentCharges: { 'second wind': 1 } })
  })

  it('restores them, and leaves nothing behind once all are back', () => {
    const { tracking, spend } = withSheet()
    spend({ level: 1 }, 4)
    spend({ feature: 'Sorcery Points' }, 30)
    spend({ level: 1 }, 0)
    expect(tracking()).toEqual({ spentCharges: { 'sorcery points': 30 } })
    spend({ feature: 'Sorcery Points' }, 0)
    expect(tracking()).toBeUndefined()
  })

  it('is one Undo step each time', () => {
    const { session, tracking, spend } = withSheet()
    spend({ level: 1 }, 1)
    spend({ level: 1 }, 2)
    session.dispatch({ type: 'undo' })
    expect(tracking()).toEqual({ spentSlots: { 1: 1 } })
    session.dispatch({ type: 'undo' })
    expect(tracking()).toBeUndefined()
    session.dispatch({ type: 'redo' })
    expect(tracking()).toEqual({ spentSlots: { 1: 1 } })
  })

  it('outlasts a Combat', () => {
    const { session, tracking, spend } = withSheet()
    session.dispatch({ type: 'startCombat' })
    spend({ level: 1 }, 2)
    session.dispatch({ type: 'endCombat' })
    session.dispatch({ type: 'startCombat' })
    expect(tracking()).toEqual({ spentSlots: { 1: 2 } })
  })

  it('refuses a PC that is gone or has no Character Sheet, an unknown feature or level, and a number outside 0 to the maximum', () => {
    const { session, tracking, spend } = withSheet(sheet([feature('Rally', '2'), feature('Aura', '∞')]))
    expect(() => session.dispatch({ type: 'setChargesSpent', pcId: 'pc-9', of: { level: 1 }, spent: 1 })).toThrow('No PC')
    const bare = session.dispatch({ type: 'addPc', name: 'Bo' }).createdId!
    expect(() => session.dispatch({ type: 'setChargesSpent', pcId: bare, of: { level: 1 }, spent: 1 })).toThrow('no Character Sheet')
    for (const of of [{ level: 3 }, { feature: 'Rage' }, { feature: 'Aura' }, { feature: '__proto__' }, { feature: 'constructor' }]) expect(() => spend(of, 0)).toThrow('no such Charges')
    for (const spent of [-1, 3, 0.5, NaN]) expect(() => spend({ feature: 'Rally' }, spent)).toThrow('0 to 2')
    expect(() => spend({ level: 1 }, 5)).toThrow('0 to 4')
    expect(tracking()).toBeUndefined()
  })

  it('reaches no player and is no Unsent Change', () => {
    const session = new Session()
    // First, since the first Map of an untouched Project starts it anew.
    session.dispatch({ type: 'importImageMap', bytes: fakePng(700, 700), name: 'Arena' })
    const pcId = session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheet() }).createdId!
    const spend = (of: ChargesFor, spent: number) => session.dispatch({ type: 'setChargesSpent', pcId, of, spent })
    session.dispatch({ type: 'startCombat', tokenIds: [], pcIds: [pcId] })
    session.dispatch({ type: 'send' })
    const [player, unsent] = [session.playerModel(), session.dmModel().unsent]
    spend({ level: 1 }, 2)
    spend({ feature: 'Sorcery Points' }, 7)
    expect(session.playerModel()).toEqual(player)
    expect(session.dmModel().unsent).toEqual(unsent)
    session.dispatch({ type: 'send' })
    expect(session.playerModel()).toEqual(player)
    expect(session.dmModel().pcs[0].tracking).toEqual({ spentSlots: { 1: 2 }, spentCharges: { 'sorcery points': 7 } })
  })
})

describe('spent Charges after a Re-import', () => {
  it('stay by slot level and by the feature’s name without brackets at the end, up to the new maximum', () => {
    const { session, tracking, spend, reimport } = withSheet()
    spend({ level: 1 }, 4)
    spend({ level: 2 }, 2)
    spend({ feature: 'Second Wind (1d10+2)' }, 1)
    spend({ feature: 'Sorcery Points' }, 20)
    const before = tracking()
    reimport(sheet([feature('second wind (1d10+3)', '2'), feature('Sorcery Points', '5')], [{ level: 1, total: 3 }, { level: 2, total: 3 }]))
    expect(tracking()).toEqual({ spentSlots: { 1: 3, 2: 2 }, spentCharges: { 'second wind': 1, 'sorcery points': 5 } })
    session.dispatch({ type: 'undo' })
    expect(tracking()).toEqual(before)
  })

  it('go when the level or feature is gone or its uses are no plain number, and do not come back with it', () => {
    const { tracking, spend, reimport } = withSheet()
    spend({ level: 2 }, 2)
    spend({ feature: 'Second Wind' }, 1)
    spend({ feature: 'Sorcery Points' }, 20)
    reimport(sheet([feature('Sorcery Points', '∞')], [{ level: 1, total: 4 }]))
    expect(tracking()).toBeUndefined()
    reimport(sheet())
    expect(tracking()).toBeUndefined()
  })
})

describe('spent Charges and prepared ticks together', () => {
  it('change, load and outlast a Re-import without losing one another', () => {
    const both = sheet()
    both.data.spells.canPrepare = [{ name: 'Bless', level: 1, key: 'bless', time: '1 a', range: '30 ft', save: null, duration: null, description: null }]
    const { session, pcId, tracking, spend, reimport } = withSheet(both)
    spend({ level: 1 }, 2)
    session.dispatch({ type: 'setSpellPrepared', pcId, spell: 'bless', prepared: true })
    spend({ feature: 'Sorcery Points' }, 7)
    const all = { spentSlots: { 1: 2 }, spentCharges: { 'sorcery points': 7 }, prepared: ['bless'] }
    expect(tracking()).toEqual(all)
    expect(Session.load(session.save()).dmModel().pcs[0].tracking).toEqual(all)
    reimport(both)
    expect(tracking()).toEqual(all)
  })
})

describe('spent Charges in a saved Project', () => {
  it('stay', () => {
    const { session, tracking, spend } = withSheet()
    spend({ level: 1 }, 2)
    spend({ feature: 'Sorcery Points' }, 7)
    expect(Session.load(session.save()).dmModel().pcs[0].tracking).toEqual(tracking())
  })

  it('are none in a Project saved before them', () => {
    const { session } = withSheet()
    expect(reloaded(session, undefined).dmModel().pcs).toEqual(session.dmModel().pcs)
  })

  it.each([['text', 'all'], ['null', null], ['a list', [1]], ['parts of the wrong kind', { spentSlots: 3, spentCharges: ['rally'] }]])('are none when what is saved is %s', (_, bad) => {
    expect(reloaded(withSheet().session, bad).dmModel().pcs[0].tracking).toBeUndefined()
  })

  it('keep only what the sheet has, within its maximum', () => {
    const { session } = withSheet()
    const damaged = JSON.parse('{"spentSlots":{"1":99,"2":-1,"7":1,"__proto__":2},"spentCharges":{"sorcery points":"3","second wind":1,"__proto__":1,"constructor":1}}')
    expect(reloaded(session, damaged).dmModel().pcs[0].tracking).toEqual({ spentSlots: { 1: 4 }, spentCharges: { 'second wind': 1 } })
  })

  it('go with a PC’s Character Sheet when that is lost', () => {
    const { session, spend } = withSheet()
    spend({ level: 1 }, 2)
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    json.state.prep.pcs[0].sheet = 'nonsense'
    expect(Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) })).dmModel().pcs[0].tracking).toBeUndefined()
  })
})

describe('the Charges there are to spend', () => {
  const max = (uses: string | null) => chargesOf(sheet([feature('Rally', uses)]).data, undefined, { feature: 'Rally' })?.max ?? null

  it('are the uses that are a plain number', () => {
    expect([max('1'), max('30'), max(' 6 '), max('999')]).toEqual([1, 30, 6, 999])
  })

  it.each([null, '', '0', '∞', '1d4', '-2', '2.5', '1000', '9'.repeat(400)])('are not there for uses of %j', (uses) => {
    expect(max(uses)).toBeNull()
  })

  it.each([0, -1, 1.5, 1e21])('are not there for %d spell slots', (total) => {
    expect(chargesOf(sheet([], [{ level: 1, total }]).data, undefined, { level: 1 })).toBeNull()
  })

  it('are safe under a name every object has', () => {
    const { tracking, spend } = withSheet(sheet([feature('__proto__', '2'), feature('Constructor', '3')]))
    spend({ feature: '__proto__' }, 1)
    expect(chargesOf(sheet([feature('Constructor', '3')]).data, tracking(), { feature: 'Constructor' })).toEqual({ spent: 0, max: 3 })
    expect(chargesOf(sheet([feature('__proto__', '2')]).data, tracking(), { feature: '__proto__' })).toEqual({ spent: 1, max: 2 })
  })
})

describe('the Combat options with Charges', () => {
  const counts = ({ data }: CharacterSheet, tracking = {}) => combatOptions({ data }, [], tracking)!.parts.flatMap(({ rows }) => rows.map(({ name, charges }) => [name, ...charges.map((c) => c.count)]))

  it('show how many are spent, and the same for every option of one feature', () => {
    const cleric = sheet([feature('Channel Divinity', '2')])
    cleric.data.actionLines!.actions = ['Channel Divinity: Turn Undead', 'Channel Divinity: Radiance'].map((text) => ({ text, sources: [] }))
    const tracking = { spentSlots: { 1: 3 }, spentCharges: { 'channel divinity': 1 } }
    expect(counts(cleric, tracking)).toEqual([['Channel Divinity: Turn Undead', { spent: 1, max: 2 }], ['Channel Divinity: Radiance', { spent: 1, max: 2 }]])
    expect(combatOptions(cleric, [], tracking)!.slots.map(({ level, count }) => [level, count])).toEqual([[1, { spent: 3, max: 4 }], [2, { spent: 0, max: 3 }]])
  })

  it('give two features with one name, brackets aside, one count: up to the most either has', () => {
    const { session, tracking, spend } = withSheet(sheet([feature('Channel Divinity (cleric)', '1'), feature('Channel Divinity (paladin)', '2'), feature('Channel Divinity (rod)', '∞')]))
    spend({ feature: 'Channel Divinity (cleric)' }, 2)
    const shared = { spent: 2, max: 2 }
    expect(counts(session.dmModel().pcs[0].sheet!, tracking())).toEqual([['Channel Divinity (cleric)', shared], ['Channel Divinity (paladin)', shared], ['Channel Divinity (rod)', null]])
  })
})
