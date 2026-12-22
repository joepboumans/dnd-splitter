import { describe, expect, it } from 'vitest'
import { addLairActions, deleteLairActions, readLairActions, searchLairActions, updateLairActions } from './libraryLairActions'

const library = (extra: object) => JSON.stringify({ schemaVersion: 1, statBlocks: [], ...extra })
const crypt = { id: 'haunted-crypt', name: 'Haunted Crypt', actions: [{ name: 'Grasping Hands', text: 'Hands burst from the floor.' }] }

describe("the Library's Lair Actions", () => {
  it('reads none from a Library without a lairActions list', () => {
    expect(readLairActions(library({}))).toEqual({ lairActions: [], errors: [] })
  })

  it('reads a lairActions list, skipping and reporting unreadable entries like Spells', () => {
    const read = readLairActions(
      library({
        lairActions: [crypt, { id: 'x', name: '', actions: [] }, { id: 'y', name: 'Y', actions: [{ name: 'No text' }] }, 'nope', { ...crypt, name: 'Again' }],
      }),
    )
    expect(read.lairActions).toEqual([crypt])
    expect(read.errors).toEqual([
      { index: 1, label: 'x', message: 'Needs a "name"' },
      { index: 2, label: 'y', message: 'Each action needs a "name" and a "text"' },
      { index: 3, label: 'Entry 4', message: 'Must be an object' },
      { index: 4, label: 'haunted-crypt', message: 'Other Lair Actions already have the id "haunted-crypt"' },
    ])
  })

  it('adds Lair Actions with an id made from the name, keeping the Library readable', () => {
    const { json, id } = addLairActions(library({ lairActions: [crypt] }), { name: 'Haunted Crypt', actions: [{ name: 'Chill', text: 'Cold.' }] })
    expect(id).toBe('haunted-crypt-2')
    expect(readLairActions(json).lairActions.map((l) => l.id)).toEqual(['haunted-crypt', 'haunted-crypt-2'])
  })

  it('edits the name and actions, in the order given, keeping unknown fields and the id', () => {
    const json = updateLairActions(library({ lairActions: [{ ...crypt, mood: 'eerie' }] }), 'haunted-crypt', {
      name: 'Crypt',
      actions: [
        { name: 'Chill', text: 'Cold.' },
        { name: 'Grasping Hands', text: 'Hands.' },
      ],
    })
    expect(JSON.parse(json).lairActions).toEqual([
      { id: 'haunted-crypt', name: 'Crypt', actions: [{ name: 'Chill', text: 'Cold.' }, { name: 'Grasping Hands', text: 'Hands.' }], mood: 'eerie' },
    ])
  })

  it('refuses invalid Lair Actions, writing nothing', () => {
    expect(() => addLairActions(library({}), { name: '  ', actions: [] })).toThrow('Needs a "name"')
    expect(() => updateLairActions(library({ lairActions: [crypt] }), 'nope', crypt)).toThrow('No Lair Actions with the id "nope"')
  })

  it('deletes Lair Actions', () => {
    expect(readLairActions(deleteLairActions(library({ lairActions: [crypt] }), 'haunted-crypt')).lairActions).toEqual([])
  })
})

describe('searching Lair Actions', () => {
  const swamp = { id: 'swamp', name: 'Swamp', actions: [{ name: 'Mire', text: 'The ground turns to mud.' }] }

  it('finds them by name and by action name or text, ignoring case', () => {
    expect(searchLairActions([crypt, swamp], 'crypt').map((l) => l.id)).toEqual(['haunted-crypt'])
    expect(searchLairActions([crypt, swamp], 'MUD').map((l) => l.id)).toEqual(['swamp'])
    expect(searchLairActions([crypt, swamp], 'grasping').map((l) => l.id)).toEqual(['haunted-crypt'])
  })

  it('lists them all for an empty search', () => {
    expect(searchLairActions([crypt, swamp], ' ')).toEqual([crypt, swamp])
  })
})
