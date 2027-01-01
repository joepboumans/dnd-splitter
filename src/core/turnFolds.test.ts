import { describe, expect, it } from 'vitest'
import type { CharacterSheet } from './characterSheet'
import type { StatBlock } from './library'
import { Session } from './session'
import { fakePng, sheetSpell, sheetWithSpells } from './testing'
import { turnBox } from './turnBox'
import { foldedAtFirst, isOpen, toggleFold, turnFolds, type TurnFolds } from './turnFolds'

const line = (name: string) => [{ name, text: `${name}.` }]
const dragon: StatBlock = { id: 'dragon', name: 'Dragon', size: 'huge', ac: 19, hp: 256, speed: '40 ft.', traits: line('Amphibious'), actions: line('Bite'), legendaryActions: line('Detect'), lairActions: line('Magma') }
/** No Actions of its own. */
const shrieker: StatBlock = { id: 'shrieker', name: 'Shrieker', size: 'medium', ac: 5, hp: 13, speed: '0 ft.', traits: line('False Appearance') }

const sheet = (attacks: CharacterSheet['data']['attacks']): CharacterSheet => ({
  pdfPath: 'C:\\bran.pdf',
  importedAt: 1,
  sheetVersion: '13.2.3+241220',
  unreadFields: [],
  data: {
    header: { name: 'Bran', classAndLevels: 'Cleric 6', level: 6, race: 'Tiefling', ac: 18, hpMax: 45, speed: '30 ft', initiative: -1, proficiencyBonus: 3, passivePerception: 17 },
    abilities: [], skills: [], attacks, classFeatures: '', feats: [], limitedFeatures: [], actionLines: { actions: [], bonusActions: [], reactions: [] },
    spells: { slots: [], known: [], canPrepare: [] },
  },
})
const mace = { name: 'Mace', toHit: '+5', damage: '1d6+2', damageType: 'Bludgeoning', range: 'Melee', description: null }

/** A Dragon, its Lair, a Shrieker, Aria without a Character Sheet, Bran with one, and Cleo whose sheet gives nothing to do in a fight. */
function atTheTable() {
  const session = new Session({ rollD20: () => 10 })
  session.dispatch({ type: 'importImageMap', bytes: fakePng(1000, 1000), name: 'Arena' })
  for (const statBlock of [dragon, shrieker]) session.dispatch({ type: 'addToken', statBlock, at: { x: 150, y: 150 } })
  for (const [name, attacks] of [['Aria', null], ['Bran', [mace]], ['Cleo', []]] as const) {
    const pcId = session.dispatch({ type: 'addPc', name }).createdId!
    if (attacks) session.dispatch({ type: 'importCharacterSheet', pcId, sheet: sheet([...attacks]) })
  }
  session.dispatch({ type: 'startCombat' })
  let folds: TurnFolds = foldedAtFirst
  const follow = () => (folds = turnFolds(folds, turnBox(session.dmModel()), []))
  const step = (type: 'nextTurn' | 'previousTurn') => (session.dispatch({ type }), follow())
  follow()
  return {
    session,
    step,
    /** Next turn until `name` has it. */
    turnTo(name: string) {
      for (let i = 0; i < 10 && turnBox(session.dmModel())!.active.name !== name; i++) step('nextTurn')
      expect(turnBox(session.dmModel())!.active.name).toBe(name)
    },
    click: (title: 'Traits' | 'Legendary' | 'Lair') => (folds = toggleFold(folds, title)),
    open: () => (['Actions', 'Traits', 'Legendary', 'Lair'] as const).filter((title) => isOpen(folds, title)),
    folds: () => folds,
    follow,
  }
}

describe('which sections of the Turn box are open (#390)', () => {
  it.each([
    ['Dragon 1', ['Actions']],
    ['Shrieker 1', ['Actions', 'Legendary']],
    ['Aria', ['Actions', 'Legendary']],
    ['Cleo', ['Actions', 'Legendary']],
    ['Bran', ['Actions']],
    ['Lair', ['Actions', 'Lair']],
  ])("on %s's turn: %j", (name, sections) => {
    const table = atTheTable()
    table.turnTo(name)
    expect(table.open()).toEqual(sections)
  })

  it('folds what opened for one turn again on the next', () => {
    const table = atTheTable()
    for (const name of ['Aria', 'Dragon 1', 'Lair', 'Dragon 1']) table.turnTo(name)
    expect(table.open()).toEqual(['Actions'])
  })

  it('keeps a section as the DM left it on every later turn', () => {
    const table = atTheTable()
    table.turnTo('Dragon 1')
    table.click('Traits')
    table.click('Lair')
    for (const name of ['Bran', 'Lair', 'Dragon 1']) {
      table.turnTo(name)
      expect(table.open()).toEqual(['Actions', 'Traits', 'Lair'])
    }
    table.click('Lair')
    table.turnTo('Bran')
    expect(table.open()).toEqual(['Actions', 'Traits'])
  })

  it('lets the DM fold what the turn opened, until such a turn starts again', () => {
    const table = atTheTable()
    table.turnTo('Aria')
    table.click('Legendary')
    expect(table.open()).toEqual(['Actions'])
    // Other changes in the same turn leave it.
    table.session.dispatch({ type: 'addPc', name: 'Dora' })
    table.follow()
    expect(table.open()).toEqual(['Actions'])
    table.step('nextTurn')
    table.step('previousTurn')
    expect(table.open()).toEqual(['Actions', 'Legendary'])
  })

  it('keeps the DM’s choice through the end of Combat, and starts the next with its own rule', () => {
    const table = atTheTable()
    table.turnTo('Aria')
    table.click('Traits')
    table.click('Legendary')
    table.session.dispatch({ type: 'endCombat' })
    table.follow()
    expect(table.open()).toEqual(['Actions', 'Traits'])
    table.session.dispatch({ type: 'undo' })
    table.follow()
    expect(table.open()).toEqual(['Actions', 'Traits', 'Legendary'])
  })

  it('opens Legendary for a PC whose only spell the Library says takes too long for a turn (#488)', () => {
    const session = new Session({ rollD20: () => 10 })
    session.dispatch({ type: 'importCharacterSheet', pcId: null, sheet: sheetWithSpells([sheetSpell('Moth Cloak', { time: '1 a' })]) })
    session.dispatch({ type: 'startCombat' })
    const openWith = (castingTime: string) => isOpen(turnFolds(foldedAtFirst, turnBox(session.dmModel()), [{ id: 'moth', name: 'Moth Cloak', castingTime }]), 'Legendary')
    expect(openWith('1 action')).toBe(false)
    expect(openWith('10 minutes')).toBe(true)
  })

  it('gives back the same folds while the turn is the same', () => {
    const table = atTheTable()
    const before = table.folds()
    expect(table.follow()).toBe(before)
  })
})
