import { describe, expect, it } from 'vitest'
import type { StatBlock } from '../library'
import sample from '../sampleLibrary.json'
import { improvedInitiative } from './improvedInitiative'

/** A hand-made creature, shaped like one in an Improved Initiative export. */
const rat = {
  Id: 'Giant_Rat',
  Name: 'Giant Rat',
  Path: '',
  Source: 'Monster Manual',
  Type: 'Small beast, unaligned',
  HP: { Value: 7, Notes: '(2d6)' },
  AC: { Value: 12, Notes: '' },
  InitiativeModifier: 0,
  InitiativeAdvantage: false,
  Speed: ['30 ft.'],
  Abilities: { Str: 7, Dex: 15, Con: 11, Int: 2, Wis: 10, Cha: 4 },
  DamageVulnerabilities: [],
  DamageResistances: [],
  DamageImmunities: [],
  ConditionImmunities: [],
  Saves: [],
  Skills: [],
  Senses: ['darkvision 60 ft.', 'passive Perception 10'],
  Languages: [],
  Challenge: '1/8',
  Traits: [{ Name: 'Pack Tactics', Content: 'The rat has advantage on an attack roll against a creature if at least one of its allies is within 5 feet of the creature.', Usage: '' }],
  Actions: [{ Name: 'Bite', Content: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 4 (1d4 + 2) piercing damage.', Usage: '' }],
  Reactions: [],
  LegendaryActions: [],
  Description: '',
  Player: '',
  Version: '3.17.3',
  ImageURL: '',
}

/** The shape of Improved Initiative's "export all data" file, with the parts that are not creatures. */
const backup = (creatures: Record<string, unknown>) =>
  JSON.stringify({
    'ImprovedInitiative.Spells': '[]',
    'ImprovedInitiative.User.Settings': '{"Commands":[]}',
    'ImprovedInitiative.Creatures': '[]',
    'ImprovedInitiative.PlayerCharacters': '[]',
    ...creatures,
    'PersistentCharacters.abc': { Id: 'abc', Name: 'Ellumyr', StatBlock: { ...rat, Name: 'Ellumyr' } },
    'SavedEncounters.fight': { Id: 'fight', Combatants: [{ StatBlock: rat }] },
    'Spells.xyz': { Id: 'xyz', Name: 'Synaptic Static' },
  })

const imported = (creature: object) => {
  const result = improvedInitiative.importFile(backup({ 'Creatures.blob': creature }))
  if (!result.ok) throw new Error(result.error)
  expect(result.entries).toHaveLength(1)
  return result.entries[0]!
}

describe('Improved Initiative import', () => {
  it('turns a creature in an export into a Stat Block, leaving out characters, encounters and spells', () => {
    expect(improvedInitiative.importFile(backup({ 'Creatures.Giant_Rat': rat }))).toEqual({
      ok: true,
      entries: [
        {
          index: 0,
          label: 'Giant Rat',
          notes: [],
          statBlock: {
            id: 'giant-rat',
            name: 'Giant Rat',
            size: 'small',
            type: 'beast, unaligned',
            ac: 12,
            hp: 7,
            hpFormula: '2d6',
            speed: '30 ft.',
            abilities: { str: 7, dex: 15, con: 11, int: 2, wis: 10, cha: 4 },
            senses: 'darkvision 60 ft., passive Perception 10',
            challenge: '1/8 (25 XP)',
            traits: [{ name: 'Pack Tactics', text: rat.Traits[0]!.Content }],
            actions: [{ name: 'Bite', text: rat.Actions[0]!.Content }],
            source: 'Monster Manual',
          },
        },
      ],
    })
  })

  it('leaves an empty Source out of the Stat Block (ADR-0023)', () => {
    expect(imported({ ...rat, Source: '' }).statBlock).not.toHaveProperty('source')
    expect(imported({ ...rat, Source: '  ' }).statBlock).not.toHaveProperty('source')
  })

  it('reads the older export, where creatures are JSON strings under ImprovedInitiative.Creatures.<id>', () => {
    const text = JSON.stringify({
      'ImprovedInitiative.Creatures': '["Giant_Rat"]',
      'ImprovedInitiative.Creatures.Giant_Rat': JSON.stringify(rat),
    })
    const result = improvedInitiative.importFile(text)
    expect(result.ok && result.entries.map((e) => e.statBlock?.name)).toEqual(['Giant Rat'])
  })

  it('reads a creature named in both the old and new shape once', () => {
    const text = JSON.stringify({ 'ImprovedInitiative.Creatures.Giant_Rat': JSON.stringify(rat), 'Creatures.Giant_Rat': rat })
    const result = improvedInitiative.importFile(text)
    expect(result.ok && result.entries).toHaveLength(1)
  })

  it('reads a bare list of stat blocks, and a single one', () => {
    const list = improvedInitiative.importFile(JSON.stringify([rat, { ...rat, Name: 'Rat King' }]))
    expect(list.ok && list.entries.map((e) => e.statBlock?.name)).toEqual(['Giant Rat', 'Rat King'])
    const one = improvedInitiative.importFile(JSON.stringify(rat))
    expect(one.ok && one.entries.map((e) => e.statBlock?.name)).toEqual(['Giant Rat'])
  })

  it('rejects a file that is not Improved Initiative', () => {
    expect(improvedInitiative.importFile('{ nope')).toMatchObject({ ok: false })
    expect(improvedInitiative.importFile(JSON.stringify({ schemaVersion: 1, statBlocks: [] }))).toMatchObject({ ok: false })
  })

  it('skips entries it cannot use, says why, and keeps the others', () => {
    const result = improvedInitiative.importFile(
      JSON.stringify([rat, { ...rat, Name: '' }, { ...rat, HP: { Value: 0, Notes: '' } }, { ...rat, AC: { Value: 'x' } }, 7]),
    )
    if (!result.ok) throw new Error(result.error)
    expect(result.entries.map((e) => e.skipped)).toEqual([
      undefined,
      'Has no name',
      'Has no hit points above 0',
      'Has no usable AC',
      'Is not a stat block object',
    ])
  })

  it.each([
    ['Large aberration, neutral evil', 'large', 'aberration, neutral evil'],
    ['Gargantuan dragon', 'gargantuan', 'dragon'],
    ['tiny beast', 'tiny', 'beast'],
  ])('reads the size from the type line %s', (Type, size, type) => {
    expect(imported({ ...rat, Type }).statBlock).toMatchObject({ size, type })
  })

  it.each([
    ['no size', 'Humanoid', 'Humanoid'],
    ['an "undefined" size', 'undefined Humanoid (any race), lawful evil', 'Humanoid (any race), lawful evil'],
    ['a race in place of a size', 'Dwarf Humanoid, LE', 'Dwarf Humanoid, LE'],
  ])('makes a creature with %s Medium and says so', (_, Type, type) => {
    const entry = imported({ ...rat, Type })
    expect(entry.statBlock).toMatchObject({ size: 'medium', type })
    expect(entry.notes).toContain('Its type line names no size, so it is Medium')
  })

  it('reads AC and HP notes without their brackets', () => {
    const statBlock = imported({ ...rat, AC: { Value: 16, Notes: '(natural armor)' }, HP: { Value: 200, Notes: '(17d10 + 107)' } }).statBlock
    expect(statBlock).toMatchObject({ ac: 16, acNote: 'natural armor', hp: 200, hpFormula: '17d10 + 107' })
  })

  it('reads saves, skills, defences, senses, languages and speeds, joining split lists back together', () => {
    const statBlock = imported({
      ...rat,
      Speed: ['40 ft.', 'climb 30 ft.'],
      Saves: [{ Name: 'Dex', Modifier: 8 }, { Name: 'Con', Modifier: 11 }],
      Skills: [{ Name: 'Perception', Modifier: 7 }, { Name: 'Sleight of Hand', Modifier: 4 }],
      DamageResistances: ['necrotic; bludgeoning', 'piercing', 'and slashing from nonmagical weapons'],
      ConditionImmunities: ['poisoned'],
      Languages: ["Deep Speech (understands but can't speak)"],
      Challenge: '11',
    }).statBlock
    expect(statBlock).toMatchObject({
      speed: '40 ft., climb 30 ft.',
      savingThrows: { dex: 8, con: 11 },
      skills: { Perception: 7, 'Sleight of Hand': 4 },
      damageResistances: 'necrotic; bludgeoning, piercing, and slashing from nonmagical weapons',
      conditionImmunities: 'poisoned',
      languages: "Deep Speech (understands but can't speak)",
      challenge: '11 (7,200 XP)',
    })
  })

  it('keeps a challenge that is already written out, or is not a CR, as it is', () => {
    expect(imported({ ...rat, Challenge: '6 (2,300 XP)' }).statBlock?.challenge).toBe('6 (2,300 XP)')
    expect(imported({ ...rat, Challenge: '' }).statBlock?.challenge).toBeUndefined()
  })

  it('adds a feature’s usage to its name, unless the name already says it', () => {
    const statBlock = imported({
      ...rat,
      Actions: [
        { Name: 'Plague Breath', Content: 'Poison.', Usage: 'Recharge 5-6' },
        { Name: 'Enslave (3/day)', Content: 'It enslaves.', Usage: '3/Day' },
        { Name: 'Bite', Content: 'It bites.' },
      ],
    }).statBlock
    expect(statBlock?.actions?.map((a) => a.name)).toEqual(['Plague Breath (Recharge 5-6)', 'Enslave (3/day)', 'Bite'])
  })

  it('reads bonus actions, reactions and legendary actions, taking the count from the intro paragraph', () => {
    const statBlock = imported({
      ...rat,
      Name: 'Brood Mother',
      BonusActions: [{ Name: 'Scurry', Content: 'It dashes.', Usage: '' }],
      Reactions: [{ Name: 'Hiss', Content: 'It hisses.', Usage: '' }],
      LegendaryActions: [{ Name: 'Coil Strike', Content: 'One claw.', Usage: '' }],
      Description:
        "A massive cobra-bodied horror.\n\nThe brood mother can take 2 legendary actions, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. The brood mother regains spent legendary actions at the start of its turn.",
    }).statBlock
    expect(statBlock).toMatchObject({
      bonusActions: [{ name: 'Scurry', text: 'It dashes.' }],
      reactions: [{ name: 'Hiss', text: 'It hisses.' }],
      legendaryActions: [{ name: 'Coil Strike', text: 'One claw.' }],
      legendaryActionsPerRound: 2,
      text: 'A massive cobra-bodied horror.',
    })
  })

  it('adds the initiative modifier to the Dex modifier, as Improved Initiative rolls it', () => {
    expect(imported({ ...rat, InitiativeModifier: 3 }).statBlock?.initiativeBonus).toBe(5)
    expect(imported({ ...rat, InitiativeModifier: 0 }).statBlock?.initiativeBonus).toBeUndefined()
  })

  it('folds what the Library Schema has no field for into the notes, and says so', () => {
    const entry = imported({
      ...rat,
      InitiativeAdvantage: true,
      MythicActions: [{ Name: 'Slime Burst', Content: 'Acid sprays.', Usage: '' }],
      Conditions: [{ Name: 'Stabilized', Content: 'For 1 round it is calm.', Usage: '' }],
    })
    expect(entry.statBlock?.text).toBe('Rolls initiative with advantage.\n\nMythic Actions:\nSlime Burst. Acid sprays.\n\nConditions:\nStabilized. For 1 round it is calm.')
    expect(entry.notes).toEqual([
      'It rolls initiative with advantage, which is added to its notes',
      'Mythic Actions added to the notes',
      'Conditions added to the notes',
    ])
  })

  it('leaves out ability scores outside 1 to 30, and says so', () => {
    const entry = imported({ ...rat, Abilities: { ...rat.Abilities, Con: 112 } })
    expect(entry.statBlock?.abilities).toBeUndefined()
    expect(entry.notes).toContain('Its ability scores are left out, as one is not a whole number from 1 to 30')
  })

  it('keeps an ImageURL web URL for Reload to download, and ignores other values', () => {
    expect(imported({ ...rat, ImageURL: 'https://example.com/rat.webp' }).statBlock?.image).toBe('https://example.com/rat.webp')
    expect(imported({ ...rat, ImageURL: 'rat.webp' }).statBlock?.image).toBeUndefined()
  })
})

describe('Improved Initiative export', () => {
  const library = sample.statBlocks as StatBlock[]
  const roundTrip = (statBlocks: StatBlock[]) => {
    const result = improvedInitiative.importFile(improvedInitiative.exportFile(statBlocks).text)
    if (!result.ok) throw new Error(result.error)
    return result.entries
  }

  it('writes an id list and one Creatures.<id> key per creature, as Improved Initiative exports them', () => {
    const file = JSON.parse(improvedInitiative.exportFile(library.slice(0, 2)).text)
    expect(Object.keys(file)).toEqual(['Creatures', `Creatures.${library[0]!.id}`, `Creatures.${library[1]!.id}`])
    expect(file.Creatures).toEqual([library[0]!.id, library[1]!.id])
    expect(file[`Creatures.${library[0]!.id}`]).toMatchObject({ Id: library[0]!.id, Name: library[0]!.name, HP: { Value: library[0]!.hp } })
  })

  it('keeps every field of the sample Library through a round trip, apart from colour', () => {
    const entries = roundTrip(library)
    expect(entries.map((e) => e.skipped)).toEqual(library.map(() => undefined))
    expect(entries.map((e) => e.statBlock)).toEqual(library.map(({ colour: _, ...rest }) => rest))
  })

  it.each([
    ['notes with paragraphs and line breaks', { text: 'First line\nsecond line.\n\nA new paragraph.' }],
    ['an AC from several things', { ac: 12, acNote: '15 with mage armor' }],
    ['several speeds', { speed: '30 ft., burrow 10 ft., climb 20 ft., fly 60 ft. (hover), swim 40 ft.' }],
    ['a speed without walking', { speed: 'swim 40 ft.' }],
    ['a type with no alignment', { type: 'ooze' }],
    ['an odd challenge', { challenge: '1/4 (60 XP)' }],
    ['legendary actions per round', { legendaryActions: [{ name: 'Move', text: 'It moves.' }], legendaryActionsPerRound: 2 }],
    ['legendary actions next to notes', { text: 'Old and slimy.', legendaryActions: [{ name: 'Move', text: 'It moves.' }], legendaryActionsPerRound: 1 }],
    ['saving throws', { savingThrows: { dex: 4, wis: -1 } }],
    ['resistances with a semicolon', { damageResistances: 'cold; bludgeoning, piercing, and slashing from nonmagical attacks' }],
    ['an initiative bonus', { initiativeBonus: 5 }],
    ['a negative initiative bonus', { initiativeBonus: -1 }],
    ['multi-word skills', { skills: { 'Sleight of Hand': 4, Perception: 5 } }],
    ['a web URL image', { image: 'https://example.com/blob.png' }],
    ['a source', { source: 'MM · p. 166' }],
  ])('keeps %s through a round trip', (_, change) => {
    const statBlock: StatBlock = {
      id: 'blob',
      name: 'Blob',
      size: 'medium',
      ac: 12,
      hp: 10,
      speed: '20 ft.',
      abilities: { str: 10, dex: 12, con: 10, int: 10, wis: 10, cha: 10 },
      ...change,
    }
    expect(roundTrip([statBlock])[0]?.statBlock).toEqual(statBlock)
  })

  it('notes what Improved Initiative cannot hold', () => {
    const blob: StatBlock = { id: 'blob', name: 'Blob', size: 'medium', ac: 12, hp: 10, speed: '20 ft.', colour: '#aa3300', image: 'images/blob.webp', lairActions: [{ name: 'Ooze', text: 'Slime spreads.' }] }
    expect(improvedInitiative.exportFile([blob]).notes).toEqual([
      { label: 'Blob', message: 'It has no ability scores, so it is written with 10 in each' },
      { label: 'Blob', message: 'Its colour has no Improved Initiative field and is left out' },
      { label: 'Blob', message: 'Its lair actions are left out' },
      { label: 'Blob', message: 'Its Token Image is a file in the Library folder and is left out; only web URLs are exported' },
    ])
  })
})
