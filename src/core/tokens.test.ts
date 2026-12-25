import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng, fakeWebp, format11Files } from './testing'
import { bareOfFogPastMapEdge, isOnGrid } from './tokens'
import type { TableViewWindowModel } from './types'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.', colour: '#5b8c3a' }

/** A 2000 x 2000 Map with 100 px Squares, Grid lines on every hundred pixels. */
function sessionWith100pxGrid() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  return session
}

/** A Session with one revealed Area over the whole Map, so Tokens are not under Fog. */
function revealedSession() {
  const session = sessionWith100pxGrid()
  const all = session.dispatch({ type: 'addArea', name: 'All', shapes: [{ kind: 'rectangle', from: { x: 0, y: 0 }, to: { x: 2000, y: 2000 } }] }).createdId!
  session.dispatch({ type: 'setRevealed', areaIds: [all], revealed: true })
  return session
}

function playerSees(session: Session): TableViewWindowModel {
  session.dispatch({ type: 'send' })
  return session.playerModel()!
}

describe('placing Tokens', () => {
  it('places a Token from a Stat Block centred on the Square clicked, shown to players only after Send', () => {
    const session = revealedSession()
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 420, y: 380 } })

    expect(session.playerModel()!.tokens).toEqual([])
    expect(playerSees(session).tokens).toEqual([
      { id: expect.any(String), label: 'G1', colour: '#5b8c3a', imageId: null, centre: { x: 450, y: 350 }, diameterPx: 100 },
    ])
  })
})

describe('Token sizes and snapping', () => {
  const ofSize = (size: StatBlock['size']): StatBlock => ({ ...goblin, id: size, name: size, size })

  it.each([
    ['small', { x: 450, y: 350 }, 100],
    ['medium', { x: 450, y: 350 }, 100],
    ['large', { x: 400, y: 400 }, 200],
    ['huge', { x: 450, y: 350 }, 300],
    ['gargantuan', { x: 400, y: 400 }, 400],
  ] as const)('covers whole Squares by its 5e size: a %s Token is centred at %o, %i px across', (size, centre, diameterPx) => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: ofSize(size), at: { x: 420, y: 380 } })

    expect(playerSees(session).tokens[0]).toMatchObject({ centre, diameterPx })
  })

  it('draws a Tiny Token 2.5 ft across, centred in its Square', () => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: ofSize('tiny'), at: { x: 420, y: 380 } })

    expect(playerSees(session).tokens[0]).toMatchObject({ centre: { x: 450, y: 350 }, diameterPx: 50 })
  })

  it('snaps to Squares of a Grid with an offset', () => {
    const session = revealedSession()
    session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 30, offsetY: 40 } })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 420, y: 380 } })

    expect(session.dmModel().tokens[0].centre).toEqual({ x: 380, y: 390 })
  })

  it('places and moves a Token Off-Grid with offGrid, and snaps it again without', () => {
    const session = revealedSession()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 420, y: 380 }, offGrid: true }).createdId!
    expect(session.dmModel().tokens[0].centre).toEqual({ x: 420, y: 380 })

    session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 733, y: 911 }, offGrid: true })
    expect(session.dmModel().tokens[0].centre).toEqual({ x: 733, y: 911 })

    session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 733, y: 911 } })
    expect(session.dmModel().tokens[0].centre).toEqual({ x: 750, y: 950 })
  })
})

describe('on the Grid or Off-Grid', () => {
  const grid = { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 }

  it('a Token is on the Grid where its size snaps: a Square centre for a medium one, a Grid corner for a large one', () => {
    expect(isOnGrid({ x: 450, y: 350 }, 'medium', grid)).toBe(true)
    expect(isOnGrid({ x: 400, y: 400 }, 'large', grid)).toBe(true)
    expect(isOnGrid({ x: 450, y: 350 }, 'large', grid)).toBe(false)
    expect(isOnGrid({ x: 455, y: 350 }, 'medium', grid)).toBe(false)
  })
})

