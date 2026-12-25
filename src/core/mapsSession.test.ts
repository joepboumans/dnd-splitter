import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { zipSync } from 'fflate'
import { fakeDd2vtt, fakePng, format17Files } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 } }

/** A Project whose first Map, the Tavern, is calibrated to 100 px Squares. */
function tavern() {
  const session = new Session({ rollD20: () => 10 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Tavern' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  return session
}

const maps = (session: Session) => session.dmModel().maps.map((m) => m.name)
const mapId = (session: Session, name: string) => session.dmModel().maps.find((m) => m.name === name)!.id
const openName = (session: Session) => session.dmModel().maps.find((m) => m.id === session.dmModel().openMapId)?.name

describe('a Project holds several Maps', () => {
  it('a new Project holds one Map, named after its file, both open and not yet shown', () => {
    const session = tavern()
    expect(maps(session)).toEqual(['Tavern'])
    expect(openName(session)).toBe('Tavern')
    expect(session.dmModel().shownMapId).toBeNull()
  })

  it('addMap adds a Map from an image, named after the file, and opens it', () => {
    const session = tavern()
    const cave = session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' }).createdId!

    expect(maps(session)).toEqual(['Tavern', 'Cave'])
    expect(session.dmModel().openMapId).toBe(cave)
    expect(session.dmModel().map).toMatchObject({ id: cave, width: 600, height: 400 })
    expect(session.dmModel().map!.pieces.map((p) => p.name)).toEqual(['Cave'])
  })

  it('a Token or Area added on one Map does not appear on another', () => {
    const session = tavern()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } })
    session.dispatch({ type: 'addArea', name: 'Bar', shapes: [] })
    session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })

    expect(session.dmModel().tokens).toEqual([])
    expect(session.dmModel().areas).toEqual([])

    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    expect(session.dmModel().tokens.map((t) => t.name)).toEqual(['Goblin 1'])
    expect(session.dmModel().areas.map((a) => a.name)).toEqual(['Bar'])
    expect(session.dmModel().calibration.pixelsPerSquare).toBe(100)
  })
})

/** The Tavern plus a Cave added after it; the Cave is open. */
function tavernAndCave() {
  const session = tavern()
  session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  return session
}

