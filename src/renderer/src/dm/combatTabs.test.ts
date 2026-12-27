import { describe, expect, it } from 'vitest'
import { Session } from '../../../core/session'
import { fakePng } from '../../../core/testing'
import { followSelection, lowerPart, NOTHING_SELECTED, pickTab, type CombatTabs } from './combatTabs'
import { detailView } from './combatTrackerRules'
import { emptySelection, selectMarker, selectPc, selectToken, type Selection } from './selectTool'

const goblin = { id: 'goblin', name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.' }

/** Two Goblins and Aria, in Combat, with the Combat Tracker open and nothing selected. */
function atTheTable() {
  const session = new Session({ rollD20: () => 10 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  const [one, two] = [150, 250].map((x) => session.dispatch({ type: 'addToken', statBlock: goblin, at: { x, y: 150 } }).createdId!)
  const aria = session.dispatch({ type: 'addPc', name: 'Aria' }).createdId!
  let tabs: CombatTabs = NOTHING_SELECTED
  let selection: Selection = emptySelection
  let trackerOpen = true
  const follow = () => {
    const model = session.dmModel()
    tabs = followSelection(tabs, detailView(model, selection), !!model.combat)
  }
  const table = {
    one, two, aria,
    select: (next: Selection) => ((selection = next), follow()),
    pick: (tab: 'turn' | 'details') => (tabs = pickTab(tabs, tab)),
    dispatch: (type: 'nextTurn' | 'previousTurn' | 'startCombat' | 'endCombat') => (session.dispatch({ type }), follow()),
    tracker: (open: boolean) => (trackerOpen = open),
    shown() {
      const model = session.dmModel()
      return lowerPart(tabs, { turn: !!model.combat && trackerOpen, details: !!detailView(model, selection) })
    },
  }
  table.dispatch('startCombat')
  return table
}

const TURN = { shows: 'turn', tabbed: false }
const TURN_TAB = { shows: 'turn', tabbed: true }
const DETAILS_TAB = { shows: 'details', tabbed: true }
const DETAILS = { shows: 'details', tabbed: false }

describe('the tab shown under the Combat Tracker (#391)', () => {
  it('shows the turn alone while nothing with Details is selected', () => {
    const table = atTheTable()
    expect(table.shown()).toEqual(TURN)
    table.select(selectMarker('marker-1'))
    expect(table.shown()).toEqual(TURN)
  })

  it('shows the Details when a Token or PC is selected, and the turn again when it is deselected', () => {
    const table = atTheTable()
    for (const selection of [selectToken(table.one), selectPc(table.aria)]) {
      table.select(selection)
      expect(table.shown()).toEqual(DETAILS_TAB)
      table.select(emptySelection)
      expect(table.shown()).toEqual(TURN)
    }
  })

  it('leaves the open tab, whichever it is, at a turn change', () => {
    const table = atTheTable()
    table.select(selectToken(table.one))
    table.dispatch('nextTurn')
    expect(table.shown()).toEqual(DETAILS_TAB)
    table.pick('turn')
    for (const step of ['nextTurn', 'nextTurn', 'previousTurn'] as const) {
      table.dispatch(step)
      expect(table.shown()).toEqual(TURN_TAB)
    }
  })

  it('shows the Details of another Token selected from the turn’s tab, but stays there when the same one is pressed, as a drag does', () => {
    const table = atTheTable()
    table.select(selectToken(table.one))
    table.pick('turn')
    table.select(selectToken(table.one))
    expect(table.shown()).toEqual(TURN_TAB)
    // Let go without a drag it was a click, which shows them.
    table.pick('details')
    expect(table.shown()).toEqual(DETAILS_TAB)
    table.pick('turn')
    table.select(selectToken(table.two))
    expect(table.shown()).toEqual(DETAILS_TAB)
    table.pick('turn')
    table.select({ ...selectToken(table.one), tokenIds: [table.two, table.one] })
    expect(table.shown()).toEqual(DETAILS_TAB)
  })

  it('shows the Details without tabs once Combat ends, and starts the next Combat on them', () => {
    const table = atTheTable()
    table.select(selectToken(table.one))
    table.pick('turn')
    table.dispatch('endCombat')
    expect(table.shown()).toEqual(DETAILS)
    table.dispatch('startCombat')
    expect(table.shown()).toEqual(DETAILS_TAB)
  })

  it('shows nothing outside Combat with nothing selected', () => {
    const table = atTheTable()
    table.dispatch('endCombat')
    expect(table.shown()).toEqual({ shows: null, tabbed: false })
  })

  it('shows the Details without tabs while the Combat Tracker is closed, and the tab the DM left once it opens', () => {
    const table = atTheTable()
    table.tracker(false)
    expect(table.shown()).toEqual({ shows: null, tabbed: false })
    table.select(selectToken(table.one))
    expect(table.shown()).toEqual(DETAILS)
    table.tracker(true)
    table.pick('turn')
    table.tracker(false)
    expect(table.shown()).toEqual(DETAILS)
    table.tracker(true)
    expect(table.shown()).toEqual(TURN_TAB)
  })
})
