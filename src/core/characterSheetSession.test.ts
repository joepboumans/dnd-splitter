import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, markerFromAreaEffect, type WithArea } from './areaEffects'
import { fullSpellName, type CharacterSheet } from './characterSheet'
import type { Spell } from './library'
import { pcSpells } from './pcSpells'
import { Session } from './session'
import { fakePng, sheetSpell, sheetWithSpells } from './testing'

/** An invented cleric's sheet; each text in it is found nowhere else, so a leak shows. */
const sheet = (changes: Partial<CharacterSheet> = {}): CharacterSheet => ({
  pdfPath: 'C:\\Players\\brannor-secret.pdf',
  importedAt: 1_700_000_000_000,
  sheetVersion: '13.2.3+241220',
  unreadFields: ['Feat Note N'],
  data: {
    header: { name: 'Brannor Vale', classAndLevels: 'Cleric 6', level: 6, race: 'Tiefling', ac: 18, hpMax: 45, speed: '30 ft', initiative: -1, proficiencyBonus: 3, passivePerception: 17 },
    abilities: [{ ability: 'Wis', score: 18, modifier: 4, save: 7, saveProficient: true }],
    skills: [{ name: 'Insight', ability: 'Wis', modifier: 7, proficient: true, expertise: false }],
    attacks: [{ name: 'Mace', toHit: '+5', damage: '1d6+2', damageType: 'Bludgeoning', range: 'Melee', description: null }],
    classFeatures: 'Channel Divinity',
    feats: [{ name: 'War Caster', note: null, description: 'Advantage on saves' }],
    limitedFeatures: [{ name: 'Turn Undead', uses: '2', recovery: 'short rest', sources: ['Cleric: Turn Undead'] }],
    actionLines: { actions: [{ text: 'Turn Undead', sources: ['Cleric: Turn Undead'] }], bonusActions: [], reactions: [{ text: 'Warding Flare', sources: [] }] },
    spells: {
      slots: [{ level: 1, total: 4 }],
      known: [{ name: 'Guidance', level: 0, group: 'cantrip', key: 'guidance', time: '1 a', range: 'Touch', save: null, duration: 'Conc, 1 min', description: 'Adds 1d4 to a check' }],
      canPrepare: [{ name: 'Bless', level: 1, key: 'bless', time: '1 a', range: '30 ft', save: null, duration: 'Conc, 1 min', description: 'Adds 1d4 to attacks and saves' }],
    },
  },
  ...changes,
})

/** A spell without the details that came with #436. */
const noDetails = { key: null, time: null, range: null, save: null, duration: null, description: null }

function withPc() {
  const session = new Session()
  const pcId = session.dispatch({ type: 'addPc', name: 'Bran' }).createdId!
  return { session, pcId, pc: () => session.dmModel().pcs.find((p) => p.id === pcId)! }
}

/** A saved Project with its JSON changed by hand. */
function edited(saved: Uint8Array, edit: (json: { formatVersion: number; state: { prep: { pcs: Record<string, unknown>[] } } }) => void): Uint8Array {
  const files = unzipSync(saved)
  const json = JSON.parse(strFromU8(files['project.json']))
  edit(json)
  return zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) })
}

describe('a PC’s Character Sheet (#277)', () => {
  it('is attached to a PC, which keeps its own name; Undo takes it off', () => {
    const { session, pcId, pc } = withPc()
    expect(pc().sheet).toBeNull()
    session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheet() })
    expect(pc()).toMatchObject({ name: 'Bran', sheet: sheet() })
    session.dispatch({ type: 'undo' })
    expect(pc().sheet).toBeNull()
    session.dispatch({ type: 'redo' })
    expect(pc().sheet).toEqual(sheet())
  })

  it('is replaced as a whole by a Re-import', () => {
    const { session, pcId, pc } = withPc()
    session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheet() })
    const levelled = sheet({ importedAt: 1_800_000_000_000, unreadFields: [] })
    levelled.data.header.level = 7
    levelled.data.feats = []
    session.dispatch({ type: 'importCharacterSheet', pcId, sheet: levelled })
    expect(pc().sheet).toEqual(levelled)
    session.dispatch({ type: 'undo' })
    expect(pc().sheet).toEqual(sheet())
  })

  it('makes a PC named after the sheet’s character, in one Undo step', () => {
    const session = new Session()
    const { createdId } = session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheet() })
    expect(session.dmModel().pcs).toEqual([{ id: createdId, name: 'Brannor Vale', colour: null, inCombat: false, sheet: sheet() }])
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().pcs).toEqual([])
  })

  it('names the PC after the file when the sheet has no name', () => {
    const session = new Session()
    const nameless = sheet()
    nameless.data.header.name = null
    session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: nameless })
    session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: { ...nameless, pdfPath: '/home/dm/Lia v2.pdf' } })
    expect(session.dmModel().pcs.map((p) => p.name)).toEqual(['brannor-secret', 'Lia v2'])
  })

  it('puts a PC made from a sheet in the Combat going on, as Add PC does', () => {
    const { session } = withPc()
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheet() })
    expect(session.dmModel().combat!.combatants.map((c) => [c.name, c.initiative])).toEqual([['Bran', null], ['Brannor Vale', null]])
  })

  it('refuses a PC that is gone', () => {
    expect(() => new Session().dispatch({ type: 'importCharacterSheet', pcId: 'pc-9', sheet: sheet() })).toThrow('No PC')
  })
})