describe('managing Maps', () => {
  it('renames a Map, refusing an empty name', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'renameMap', mapId: mapId(session, 'Cave'), name: '  Deep cave ' })
    expect(maps(session)).toEqual(['Tavern', 'Deep cave'])
    expect(() => session.dispatch({ type: 'renameMap', mapId: mapId(session, 'Tavern'), name: ' ' })).toThrow(/name/)
  })

  it('reorders Maps', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'addMap', bytes: fakePng(300, 300), name: 'Road' })
    session.dispatch({ type: 'reorderMaps', mapId: mapId(session, 'Road'), toIndex: 0 })
    expect(maps(session)).toEqual(['Road', 'Tavern', 'Cave'])
    session.dispatch({ type: 'reorderMaps', mapId: mapId(session, 'Road'), toIndex: 9 })
    expect(maps(session)).toEqual(['Tavern', 'Cave', 'Road'])
  })

  it('Import Map into a Project with Maps adds one, from an image or a .dd2vtt, keeping the Project', () => {
    const session = tavern()
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'importDd2vtt', bytes: fakeDd2vtt({ width: 512, height: 256, pixelsPerGrid: 128 }), name: 'Tower' })

    expect(session.dmModel().projectName).toBe('Tavern')
    expect(maps(session)).toEqual(['Tavern', 'Tower'])
    expect(openName(session)).toBe('Tower')
    expect(session.dmModel().calibration.pixelsPerSquare).toBe(128)
    expect(session.dmModel().pcs.map((p) => p.name)).toEqual(['Aria'])
  })

  it('gives two Maps of the same image their own ids', () => {
    const session = tavern()
    session.dispatch({ type: 'addMap', bytes: fakePng(1000, 1000), name: 'Tavern at night' })
    const ids = session.dmModel().maps.map((m) => m.id)
    expect(new Set(ids).size).toBe(2)
  })

  it('deletes a Map with its Tokens and Areas, opening its neighbour, but never the last Map', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } })
    expect(session.dmModel().maps.find((m) => m.name === 'Cave')).toMatchObject({ tokenCount: 1, areaCount: 0, inCombatCount: 0 })
    session.dispatch({ type: 'startCombat' })
    expect(session.dmModel().maps.find((m) => m.name === 'Cave')).toMatchObject({ tokenCount: 1, inCombatCount: 1 })

    session.dispatch({ type: 'removeMap', mapId: mapId(session, 'Cave') })
    expect(maps(session)).toEqual(['Tavern'])
    expect(openName(session)).toBe('Tavern')
    expect(() => session.dispatch({ type: 'removeMap', mapId: mapId(session, 'Tavern') })).toThrow(/at least one Map/)
  })

  it('deleting the shown Map leaves players seeing it until the next Send', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'removeMap', mapId: mapId(session, 'Cave') })

    expect(session.playerModel()!.map).toMatchObject({ width: 600, height: 400 })
    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.map).toMatchObject({ width: 1000, height: 1000 })
  })

  it("deleting the shown Map leaves players its Effect Markers until the next Send, after undo and redo and reopening too", () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 300, y: 200 }, sizeFt: 20, label: 'Fireball' } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'removeMap', mapId: mapId(session, 'Cave') })
    const labels = (s: Session) => s.playerModel()!.effectMarkers.map((m) => m.label)

    expect(labels(session)).toEqual(['Fireball'])
    session.dispatch({ type: 'undo' })
    session.dispatch({ type: 'redo' })
    expect(labels(session)).toEqual(['Fireball'])
    expect(labels(Session.load(session.save()))).toEqual(['Fireball'])

    session.dispatch({ type: 'send' })
    expect(labels(session)).toEqual([])
  })

  it('opening a Map is not an edit: nothing to undo and nothing unsent', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(session.dmModel().unsent.count).toBe(0)

    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    // Undo skips the opening and undoes the Cave's Calibration, opening the Cave.
    session.dispatch({ type: 'undo' })
    expect(openName(session)).toBe('Cave')
    expect(session.dmModel().calibration.pixelsPerSquare).toBe(70)
  })
})

describe('one undo history for the Project', () => {
  it('undoing an edit on another Map opens that Map first', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'addArea', name: 'Bar', shapes: [] })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })

    session.dispatch({ type: 'undo' })
    expect(openName(session)).toBe('Tavern')
    expect(session.dmModel().areas).toEqual([])

    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    session.dispatch({ type: 'redo' })
    expect(openName(session)).toBe('Tavern')
    expect(session.dmModel().areas.map((a) => a.name)).toEqual(['Bar'])
  })

  it('undoing Add Map goes back to the Map that was open, and redoing it opens the new Map again', () => {
    const session = tavern()
    session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })

    session.dispatch({ type: 'undo' })
    expect(maps(session)).toEqual(['Tavern'])
    expect(openName(session)).toBe('Tavern')

    session.dispatch({ type: 'redo' })
    expect(maps(session)).toEqual(['Tavern', 'Cave'])
    expect(openName(session)).toBe('Cave')
  })

  it('undoing Delete Map brings it back with its Tokens, open', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } })
    session.dispatch({ type: 'removeMap', mapId: mapId(session, 'Cave') })

    session.dispatch({ type: 'undo' })
    expect(maps(session)).toEqual(['Tavern', 'Cave'])
    expect(openName(session)).toBe('Cave')
    expect(session.dmModel().tokens.map((t) => t.name)).toEqual(['Goblin 1'])
  })

  it('undoing a Combat step leaves the open Map open', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'addPc', name: 'Aria' })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'undo' })
    expect(openName(session)).toBe('Tavern')
    expect(session.dmModel().pcs).toEqual([])
  })
})

