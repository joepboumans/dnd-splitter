import { describe, expect, it } from 'vitest'
import { stripCards } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripConditionView, StripGroupView, TurnOrderStripView } from '../../../core/types'
import { BUILT_IN_ICONS } from '../render/conditionIcons'
import { chipLabels, chipsSize, conditionLine, conditionsShown, healthFill, healthFlashes, iconsSize, nameColour, raisedName, sideColour } from './stripLook'

const combatant = (id: string, changes: Partial<StripCombatantView> = {}): StripCombatantView => ({
  id,
  kind: 'monster',
  name: id.toUpperCase(),
  health: 'Healthy',
  active: false,
  dead: false,
  conditions: [],
  groupId: null,
  friendly: false,
  ...changes,
})

const view = (combatants: StripCombatantView[], groups: StripGroupView[] = []): TurnOrderStripView => ({ round: 1, edge: 'bottom', flipped: false, size: 1, combatants, groups })
const card = (c: StripCombatantView) => stripCards(view([c]))[0]

describe('the side colour of a Turn Order Strip card (ADR-0039)', () => {
  it('is the PC’s colour for a PC, red for an NPC, green for a Friendly NPC and grey for the Lair', () => {
    expect(sideColour(card(combatant('aria', { kind: 'pc', health: null, colour: '#3d8bfd' })))).toBe('#3d8bfd')
    expect(sideColour(card(combatant('tom', { kind: 'pc', health: null, colour: '#b06bff' })))).toBe('#b06bff')
    expect(sideColour(card(combatant('g1')))).toBe('#b3261e')
    expect(sideColour(card(combatant('g1', { friendly: true })))).toBe('#0f7a3a')
    expect(sideColour(card(combatant('lair', { kind: 'lair', health: null })))).toBe('#555555')
  })

  it('is the default PC colour for a PC without one', () => {
    expect(sideColour(card(combatant('aria', { kind: 'pc', health: null })))).toBe('#3d8bfd')
  })

  it('is red for a Group, and green for a Friendly one', () => {
    const members = [combatant('g1', { groupId: 'grp' }), combatant('g2', { groupId: 'grp' })]
    expect(sideColour(stripCards(view(members, [{ id: 'grp', name: 'Goblins', friendly: false }]))[0])).toBe('#b3261e')
    expect(sideColour(stripCards(view(members, [{ id: 'grp', name: 'Goblins', friendly: true }]))[0])).toBe('#0f7a3a')
  })
})

describe('the colour of the name on its side’s colour', () => {
  it('is white on the red, green and grey sides and on a dark PC colour', () => {
    for (const side of ['#b3261e', '#0f7a3a', '#555555', '#2b1b4d', '#000000']) expect(nameColour(side)).toBe('#ffffff')
  })

  it('is near-black on the default PC blue and on a light PC colour', () => {
    for (const side of ['#3d8bfd', '#e8b923', '#e64fa0', '#ffffff']) expect(nameColour(side)).toBe('#11111b')
  })

  it('reads a colour as an eye does: a full green is light, a full blue is dark', () => {
    expect(nameColour('#00ff00')).toBe('#11111b')
    expect(nameColour('#0000ff')).toBe('#ffffff')
  })
})

describe('the health part of a monster’s card', () => {
  it('is its Health Description’s colour', () => {
    expect(healthFill(combatant('g1', { health: 'Healthy' }))).toBe('#3fb950')
    expect(healthFill(combatant('g1', { health: 'Hurt' }))).toBe('#e3c341')
    expect(healthFill(combatant('g1', { health: 'Bloodied' }))).toBe('#f0883e')
    expect(healthFill(combatant('g1', { health: 'Looking Rough' }))).toBe('#f85149')
    expect(healthFill(combatant('g1', { health: 'Dead', dead: true }))).toBe('#8b8b8b')
  })

  it('is not there when its Health Description is hidden, nor for PCs and the Lair', () => {
    expect(healthFill(combatant('g1', { health: null }))).toBeNull()
    expect(healthFill(combatant('aria', { kind: 'pc', health: null, colour: '#3d8bfd' }))).toBeNull()
  })
})