describe('saving a Character Sheet with the Project', () => {
  it('keeps it', () => {
    const { session, pcId } = withPc()
    session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheet() })
    expect(Session.load(session.save()).dmModel().pcs[0].sheet).toEqual(sheet())
  })

  it('opens a Project from before Character Sheets unchanged', () => {
    const { session } = withPc()
    const old = edited(session.save(), (json) => {
      json.formatVersion = 26
    })
    expect(Session.load(old).dmModel().pcs).toEqual(session.dmModel().pcs)
  })

  it.each([['text', 'nonsense'], ['a list', []], ['null', null], ['an empty object', {}], ['data of the wrong kind', { data: 3, pdfPath: 'x.pdf' }]])('opens a Project whose sheet is %s, without that sheet', (_what, bad) => {
    const { session, pcId } = withPc()
    session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheet() })
    const damaged = edited(session.save(), (json) => {
      json.state.prep.pcs[0].sheet = bad
    })
    expect(Session.load(damaged).dmModel().pcs).toEqual([{ id: pcId, name: 'Bran', colour: null, inCombat: false, sheet: null }])
  })

  it('keeps the sound parts of a damaged sheet and blanks the rest', () => {
    const { session, pcId } = withPc()
    session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheet() })
    const damaged = edited(session.save(), (json) => {
      const saved = json.state.prep.pcs[0].sheet as Record<string, unknown> & { data: Record<string, unknown> }
      delete saved.importedAt
      saved.unreadFields = 'all'
      Object.assign(saved.data, {
        header: { ...(saved.data.header as object), ac: { evil: true }, name: 7 },
        abilities: [null, { ability: 'Luck' }, { ability: 'Str', score: '14' }],
        skills: 'none',
        attacks: [{ toHit: '+5' }, { name: 'Bow', toHit: 5 }],
        spells: { known: [{ name: 'Light', group: 'mine' }], slots: [{ level: 1 }, { level: 2, total: 3 }] },
      })
    })
    const kept = Session.load(damaged).dmModel().pcs[0].sheet!
    expect(kept).toMatchObject({ pdfPath: sheet().pdfPath, importedAt: 0, unreadFields: [] })
    expect(kept.data).toEqual({
      ...sheet().data,
      header: { ...sheet().data.header, ac: null, name: null },
      abilities: [{ ability: 'Str', score: null, modifier: null, save: null, saveProficient: false }],
      skills: [],
      attacks: [{ name: 'Bow', toHit: null, damage: null, damageType: null, range: null, description: null }],
      spells: { known: [{ name: 'Light', level: null, group: 'known', ...noDetails }], slots: [{ level: 2, total: 3 }], canPrepare: [] },
    })
  })
})

/** The sheet as a Project holds it after `edit`, once loaded, saved and loaded again. */
function reloaded(edit: (data: Record<string, unknown>) => void) {
  const { session, pcId } = withPc()
  session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheet() })
  const file = edited(session.save(), (json) => edit((json.state.prep.pcs[0].sheet as { data: Record<string, unknown> }).data))
  return Session.load(Session.load(file).save()).dmModel().pcs[0].sheet!.data
}

