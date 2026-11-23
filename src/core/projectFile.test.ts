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
