import { strFromU8, strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'
import { format17Files } from './testing'

const recent = (session: Session) => session.dmModel().recentSpells

describe('Recent Spells', () => {
  it('a new Project has none', () => {
    expect(recent(new Session())).toEqual([])
  })

  it('placing a Spell puts it first, once, and keeps the ten most recent', () => {
    const session = new Session()
    for (const name of ['Fireball', 'Shatter', 'fireball']) session.dispatch({ type: 'addRecentSpell', name })
    expect(recent(session)).toEqual(['fireball', 'Shatter'])

    for (let i = 1; i <= 12; i++) session.dispatch({ type: 'addRecentSpell', name: `Spell ${i}` })
    expect(recent(session)).toHaveLength(10)
    expect(recent(session)[0]).toBe('Spell 12')
    expect(recent(session)[9]).toBe('Spell 3')
  })

  it('is not an undo step', () => {
    const session = new Session()
    session.dispatch({ type: 'addRecentSpell', name: 'Fireball' })
    expect(session.dmModel().canUndo).toBe(false)
  })

  it('is saved with the Project', () => {
    const session = new Session()
    session.dispatch({ type: 'addRecentSpell', name: 'Fireball' })
    session.dispatch({ type: 'addRecentSpell', name: 'Shatter' })
    expect(recent(Session.load(session.save()))).toEqual(['Shatter', 'Fireball'])
  })

  it('an older Project without them loads with none', () => {
    const files = format17Files(new Session().save())
    const json = JSON.parse(strFromU8(files['project.json']))
    const { recentSpells: _gone, ...v12State } = json.state
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 12, state: v12State }))
    expect(recent(Session.load(zipSync(files)))).toEqual([])
  })
})
