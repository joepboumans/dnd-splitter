// The spells the DM ticks as prepared on a PC's Character Sheet (#440), through the Session.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { CharacterSheet, SheetSpell } from './characterSheet'
import { Session } from './session'
import { fakePng } from './testing'

const spell = (name: string, changes: Partial<SheetSpell> = {}): SheetSpell => ({
  name, level: 1, key: name.toLowerCase(), time: '1 a', range: '60 ft', save: null, duration: 'Instantaneous', description: null, ...changes,
})

/** An invented cleric's sheet: she knows Guidance and can prepare `canPrepare`. */
const sheet = (canPrepare: SheetSpell[] = [spell('Bless'), spell('Aid', { level: 2 }), spell('Heroism')]): CharacterSheet => ({
  pdfPath: 'C:\\Players\\ilse.pdf',
  importedAt: 1_700_000_000_000,
  sheetVersion: '13.2.3',
  unreadFields: [],
  data: {
    header: { name: 'Ilse Thorn', classAndLevels: 'Cleric 3', level: 3, race: null, ac: null, hpMax: null, speed: null, initiative: null, proficiencyBonus: null, passivePerception: null },
    abilities: [],
    skills: [],
    attacks: [],
    classFeatures: null,
    feats: [],
    limitedFeatures: [],
    actionLines: { actions: [], bonusActions: [], reactions: [] },
    spells: { slots: [], known: [{ ...spell('Guidance', { level: 0 }), group: 'cantrip' }], canPrepare },
  },
})

/** A Session with the PC Ilse, whose sheet is imported. */
function withIlse() {
  const session = new Session()
  const pcId = session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheet() }).createdId!
  return {
    session,
    pcId,
    tick: (spell: string, prepared = true) => session.dispatch({ type: 'setSpellPrepared', pcId, spell, prepared }),
    prepared: () => session.dmModel().pcs[0].tracking?.prepared,
  }
}

/** Opens the saved Project with the PC's `tracking` replaced. */
function openedWith(session: Session, tracking: unknown) {
  const files = unzipSync(session.save())
  const json = JSON.parse(strFromU8(files['project.json']))
  json.state.prep.pcs[0].tracking = tracking
  return Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) })).dmModel().pcs[0]
}

describe('ticking a PC’s prepared spells (#440)', () => {
  it('keeps each tick by the spell’s key, beside the sheet, until it is unticked', () => {
    const { session, tick, prepared } = withIlse()
    expect(prepared()).toBeUndefined()
    tick('aid')
    tick('bless')
    tick('bless')
    expect(prepared()).toEqual(['aid', 'bless'])
    expect(session.dmModel().pcs[0].sheet).toEqual(sheet())
    tick('aid', false)
    expect(prepared()).toEqual(['bless'])
    tick('bless', false)
    expect(session.dmModel().pcs[0].tracking).toBeUndefined()
  })

  it('is one Undo step each', () => {
    const { session, tick, prepared } = withIlse()
    tick('aid')
    tick('bless')
    tick('aid', false)
    session.dispatch({ type: 'undo' })
    expect(prepared()).toEqual(['aid', 'bless'])
    session.dispatch({ type: 'undo' })
    expect(prepared()).toEqual(['aid'])
    session.dispatch({ type: 'redo' })
    expect(prepared()).toEqual(['aid', 'bless'])
  })

  it.each(['guidance', 'fireball', 'Bless', '__proto__', ''])('refuses a spell that is not under the PC’s Can prepare: %j', (key) => {
    const { tick, prepared } = withIlse()
    expect(() => tick(key)).toThrow('Can prepare')
    expect(() => tick(key, false)).toThrow('Can prepare')
    expect(prepared()).toBeUndefined()
  })

  it('refuses a PC that is gone, and one without a Character Sheet', () => {
    const { session } = withIlse()
    const bare = session.dispatch({ type: 'addPc', name: 'Bo' }).createdId!
    expect(() => session.dispatch({ type: 'setSpellPrepared', pcId: 'pc-9', spell: 'bless', prepared: true })).toThrow('No PC')
    expect(() => session.dispatch({ type: 'setSpellPrepared', pcId: bare, spell: 'bless', prepared: true })).toThrow('no Character Sheet')
  })

  it('outlasts a Combat', () => {
    const { session, tick, prepared } = withIlse()
    tick('bless')
    session.dispatch({ type: 'startCombat' })
    tick('aid')
    session.dispatch({ type: 'endCombat' })
    expect(prepared()).toEqual(['bless', 'aid'])
  })

  it('reaches no player and is no Unsent Change', () => {
    const session = new Session()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(700, 700), name: 'Arena' })
    const pcId = session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheet() }).createdId!
    session.dispatch({ type: 'startCombat', tokenIds: [], pcIds: [pcId] })
    session.dispatch({ type: 'send' })
    const before = session.playerModel()
    session.dispatch({ type: 'setSpellPrepared', pcId, spell: 'bless', prepared: true })
    expect(session.dmModel().pcs[0].tracking).toEqual({ prepared: ['bless'] })
    expect(session.dmModel().unsent.count).toBe(0)
    expect(session.playerModel()).toEqual(before)
    session.dispatch({ type: 'send' })
    expect(session.playerModel()).toEqual(before)
    expect(JSON.stringify(before)).not.toMatch(/bless|tracking/i)
  })
})

describe('the ticks after a Re-import', () => {
  it('stay for spells still under Can prepare; the others are dropped, and Undo brings them back', () => {
    const { session, pcId, tick, prepared } = withIlse()
    for (const key of ['bless', 'aid', 'heroism']) tick(key)
    // Aid is always prepared now, Heroism is gone.
    const next = sheet([spell('Prayer', { level: 2 }), spell('Bless (R)', { key: 'bless' })])
    next.data.spells.known.push({ ...spell('Aid', { level: 2 }), group: 'always-prepared' })
    session.dispatch({ type: 'importCharacterSheet', pcId, sheet: next })
    expect(prepared()).toEqual(['bless'])
    session.dispatch({ type: 'undo' })
    expect(prepared()).toEqual(['bless', 'aid', 'heroism'])
    session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheet([]) })
    expect(session.dmModel().pcs[0].tracking).toBeUndefined()
  })
})

describe('the ticks in a Project file', () => {
  it('are saved and loaded', () => {
    const { session, tick } = withIlse()
    tick('bless')
    expect(Session.load(session.save()).dmModel().pcs).toEqual(session.dmModel().pcs)
  })

  it.each([['nothing', undefined], ['null', null], ['text', 'bless'], ['a list', ['bless']], ['ticks of the wrong kind', { prepared: { bless: true } }], ['an empty list', { prepared: [] }]])('are none when it holds %s', (_what, stored) => {
    const pc = openedWith(withIlse().session, stored)
    expect(pc.tracking).toBeUndefined()
    expect(pc.sheet).toEqual(sheet())
  })

  it('keep only sound ones of spells under Can prepare, once each', () => {
    expect(openedWith(withIlse().session, { prepared: ['bless', 3, null, 'bless', '__proto__', 'guidance', 'aid'], other: 1 }).tracking).toEqual({ prepared: ['bless', 'aid'] })
  })

  it('are none for a PC without a sheet', () => {
    const session = new Session()
    session.dispatch({ type: 'addPc', name: 'Bo' })
    expect(openedWith(session, { prepared: ['bless'] }).tracking).toBeUndefined()
  })
})
