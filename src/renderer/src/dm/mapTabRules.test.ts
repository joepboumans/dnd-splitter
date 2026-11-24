import { describe, expect, it } from 'vitest'
import type { MapTabView } from '../../../core/types'
import { deleteMapQuestion, moveMapCommand, moveToMapChoices, sendWarning } from './mapTabRules'

const tab = (id: string, name: string, tokenCount = 0, areaCount = 0, inCombatCount = 0): MapTabView => ({ id, name, tokenCount, areaCount, inCombatCount })
const maps = [tab('tavern', 'Tavern'), tab('road', 'Road'), tab('cave', 'Cave')]

describe('the Send button’s warning that players switch Map', () => {
  it('names the open Map when players see another one', () => {
    expect(sendWarning({ maps, openMapId: 'cave', shownMapId: 'tavern' })).toBe('Send: players switch to Cave')
  })

  it('says nothing when players see the open Map', () => {
    expect(sendWarning({ maps, openMapId: 'cave', shownMapId: 'cave' })).toBeNull()
  })

  it('says nothing while the Player Screen is black, as nothing was Sent yet', () => {
    expect(sendWarning({ maps, openMapId: 'cave', shownMapId: null })).toBeNull()
  })

  it('still warns when the shown Map was deleted since', () => {
    expect(sendWarning({ maps, openMapId: 'cave', shownMapId: 'gone' })).toBe('Send: players switch to Cave')
  })
})

describe('the question before deleting a Map', () => {
  it('counts its Tokens and Areas', () => {
    expect(deleteMapQuestion(tab('cave', 'Cave', 6, 3))).toBe('Delete Cave and its 6 Tokens and 3 Areas?')
  })

  it('names one Token and one Area in the singular', () => {
    expect(deleteMapQuestion(tab('cave', 'Cave', 1, 1))).toBe('Delete Cave and its 1 Token and 1 Area?')
  })

  it('leaves out what the Map has none of', () => {
    expect(deleteMapQuestion(tab('cave', 'Cave', 2, 0))).toBe('Delete Cave and its 2 Tokens?')
    expect(deleteMapQuestion(tab('cave', 'Cave', 0, 4))).toBe('Delete Cave and its 4 Areas?')
    expect(deleteMapQuestion(tab('cave', 'Cave'))).toBe('Delete Cave?')
  })

  it('says how many of its Tokens are in Combat, as their Combatants leave it at once', () => {
    expect(deleteMapQuestion(tab('cave', 'Cave', 6, 3, 2))).toBe('Delete Cave and its 6 Tokens (2 in Combat) and 3 Areas?')
    expect(deleteMapQuestion(tab('cave', 'Cave', 1, 0, 1))).toBe('Delete Cave and its 1 Token (1 in Combat)?')
  })
})

describe('Move left and Move right in a Map tab’s menu', () => {
  it('moves the Map one place along the tab row', () => {
    expect(moveMapCommand(maps, 'road', -1)).toEqual({ type: 'reorderMaps', mapId: 'road', toIndex: 0 })
    expect(moveMapCommand(maps, 'road', 1)).toEqual({ type: 'reorderMaps', mapId: 'road', toIndex: 2 })
  })

  it('has nothing to do at either end of the row', () => {
    expect(moveMapCommand(maps, 'tavern', -1)).toBeNull()
    expect(moveMapCommand(maps, 'cave', 1)).toBeNull()
  })
})

describe('Move to Map, a Token action', () => {
  it('lists the other Maps in tab order, each with the command that moves the Token there', () => {
    expect(moveToMapChoices({ maps, openMapId: 'road' }, 'g1')).toEqual([
      { name: 'Tavern', command: { type: 'moveTokenToMap', tokenId: 'g1', mapId: 'tavern' } },
      { name: 'Cave', command: { type: 'moveTokenToMap', tokenId: 'g1', mapId: 'cave' } },
    ])
  })

  it('has nothing to offer in a Project of one Map', () => {
    expect(moveToMapChoices({ maps: [tab('tavern', 'Tavern')], openMapId: 'tavern' }, 'g1')).toEqual([])
  })
})
