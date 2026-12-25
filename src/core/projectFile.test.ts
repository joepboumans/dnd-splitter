import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { readProjectFile } from './projectFile'

/** A format 11 file holding one Map image and the given state. */
function format11File(state: Record<string, unknown>): Uint8Array {
  return zipSync({
    'map.png': new Uint8Array([1, 2, 3]),
    'project.json': strToU8(JSON.stringify({ formatVersion: 11, mapFile: 'map.png', state })),
  })
}

const calibration = { pixelsPerSquare: 50, offsetX: 0, offsetY: 0 }

describe('opening a format 11 Project', () => {
  it('names its one Map Piece after the Project', () => {
    const file = readProjectFile<{ prep: { maps: { pieces: { name: string }[] }[] } }>(
      format11File({ projectName: 'Crypt', idCounter: 3, prep: { calibration }, sent: null }),
    )
    expect(file.state.prep.maps[0].pieces.map((p) => p.name)).toEqual(['Crypt'])
  })

  it('names its one Map Piece "Map Piece 1" when the Project has no name', () => {
    const file = readProjectFile<{ prep: { maps: { pieces: { name: string }[] }[] } }>(format11File({ idCounter: 3, prep: { calibration }, sent: null }))
    expect(file.state.prep.maps[0].pieces.map((p) => p.name)).toEqual(['Map Piece 1'])
  })
})

describe('opening a format 28 Project (#424)', () => {
  it('takes the old default colours off its Tokens and Effect Markers wherever it keeps them: Sent, ended and deleted ones too', () => {
    const tokens = [{ statBlockCopyId: 'plain', colour: '#b33a3a' }, { statBlockCopyId: 'green', colour: '#5b8c3a' }, { statBlockCopyId: 'plain', colour: '#5b8c3a' }]
    const markers = [{ colour: '#ff7a1a' }, { damageType: 'cold', colour: '#3d8bfd' }, { damageType: 'cold', colour: '#e8452c' }]
    const state = {
      statBlocks: { plain: {}, green: { colour: '#5b8c3a' } },
      prep: { maps: [{ tokens, markers, endedMarkers: markers }, { tokens: [], markers: [] }] },
      mapLive: { a: { sent: { tokens } }, b: { sent: null } },
      deletedShownMarkers: markers,
    }
    const opened = readProjectFile<typeof state>(zipSync({ 'project.json': strToU8(JSON.stringify({ formatVersion: 28, state })) })).state

    const colours = (items: { colour?: string }[]) => items.map((item) => item.colour)
    for (const kept of [opened.prep.maps[0].tokens, opened.mapLive.a.sent.tokens]) expect(colours(kept)).toEqual([undefined, undefined, '#5b8c3a'])
    for (const kept of [opened.prep.maps[0].markers, opened.prep.maps[0].endedMarkers!, opened.deletedShownMarkers]) expect(colours(kept)).toEqual([undefined, undefined, '#e8452c'])
  })
})
