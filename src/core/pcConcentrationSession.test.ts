// A PC Concentrating on a Spell placed from its Character Sheet (#442): the mark, and its Effect Markers offered for removal.
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, markerFromAreaEffect, type WithArea } from './areaEffects'
import type { Spell, StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 30, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }

const web: WithArea<Spell> = { id: 'web', name: 'Web', shape: 'cube', size: 20, duration: 'Up to 1 hour', concentration: true }
const fogCloud: WithArea<Spell> = { id: 'fog', name: 'Fog Cloud', shape: 'sphere', size: 20, duration: 'Up to 1 minute', concentration: true }
const briefMist: WithArea<Spell> = { id: 'mist', name: 'Brief Mist', shape: 'sphere', size: 15, duration: 'Up to 2 rounds', concentration: true }
const lasting: WithArea<Spell> = { id: 'cloud', name: 'Lasting Cloud', shape: 'sphere', size: 15, duration: '1 minute' }

/** Goblin 1 (15), then the PCs Bran (12) and Aria (8), in Combat on Goblin 1's turn unless `combat` is false. */
function fight(combat = true) {
  const session = new Session({ rollD20: () => 13 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  const token = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
  const bran = session.dispatch({ type: 'addPc', name: 'Bran' }).createdId!
  const aria = session.dispatch({ type: 'addPc', name: 'Aria' }).createdId!
  if (combat) session.dispatch({ type: 'startCombat', initiatives: { [bran]: 12, [aria]: 8 } })
  return { session, token, bran, aria }
}

/** Places a Spell cast by a PC, as Place in its Combat options and a click on the Map do. */
const place = (session: Session, spell: WithArea<Spell>, pcId: string) =>
  session.dispatch({ type: 'addEffectMarker', marker: markerFromAreaEffect(areaEffectOfSpell(spell), { origin: { x: 600, y: 600 }, rotation: 0, offGrid: false }, { pcId }) }).createdId!

const combatant = (session: Session, name: string) => session.dmModel().combat!.combatants.find((c) => c.name === name)!
const concentrating = (session: Session, name: string) => {
  const mark = combatant(session, name).concentrating
  return mark && { spell: mark.spell, turnsLeft: mark.turnsLeft }
}
const notices = (session: Session) =>
  session.dmModel().combat!.concentrationNotices.map((n) => (n.kind === 'save' ? `${n.combatantName}: DC ${n.dc}` : `${n.combatantName} ${n.spell ?? '-'}: ${n.markers.map((m) => m.label).join(', ')}`))
const labels = (session: Session) => session.dmModel().effectMarkers.map((m) => m.label)
const stop = (session: Session, name: string) => session.dispatch({ type: 'clearConcentration', combatantId: combatant(session, name).id })

describe('placing a concentration Spell cast by a PC', () => {
  it('marks that PC Concentrating on it, for its duration when that is in rounds or minutes, as one undo step', () => {
    const { session, bran, aria } = fight()
    place(session, fogCloud, bran)
    expect(concentrating(session, 'Bran')).toEqual({ spell: 'Fog Cloud', turnsLeft: 10 })
    expect(concentrating(session, 'Aria')).toBeNull()
    expect(concentrating(session, 'Goblin 1')).toBeNull()
    session.dispatch({ type: 'undo' })
    expect(concentrating(session, 'Bran')).toBeNull()
    expect(labels(session)).toEqual([])
    place(session, web, aria)
    expect(concentrating(session, 'Aria')).toEqual({ spell: 'Web', turnsLeft: null })
  })

  it('a new one replaces the old, whose Effect Marker is offered for removal and stays until the DM removes it', () => {
    const { session, bran, aria } = fight()
    const old = place(session, web, bran)
    place(session, web, aria)
    place(session, fogCloud, bran)
    expect(concentrating(session, 'Bran')).toMatchObject({ spell: 'Fog Cloud' })
    expect(notices(session)).toEqual(['Bran Web: Web'])
    expect(labels(session)).toEqual(['Web', 'Web', 'Fog Cloud'])
    session.dispatch({ type: 'removeEffectMarker', markerId: old })
    expect(notices(session)).toEqual([])
  })

  it('its mark and Effect Marker both end on the PC’s turn, also when placed on another’s', () => {
    const { session, bran } = fight()
    place(session, briefMist, bran)
    session.dispatch({ type: 'nextTurn' })
    expect(session.dmModel().combat!.ended).toEqual([])
    for (const _ of [1, 2]) session.dispatch({ type: 'nextTurn' })
    expect(labels(session)).toEqual(['Brief Mist'])
    session.dispatch({ type: 'nextTurn' })
    expect(session.dmModel().combat!.ended.map((e) => e.label).sort()).toEqual(['Brief Mist', 'Concentrating: Brief Mist'])
    expect(concentrating(session, 'Bran')).toBeNull()
    expect(labels(session)).toEqual([])
    session.dispatch({ type: 'previousTurn' })
    expect(concentrating(session, 'Bran')).toEqual({ spell: 'Brief Mist', turnsLeft: 1 })
    expect(notices(session)).toEqual([])
  })

  it('offers its Effect Markers on another Map too, and none of a Spell without concentration', () => {
    const { session, bran } = fight()
    place(session, web, bran)
    place(session, lasting, bran)
    session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })
    stop(session, 'Bran')
    expect(notices(session)).toEqual(['Bran Web: Web'])
  })

  it('marks nobody outside Combat or for a PC not in it, and Combat started later does not either', () => {
    const { session, token, bran, aria } = fight(false)
    place(session, web, bran)
    session.dispatch({ type: 'startCombat', tokenIds: [token], pcIds: [bran] })
    expect(concentrating(session, 'Bran')).toBeNull()
    place(session, fogCloud, aria)
    place(session, fogCloud, 'pc-gone')
    expect(session.dmModel().combat!.combatants.map((c) => c.concentrating)).toEqual([null, null])
    expect(labels(session)).toEqual(['Web', 'Fog Cloud', 'Fog Cloud'])
  })

  it('leaves nothing behind for a PC taken out of Combat or removed', () => {
    const { session, bran, aria } = fight()
    place(session, web, bran)
    place(session, web, aria)
    stop(session, 'Aria')
    session.dispatch({ type: 'removeCombatant', combatantId: combatant(session, 'Bran').id })
    session.dispatch({ type: 'removePc', pcId: aria })
    expect(notices(session)).toEqual([])
    expect(labels(session)).toEqual(['Web', 'Web'])
    // Back in the Combat, the PC still has the Effect Marker it cast.
    session.dispatch({ type: 'addToCombat', pcIds: [bran] })
    session.dispatch({ type: 'setConcentration', combatantId: combatant(session, 'Bran').id, spell: 'Bless' })
    stop(session, 'Bran')
    expect(notices(session)).toEqual(['Bran Bless: Web'])
  })

  it('is saved with the Project; a damaged caster is dropped, and players get nothing of it', () => {
    const { session, bran } = fight()
    place(session, web, bran)
    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.effectMarkers.map((m) => m.label)).toEqual(['Web'])
    expect(JSON.stringify(session.playerModel())).not.toContain('casterPcId')
    const loaded = Session.load(session.save()!)
    stop(loaded, 'Bran')
    expect(notices(loaded)).toEqual(['Bran Web: Web'])

    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    expect(json.state.prep.maps[0].markers[0].casterPcId).toBe(bran)
    json.state.prep.maps[0].markers[0].casterPcId = { id: bran }
    const damaged = Session.load(zipSync({ ...files, 'project.json': strToU8(JSON.stringify(json)) }))
    expect(JSON.parse(strFromU8(unzipSync(damaged.save())['project.json'])).state.prep.maps[0].markers[0]).not.toHaveProperty('casterPcId')
  })
})