describe('the health flash', () => {
  it('flashes nothing on the first draw, or when Combat starts', () => {
    expect(healthFlashes(null, view([combatant('g1', { health: 'Hurt' })]))).toEqual(new Map())
  })

  it('flashes a card red when its Health Description gets worse, and green when it gets better', () => {
    const before = view([combatant('g1', { health: 'Healthy' }), combatant('o1', { health: 'Bloodied' }), combatant('w1', { health: 'Hurt' })])
    const after = view([combatant('g1', { health: 'Hurt' }), combatant('o1', { health: 'Hurt' }), combatant('w1', { health: 'Hurt' })])
    expect(healthFlashes(before, after)).toEqual(new Map([['g1', 'flash-worse'], ['o1', 'flash-better']]))
  })

  it('flashes nothing when a Health Description is hidden or shown, or for a card players just met', () => {
    const before = view([combatant('g1', { health: 'Healthy' }), combatant('o1', { health: null })])
    const after = view([combatant('g1', { health: null }), combatant('o1', { health: 'Bloodied' }), combatant('w1', { health: 'Hurt' })])
    expect(healthFlashes(before, after)).toEqual(new Map())
  })

  it('flashes a Group’s card when one of its members changes', () => {
    const groups = [{ id: 'grp', name: 'Goblins', friendly: false }]
    const before = view([combatant('g1', { groupId: 'grp' }), combatant('g2', { groupId: 'grp', health: 'Hurt' })], groups)
    const after = view([combatant('g1', { groupId: 'grp', health: 'Dead', dead: true }), combatant('g2', { groupId: 'grp', health: 'Hurt' })], groups)
    expect(healthFlashes(before, after)).toEqual(new Map([['grp', 'flash-worse']]))
  })
})

describe('a Condition line: "icon Name · N" (ADR-0032)', () => {
  it('gives the built-in icon, the name and the turns left, and nothing else', () => {
    expect(conditionLine({ kind: '5e', condition: 'restrained', turnsLeft: 2 })).toEqual({
      icon: { kind: 'built-in', path: BUILT_IN_ICONS.restrained.path },
      name: 'Restrained',
      turns: '2',
    })
  })

  it('has no turns for a Condition that does not end', () => {
    expect(conditionLine({ kind: '5e', condition: 'poisoned', turnsLeft: null })).toEqual({
      icon: { kind: 'built-in', path: BUILT_IN_ICONS.poisoned.path },
      name: 'Poisoned',
      turns: '',
    })
  })

  it('shows a Custom Condition with no image as its first two letters, with no ✦', () => {
    expect(conditionLine({ kind: 'custom', name: 'Hexed', turnsLeft: 3 })).toEqual({ icon: { kind: 'letters', letters: 'He' }, name: 'Hexed', turns: '3' })
  })

  it('shows an uploaded icon, for a Custom Condition or in place of a built-in one', () => {
    expect(conditionLine({ kind: 'custom', name: 'Blessed', turnsLeft: null, icon: 'abc' }).icon).toEqual({ kind: 'upload', iconId: 'abc' })
    expect(conditionLine({ kind: '5e', condition: 'prone', turnsLeft: null, icon: 'def' }).icon).toEqual({ kind: 'upload', iconId: 'def' })
  })
})

describe('how a card shows its Conditions (ADR-0039)', () => {
  it('writes one out on a waiting card, and shows two or more as icons', () => {
    expect([1, 2, 3, 8].map((count) => conditionsShown(count, { raised: false, turned: false }))).toEqual(['lines', 'icons', 'icons', 'icons'])
  })

  it('writes them all out on the card taking its turn', () => {
    for (const turned of [false, true]) expect([1, 2, 3, 8].map((count) => conditionsShown(count, { raised: true, turned }))).toEqual(['lines', 'lines', 'lines', 'lines'])
  })

  it('always shows icons on a turned card', () => {
    expect([1, 2, 8].map((count) => conditionsShown(count, { raised: false, turned: true }))).toEqual(['icons', 'icons', 'icons'])
  })
})

