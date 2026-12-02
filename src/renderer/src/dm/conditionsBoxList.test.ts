import { describe, expect, it } from 'vitest'
import { conditionsBoxEntries, entryLabel, matchingCustomConditions, moveHighlight, putOnCommand, takeOffCommand } from './conditionsBoxList'

const saved = [{ name: 'Hexed', description: 'Cursed by the warlock' }, { name: 'Marked' }]
const bare = { conditions: [], concentrating: null }
const labels = (typed: string, on: Parameters<typeof conditionsBoxEntries>[1] = bare) => conditionsBoxEntries(typed, on, saved).map(entryLabel)

describe('the Conditions box list', () => {
  it('holds Concentrating, the 15 5e conditions and the saved Custom Conditions, in that order', () => {
    const all = labels('')
    expect(all).toHaveLength(1 + 15 + 2)
    expect(all.slice(0, 3)).toEqual(['Concentrating', 'Blinded', 'Charmed'])
    expect(all.slice(-2)).toEqual(['Hexed', 'Marked'])
  })

  it('typing filters it, ignoring case; Concentrating stays first when it matches', () => {
    expect(labels('CON')).toEqual(['Concentrating', 'Unconscious', '"CON" as a Tag (DM only)', '"CON" as a new Custom Condition'])
    expect(labels('ed')).toEqual(['Blinded', 'Charmed', 'Deafened', 'Frightened', 'Grappled', 'Incapacitated', 'Paralyzed', 'Petrified', 'Poisoned', 'Restrained', 'Stunned', 'Hexed', 'Marked', '"ed" as a Tag (DM only)', '"ed" as a new Custom Condition'])
  })

  it('offers typed text that matches no entry exactly as a Tag first, then as a new Custom Condition', () => {
    expect(conditionsBoxEntries(' secret door ', bare, saved)).toEqual([
      { kind: 'tag', text: 'secret door', on: null },
      { kind: 'new', name: 'secret door', on: null },
    ])
    expect(labels('hexed')).toEqual(['Hexed'])
    expect(labels(' poisoned')).toEqual(['Poisoned'])
    expect(labels('concentrating')).toEqual(['Concentrating'])
  })

  const on = {
    conditions: [
      { id: 'k1', kind: '5e' as const, name: 'prone' },
      { id: 'k2', kind: 'custom' as const, name: 'HEXED' },
      { id: 'k3', kind: 'tag' as const, name: 'Marked' },
      { id: 'k4', kind: 'tag' as const, name: 'has the key' },
    ],
    concentrating: { spell: null },
  }

  it('ticks what is already on the Combatant, with what to take off', () => {
    const entries = conditionsBoxEntries('', on, saved)
    expect(entries[0]).toEqual({ kind: 'concentrating', on: 'concentrating' })
    expect(entries.find((e) => e.kind === '5e' && e.condition === 'prone')).toEqual({ kind: '5e', condition: 'prone', on: 'k1' })
    expect(entries.find((e) => e.kind === '5e' && e.condition === 'blinded')).toEqual({ kind: '5e', condition: 'blinded', on: null })
    expect(entries.filter((e) => e.kind === 'custom')).toEqual([
      { kind: 'custom', custom: saved[0], on: 'k2' },
      { kind: 'custom', custom: saved[1], on: null },
    ])
    expect(conditionsBoxEntries('', bare, saved)[0]).toEqual({ kind: 'concentrating', on: null })
  })

  it('lists the Tags on the Combatant, ticked, after the Custom Conditions; typing one again offers no duplicate', () => {
    expect(conditionsBoxEntries('', on, saved).slice(-2)).toEqual([
      { kind: 'tag', text: 'Marked', on: 'k3' },
      { kind: 'tag', text: 'has the key', on: 'k4' },
    ])
    expect(conditionsBoxEntries(' HAS THE KEY', on, saved)).toEqual([{ kind: 'tag', text: 'has the key', on: 'k4' }])
  })

  it('choosing what is on takes it off, except Concentrating, which step 2 replaces', () => {
    const [concentrating, ...rest] = conditionsBoxEntries('', on, saved)
    expect(takeOffCommand(concentrating)).toBeNull()
    expect(rest.filter((e) => e.on).map(takeOffCommand)).toEqual(['k1', 'k2', 'k3', 'k4'].map((conditionId) => ({ type: 'removeCondition', conditionId })))
    expect(takeOffCommand({ kind: '5e', condition: 'blinded', on: null })).toBeNull()
  })
})

describe('putting the chosen entry on (step 2)', () => {
  const ends = { combatantId: 'g2', at: 'start' as const, rounds: 2 }
  it('puts a 5e condition, a saved or new Custom Condition, or a Tag on, with its duration if timed', () => {
    expect(putOnCommand({ kind: '5e', condition: 'stunned', on: null }, 'g1', '', ends)).toEqual({ type: 'addCondition', combatantId: 'g1', condition: 'stunned', ends })
    expect(putOnCommand({ kind: 'custom', custom: saved[0], on: null }, 'g1', '', undefined)).toEqual({ type: 'addCondition', combatantId: 'g1', custom: saved[0] })
    expect(putOnCommand({ kind: 'new', name: 'Glowing', on: null }, 'g1', '', undefined)).toEqual({ type: 'addCondition', combatantId: 'g1', custom: { name: 'Glowing' } })
    expect(putOnCommand({ kind: 'new', name: 'Glowing', on: null }, 'g1', ' Sheds dim light ', undefined)).toEqual({ type: 'addCondition', combatantId: 'g1', custom: { name: 'Glowing', description: 'Sheds dim light' } })
    expect(putOnCommand({ kind: 'tag', text: 'has the key', on: null }, 'g1', '', undefined)).toEqual({ type: 'addCondition', combatantId: 'g1', tag: 'has the key' })
  })

  it('marks it Concentrating, on the spell if one is named', () => {
    expect(putOnCommand({ kind: 'concentrating', on: null }, 'g1', ' Hold Person ', ends)).toEqual({ type: 'setConcentration', combatantId: 'g1', spell: 'Hold Person', ends })
    expect(putOnCommand({ kind: 'concentrating', on: null }, 'g1', '  ', undefined)).toEqual({ type: 'setConcentration', combatantId: 'g1' })
  })
})

describe('saved Custom Conditions and the highlight', () => {
  const more = [...saved, { name: 'Hex-bound' }]
  it('matches the saved Custom Conditions whose name contains what is typed, ignoring case', () => {
    expect(matchingCustomConditions('HE', more).map((s) => s.name)).toEqual(['Hexed', 'Hex-bound'])
    expect(matchingCustomConditions('', more)).toEqual(more)
  })

  it('Up and Down move the highlight through the list, wrapping round', () => {
    expect(moveHighlight(null, 1, 2)).toBe(0)
    expect(moveHighlight(0, 1, 2)).toBe(1)
    expect(moveHighlight(1, 1, 2)).toBe(0)
    expect(moveHighlight(null, -1, 2)).toBe(1)
    expect(moveHighlight(0, -1, 2)).toBe(1)
    expect(moveHighlight(null, 1, 0)).toBeNull()
  })
})