describe('naming Tokens', () => {
  it('numbers the Tokens of each Stat Block: Goblin 1, Goblin 2, labelled G1, G2', () => {
    const session = revealedSession()
    const ogre: StatBlock = { id: 'ogre-chief', name: 'Ogre Chief', size: 'large', ac: 11, hp: 59, speed: '40 ft.' }
    for (const statBlock of [goblin, goblin, ogre, goblin]) session.dispatch({ type: 'addToken', statBlock, at: { x: 100, y: 100 } })

    expect(session.dmModel().tokens.map((t) => [t.name, t.label])).toEqual([
      ['Goblin 1', 'G1'],
      ['Goblin 2', 'G2'],
      ['Ogre Chief 1', 'OC1'],
      ['Goblin 3', 'G3'],
    ])
  })

  it('carries on numbering after the highest number left, and starts again at 1 once none are left', () => {
    const session = revealedSession()
    const ids = [1, 2, 3].map(() => session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } }).createdId!)
    session.dispatch({ type: 'removeToken', tokenId: ids[0] })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } })
    expect(session.dmModel().tokens.map((t) => t.label)).toEqual(['G2', 'G3', 'G4'])

    for (const t of session.dmModel().tokens) session.dispatch({ type: 'removeToken', tokenId: t.id })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } })
    expect(session.dmModel().tokens.map((t) => t.label)).toEqual(['G1'])
  })

  it('renames a Token, changes its Token Label and colour; players see the label and colour but never the name', () => {
    const session = revealedSession()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } }).createdId!

    session.dispatch({ type: 'updateToken', tokenId: id, changes: { name: 'Grukk the Boss', label: 'B', colour: '#AA0000' } })

    expect(session.dmModel().tokens[0]).toMatchObject({ name: 'Grukk the Boss', label: 'B', colour: '#aa0000' })
    const seen = playerSees(session).tokens[0]
    expect(seen).toMatchObject({ label: 'B', colour: '#aa0000' })
    expect(JSON.stringify(seen)).not.toMatch(/Grukk|Goblin/)
  })

  it('trims a new name and Token Label, and refuses an empty one', () => {
    const session = revealedSession()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } }).createdId!

    session.dispatch({ type: 'updateToken', tokenId: id, changes: { name: '  Grukk ', label: ' B ' } })
    expect(session.dmModel().tokens[0]).toMatchObject({ name: 'Grukk', label: 'B' })

    expect(() => session.dispatch({ type: 'updateToken', tokenId: id, changes: { label: '  ' } })).toThrow(/label/i)
    expect(() => session.dispatch({ type: 'updateToken', tokenId: id, changes: { name: '' } })).toThrow(/name/)
    expect(session.dmModel().tokens[0]).toMatchObject({ name: 'Grukk', label: 'B' })
  })

  it('colours a Token by its Stat Block, and leaves it to the Theme when the Stat Block has no colour (#422)', () => {
    const session = revealedSession()
    const { colour: _none, ...plain } = goblin
    session.dispatch({ type: 'addToken', statBlock: { ...plain, colour: '#4a7c3a' }, at: { x: 100, y: 100 } })
    session.dispatch({ type: 'addToken', statBlock: plain, at: { x: 300, y: 100 } })
    session.dispatch({ type: 'send' })
    const colours = (s: Session) => [s.dmModel().tokens, s.playerModel()!.tokens].map((tokens) => tokens.map((t) => t.colour))

    expect(colours(session)).toEqual([['#4a7c3a', null], ['#4a7c3a', null]])
    expect(colours(Session.load(session.save()))).toEqual([['#4a7c3a', null], ['#4a7c3a', null]])

    // Picking one is an ordinary change: undoable, and players see it on Send.
    session.dispatch({ type: 'updateToken', tokenId: session.dmModel().tokens[1].id, changes: { colour: '#b33a3a' } })
    expect(colours(session)).toEqual([['#4a7c3a', '#b33a3a'], ['#4a7c3a', null]])
    session.dispatch({ type: 'undo' })
    expect(colours(session)).toEqual([['#4a7c3a', null], ['#4a7c3a', null]])
  })

  it('goes back to its Stat Block’s colour, else the Theme’s, with "Use the default colour": undoable, and on the table on Send (#424)', () => {
    const session = revealedSession()
    const { colour: _none, ...plain } = goblin
    for (const [statBlock, x] of [[goblin, 100], [plain, 300]] as const) session.dispatch({ type: 'addToken', statBlock, at: { x, y: 100 } })
    const ids = session.dmModel().tokens.map((t) => t.id)
    const looks = () => session.dmModel().tokens.map((t) => [t.colour, !!t.colourPicked])
    const table = () => session.playerModel()!.tokens.map((t) => t.colour)
    expect(looks()).toEqual([['#5b8c3a', false], [null, false]])

    for (const tokenId of ids) session.dispatch({ type: 'updateToken', tokenId, changes: { colour: '#2040c0' } })
    session.dispatch({ type: 'send' })
    expect(looks()).toEqual([['#2040c0', true], ['#2040c0', true]])

    for (const tokenId of ids) session.dispatch({ type: 'updateToken', tokenId, changes: { colour: null } })
    expect(looks()).toEqual([['#5b8c3a', false], [null, false]])
    expect(table()).toEqual(['#2040c0', '#2040c0'])
    expect(session.dmModel().unsent.tokenIds).toEqual(ids)

    session.dispatch({ type: 'undo' })
    expect(looks()).toEqual([['#5b8c3a', false], ['#2040c0', true]])
    session.dispatch({ type: 'redo' })
    session.dispatch({ type: 'send' })
    expect(table()).toEqual(['#5b8c3a', null])
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('refuses a colour that is not #rrggbb and edits to a Token that does not exist', () => {
    const session = revealedSession()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } }).createdId!

    expect(() => session.dispatch({ type: 'updateToken', tokenId: id, changes: { colour: 'red' } })).toThrow(/colour/)
    expect(() => session.dispatch({ type: 'moveToken', tokenId: 'token-99', to: { x: 0, y: 0 } })).toThrow(/No Token/)
  })
})

