import { describe, expect, it } from 'vitest'
import type { StatBlock } from '../library'
import sample from '../sampleLibrary.json'
import { fivetools } from './fivetools'

/** A hand-made 5etools monster, shaped like the ones in a 5etools homebrew file. */
const goblin = {
  name: 'Goblin',
  source: 'HB',
  size: ['S'],
  type: { type: 'humanoid', tags: ['goblinoid'] },
  alignment: ['N', 'E'],
  ac: [{ ac: 15, from: ['{@item leather armor|phb}', '{@item shield|phb}'] }],
  hp: { average: 7, formula: '2d6' },
  speed: { walk: 30 },
  str: 8,
  dex: 14,
  con: 10,
  int: 10,
  wis: 8,
  cha: 8,
  skill: { stealth: '+6' },
  senses: ['darkvision 60 ft.'],
  passive: 9,
  languages: ['Common', 'Goblin'],
  cr: '1/4',
  trait: [{ name: 'Nimble Escape', entries: ['The goblin can take the {@action Disengage} or {@action Hide} action as a bonus action on each of its turns.'] }],
  action: [
    {
      name: 'Scimitar',
      entries: ['{@atk mw} {@hit 4} to hit, reach 5 ft., one target. {@h}5 ({@damage 1d6 + 2}) slashing damage.'],
    },
  ],
}

const file = (...monster: unknown[]) => JSON.stringify({ monster })

