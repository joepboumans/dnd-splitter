import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from '../core/session'
import { decideTableDisplay } from './displays'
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
    expect(decideTableDisplay([primary, otherTv, tableTv], primary.id, settings.playerDisplayId)).toEqual({ kind: 'use', display: tableTv })
  })

  it('stay Windowed when the DM had picked that', () => {
    const settings = readSettings(saved('settings-windowed.json'))

    expect(settings.playerDisplayId).toBeNull()
    expect(decideTableDisplay([primary], primary.id, settings.playerDisplayId)).toEqual({ kind: 'window' })
  })

  describe('colours.dndsplit, whose Tokens and Effect Markers are named after how v1.3.0 coloured them (#424)', () => {
    const session = Session.load(new Uint8Array(readFileSync(saved('colours.dndsplit'))))
    const { tokens, effectMarkers, unsent } = session.dmModel()
    const look = ({ colour, colourPicked }: { colour: string | null; colourPicked?: true }) => [colour, colourPicked ? 'picked' : 'default']

    it('gives Tokens in the old default to the Theme and keeps every other colour, a Stat Block’s as the default', () => {
      expect(Object.fromEntries(tokens.map((t) => [t.name, look(t)]))).toEqual({
        Default: [null, 'default'],
        'Picked blue': ['#2040c0', 'picked'],
        'Stat Block': ['#5b8c3a', 'default'],
        // v1.3.0 gave this one its Stat Block's green, so the red is the DM's own.
        'Picked over Stat Block': ['#b33a3a', 'picked'],
        'Picked after Send': ['#c0a020', 'picked'],
      })
    })

    it('gives Effect Markers in the old default to the Theme and keeps every other colour, a damage type’s as the default', () => {
      expect(Object.fromEntries(effectMarkers.map((m) => [m.label, look(m)]))).toEqual({
        Default: [null, 'default'],
        'Picked blue': ['#2040c0', 'picked'],
        'Picked fire red': ['#e8452c', 'picked'],
        'Fire default': ['#e8452c', 'default'],
        'Fire picked pink': ['#e040d0', 'picked'],
        // v1.3.0 gave this one fire's red, so the orange is the DM's own.
        'Fire picked orange': ['#ff7a1a', 'picked'],
      })
    })

    it('shows players the same as before, with the one Unsent Change it was saved with', () => {
      const sent = session.playerModel()!
      expect(sent.tokens.map((t) => t.colour)).toEqual([null, '#2040c0', '#5b8c3a', '#b33a3a', null])
      expect(sent.effectMarkers.map((m) => m.colour)).toEqual([null, '#2040c0', '#e8452c', '#e8452c', '#e040d0', '#ff7a1a'])
      expect(unsent).toMatchObject({ count: 1, tokenIds: [tokens[4].id] })
    })

    it('stores no colour for what nobody coloured, so the old default picked now stays picked', () => {
      const edited = Session.load(session.save())
      edited.dispatch({ type: 'updateToken', tokenId: tokens[0].id, changes: { colour: '#b33a3a' } })
      edited.dispatch({ type: 'updateEffectMarker', markerId: effectMarkers[0].id, changes: { colour: '#ff7a1a' } })
      const { prep } = JSON.parse(strFromU8(unzipSync(edited.save())['project.json'])).state
      expect(prep.maps[0].tokens.map((t: { colour?: string }) => t.colour)).toEqual(['#b33a3a', '#2040c0', undefined, '#b33a3a', '#c0a020'])
      expect(prep.maps[0].markers.map((m: { colour?: string }) => m.colour)).toEqual(['#ff7a1a', '#2040c0', '#e8452c', undefined, '#e040d0', '#ff7a1a'])
      const { tokens: reopened, effectMarkers: markers } = Session.load(edited.save()).dmModel()
      expect([reopened[0].colour, markers[0].colour]).toEqual(['#b33a3a', '#ff7a1a'])
    })
  })
})