describe('Token changes wait for Send (ADR-0010)', () => {
  it('counts placed, moved, relabelled and deleted Tokens as Unsent Changes, but not renamed ones', () => {
    const session = revealedSession()
    const a = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } }).createdId!
    const b = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 300, y: 100 } }).createdId!
    const c = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 500, y: 100 } }).createdId!
    expect(session.dmModel().unsent).toMatchObject({ nothingSent: true, tokenIds: [a, b, c] })
    session.dispatch({ type: 'send' })

    session.dispatch({ type: 'updateToken', tokenId: a, changes: { name: 'Boss' } })
    expect(session.dmModel().unsent.count).toBe(0)

    session.dispatch({ type: 'moveToken', tokenId: a, to: { x: 900, y: 900 } })
    session.dispatch({ type: 'updateToken', tokenId: b, changes: { label: 'X' } })
    session.dispatch({ type: 'removeToken', tokenId: c })
    const d = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 700, y: 100 } }).createdId!

    expect(session.dmModel().unsent).toMatchObject({ count: 4, tokenIds: [a, b, d], removedTokens: 1 })
    expect(session.playerModel()!.tokens.map((t) => t.label)).toEqual(['G1', 'G2', 'G3'])
  })

  it('discards Token changes on Revert, keeping the names the DM gave them', () => {
    const session = revealedSession()
    const a = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } }).createdId!
    const b = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 300, y: 100 } }).createdId!
    session.dispatch({ type: 'send' })
    const sent = session.dmModel().tokens

    session.dispatch({ type: 'moveToken', tokenId: a, to: { x: 900, y: 900 } })
    session.dispatch({ type: 'updateToken', tokenId: a, changes: { name: 'Boss', hiddenFromPlayers: true } })
    session.dispatch({ type: 'removeToken', tokenId: b })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 700, y: 100 } })
    session.dispatch({ type: 'revert' })

    expect(session.dmModel().tokens).toEqual([{ ...sent[0], name: 'Boss' }, sent[1]])
    expect(session.dmModel().unsent.count).toBe(0)
  })

  it('undoes and redoes placing, moving, editing and deleting Tokens step by step', () => {
    const session = revealedSession()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } }).createdId!
    const placed = session.dmModel().tokens
    session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 900, y: 900 } })
    const moved = session.dmModel().tokens
    session.dispatch({ type: 'updateToken', tokenId: id, changes: { label: 'B' } })
    const relabelled = session.dmModel().tokens
    session.dispatch({ type: 'removeToken', tokenId: id })

    session.dispatch({ type: 'undo' })
    expect(session.dmModel().tokens).toEqual(relabelled)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().tokens).toEqual(moved)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().tokens).toEqual(placed)
    session.dispatch({ type: 'undo' })
    expect(session.dmModel().tokens).toEqual([])
    session.dispatch({ type: 'redo' })
    expect(session.dmModel().tokens).toEqual(placed)
  })
})