describe('the action lines of a saved Character Sheet (#435)', () => {
  it('are null on a sheet imported before the app read them, and stay so, unlike on one without any', () => {
    const old = reloaded((data) => {
      delete data.actionLines
      data.limitedFeatures = [{ name: 'Turn Undead', uses: '2', recovery: 'short rest' }]
    })
    expect(old).toEqual({ ...sheet().data, actionLines: null, limitedFeatures: [{ name: 'Turn Undead', uses: '2', recovery: 'short rest', sources: [] }] })
    const none = { actions: [], bonusActions: [], reactions: [] }
    expect(reloaded((data) => Object.assign(data, { actionLines: none })).actionLines).toEqual(none)
  })

  it('load as blank where they are damaged', () => {
    expect(reloaded((data) => Object.assign(data, { actionLines: 'all of them' })).actionLines).toEqual({ actions: [], bonusActions: [], reactions: [] })
    const damaged = reloaded((data) => {
      data.actionLines = { actions: [null, { sources: ['x'] }, { text: 'Dash', sources: 'Rogue' }], bonusActions: { evil: true }, reactions: [{ text: 'Parry', sources: [3, 'Fighter: Parry'] }] }
      data.limitedFeatures = [{ name: 'Rage', uses: '2', recovery: 'dawn', sources: { evil: true } }]
    })
    expect(damaged.actionLines).toEqual({ actions: [{ text: 'Dash', sources: [] }], bonusActions: [], reactions: [{ text: 'Parry', sources: ['Fighter: Parry'] }] })
    expect(damaged.limitedFeatures).toEqual([{ name: 'Rage', uses: '2', recovery: 'dawn', sources: [] }])
  })
})

describe('the spell details of a saved Character Sheet (#436)', () => {
  it('stay as imported', () => {
    expect(reloaded(() => {}).spells).toEqual(sheet().data.spells)
  })

  it('are null on a sheet imported before the app read them, and stay so', () => {
    const old = reloaded((data) => {
      data.spells = { slots: [], known: [{ name: 'Guidance', level: 0, group: 'cantrip' }], canPrepare: [{ name: 'Bless', level: 1 }] }
    })
    expect(old.spells).toEqual({ slots: [], known: [{ name: 'Guidance', level: 0, group: 'cantrip', ...noDetails }], canPrepare: [{ name: 'Bless', level: 1, ...noDetails }] })
  })

  it('load as blank where they are damaged', () => {
    const damaged = reloaded((data) => {
      data.spells = { slots: [], known: [], canPrepare: [{ name: 'Bless', level: 1, key: 'bless', time: 1, range: ['30 ft'], save: { evil: true }, duration: 'Conc, 1 min', description: false }] }
    })
    expect(damaged.spells.canPrepare).toEqual([{ name: 'Bless', level: 1, ...noDetails, key: 'bless', duration: 'Conc, 1 min' }])
  })
})

describe('what the tooltips say of a spell on a saved Character Sheet (#488)', () => {
  const told = { fullName: 'Moth\u2019s Cloak', source: 'warlock', base: { level: 1, time: '1 action', range: 'Touch', duration: '8 hours' }, changedBy: [{ feature: 'Warlock: Cloak of Moths', details: ['range' as const] }, { feature: 'Moth Pact', details: [] }] }
  const withTold = (parts: unknown) =>
    reloaded((data) => {
      data.spells = { slots: [], known: [{ name: 'Moth Cloak', level: 1, group: 'known', ...(parts as object) }], canPrepare: [{ name: 'Ashfall', level: 3, ...(parts as object) }] }
    }).spells

  it('stays as imported', () => {
    expect(withTold(told)).toEqual({ slots: [], known: [{ name: 'Moth Cloak', level: 1, group: 'known', ...noDetails, ...told }], canPrepare: [{ name: 'Ashfall', level: 3, ...noDetails, ...told }] })
  })

  it('is not there on a sheet imported before the app read them, and stays so', () => {
    expect(Object.keys(withTold({}).known[0]).sort()).toEqual(['description', 'duration', 'group', 'key', 'level', 'name', 'range', 'save', 'time'])
  })

  it('is left out where it is damaged', () => {
    expect(withTold({ fullName: 7, source: null, base: 'Touch', changedBy: { evil: true } }).canPrepare).toStrictEqual([{ name: 'Ashfall', level: 3, ...noDetails }])
    expect(withTold({ base: { level: 'one', range: 'Touch', save: 'Dex' }, changedBy: [null, { details: ['range'] }, { feature: 'Moth Pact', details: ['range', 'save', 3] }, { feature: 'Long Lance' }] }).canPrepare).toStrictEqual([
      { name: 'Ashfall', level: 3, ...noDetails, base: { range: 'Touch' }, changedBy: [{ feature: 'Moth Pact', details: ['range'] }, { feature: 'Long Lance', details: [] }] },
    ])
  })

  it('has the full name of a spell of an older sheet from its key, or without the marks it printed', () => {
    const named = (name: string, key: string | null) => fullSpellName({ name, key })
    expect(named('Prot. from Evil/Good', 'protection from evil and good')).toBe('Protection from Evil and Good')
    expect(named('Ashen Gaze \u25C9 (R)', 'ashen gaze')).toBe('Ashen Gaze')
    expect(named('Ashen Gaze (R)', null)).toBe('Ashen Gaze')
  })
})