describe('Send and the Table View window with several Maps', () => {
  it('Send sends the open Map: players switch to it, with its own Reveal State and Table View rectangle', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'send' })
    expect(session.dmModel().shownMapId).toBe(mapId(session, 'Tavern'))

    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    const cave = session.dispatch({ type: 'addArea', name: 'Mouth', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 200, y: 200 } }] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [cave], revealed: true })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 100, y: 0 } })
    expect(session.playerModel()!.map).toMatchObject({ width: 1000, height: 1000 })

    session.dispatch({ type: 'send' })
    const player = session.playerModel()!
    expect(session.dmModel().shownMapId).toBe(mapId(session, 'Cave'))
    expect(player.map).toMatchObject({ id: mapId(session, 'Cave'), width: 600, height: 400 })
    expect(player.areas).toMatchObject([{ id: cave, fogged: false }])
    expect(player.tableViewRect.square).toEqual({ col: 1, row: 0 })
  })

  it('counts Unsent Changes per Map, plus one while players see another Map', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    expect(session.dmModel().unsent).toMatchObject({ nothingSent: true, count: 1 })

    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(session.dmModel().unsent).toMatchObject({ nothingSent: false, otherMapShown: true, tokenIds: [], count: 1 })

    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    expect(session.dmModel().unsent).toMatchObject({ otherMapShown: false, count: 1 })
    expect(session.dmModel().unsent.tokenIds).toHaveLength(1)
  })

  it('Revert acts on the open Map only', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 350, y: 150 } })

    session.dispatch({ type: 'revert' })
    expect(session.dmModel().tokens).toEqual([])
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(session.dmModel().tokens.map((t) => t.name)).toEqual(['Goblin 1'])
  })

  it('live Effect Markers reach players only from the shown Map', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 500, y: 500 }, sizeFt: 20, label: 'Fireball' } })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    session.dispatch({ type: 'addEffectMarker', marker: { kind: 'cube', origin: { x: 100, y: 100 }, sizeFt: 10, label: 'Web' } })
    session.dispatch({ type: 'showInProgressEffectMarker', inProgress: { marker: { kind: 'cone', origin: { x: 100, y: 100 }, sizeFt: 15, label: 'Breath' } } })

    expect(session.playerModel()!.effectMarkers.map((m) => m.label)).toEqual(['Fireball'])

    // Once the Cave is shown, players see its markers, and the drag going on there.
    session.dispatch({ type: 'send' })
    expect(session.playerModel()!.effectMarkers.map((m) => m.label)).toEqual(['Web', 'Breath'])
  })

  it('Black out forgets every Map’s last Send', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'blackOutTableViewWindow' })
    expect(session.playerModel()).toBeNull()
    expect(session.dmModel().shownMapId).toBeNull()
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(session.dmModel().unsent.nothingSent).toBe(true)
  })
})