describe('Tokens under Fog', () => {
  const room = { kind: 'rectangle' as const, from: { x: 0, y: 0 }, to: { x: 500, y: 500 } }

  it('hides a Token whose centre is in a hidden Area until the Area is revealed and Sent', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [room] }).createdId!
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 250, y: 250 } })
    expect(playerSees(session).tokens).toEqual([])
    expect(session.dmModel().tokens[0].visibleToPlayers).toBe(false)

    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    expect(session.playerModel()!.tokens).toEqual([])
    expect(session.dmModel().tokens[0].visibleToPlayers).toBe(true)

    expect(playerSees(session).tokens.map((t) => t.label)).toEqual(['G1'])
  })

  it('shows a Token whose centre is under Fog once any part of it overlaps a revealed Area, unfaded on the DM View', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [room] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    const id = session.dispatch({ type: 'addToken', statBlock: { ...goblin, size: 'large' }, at: { x: 600, y: 300 } }).createdId!
    session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 560, y: 250 }, offGrid: true })

    expect(playerSees(session).tokens.map((t) => t.label)).toEqual(['G1'])
    expect(session.dmModel().tokens[0].visibleToPlayers).toBe(true)
  })

  it('hides a Token wholly under Fog, even one whose edge only touches a revealed Area', () => {
    const session = sessionWith100pxGrid()
    const hall = session.dispatch({ type: 'addArea', name: 'Hall', shapes: [room] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    session.dispatch({ type: 'addToken', statBlock: { ...goblin, size: 'large' }, at: { x: 620, y: 620 } })
    session.dispatch({ type: 'addToken', statBlock: { ...goblin, size: 'large' }, at: { x: 600, y: 300 } })

    expect(playerSees(session).tokens).toEqual([])
    expect(session.dmModel().tokens.map((t) => t.visibleToPlayers)).toEqual([false, false])
  })

  it('shows a Token that reaches into a revealed Area through a tilted edge of a polygon Shape', () => {
    const session = sessionWith100pxGrid()
    const slope = { kind: 'polygon' as const, points: [{ x: 0, y: 0 }, { x: 1000, y: 0 }, { x: 0, y: 1000 }] }
    const hall = session.dispatch({ type: 'addArea', name: 'Slope', shapes: [slope] }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [hall], revealed: true })
    // The edge x + y = 1000 is about 42 px from (530, 530), so a Large Token there pokes in and a Tiny one does not.
    const large = session.dispatch({ type: 'addToken', statBlock: { ...goblin, size: 'large' }, at: { x: 600, y: 600 } }).createdId!
    const tiny = session.dispatch({ type: 'addToken', statBlock: { ...goblin, size: 'tiny' }, at: { x: 600, y: 600 } }).createdId!
    session.dispatch({ type: 'moveToken', tokenId: large, to: { x: 530, y: 530 }, offGrid: true })
    session.dispatch({ type: 'moveToken', tokenId: tiny, to: { x: 530, y: 530 }, offGrid: true })

    expect(playerSees(session).tokens.map((t) => t.label)).toEqual(['G1'])
  })

  it('shows a Token outside the Shapes of a revealed Inverse Area, and hides one inside them', () => {
    const session = sessionWith100pxGrid()
    const outside = session.dispatch({ type: 'addArea', name: 'Outside', shapes: [room], inverse: true }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [outside], revealed: true })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 250, y: 250 } })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 850, y: 850 } })

    expect(playerSees(session).tokens.map((t) => t.label)).toEqual(['G2'])
  })

  it('shows a Token partly outside the Shapes of a revealed Inverse Area, though its centre is inside', () => {
    const session = sessionWith100pxGrid()
    const outside = session.dispatch({ type: 'addArea', name: 'Outside', shapes: [room], inverse: true }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [outside], revealed: true })
    const id = session.dispatch({ type: 'addToken', statBlock: { ...goblin, size: 'large' }, at: { x: 400, y: 300 } }).createdId!
    session.dispatch({ type: 'moveToken', tokenId: id, to: { x: 440, y: 250 }, offGrid: true })

    expect(playerSees(session).tokens.map((t) => t.label)).toEqual(['G1'])
  })

  it('hides a Token that two touching Shapes of a revealed Inverse Area cover between them', () => {
    const session = sessionWith100pxGrid()
    const right = { kind: 'rectangle' as const, from: { x: 500, y: 0 }, to: { x: 1000, y: 500 } }
    const outside = session.dispatch({ type: 'addArea', name: 'Outside', shapes: [room, right], inverse: true }).createdId!
    session.dispatch({ type: 'setRevealed', areaIds: [outside], revealed: true })
    session.dispatch({ type: 'addToken', statBlock: { ...goblin, size: 'large' }, at: { x: 500, y: 200 } })

    expect(playerSees(session).tokens).toEqual([])
  })

  it('hides a single Token from players in a revealed Area, and shows it faded on the DM View', () => {
    const session = revealedSession()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 250, y: 250 } }).createdId!

    session.dispatch({ type: 'updateToken', tokenId: id, changes: { hiddenFromPlayers: true } })

    expect(playerSees(session).tokens).toEqual([])
    expect(session.dmModel().tokens[0]).toMatchObject({ hiddenFromPlayers: true, visibleToPlayers: false })
  })
})