describe('the size of the Condition Icons on a waiting card (ADR-0039)', () => {
  it('is full where they fit on a row, smaller for more or longer turns left, and small enough for two rows for many', () => {
    expect(iconsSize(['2', ''], 6)).toBe(1)
    const three = iconsSize(['2', '', '10'], 6)
    expect(three).toBeLessThan(1)
    expect(three).toBeGreaterThan(0.8)
    expect(iconsSize(['10', '10', '10'], 6)).toBeLessThan(three)
    expect(iconsSize(['1', '2', '3', '4', '5', '6'], 6)).toBeLessThanOrEqual(0.55)
  })

  it('is smaller in less room', () => {
    expect(iconsSize(['2', '3', '4'], 4.5)).toBeLessThan(iconsSize(['2', '3', '4'], 6))
  })

  it('on a turned card, fits across the lines too', () => {
    expect(iconsSize(['2'], 6, 3)).toBe(1)
    // An icon is 1.35 high: about half size in 0.75.
    expect(iconsSize(['2'], 6, 0.75)).toBeLessThan(0.56)
    expect(iconsSize(['2'], 6, 0.75)).toBeGreaterThan(0.45)
    const many = ['1', '2', '3', '4', '5', '6', '7', '8', '9']
    expect(iconsSize(many, 6, 1.5) * 1.35 * 2).toBeLessThan(1.5)
  })
})

describe('the name on the card taking its turn, against one on a waiting card (ADR-0039)', () => {
  const conditions = (count: number) => Array.from({ length: count }, (): StripConditionView => ({ kind: '5e', condition: 'poisoned', turnsLeft: null }))
  const monster = (name: string, changes: Partial<StripCombatantView> = {}) => raisedName(card(combatant('m', { name, ...changes })))
  /** A PC without Conditions: only its name is on the card. */
  const alone = (name: string, changes: Partial<StripCombatantView> = {}) => monster(name, { kind: 'pc', health: null, ...changes })
  const group = (name: string) => raisedName(stripCards(view([combatant('g1', { groupId: 'grp' }), combatant('g2', { groupId: 'grp' })], [{ id: 'grp', name, friendly: false }]))[0])

  it('is larger, and larger still with nothing else to show', () => {
    expect(monster('Ogre')).toEqual({ size: 1.35, lines: 1 })
    expect(alone('Ogre')).toEqual({ size: 1.9, lines: 1 })
  })

  it('goes on to more lines between words, and is only smaller when it would not fit whole', () => {
    // In Space Grotesk Bold "Captain of" is 5.35 heights of its text wide and "the Marsh" 5.0, of the 6.4 across a card.
    const captain = monster('Bandit Captain of the Marsh', { conditions: conditions(3) })
    expect(captain.lines).toBe(3)
    expect(captain.size).toBeGreaterThan(1)
    expect(alone('Old Tom Reed')).toEqual({ size: 1.9, lines: 3 })
    const longer = monster('Bandit Captain of the Great Salt Marsh', { conditions: conditions(10) })
    expect(longer.size).toBeLessThan(1)
    expect(longer.size).toBeGreaterThan(0.6)
  })

  it('is never broken within a word: a long one makes it smaller, below a waiting one’s size only when it would not fit whole at that', () => {
    // "Nightbreeze" is 5.88 heights of its text wide, "Bartholomewsson" 8.69.
    expect(monster('Nightbreeze').size).toBeCloseTo(6.4 / 5.88, 1)
    expect(monster('Bartholomewsson').size).toBeCloseTo(6.4 / 8.69, 1)
    expect(monster('Bartholomewsson').lines).toBe(1)
  })

  it('is as large while Concentrating, with ◎ below it where it does not fit beside it', () => {
    for (const name of ['Druid', 'Shaman', 'Elowen Nightbreeze']) {
      expect(monster(name, { concentrating: true, conditions: conditions(2) }), name).toEqual(monster(name, { conditions: conditions(2) }))
      expect(alone(name, { concentrating: true }), name).toEqual(alone(name))
    }
    expect(monster('Elowen Nightbreeze', { concentrating: true }).size).toBeGreaterThan(1)
  })

  it('leaves the rows of a Group’s members their height, and shows a long name whole', () => {
    expect(group('Goblins')).toEqual({ size: 1.35, lines: 1 })
    expect(group('Goblins and Wolves').lines).toBe(2)
    expect(group('Goblins and Wolves').size).toBeGreaterThan(1.1)
    const long = group('Raiders of the Red Hand')
    expect(long.size).toBeGreaterThanOrEqual(1)
    expect(long.size * long.lines).toBeLessThan(3.2)
  })

  it('only ends in "…" for a name of an absurd length, at half the size of a waiting one', () => {
    const absurd = 'The Most Honourable and Terrible '.repeat(12)
    expect(monster(absurd).size).toBe(0.5)
    expect(monster(absurd).lines).toBeGreaterThan(5)
    expect(monster('The Most Honourable and Terrible Captain of the Seven Drowned Bells').size).toBeGreaterThan(0.5)
  })

  it('knows accented letters by the letter they are on', () => {
    expect(monster('Élöwén Nïghtbreeze')).toEqual(monster('Elowen Nightbreeze'))
  })
})