describe('Combat across Maps', () => {
  /** Goblin 1 in the Tavern and Goblin 2 in the Cave, both in Combat; the Cave is open. */
  function fightOnTwoMaps() {
    const session = tavern()
    const g1 = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'addMap', bytes: fakePng(600, 400), name: 'Cave' })
    const g2 = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'startCombat', tokenIds: [g2], pcIds: [] })
    session.dispatch({ type: 'addToCombat', tokenIds: [g1] })
    return { session, g1, g2 }
  }

  it('numbers Tokens across the Project and lists every Combatant with the Map its Token is on', () => {
    const { session } = fightOnTwoMaps()
    const rows = session.dmModel().combat!.combatants.map((c) => [c.name, c.mapId])
    expect(rows).toEqual(
      expect.arrayContaining([
        ['Goblin 1', mapId(session, 'Tavern')],
        ['Goblin 2', mapId(session, 'Cave')],
      ]),
    )
  })

  it('Combat survives opening and Sending another Map', () => {
    const { session, g1 } = fightOnTwoMaps()
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -3 })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'nextTurn' })

    const combat = session.dmModel().combat!
    expect(combat.combatants).toHaveLength(2)
    expect(combat.combatants.find((c) => c.name === 'Goblin 1')!.hp).toMatchObject({ current: 4 })
  })

  it('undoing damage to a Token on another Map opens its Map', () => {
    const { session, g1 } = fightOnTwoMaps()
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -3 })
    session.dispatch({ type: 'undo' })
    expect(openName(session)).toBe('Tavern')
  })

  it('Effect Markers on every Map end with their turn', () => {
    const { session } = fightOnTwoMaps()
    const active = session.dmModel().combat!.combatants.find((c) => c.active)!
    session.dispatch({
      type: 'addEffectMarker',
      marker: { kind: 'sphere', origin: { x: 100, y: 100 }, sizeFt: 10, label: 'Web', duration: { combatantId: active.id, at: 'start', rounds: 1 } },
    })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'nextTurn' })
    session.dispatch({ type: 'nextTurn' })

    expect(session.dmModel().combat!.ended).toEqual([{ kind: 'effectMarker', label: 'Web' }])
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(session.dmModel().effectMarkers).toEqual([])
  })

  it('offers a Concentrating caster’s Effect Markers on another Map for removal, and removes them there', () => {
    const { session, g2 } = fightOnTwoMaps()
    const caster = session.dmModel().combat!.combatants.find((c) => c.tokenId === g2)!
    session.dispatch({ type: 'setConcentration', combatantId: caster.id, spell: 'Web' })
    const web = session.dispatch({
      type: 'addEffectMarker',
      marker: { kind: 'cube', origin: { x: 100, y: 100 }, sizeFt: 20, label: 'Web', duration: { tokenId: g2, rounds: 10 } },
    }).createdId!
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'clearConcentration', combatantId: caster.id })

    const notice = session.dmModel().combat!.concentrationNotices[0]
    expect(notice).toMatchObject({ kind: 'markers', markers: [{ id: web, label: 'Web' }] })
    session.dispatch({ type: 'removeEffectMarker', markerId: web })
    expect(session.dmModel().combat!.concentrationNotices).toEqual([])
    session.dispatch({ type: 'undo' })
    expect(openName(session)).toBe('Cave')
    expect(session.dmModel().effectMarkers.map((m) => m.label)).toEqual(['Web'])
  })

  it('deleting a Map takes its Tokens out of Combat', () => {
    const { session } = fightOnTwoMaps()
    session.dispatch({ type: 'removeMap', mapId: mapId(session, 'Tavern') })
    expect(session.dmModel().combat!.combatants.map((c) => c.name)).toEqual(['Goblin 2'])
  })
})

describe('Move to Map', () => {
  /** Goblin 1 in the Tavern, in Combat, hurt and Prone; the Cave's Table View rectangle moved off its corner; the Tavern open. */
  function goblinToMove() {
    const session = tavernAndCave()
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 100, y: 0 } })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    const g1 = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } }).createdId!
    session.dispatch({ type: 'startCombat' })
    session.dispatch({ type: 'changeHp', tokenId: g1, delta: -3 })
    const combatant = session.dmModel().combat!.combatants.find((c) => c.tokenId === g1)!
    session.dispatch({ type: 'addCondition', combatantId: combatant.id, condition: 'prone' })
    return { session, g1, combatant }
  }

  it("moves a Token to the centre of the other Map's Table View rectangle, snapped to its Grid", () => {
    const { session, g1 } = goblinToMove()
    session.dispatch({ type: 'moveTokenToMap', tokenId: g1, mapId: mapId(session, 'Cave') })

    expect(session.dmModel().tokens).toEqual([])
    expect(openName(session)).toBe('Tavern')
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    const { mapRect } = session.dmModel().tableViewRect
    const [token] = session.dmModel().tokens
    expect(token.id).toBe(g1)
    expect(token.centre.x % 100).toBe(50)
    expect(token.centre.y % 100).toBe(50)
    expect(Math.abs(token.centre.x - (mapRect.x + mapRect.width / 2))).toBeLessThanOrEqual(50)
    expect(Math.abs(token.centre.y - (mapRect.y + mapRect.height / 2))).toBeLessThanOrEqual(50)
  })

  it('keeps its HP, Conditions, Stat Block and Combatant', () => {
    const { session, g1, combatant } = goblinToMove()
    session.dispatch({ type: 'moveTokenToMap', tokenId: g1, mapId: mapId(session, 'Cave') })

    const moved = session.dmModel().combat!.combatants.find((c) => c.id === combatant.id)!
    expect(moved).toMatchObject({ tokenId: g1, mapId: mapId(session, 'Cave'), hp: { current: 4, max: 7 } })
    expect(moved.conditions.map((c) => c.label)).toEqual(['Prone'])
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(session.dmModel().tokens[0]).toMatchObject({ name: 'Goblin 1', combatantId: combatant.id, hp: { current: 4 }, statBlock: { ac: 15 } })
  })

  it('is an Unsent Change on both Maps', () => {
    const { session, g1 } = goblinToMove()
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'moveTokenToMap', tokenId: g1, mapId: mapId(session, 'Cave') })
    expect(session.dmModel().unsent).toMatchObject({ removedTokens: 1 })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(session.dmModel().unsent.tokenIds).toEqual([g1])
  })

  it('is undone as one step, which opens the Map it left and brings the Token back there', () => {
    const { session, g1 } = goblinToMove()
    session.dispatch({ type: 'moveTokenToMap', tokenId: g1, mapId: mapId(session, 'Cave') })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    session.dispatch({ type: 'undo' })

    expect(openName(session)).toBe('Tavern')
    expect(session.dmModel().tokens).toMatchObject([{ id: g1, centre: { x: 150, y: 150 }, hp: { current: 4 } }])
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Cave') })
    expect(session.dmModel().tokens).toEqual([])
  })

  it('refuses the Map the Token is already on, or a Map that is not there', () => {
    const { session, g1 } = goblinToMove()
    expect(() => session.dispatch({ type: 'moveTokenToMap', tokenId: g1, mapId: mapId(session, 'Tavern') })).toThrow(/already/)
    expect(() => session.dispatch({ type: 'moveTokenToMap', tokenId: g1, mapId: 'nowhere' })).toThrow(/Map/)
    expect(session.dmModel().tokens.map((t) => t.id)).toEqual([g1])
  })
})

