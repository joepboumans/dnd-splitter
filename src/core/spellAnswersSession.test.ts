// What the DM answered about the spells of a PC's Character Sheet when it was imported (ADR-0041), through the Session.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { KnownSheetSpell } from './characterSheet'
import { Session } from './session'
import type { SpellAnswer } from './spellAnswers'
import { fakePng, sheetSpell, sheetWithSpells } from './testing'

const cloak = (source: string, range: string): KnownSheetSpell => sheetSpell('Moth Cloak', { source, level: 1, time: '1 a', range, duration: '8 h' })
const kept = (source: string, range: string, changes: Partial<SpellAnswer> = {}): SpellAnswer => ({
  source,
  key: 'moth cloak',
  said: { level: 1, castingTime: '1 action', range, duration: '8 hours', concentration: false },
  answer: 'keepBoth',
  own: ['range'],
  ...changes,
})

function withMaelis(...spells: KnownSheetSpell[]) {
  const session = new Session()
  const pcId = session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheetWithSpells(spells) }).createdId!
  return {
    session,
    pcId,
    remember: (...answers: SpellAnswer[]) => session.dispatch({ type: 'rememberSpellAnswers', pcId, answers }),
    reimport: (...next: KnownSheetSpell[]) => session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheetWithSpells(next) }),
    answers: (of: Session = session) => of.dmModel().pcs[0].tracking?.spellAnswers,
  }
}

/** The Project saved and opened again, with the PC's answers changed by hand. */
function reloaded(session: Session, spellAnswers?: unknown): Session {
  const files = unzipSync(session.save())
  const json = JSON.parse(strFromU8(files['project.json']))
  if (spellAnswers !== undefined) json.state.prep.pcs[0].tracking = { spellAnswers }
  return Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
}

describe('remembering the answers about a sheet\u2019s spells (#488)', () => {
  it('keeps them beside the sheet, by the spell\u2019s source and key, and with the Project', () => {
    const { session, remember, answers } = withMaelis(cloak('warlock', 'Self'), cloak('magic initiate', 'Touch'))
    expect(answers()).toBeUndefined()
    remember(kept('warlock', 'Self'), kept('magic initiate', 'Touch', { answer: 'skip', own: undefined }))
    expect(answers()).toEqual([kept('warlock', 'Self'), { ...kept('magic initiate', 'Touch'), answer: 'skip', own: undefined }])
    expect(answers(reloaded(session))).toEqual(answers())
    expect(session.dmModel().pcs[0].sheet).toEqual(sheetWithSpells([cloak('warlock', 'Self'), cloak('magic initiate', 'Touch')]))
  })

  it('keeps one for each thing a sheet says of a spell it lists twice under one source', () => {
    const { remember, answers } = withMaelis(cloak('warlock', 'Self'), cloak('warlock', 'Touch'))
    remember(kept('warlock', 'Self'))
    remember(kept('warlock', 'Touch', { answer: 'no' }))
    expect(answers()).toEqual([kept('warlock', 'Self'), kept('warlock', 'Touch', { answer: 'no' })])
  })

  it('has the last answer, and none about what the sheet no longer says', () => {
    const { remember, reimport, answers } = withMaelis(cloak('warlock', 'Self'))
    remember(kept('warlock', 'Self'))
    remember(kept('warlock', 'Self', { answer: 'skip', own: undefined }))
    expect(answers()).toMatchObject([{ answer: 'skip' }])
    reimport(cloak('warlock', '60 ft'))
    remember(kept('warlock', '60 ft'))
    expect(answers()).toEqual([kept('warlock', '60 ft')])
  })

  it('keeps them through a Re-import, also for a spell the new sheet leaves out, which may come back', () => {
    const { remember, reimport, answers } = withMaelis(cloak('warlock', 'Self'))
    remember(kept('warlock', 'Self'))
    reimport(sheetSpell('Ashfall'))
    expect(answers()).toEqual([kept('warlock', 'Self')])
  })

  it('is part of the import for Undo: one step takes back both, and Redo brings both', () => {
    const { session, remember, answers } = withMaelis(cloak('warlock', 'Self'))
    remember(kept('warlock', 'Self'))
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().pcs).toEqual([])
    session.dispatch({ type: 'redo' })
    expect(answers()).toEqual([kept('warlock', 'Self')])
  })

  it('refuses a PC without a Character Sheet', () => {
    const { session, pcId } = withMaelis()
    const bare = session.dispatch({ type: 'addPc', name: 'Bran' }).createdId!
    expect(() => session.dispatch({ type: 'rememberSpellAnswers', pcId: bare, answers: [] })).toThrow('Character Sheet')
    expect(() => session.dispatch({ type: 'rememberSpellAnswers', pcId: `${pcId}x`, answers: [] })).toThrow('No PC')
  })

  it('opens a Project with damaged answers, keeping the sound ones', () => {
    const { session, answers } = withMaelis(cloak('warlock', 'Self'))
    const good = kept('warlock', 'Self')
    const bad = [null, 'yes', { ...good, key: 3 }, { ...good, said: { castingTime: 7 } }, { ...good, said: undefined }, { ...good, answer: 'maybe' }]
    expect(answers(reloaded(session, [...bad, { ...good, own: ['range', 'size', 4], more: true, said: { ...good.said, text: 'x' } }]))).toEqual([good])
    expect(answers(reloaded(session, 'all'))).toBeUndefined()
  })

  it('tells players nothing of them', () => {
    const session = new Session()
    session.dispatch({ type: 'importImageMap', bytes: fakePng(700, 700) })
    const pcId = session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheetWithSpells([cloak('warlock', 'Self')]) }).createdId!
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'send' })
    const before = JSON.stringify(session.playerModel())
    expect(before).toContain('Maelis Crane')
    session.dispatch({ type: 'rememberSpellAnswers', pcId, answers: [kept('warlock', 'Self')] })
    expect(session.dmModel().pcs[0].tracking).toEqual({ spellAnswers: [kept('warlock', 'Self')] })
    expect(JSON.stringify(session.playerModel())).toBe(before)
    expect(before).not.toContain('moth cloak')
  })
})