describe('Stat Blocks and Token Images in the Project', () => {
  const goblinArt = fakeWebp(64, 64, 1)

  it('copies the Stat Block into the Project, so the DM can read it from the selected Token', () => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: { ...goblin, image: 'images/goblin.webp', actions: [{ name: 'Scimitar', text: '+4 to hit' }] }, at: { x: 100, y: 100 } })

    expect(session.dmModel().tokens[0].statBlock).toEqual({ ...goblin, actions: [{ name: 'Scimitar', text: '+4 to hit' }] })
  })

  it('keeps the Stat Block each Token was placed with when the Library copy is edited later, saved or not', () => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } })
    const edited = { ...goblin, hp: 12 }
    session.dispatch({ type: 'addToken', statBlock: edited, at: { x: 300, y: 100 } })

    for (const s of [session, Session.load(session.save())]) {
      expect(s.dmModel().tokens.map((t) => [t.name, t.statBlock.hp])).toEqual([
        ['Goblin 1', 7],
        ['Goblin 2', 12],
      ])
    }
  })

  it('saves one copy of a Stat Block placed many times unchanged', () => {
    const session = revealedSession()
    for (const x of [100, 300, 500]) session.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 100 } })

    expect(Object.keys(savedState(session.save()).statBlocks)).toHaveLength(1)
  })

  it('draws a Token as its Token Image, shared by every Token of the Stat Block', () => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: goblinArt, at: { x: 100, y: 100 } })
    session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: goblinArt, at: { x: 300, y: 100 } })

    const [a, b] = playerSees(session).tokens
    expect(a.imageId).not.toBeNull()
    expect(b.imageId).toBe(a.imageId)
    expect(session.tokenImageBytes(a.imageId!)).toEqual(goblinArt)
  })

  it('refuses a Token Image that is not WebP', () => {
    const session = revealedSession()
    expect(() => session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: fakePng(64, 64), at: { x: 0, y: 0 } })).toThrow(/WebP/)
  })

  it('reopens a Project with its Tokens, Stat Blocks and Token Images, sent and unsent', () => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: goblinArt, at: { x: 100, y: 100 } })
    session.dispatch({ type: 'send' })
    const sent = session.playerModel()
    session.dispatch({ type: 'addToken', statBlock: { ...goblin, id: 'wolf', name: 'Wolf' }, at: { x: 300, y: 100 } })

    const loaded = Session.load(session.save())

    expect(loaded.playerModel()).toEqual(sent)
    expect({ ...loaded.dmModel(), canUndo: false }).toEqual({ ...session.dmModel(), canUndo: false })
    expect(loaded.tokenImageBytes(sent!.tokens[0].imageId!)).toEqual(goblinArt)
  })

  it('stores one image per Stat Block however many Tokens use it, and drops images and Stat Blocks no Token uses on save', () => {
    const session = revealedSession()
    const wolf: StatBlock = { ...goblin, id: 'wolf', name: 'Wolf' }
    session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: goblinArt, at: { x: 100, y: 100 } })
    session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: goblinArt, at: { x: 300, y: 100 } })
    const wolfId = session.dispatch({ type: 'addToken', statBlock: wolf, tokenImage: fakeWebp(64, 64, 2), at: { x: 500, y: 100 } }).createdId!
    expect(imagesIn(session.save())).toHaveLength(2)

    session.dispatch({ type: 'removeToken', tokenId: wolfId })
    const saved = session.save()

    expect(imagesIn(saved)).toHaveLength(1)
    expect(Object.values(savedState(saved).statBlocks).map((s) => (s as StatBlock).id)).toEqual(['goblin'])
  })

  it('keeps the Stat Block of a Sent Token whose placing was undone, so Revert brings it back whole, saved or not', () => {
    const session = revealedSession()
    const boss: StatBlock = { ...goblin, id: 'goblin-boss', name: 'Goblin Boss', hp: 21 }
    session.dispatch({ type: 'addToken', statBlock: boss, at: { x: 100, y: 100 } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'undo' })

    const loaded = Session.load(session.save())
    for (const s of [session, loaded]) {
      s.dispatch({ type: 'revert' })
      expect(s.dmModel().tokens[0].statBlock).toEqual(boss)
    }
  })

  it('keeps the image of a Token players still see until the deletion is Sent', () => {
    const session = revealedSession()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: goblinArt, at: { x: 100, y: 100 } }).createdId!
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'removeToken', tokenId: id })

    const loaded = Session.load(session.save())

    expect(loaded.tokenImageBytes(loaded.playerModel()!.tokens[0].imageId!)).toEqual(goblinArt)
  })

  it('opens a Project missing a Token Image with the Token drawn as a plain circle, and saves it again', () => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: goblin, tokenImage: goblinArt, at: { x: 100, y: 100 } })
    session.dispatch({ type: 'send' })
    const files = unzipSync(session.save())
    for (const name of Object.keys(files)) if (name.endsWith('.webp')) delete files[name]

    const loaded = Session.load(zipSync(files))

    expect(loaded.dmModel().tokens[0].imageId).toBeNull()
    expect(loaded.playerModel()!.tokens[0].imageId).toBeNull()
    expect(imagesIn(loaded.save())).toEqual([])
  })

  it('refuses to open a Project whose Token has no Stat Block', () => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } })
    const files = unzipSync(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    files['project.json'] = strToU8(JSON.stringify({ ...json, state: { ...json.state, statBlocks: {} } }))

    expect(() => Session.load(zipSync(files))).toThrow(/Stat Block/)
  })

  it('opens a format 7 Project, which kept one Stat Block copy per Library Stat Block', () => {
    const session = revealedSession()
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 100, y: 100 } })
    session.dispatch({ type: 'send' })
    session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 300, y: 100 } })
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    const v7Tokens = (tokens: { statBlockCopyId?: string }[]) => tokens.map(({ statBlockCopyId: _c, ...t }) => t)
    const state = {
      ...json.state,
      prep: { ...json.state.prep, tokens: v7Tokens(json.state.prep.tokens) },
      sent: { ...json.state.sent, tokens: v7Tokens(json.state.sent.tokens) },
      statBlocks: Object.values(json.state.statBlocks),
    }
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 7, state }))

    const loaded = Session.load(zipSync(files))

    expect(loaded.dmModel().tokens.map((t) => [t.name, t.statBlock])).toEqual([
      ['Goblin 1', goblin],
      ['Goblin 2', goblin],
    ])
    expect(loaded.playerModel()!.tokens.map((t) => t.label)).toEqual(['G1'])
    loaded.dispatch({ type: 'addToken', statBlock: { ...goblin, hp: 12 }, at: { x: 500, y: 100 } })
    expect(Session.load(loaded.save()).dmModel().tokens.map((t) => t.statBlock.hp)).toEqual([7, 7, 12])
  })

  it('opens a Project saved before Tokens existed with no Tokens', () => {
    const session = revealedSession()
    session.dispatch({ type: 'send' })
    const files = format11Files(session.save())
    const json = JSON.parse(strFromU8(files['project.json']))
    const { tokens: _t, ...prep } = json.state.prep
    const { tokens: _st, ...sent } = json.state.sent
    const { statBlocks: _s, ...state } = json.state
    files['project.json'] = strToU8(JSON.stringify({ ...json, formatVersion: 6, state: { ...state, prep, sent } }))

    const loaded = Session.load(zipSync(files))

    expect(loaded.dmModel().tokens).toEqual([])
    expect(loaded.playerModel()!.tokens).toEqual([])
    expect(loaded.dmModel().unsent.count).toBe(0)
  })
})

