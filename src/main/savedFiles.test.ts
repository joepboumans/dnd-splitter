import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Session } from '../core/session'
import { decidePlayerDisplay } from './displays'
import { readSettings } from './projectStore'

// Files written by the code of tag v1.3.0 itself, never by today's: a renamed stored key or value fails here (#362).
const saved = (name: string) => join(__dirname, 'fixtures', 'v1.3.0', name)

const primary = { id: 1 }
const tableTv = { id: 2779098405 }
const otherTv = { id: 3 }

describe('files saved by v1.3.0', () => {
  it('open with the Table Display\'s size, and the rectangle and zoom of the open Map and of the last Send, as saved', () => {
    const session = Session.load(new Uint8Array(readFileSync(saved('project.dndsplit'))))

    const { display, gridOverlay, tableViewRect } = session.dmModel()
    expect(display).toEqual({ diagonalCm: 109.22, widthPx: 3840, heightPx: 2160, stripEdge: 'right' })
    expect(gridOverlay).toEqual({ dm: true, player: true })
    expect(tableViewRect).toMatchObject({ rotation: 90, square: { col: 5, row: 4 }, zoom: 0.5 })
    // A 43 inch 16:9 screen is about 37.5 by 21.1 inches; on its side at 1/2x it shows twice as many Squares each way.
    expect(tableViewRect.squaresAcross).toBeCloseTo(42.16, 2)
    expect(tableViewRect.squaresDown).toBeCloseTo(74.96, 1)
    // 5 Squares across and 4 down, at 70 px each.
    expect(tableViewRect.mapRect).toMatchObject({ x: 350, y: 280 })

    // What players last saw: moved and at Table Scale, before the DM's Unsent Change.
    expect(session.playerModel()!.tableViewRect).toMatchObject({ rotation: 90, square: { col: 3, row: 2 }, zoom: 1 })
    expect(session.dmModel().unsent).toMatchObject({ count: 1, tableViewRect: true })
  })

  it('give back the picked Table Display and its typed resolution, so the window goes Fullscreen there', () => {
    const settings = readSettings(saved('settings-fullscreen.json'))

    expect(settings).toMatchObject({ lastProjectPath: 'C:/Games/Crypt.dndsplit', resolutionOverride: { widthPx: 3840, heightPx: 2160 }, diagonalUnit: 'cm' })
    expect(decidePlayerDisplay([primary, otherTv, tableTv], primary.id, settings.playerDisplayId)).toEqual({ kind: 'use', display: tableTv })
  })

  it('stay Windowed when the DM had picked that', () => {
    const settings = readSettings(saved('settings-windowed.json'))

    expect(settings.playerDisplayId).toBeNull()
    expect(decidePlayerDisplay([primary], primary.id, settings.playerDisplayId)).toEqual({ kind: 'window' })
  })
})
