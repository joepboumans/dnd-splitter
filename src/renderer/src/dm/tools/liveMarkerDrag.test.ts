import { describe, expect, it } from 'vitest'
import type { Command, EffectMarkerView, InProgressEffectMarker } from '../../../../core/types'
import { LiveMarkerDrag } from './liveMarkerDrag'

function marker(id: string, hiddenFromPlayers = false): EffectMarkerView {
  return { id, kind: 'sphere', origin: { x: 0, y: 0 }, sizeFt: 10, widthFt: 5, rotation: 0, colour: '#ff7a1a', label: '', hiddenFromPlayers, outline: [] }
}

function liveDrag(markers: EffectMarkerView[] = [marker('marker-1'), marker('marker-2', true)], refuse: Command['type'][] = []) {
  const sent: Command[] = []
  const errors: string[] = []
  const drag = new LiveMarkerDrag(
    (command) => {
      sent.push(command)
      if (refuse.includes(command.type)) return Promise.resolve({ ok: false as const, error: 'Size must be a positive number of feet' })
      return Promise.resolve({ ok: true as const, result: command.type === 'addEffectMarker' ? { createdId: 'marker-3' } : {} })
    },
    (message) => errors.push(message),
  )
  const shown = () => sent.filter((c) => c.type === 'showInProgressEffectMarker').map((c) => c.inProgress)
  return { drag, sent, shown, markers, errors }
}

const moved = (x: number): InProgressEffectMarker => ({ markerId: 'marker-1', changes: { origin: { x, y: 0 } } })

describe('showing players an Effect Marker while the DM drags it', () => {
  it('sends the in-progress Effect Marker only when it changes, not on every pointer move', () => {
    const { drag, shown, markers } = liveDrag()

    for (const x of [100, 100, 100, 200, 200]) drag.show(moved(x), markers)

    expect(shown()).toEqual([moved(100), moved(200)])
  })

  it('stops showing it when the drag is cancelled, and only if players were shown something', () => {
    const { drag, shown, markers } = liveDrag()
    drag.cancel()
    expect(shown()).toEqual([])

    drag.show(moved(100), markers)
    drag.cancel()
    drag.cancel()

    expect(shown()).toEqual([moved(100), null])
  })

  it('stops showing it when the drag comes back to where it started', () => {
    const { drag, shown, markers } = liveDrag()

    drag.show(moved(100), markers)
    drag.show(null, markers)

    expect(shown()).toEqual([moved(100), null])
  })

  it('never sends an Effect Marker hidden from players, new or existing', () => {
    const { drag, shown, markers } = liveDrag()

    drag.show({ markerId: 'marker-2', changes: { origin: { x: 100, y: 0 } } }, markers)
    drag.show({ marker: { kind: 'cube', origin: { x: 0, y: 0 }, sizeFt: 10, hiddenFromPlayers: true } }, markers)
    drag.cancel()

    expect(shown()).toEqual([])
  })

  it('sends nothing for an Effect Marker that no longer exists', () => {
    const { drag, shown, markers } = liveDrag()

    drag.show({ markerId: 'marker-9', changes: { origin: { x: 100, y: 0 } } }, markers)

    expect(shown()).toEqual([])
  })

  it('commits a moved or resized Effect Marker as one update, without a separate "stop showing"', async () => {
    const { drag, sent, markers } = liveDrag()
    drag.show(moved(100), markers)

    await drag.commit({ markerId: 'marker-1', changes: { origin: { x: 200, y: 0 }, sizeFt: 15 } })
    drag.cancel()

    expect(sent.slice(1)).toEqual([{ type: 'updateEffectMarker', markerId: 'marker-1', changes: { origin: { x: 200, y: 0 }, sizeFt: 15 } }])
  })

  it('commits a dragged-out Effect Marker as one add, and returns its id', async () => {
    const { drag, sent, markers } = liveDrag()
    const marker = { kind: 'cone' as const, origin: { x: 0, y: 0 }, sizeFt: 15, rotation: 45 }
    drag.show({ marker }, markers)

    const id = await drag.commit({ marker })

    expect(id).toBe('marker-3')
    expect(sent.slice(1)).toEqual([{ type: 'addEffectMarker', marker }])
  })

  it('stops showing players the in-progress Effect Marker when its commit is refused, and reports why', async () => {
    const { drag, shown, markers, errors } = liveDrag(undefined, ['updateEffectMarker'])
    drag.show(moved(100), markers)

    const id = await drag.commit(moved(100))

    expect(id).toBeUndefined()
    expect(errors).toEqual(['Size must be a positive number of feet'])
    expect(shown()).toEqual([moved(100), null])
  })

  it('sends the same in-progress Effect Marker again in a later drag', () => {
    const { drag, shown, markers } = liveDrag()
    drag.show(moved(100), markers)
    void drag.commit(moved(100))

    drag.show(moved(100), markers)

    expect(shown()).toEqual([moved(100), moved(100)])
  })

  it('sends the in-progress Effect Marker again after a resync, as an Undo mid-drag drops it in the Session', () => {
    const { drag, shown, markers } = liveDrag()
    drag.show(moved(100), markers)

    drag.resync()
    drag.show(moved(100), markers)

    expect(shown()).toEqual([moved(100), moved(100)])
  })
})
