import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { Session } from './session'

describe('the Notes folder in the Project (#272)', () => {
  it('starts with none', () => {
    expect(new Session().dmModel().notesFolder).toBeNull()
  })

  it('is kept across save and load, outside undo', () => {
    const session = new Session()
    session.dispatch({ type: 'setNotesFolder', path: '/vaults/Phandelver' })
    session.dispatch({ type: 'undo' })

    expect(session.dmModel().notesFolder).toBe('/vaults/Phandelver')
    expect(Session.load(session.save()).dmModel().notesFolder).toBe('/vaults/Phandelver')
  })

  it('is none in a Project saved before format 21', () => {
    const files = unzipSync(new Session().save())
    const { state } = JSON.parse(strFromU8(files['project.json']))
    delete state.notesFolder
    files['project.json'] = strToU8(JSON.stringify({ formatVersion: 20, state }))

    expect(Session.load(zipSync(files)).dmModel().notesFolder).toBeNull()
  })
})