describe('saving several Maps', () => {
  it('keeps every Map with its own state, the open Map and the shown Map', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'openMap', mapId: mapId(session, 'Tavern') })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 300, y: 0 } })

    const loaded = Session.load(session.save())

    expect(maps(loaded)).toEqual(['Tavern', 'Cave'])
    expect(openName(loaded)).toBe('Tavern')
    expect(loaded.dmModel().shownMapId).toBe(mapId(session, 'Cave'))
    expect(loaded.dmModel().tableViewRect.square).toEqual({ col: 3, row: 0 })
    expect(loaded.playerModel()).toEqual(session.playerModel())
    expect(loaded.dmModel().unsent).toEqual(session.dmModel().unsent)
  })

  it('keeps a deleted shown Map for players until the next Send', () => {
    const session = tavernAndCave()
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'removeMap', mapId: mapId(session, 'Cave') })

    const loaded = Session.load(session.save())
    expect(loaded.playerModel()!.map).toMatchObject({ width: 600, height: 400 })
  })
})

describe('opening a Project saved before it could hold several Maps', () => {
  it('opens a format 17 Project as one Map named after the Project, both open and shown', () => {
    const session = tavern()
    const bar = session.dispatch({ type: 'addArea', name: 'Bar', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 500, y: 500 } }] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [bar], revealed: true })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 150, y: 150 } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'moveTableViewRect', topLeft: { x: 200, y: 0 } })
    const files = format17Files(session.save())

    const loaded = Session.load(zipSync(files))

    expect(maps(loaded)).toEqual(['Tavern'])
    expect(loaded.dmModel().openMapId).toBe(loaded.dmModel().shownMapId)
    expect(loaded.dmModel().tokens.map((t) => t.name)).toEqual(['Goblin 1'])
    expect(loaded.dmModel().areas).toMatchObject([{ name: 'Bar', revealed: true }])
    expect(loaded.dmModel().unsent).toMatchObject({ count: 1, tableViewRect: true })
    expect(loaded.playerModel()!.tokens.map((t) => t.label)).toEqual(['G1'])
  })

  it('opens a format 17 Project with no Map as an empty Project', () => {
    const loaded = Session.load(zipSync(format17Files(new Session().save())))
    expect(loaded.dmModel().maps).toEqual([])
    expect(loaded.dmModel().openMapId).toBeNull()
  })
})