describe('what players get of a Character Sheet', () => {
  it('is nothing: not the sheet nor its PDF path, with the PC on the Turn Order Strip and the Map Sent', () => {
    const { session, pcId } = withPc()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(700, 700), name: 'Arena' })
    const without = session.dispatch({ type: 'addPc', name: 'Bran' }).createdId ?? pcId
    session.dispatch({ type: 'startCombat', tokenIds: [], pcIds: [without] })
    session.dispatch({ type: 'send' })
    const before = session.playerModel()!
    expect(before.combat!.combatants.map((c) => c.name)).toEqual(['Bran'])

    session.dispatch({ type: 'importCharacterSheet', pcId: without, sheet: sheet() })
    expect(session.dmModel().pcs.find((p) => p.id === without)!.sheet).not.toBeNull()
    expect(session.playerModel()).toEqual(before)
    session.dispatch({ type: 'send' })
    expect(session.playerModel()).toEqual(before)
    expect(JSON.stringify(session.playerModel())).not.toMatch(/sheet|pdf|brannor|Channel Divinity|Turn Undead|Warding Flare|Guidance|Tiefling/i)
  })

  it('is nothing of a PC’s version of a spell either (#488): once placed, its area is that of the Library’s Spell', () => {
    const ashfall: WithArea<Spell> = { id: 'ashfall', name: 'Ashfall', level: 3, shape: 'sphere', size: 20, castingTime: '1 action', range: '150 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true, text: 'Hot ash rains down.', source: 'Homebrew' }
    const row = sheetSpell('Ashfall', { level: 3, time: '1 bns', range: '300 ft', save: 'Dex', duration: 'Conc, 1 min', description: '20-ft rad; 3d6+4 Fire dmg', source: 'warlock', base: { range: '150 feet' }, changedBy: [{ feature: 'Warlock: Long Embers', details: ['range'] }] })
    const placed = (spellOf: (session: Session, pcId: string) => WithArea<Spell>) => {
      const session = new Session()
      session.dispatch({ type: 'importImageMap', bytes: fakePng(700, 700), name: 'Arena' })
      const pcId = session.dispatch({ type: 'addPc', name: 'Bran' }).createdId!
      session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheetWithSpells([row]) })
      session.dispatch({ type: 'rememberSpellAnswers', pcId, answers: [{ source: 'warlock', key: 'ashfall', said: { level: 3, castingTime: '1 bonus action', range: '150 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true }, answer: 'keepBoth', own: ['castingTime'] }] })
      session.dispatch({ type: 'startCombat', tokenIds: [], pcIds: [pcId] })
      session.dispatch({ type: 'addEffectMarker', marker: markerFromAreaEffect(areaEffectOfSpell(spellOf(session, pcId)), { origin: { x: 350, y: 350 }, rotation: 0, offGrid: false }, { pcId }) })
      session.dispatch({ type: 'send' })
      const model = session.playerModel()!
      return { ...model, effectMarkers: model.effectMarkers.map(({ id: _id, placedAt: _at, ...marker }) => marker) }
    }
    const ofPc = placed((session, pcId) => {
      const { sheet, tracking } = session.dmModel().pcs.find((p) => p.id === pcId)!
      const version = pcSpells(sheet!, [ashfall], tracking)(row)
      expect(version.changed).toEqual({ castingTime: 'this PC', range: 'Warlock: Long Embers' })
      return version.toPlace!
    })
    expect(ofPc.effectMarkers).toEqual([expect.objectContaining({ label: 'Ashfall', kind: 'sphere', sizeFt: 20 })])
    expect(ofPc.effectMarkers).toEqual(placed(() => ashfall).effectMarkers)
    expect(JSON.stringify(ofPc)).not.toMatch(/castingTime|bonus action|range|\d+ ft|Long Embers|this PC|Hot ash|3d6|Homebrew|warlock|Dex/i)
  })
})