describe('what a Group’s chips say', () => {
  it('is just the number when only the number tells the Token Labels apart, else the whole Token Label', () => {
    expect(chipLabels(['G1', 'G2', 'G10'])).toEqual(['1', '2', '10'])
    expect(chipLabels(['G1', 'W1', 'W2'])).toEqual(['G1', 'W1', 'W2'])
    expect(chipLabels(['G1', 'Boss'])).toEqual(['G1', 'Boss'])
    expect(chipLabels(['7', '8'])).toEqual(['7', '8'])
  })
})

describe('the size of the chips on a waiting Group’s card (ADR-0039)', () => {
  const numbers = (count: number) => Array.from({ length: count }, (_, i) => ({ label: String(i + 1) }))
  const room = { width: 6, height: 2.9 }

  it('is full for four on a line, and for more as long as two lines hold them', () => {
    expect(chipsSize(numbers(4), room)).toBe(1)
    expect(chipsSize(numbers(8), room)).toBe(1)
  })

  it('shrinks for more than two lines hold, for longer labels and for Concentrating marks', () => {
    const twelve = chipsSize(numbers(12), room)
    expect(twelve).toBeLessThan(0.9)
    expect(twelve).toBeGreaterThan(0.6)
    expect(chipsSize(numbers(12).map((c) => ({ label: `G${c.label}` })), room)).toBeLessThan(twelve)
    expect(chipsSize(numbers(12).map((c) => ({ ...c, concentrating: true as const })), room)).toBeLessThan(twelve)
  })

  it('is a little smaller rather than on a second line for four', () => {
    const [first, ...others] = numbers(4)
    const size = chipsSize([{ ...first, concentrating: true }, ...others], room)
    expect(size).toBeLessThan(1)
    expect(size).toBeGreaterThan(0.85)
  })

  it('is smaller in less height, where one line may hold more than two', () => {
    expect(chipsSize(numbers(8), { width: 6, height: 1.4 })).toBeLessThan(0.7)
    expect(chipsSize(numbers(4), { width: 6, height: 1.4 })).toBe(1)
    // Twelve on the narrowest turned card: one line of 9 x 1.12, 3 x 1.74 and 11 gaps of 0.22.
    const narrowest = chipsSize(numbers(12), { width: 6, height: 0.8 })
    expect(narrowest * 17.72).toBeLessThanOrEqual(6)
    expect(narrowest).toBeGreaterThan(0.3)
  })
})