describe('5etools import', () => {
  it('turns a monster into a Stat Block, untagging its text', () => {
    const result = fivetools.importFile(file(goblin))

    expect(result).toEqual({
      ok: true,
      entries: [
        {
          index: 0,
          label: 'Goblin',
          kind: 'statBlock',
          notes: [],
          statBlock: {
            id: 'goblin',
            name: 'Goblin',
            size: 'small',
            type: 'humanoid (goblinoid), neutral evil',
            ac: 15,
            acNote: 'leather armor, shield',
            hp: 7,
            hpFormula: '2d6',
            speed: '30 ft.',
            abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
            skills: { Stealth: 6 },
            senses: 'darkvision 60 ft., passive Perception 9',
            languages: 'Common, Goblin',
            challenge: '1/4 (50 XP)',
            traits: [{ name: 'Nimble Escape', text: 'The goblin can take the Disengage or Hide action as a bonus action on each of its turns.' }],
            actions: [{ name: 'Scimitar', text: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.' }],
            source: 'HB',
          },
        },
      ],
    })
  })

  /** A bare monster with only what a Stat Block needs, to vary one field at a time. */
  const bare = { name: 'Blob', size: ['M'], ac: [12], hp: { average: 10, formula: '3d6' }, speed: { walk: 20 } }
  const imported = (monster: object) => {
    const result = fivetools.importFile(file(monster))
    if (!result.ok) throw new Error(result.error)
    return result.entries[0]!
  }

  it.each([
    ['T', 'tiny'],
    ['S', 'small'],
    ['M', 'medium'],
    ['L', 'large'],
    ['H', 'huge'],
    ['G', 'gargantuan'],
  ])('reads size code %s as %s', (code, size) => {
    expect(imported({ ...bare, size: [code] }).statBlock?.size).toBe(size)
  })

  it('takes the first of several sizes and says so', () => {
    const entry = imported({ ...bare, size: ['S', 'M'] })
    expect(entry.statBlock?.size).toBe('small')
    expect(entry.statBlock?.text).toBe('Size: Small or Medium.')
  })

  it.each([
    ['a plain number', [17], { ac: 17 }],
    ['armour it comes from', [{ ac: 17, from: ['natural armor'] }], { ac: 17, acNote: 'natural armor' }],
    ['a second AC with a condition', [12, { ac: 15, condition: 'with {@spell mage armor}', braces: true }], { ac: 12, acNote: '15 with mage armor' }],
  ])('reads AC as %s', (_, ac, expected) => {
    expect(imported({ ...bare, ac }).statBlock).toMatchObject(expected)
  })

  it('reads HP without a formula', () => {
    const statBlock = imported({ ...bare, hp: { average: 22 } }).statBlock
    expect(statBlock?.hp).toBe(22)
    expect(statBlock?.hpFormula).toBeUndefined()
  })

  it.each([
    ['other modes', { walk: 30, climb: 30, fly: { number: 60, condition: '(hover)' }, canHover: true }, '30 ft., climb 30 ft., fly 60 ft. (hover)'],
    ['no walking', { swim: 40 }, 'swim 40 ft.'],
    ['hovering flight', { walk: 0, fly: 30, canHover: true }, '0 ft., fly 30 ft. (hover)'],
  ])('reads speed with %s', (_, speed, expected) => {
    expect(imported({ ...bare, speed }).statBlock?.speed).toBe(expected)
  })

  it('skips entries it cannot use, says why, and keeps the others', () => {
    const result = fivetools.importFile(
      file(
        bare,
        'not a monster',
        { ...bare, name: '' },
        { ...bare, name: 'Shapeless', size: ['X'] },
        { ...bare, name: 'Unarmoured', ac: undefined },
        { ...bare, name: 'Summoned', hp: { special: "equal to the summoner's level" } },
        { ...bare, name: 'Rooted', speed: undefined },
        { name: 'Goblin Boss Copy', source: 'HB', _copy: { name: 'Goblin Boss', source: 'MM' } },
      ),
    )

    expect(result.ok && result.entries.map(({ index, label, skipped }) => ({ index, label, skipped }))).toEqual([
      { index: 0, label: 'Blob', skipped: undefined },
      { index: 1, label: 'Entry 2', skipped: 'Is not a monster object' },
      { index: 2, label: 'Entry 3', skipped: 'Has no name' },
      { index: 3, label: 'Shapeless', skipped: expect.stringContaining('size') },
      { index: 4, label: 'Unarmoured', skipped: 'Has no usable AC' },
      { index: 5, label: 'Summoned', skipped: "Has no HP number (equal to the summoner's level)" },
      { index: 6, label: 'Rooted', skipped: 'Has no speed' },
      { index: 7, label: 'Goblin Boss Copy', skipped: 'Copies "Goblin Boss" (a 5etools _copy entry), which the import cannot follow' },
    ])
  })

  it('reads defences, saves, the challenge and every section, with spellcasting as a trait or action', () => {
    const statBlock = imported({
      ...bare,
      save: { dex: '+5', wis: '+3' },
      skill: { 'sleight of hand': '+4', perception: '+3' },
      vulnerable: ['fire'],
      resist: ['cold', { resist: ['bludgeoning', 'piercing', 'slashing'], note: 'from nonmagical attacks', cond: true }],
      immune: ['poison'],
      conditionImmune: ['charmed', { conditionImmune: ['poisoned'], note: 'while in mist form' }],
      cr: { cr: '10', lair: '11' },
      bonus: [{ name: 'Quick Step', entries: ['It moves 10 feet.'] }],
      reaction: [{ name: 'Parry', entries: ['It adds 2 to its AC against one melee attack that would hit it.'] }],
      legendary: [{ name: 'Tail Attack', entries: ['It makes a tail attack.'] }],
      legendaryActions: 2,
      spellcasting: [
        {
          name: 'Innate Spellcasting',
          headerEntries: ["Its spellcasting ability is Charisma (spell save {@dc 13}). It can cast:"],
          will: ['{@spell detect magic}'],
          daily: { '1e': ['{@spell fly}', '{@spell sleep}'] },
          ability: 'cha',
        },
        {
          name: 'Spellcasting',
          displayAs: 'action',
          headerEntries: ['It casts one of the following spells:'],
          spells: { '0': { spells: ['{@spell light}'] }, '1': { slots: 2, spells: ['{@spell shield}'] } },
        },
      ],
      action: [{ name: 'Claw', entries: ['{@atkr m} {@hit 6}, reach 5 ft. {@h}8 ({@damage 1d10 + 3}) slashing damage. {@recharge 5}'] }],
    }).statBlock

    expect(statBlock).toMatchObject({
      savingThrows: { dex: 5, wis: 3 },
      skills: { 'Sleight of Hand': 4, Perception: 3 },
      damageVulnerabilities: 'fire',
      damageResistances: 'cold; bludgeoning, piercing, and slashing from nonmagical attacks',
      damageImmunities: 'poison',
      conditionImmunities: 'charmed; poisoned while in mist form',
      challenge: '10 (5,900 XP)',
      traits: [{ name: 'Innate Spellcasting', text: 'Its spellcasting ability is Charisma (spell save DC 13). It can cast:\nAt will: detect magic\n1/day each: fly, sleep' }],
      actions: [
        { name: 'Claw', text: 'Melee Attack Roll: +6, reach 5 ft. Hit: 8 (1d10 + 3) slashing damage. (Recharge 5–6)' },
        { name: 'Spellcasting', text: 'It casts one of the following spells:\nCantrips (at will): light\n1st level (2 slots): shield' },
      ],
      bonusActions: [{ name: 'Quick Step', text: 'It moves 10 feet.' }],
      reactions: [{ name: 'Parry', text: 'It adds 2 to its AC against one melee attack that would hit it.' }],
      legendaryActions: [{ name: 'Tail Attack', text: 'It makes a tail attack.' }],
      legendaryActionsPerRound: 2,
    })
  })

  it('folds what the Library Schema has no field for into the notes, and says so', () => {
    const entry = imported({
      ...bare,
      fluff: { entries: ['A wobbling heap of jelly.', 'It hates salt.'] },
      legendary: [{ name: 'Wobble', entries: ['It wobbles.'] }],
      legendaryHeader: ['The blob can take 3 legendary actions, choosing from the options below.'],
      mythicHeader: ['If the blob is reduced to 0 hit points, it reforms.'],
      mythic: [{ name: 'Split', entries: ['It splits in two.'] }],
      variant: [{ type: 'variant', name: 'Salted Blob', entries: ['It has {@condition resistance} to salt.'] }],
      legendaryGroup: { name: 'Blob', source: 'HB' },
    })

    expect(entry.statBlock?.text).toBe(
      [
        'A wobbling heap of jelly.\n\nIt hates salt.',
        'Legendary Actions: The blob can take 3 legendary actions, choosing from the options below.',
        'Mythic Actions: If the blob is reduced to 0 hit points, it reforms.\nSplit. It splits in two.',
        'Variant: Salted Blob. It has resistance to salt.',
        'Lair actions and regional effects: see Blob in 5etools.',
      ].join('\n\n'),
    )
    expect(entry.notes).toEqual([
      'Legendary action intro added to the notes',
      'Mythic actions added to the notes',
      'Variant added to the notes',
      'Lair actions are not in the file; the notes point to them',
    ])
  })

  it('keeps a token image web URL for Reload to download and shrink, and notes images it cannot use', () => {
    expect(imported({ ...bare, tokenUrl: 'https://example.com/blob.png' }).statBlock?.image).toBe('https://example.com/blob.png')
    expect(imported({ ...bare, fluff: { images: [{ type: 'image', href: { type: 'external', url: 'https://example.com/art.webp' } }] } }).statBlock?.image).toBe(
      'https://example.com/art.webp',
    )

    const builtIn = imported({ ...bare, hasToken: true })
    expect(builtIn.statBlock?.image).toBeUndefined()
    expect(builtIn.notes).toEqual(["5etools' own token image is not imported; only web URLs in the file are"])
  })

  it('reads an HP that is only a number in "special"', () => {
    expect(imported({ ...bare, hp: { special: '45' } }).statBlock?.hp).toBe(45)
  })

  it.each([
    ['its book and page', { source: 'MM', page: 166 }, 'MM · p. 166'],
    ['its book alone', { source: 'MM' }, 'MM'],
    ['no book', { source: undefined, page: 3 }, undefined],
    ["the app's own export source", { source: 'DnDSplitter' }, undefined],
  ])('reads the source from %s', (_, change, expected) => {
    expect(imported({ ...bare, ...change }).statBlock?.source).toBe(expected)
  })

  it.each([
    ['not JSON', '{', 'not valid JSON'],
    ['not a monster or spell file', JSON.stringify({ item: [] }), 'no "monster" or "spell" list'],
  ])('refuses a file that is %s', (_, text, message) => {
    expect(fivetools.importFile(text)).toEqual({ ok: false, error: expect.stringContaining(message) })
  })
})

describe('5etools export', () => {
  const library = sample.statBlocks as StatBlock[]
  const roundTrip = (statBlocks: StatBlock[]) => {
    const result = fivetools.importFile(fivetools.exportFile(statBlocks).text)
    if (!result.ok) throw new Error(result.error)
    return result.entries
  }

  it('writes a 5etools homebrew monster file', () => {
    const file = JSON.parse(fivetools.exportFile([library[0]!]).text)

    expect(file._meta.sources).toEqual([expect.objectContaining({ json: 'DnDSplitter' })])
    expect(file.monster[0]).toMatchObject({
      name: 'Goblin',
      source: 'DnDSplitter',
      size: ['S'],
      type: { type: 'humanoid', tags: ['goblinoid'] },
      alignment: ['N', 'E'],
      ac: [{ ac: 15, from: ['leather armor, shield'] }],
      hp: { average: 7, formula: '2d6' },
      speed: { walk: 30 },
      str: 8,
      skill: { stealth: '+6' },
      senses: ['darkvision 60 ft.'],
      passive: 9,
      languages: ['Common', 'Goblin'],
      cr: '1/4',
    })
  })

  it('keeps every field of the sample Library through a round trip, apart from colour', () => {
    const entries = roundTrip(library)

    expect(entries.map((e) => e.skipped)).toEqual(library.map(() => undefined))
    expect(entries.map((e) => e.statBlock)).toEqual(library.map(({ colour: _, ...rest }) => rest))
  })

  it.each([
    ['notes with paragraphs and line breaks', { text: 'First line\nsecond line.\n\nA new paragraph.' }],
    ['an AC from several things', { ac: 12, acNote: '15 with mage armor' }],
    ['HP without a formula', { hp: 33 }],
    ['speeds with conditions', { speed: '30 ft. (60 ft. in wolf form), burrow 10 ft., fly 60 ft. (hover), swim equal to its walking speed' }],
    ['a tiny size', { size: 'tiny' as const }],
    ['a gargantuan size', { size: 'gargantuan' as const }],
    ['an odd type and alignment', { type: 'ooze-thing, sometimes chaotic' }],
    ['a known type with an odd alignment', { type: 'fiend (demon), chaotic evil (75%) or chaotic neutral (25%)' }],
    ['defences with notes', { damageResistances: 'cold; bludgeoning, piercing, and slashing from nonmagical attacks', conditionImmunities: 'charmed, frightened' }],
    ['legendary actions per round', { legendaryActions: [{ name: 'Move', text: 'It moves.' }], legendaryActionsPerRound: 2 }],
    ['saving throws', { savingThrows: { dex: 4, wis: -1 } }],
    ['an initiative bonus', { initiativeBonus: 5 }],
    ['a negative initiative bonus', { initiativeBonus: -1 }],
    ['a web URL image', { image: 'https://example.com/blob.png' }],
  ])('keeps %s through a round trip', (_, change) => {
    const statBlock: StatBlock = { id: 'blob', name: 'Blob', size: 'medium', ac: 12, hp: 10, speed: '20 ft.', ...change }
    expect(roundTrip([statBlock])[0]?.statBlock).toEqual(statBlock)
  })

  it('notes what 5etools cannot hold', () => {
    const blob: StatBlock = { id: 'blob', name: 'Blob', size: 'medium', ac: 12, hp: 10, speed: 'as fast as the wind', colour: '#aa3300', image: 'images/blob.webp', lairActions: [{ name: 'Ooze', text: 'Slime spreads.' }] }
    expect(fivetools.exportFile([blob]).notes).toEqual([
      { label: 'Blob', message: 'Its speed "as fast as the wind" is not in feet, so it is written as 0 ft.' },
      { label: 'Blob', message: 'Its colour has no 5etools field and is left out' },
      { label: 'Blob', message: 'Its lair actions are left out' },
      { label: 'Blob', message: 'Its Token Image is a file in the Library folder and is left out; only web URLs are exported' },
    ])
  })

  it('leaves the source out without a note, since a homebrew file names its own and the source is only attribution', () => {
    const blob: StatBlock = { id: 'blob', name: 'Blob', size: 'medium', ac: 12, hp: 10, speed: '20 ft.', source: 'MM · p. 166' }
    const exported = fivetools.exportFile([blob])
    expect(exported.notes).toEqual([])
    expect(JSON.parse(exported.text).monster[0].source).toBe('DnDSplitter')
  })
})

describe('5etools initiative (ADR-0015)', () => {
  const imported = (monster: object) => {
    const result = fivetools.importFile(file({ ...goblin, ...monster }))
    return result.ok ? result.entries[0]?.statBlock?.initiativeBonus : undefined
  }

  it('reads a printed initiative bonus', () => {
    expect(imported({ initiative: 7 })).toBe(7)
  })

  it('reads an initiative object that gives the bonus', () => {
    expect(imported({ initiative: { initiative: 3 } })).toBe(3)
  })

  it('works out initiative proficiency: Dex modifier plus the proficiency bonus of its CR, doubled for expertise', () => {
    // The goblin has Dex 14 (+2); CR 1/4 gives proficiency +2, CR 5 gives +3.
    expect(imported({ initiative: { proficiency: 1 } })).toBe(4)
    expect(imported({ initiative: { proficiency: 2 }, cr: '5' })).toBe(8)
  })

  it('leaves the bonus out when the monster gives none, so the Dex modifier is used', () => {
    expect(imported({})).toBeUndefined()
  })

  it('writes the bonus as a plain number', () => {
    const statBlock: StatBlock = { id: 'blob', name: 'Blob', size: 'medium', ac: 12, hp: 10, speed: '20 ft.', initiativeBonus: 5 }
    expect(JSON.parse(fivetools.exportFile([statBlock]).text).monster[0].initiative).toBe(5)
  })
})
