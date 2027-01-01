import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, areaEffectsOf, markerFromAreaEffect, placeAreaEffect, type WithArea } from './areaEffects'
import type { Spell, StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 30, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }

const web: WithArea<Spell> = { id: 'web', name: 'Web', shape: 'cube', size: 20, duration: 'Up to 1 hour', concentration: true }
const fogCloud: WithArea<Spell> = { id: 'fog', name: 'Fog Cloud', shape: 'sphere', size: 20, duration: 'Up to 1 minute', concentration: true }
const fireball: WithArea<Spell> = { id: 'fireball', name: 'Fireball', shape: 'sphere', size: 20, damageType: 'fire' }

/** A Session with Goblins 1 and 2 (rolling 15 and 10) on a revealed Map; in Combat, Goblin 1's turn, unless `combat` is false. */
function fight(combat = true) {
  const rolls = [15, 10]
  const session = new Session({ rollD20: () => rolls.shift()! })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 1000, y: 1000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  const goblin1 = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
  const goblin2 = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 350, y: 150 } }).createdId!
  if (combat) session.dispatch({ type: 'startCombat' })
  return { session, goblin1, goblin2 }
}

/** Places a Spell cast by `casterTokenId` (or by nobody), as the Spell search and a click on the Map do. */
function place(session: Session, spell: WithArea<Spell>, casterTokenId: string | null) {
  const area = areaEffectOfSpell(spell)
  const caster = session.dmModel().tokens.find((t) => t.id === casterTokenId) ?? null
  const placement = placeAreaEffect(area, { x: 600, y: 600 }, caster, session.dmModel().calibration)
  return session.dispatch({ type: 'addEffectMarker', marker: markerFromAreaEffect(area, placement, caster ? { tokenId: caster.id } : undefined) }).createdId!
}

const concentrating = (session: Session, name: string) => {
  const c = session.dmModel().combat!.combatants.find((x) => x.name === name)!.concentrating
  return c && { spell: c.spell, turnsLeft: c.turnsLeft }
}
const notices = (session: Session) =>
  session.dmModel().combat!.concentrationNotices.map((n) => (n.kind === 'save' ? `${n.combatantName}: DC ${n.dc}` : `${n.combatantName} ${n.spell ?? '-'}: ${n.markers.map((m) => m.label).join(', ')}`))

describe('placing a concentration Spell', () => {
  it('in Combat marks its caster Concentrating with the Spell, for the Spell’s duration in Rounds', () => {
    const { session, goblin1 } = fight()
    place(session, fogCloud, goblin1)
    expect(concentrating(session, 'Goblin 1')).toEqual({ spell: 'Fog Cloud', turnsLeft: 10 })
    expect(concentrating(session, 'Goblin 2')).toBeNull()
  })

  it('a second one replaces the first, offering the first one’s Effect Marker for removal', () => {
    const { session, goblin1 } = fight()
    place(session, fogCloud, goblin1)
    place(session, web, goblin1)
    expect(concentrating(session, 'Goblin 1')).toEqual({ spell: 'Web', turnsLeft: null })
    expect(notices(session)).toEqual(['Goblin 1 Fog Cloud: Fog Cloud'])
  })

  it('from a Stat Block’s place button that names a Library Spell marks the Token’s Combatant', () => {
    const { session, goblin2 } = fight()
    const spellcasting = { name: 'Spellcasting', text: 'The goblin casts one of the following spells: 1/day: stinking mist' }
    const stinkingMist: WithArea<Spell> = { id: 'mist', name: 'Stinking Mist', shape: 'sphere', size: 15, duration: 'Up to 3 rounds', concentration: true }
    const area = areaEffectsOf(spellcasting, [stinkingMist])[0]
    const caster = session.dmModel().tokens.find((t) => t.id === goblin2)!
    const placement = placeAreaEffect(area, { x: 600, y: 600 }, caster, session.dmModel().calibration)
    session.dispatch({ type: 'addEffectMarker', marker: markerFromAreaEffect(area, placement, { tokenId: goblin2 }) })
    expect(concentrating(session, 'Goblin 2')).toEqual({ spell: 'Stinking Mist', turnsLeft: 3 })
  })

  it('is one undo step with the placing', () => {
    const { session, goblin1 } = fight()
    place(session, fogCloud, goblin1)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().effectMarkers).toEqual([])
    expect(concentrating(session, 'Goblin 1')).toBeNull()
  })

  it('marks nobody without a caster, or for a Spell without concentration', () => {
    const { session, goblin1 } = fight()
    place(session, fogCloud, null)
    place(session, fireball, goblin1)
    expect(concentrating(session, 'Goblin 1')).toBeNull()
    expect(concentrating(session, 'Goblin 2')).toBeNull()
  })

  it('outside Combat marks nobody, and Combat started later does not either', () => {
    const { session, goblin1 } = fight(false)
    place(session, fogCloud, goblin1)
    expect(session.dmModel().effectMarkers.map((m) => m.label)).toEqual(['Fog Cloud'])
    session.dispatch({ type: 'startCombat' })
    expect(concentrating(session, 'Goblin 1')).toBeNull()
  })
})