function savedState(saved: Uint8Array) {
  return JSON.parse(strFromU8(unzipSync(saved)['project.json'])).state
}

function imagesIn(saved: Uint8Array): string[] {
  return Object.keys(unzipSync(saved)).filter((name) => name.endsWith('.webp'))
}

describe('where no Fog covers a Token past the Map edge (#245)', () => {
  const map = { x: 0, y: 0, width: 700, height: 700 }
  const inverse = (left: number, right: number, bottom = 900) => ({
    inverse: true,
    shapes: [{ points: [{ x: left, y: 0 }, { x: right, y: 0 }, { x: right, y: bottom }, { x: left, y: bottom }] }],
  })
  const box = (x: number, y: number) => ({ x, y, width: 70, height: 70 })

  it('is anywhere past it without Inverse Areas, and never on the Map', () => {
    expect([box(-1, 100), box(100, -1), box(631, 100), box(100, 631)].map((b) => bareOfFogPastMapEdge(b, map, []))).toEqual([true, true, true, true])
    expect([box(0, 0), box(630, 630)].map((b) => bareOfFogPastMapEdge(b, map, []))).toEqual([false, false])
  })

  it('is only inside the Shapes of an Inverse Area', () => {
    expect(bareOfFogPastMapEdge(box(100, 660), map, [inverse(0, 200)])).toBe(true)
    // Half in it, and a sliver of it.
    expect(bareOfFogPastMapEdge(box(165, 660), map, [inverse(0, 200)])).toBe(true)
    expect(bareOfFogPastMapEdge(box(200, 660), map, [inverse(0, 200)])).toBe(false)
    expect(bareOfFogPastMapEdge(box(300, 660), map, [inverse(0, 200)])).toBe(false)
    // The Shape ends at the Map edge, or is inside the box.
    expect(bareOfFogPastMapEdge(box(100, 660), map, [inverse(0, 200, 700)])).toBe(false)
    expect(bareOfFogPastMapEdge(box(100, 660), map, [inverse(120, 130)])).toBe(true)
  })

  it('is inside the Shapes of every Inverse Area when there are several', () => {
    expect(bareOfFogPastMapEdge(box(100, 660), map, [inverse(0, 200), inverse(300, 500)])).toBe(false)
    expect(bareOfFogPastMapEdge(box(100, 660), map, [inverse(0, 200), inverse(50, 500)])).toBe(true)
  })
})
