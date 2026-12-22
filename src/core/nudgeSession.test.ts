import { describe, expect, it } from 'vitest'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng } from './testing'

const goblin: StatBlock = { id: 'goblin', name: 'Goblin', size: 'small', ac: 15, hp: 7, speed: '30 ft.' }

/** A 2000 x 2000 Map with 100 px Squares, Grid lines on every hundred pixels. */
function sessionWith100pxGrid() {
  const session = new Session()
  session.dispatch({ type: 'importImageMap', bytes: fakePng(2000, 2000), name: 'Crypt' })
  session.dispatch({ type: 'setCalibration', calibration: { pixelsPerSquare: 100, offsetX: 0, offsetY: 0 } })
  return session
}

const centreOf = (session: Session, tokenId: string) => session.dmModel().tokens.find((t) => t.id === tokenId)!.centre

describe('arrow keys move the selection one Square (nudge)', () => {
  it('moves a Token on the Grid one Square, snapped as before', () => {
    const session = sessionWith100pxGrid()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 450, y: 350 } }).createdId!

    session.dispatch({ type: 'nudge', tokenIds: [id], by: { col: 1, row: 0 } })

    expect(centreOf(session, id)).toEqual({ x: 550, y: 350 })
  })

  it('moves an Off-Grid Token exactly one Square and keeps it Off-Grid', () => {
    const session = sessionWith100pxGrid()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 420, y: 380 }, offGrid: true }).createdId!

    session.dispatch({ type: 'nudge', tokenIds: [id], by: { col: 0, row: -1 } })

    expect(centreOf(session, id)).toEqual({ x: 420, y: 280 })
  })

  it('moves several Tokens together in one step, keeping their formation', () => {
    const session = sessionWith100pxGrid()
    const a = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 450, y: 350 } }).createdId!
    const b = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 733, y: 911 }, offGrid: true }).createdId!

    session.dispatch({ type: 'nudge', tokenIds: [a, b], by: { col: -1, row: 0 } })

    expect([centreOf(session, a), centreOf(session, b)]).toEqual([
      { x: 350, y: 350 },
      { x: 633, y: 911 },
    ])
    session.dispatch({ type: 'undo' })
    expect([centreOf(session, a), centreOf(session, b)]).toEqual([
      { x: 450, y: 350 },
      { x: 733, y: 911 },
    ])
  })

  it('is not clamped at the Map edge', () => {
    const session = sessionWith100pxGrid()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 50, y: 50 } }).createdId!

    session.dispatch({ type: 'nudge', tokenIds: [id], by: { col: -1, row: 0 } })

    expect(centreOf(session, id)).toEqual({ x: -50, y: 50 })
  })

  it('slides an Effect Marker Origin one Square, size and rotation unchanged, snapped or Off-Grid as it was', () => {
    const session = sessionWith100pxGrid()
    const snapped = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'line', origin: { x: 250, y: 300 }, sizeFt: 30, widthFt: 5, rotation: 45 } }).createdId!
    const offGrid = session.dispatch({ type: 'addEffectMarker', marker: { kind: 'sphere', origin: { x: 462, y: 541 }, sizeFt: 10, offGrid: true } }).createdId!

    session.dispatch({ type: 'nudge', tokenIds: [], markerId: snapped, by: { col: 0, row: 1 } })
    session.dispatch({ type: 'nudge', tokenIds: [], markerId: offGrid, by: { col: 1, row: 0 } })

    const marker = (id: string) => session.dmModel().effectMarkers.find((m) => m.id === id)!
    expect(marker(snapped)).toMatchObject({ origin: { x: 250, y: 400 }, sizeFt: 30, widthFt: 5, rotation: 45 })
    expect(marker(offGrid)).toMatchObject({ origin: { x: 562, y: 541 }, sizeFt: 10 })
  })
})

describe('undoing arrow-key moves', () => {
  const right = { col: 1, row: 0 }

  it('undoes a run of nudges of the same selection in one step', () => {
    const session = sessionWith100pxGrid()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 450, y: 350 } }).createdId!

    for (let i = 0; i < 3; i++) session.dispatch({ type: 'nudge', tokenIds: [id], by: right })
    expect(centreOf(session, id)).toEqual({ x: 750, y: 350 })

    session.dispatch({ type: 'undo' })
    expect(centreOf(session, id)).toEqual({ x: 450, y: 350 })
    session.dispatch({ type: 'redo' })
    expect(centreOf(session, id)).toEqual({ x: 750, y: 350 })
  })

  it('ends the run at any other command', () => {
    const session = sessionWith100pxGrid()
    const id = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 450, y: 350 } }).createdId!

    session.dispatch({ type: 'nudge', tokenIds: [id], by: right })
    session.dispatch({ type: 'setGridOverlay', screen: 'dm', visible: true })
    session.dispatch({ type: 'nudge', tokenIds: [id], by: right })

    session.dispatch({ type: 'undo' })
    expect(centreOf(session, id)).toEqual({ x: 550, y: 350 })
  })

  it('ends the run when the selection changes', () => {
    const session = sessionWith100pxGrid()
    const a = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 450, y: 350 } }).createdId!
    const b = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 450, y: 550 } }).createdId!

    session.dispatch({ type: 'nudge', tokenIds: [a], by: right })
    session.dispatch({ type: 'nudge', tokenIds: [b], by: right })

    session.dispatch({ type: 'undo' })
    expect([centreOf(session, a), centreOf(session, b)]).toEqual([
      { x: 550, y: 350 },
      { x: 450, y: 550 },
    ])
  })

  it('ends the run when the DM Screen starts a new one, as on a selection change with no command between', () => {
    const session = sessionWith100pxGrid()
    const a = session.dispatch({ type: 'addToken', statBlock: goblin, at: { x: 450, y: 350 } }).createdId!

    // A selected and nudged; then B selected and A selected again, so a new run, with no command between.
    session.dispatch({ type: 'nudge', tokenIds: [a], by: right, run: 1 })
    session.dispatch({ type: 'nudge', tokenIds: [a], by: right, run: 3 })

    session.dispatch({ type: 'undo' })
    expect(centreOf(session, a)).toEqual({ x: 550, y: 350 })
  })
})
