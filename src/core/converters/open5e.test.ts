import { describe, expect, it } from 'vitest'
import type { StatBlock } from '../library'
import sample from '../sampleLibrary.json'
import { open5e } from './open5e'
import { aboleth, creaturePage, emberImp } from './open5eV2Fixtures'

/** A hand-made Open5e monster, shaped like a record from Open5e's v1 /monsters/ API. */
const goblin = {
  slug: 'goblin',
  name: 'Goblin',
  desc: '',
  size: 'Small',
  type: 'humanoid',
  subtype: 'goblinoid',
  group: null,
  alignment: 'neutral evil',
  armor_class: 15,
  armor_desc: 'leather armor, shield',
  hit_points: 7,
  hit_dice: '2d6',
  speed: { walk: 30 },
  strength: 8,
  dexterity: 14,
  constitution: 10,
  intelligence: 10,
  wisdom: 8,
  charisma: 8,
  strength_save: null,
  dexterity_save: null,
  constitution_save: null,
  intelligence_save: null,
  wisdom_save: null,
  charisma_save: null,
  perception: null,
  skills: { stealth: 6 },
  damage_vulnerabilities: '',
  damage_resistances: '',
  damage_immunities: '',
  condition_immunities: '',
  senses: 'darkvision 60 ft., passive Perception 9',
  languages: 'Common, Goblin',
  challenge_rating: '1/4',
  cr: 0.25,
  actions: [
    {
      name: 'Scimitar',
      desc: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.',
      attack_bonus: 4,
      damage_dice: '1d6',
      damage_bonus: 2,
    },
  ],
  bonus_actions: null,
  reactions: '',
  legendary_desc: '',
  legendary_actions: '',
  special_abilities: [{ name: 'Nimble Escape', desc: 'The goblin can take the Disengage or Hide action as a bonus action on each of its turns.' }],
  spell_list: [],
  img_main: null,
  document__slug: 'wotc-srd',
  document__title: 'Systems Reference Document',
}

const file = (...results: unknown[]) => JSON.stringify({ count: results.length, next: null, previous: null, results })

describe('Open5e import', () => {
  it('turns a monster into a Stat Block', () => {
    expect(open5e.importFile(file(goblin))).toEqual({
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
            source: 'SRD 5.1',
          },
        },
      ],
    })
  })

  /** A bare monster with only what a Stat Block needs, to vary one field at a time. */
  const bare = { name: 'Blob', size: 'Medium', armor_class: 12, hit_points: 10, hit_dice: '3d6', speed: { walk: 20 } }
  const imported = (monster: object) => {
    const result = open5e.importFile(file(monster))
    if (!result.ok) throw new Error(result.error)
    return result.entries[0]!
  }

  it('names the v1 SRD "SRD 5.1", as v2 does, and any other document by its title', () => {
    expect(imported({ ...bare, document__slug: 'wotc-srd', document__title: 'Systems Reference Document' }).statBlock?.source).toBe('SRD 5.1')
    expect(imported({ ...bare, document__slug: 'tob', document__title: 'Tome of Beasts' }).statBlock?.source).toBe('Tome of Beasts')
    expect(imported({ ...bare, document__title: 'Tome of Beasts' }).statBlock?.source).toBe('Tome of Beasts')
    expect(imported(bare).statBlock?.source).toBeUndefined()
  })

  it.each([
    ['Tiny', 'tiny'],
    ['Small', 'small'],
    ['Medium', 'medium'],
    ['Large', 'large'],
    ['Huge', 'huge'],
    ['gargantuan', 'gargantuan'],
  ])('reads size %s as %s', (size, expected) => {
    expect(imported({ ...bare, size }).statBlock?.size).toBe(expected)
  })

  it.each([
    ['a plain number', { armor_class: 17, armor_desc: null }, { ac: 17 }],
    ['an empty armor_desc', { armor_class: 17, armor_desc: '' }, { ac: 17 }],
    ['armour it comes from', { armor_class: 17, armor_desc: 'natural armor' }, { ac: 17, acNote: 'natural armor' }],
    ['a second AC', { armor_class: 12, armor_desc: '15 with mage armor' }, { ac: 12, acNote: '15 with mage armor' }],
  ])('reads AC as %s', (_, change, expected) => {
    const statBlock = imported({ ...bare, ...change }).statBlock
    expect(statBlock).toMatchObject(expected)
    if (!('acNote' in expected)) expect(statBlock?.acNote).toBeUndefined()
  })

  it.each([
    ['missing', undefined],
    ['empty', ''],
    ['null', null],
  ])('reads HP with hit_dice %s', (_, hit_dice) => {
    const statBlock = imported({ ...bare, hit_points: 22, hit_dice }).statBlock
    expect(statBlock?.hp).toBe(22)
    expect(statBlock?.hpFormula).toBeUndefined()
  })

  it.each([
    ['other modes, in stat block order', { swim: 40, fly: 60, walk: 30, climb: 30, hover: true }, '30 ft., climb 30 ft., fly 60 ft. (hover), swim 40 ft.'],
    ['no walking', { swim: 40 }, 'swim 40 ft.'],
    ['a standstill', { walk: 0, fly: 30 }, '0 ft., fly 30 ft.'],
    ['a string', '30 ft., burrow 10 ft.', '30 ft., burrow 10 ft.'],
  ])('reads speed with %s', (_, speed, expected) => {
    expect(imported({ ...bare, speed }).statBlock?.speed).toBe(expected)
  })

  it('skips entries it cannot use, says why, and keeps the others', () => {
    const result = open5e.importFile(
      file(
        bare,
        'not a monster',
        { ...bare, name: '' },
        { ...bare, name: 'Shapeless', size: 'Colossal' },
        { ...bare, name: 'Unarmoured', armor_class: undefined },
        { ...bare, name: 'Ghostly', hit_points: 0 },
        { ...bare, name: 'Rooted', speed: {} },
      ),
    )

    expect(result.ok && result.entries.map(({ index, label, skipped }) => ({ index, label, skipped }))).toEqual([
      { index: 0, label: 'Blob', skipped: undefined },
      { index: 1, label: 'Entry 2', skipped: 'Is not a monster object' },
      { index: 2, label: 'Entry 3', skipped: 'Has no name' },
      { index: 3, label: 'Shapeless', skipped: expect.stringContaining('size') },
      { index: 4, label: 'Unarmoured', skipped: 'Has no usable armor_class' },
      { index: 5, label: 'Ghostly', skipped: 'Has no usable hit_points' },
      { index: 6, label: 'Rooted', skipped: 'Has no speed' },
    ])
  })

  it('reads saves, skills, defences, the challenge and every section', () => {
    const statBlock = imported({
      ...bare,
      dexterity_save: 5,
      wisdom_save: 3,
      charisma_save: null,
      skills: { sleight_of_hand: 4, perception: 3 },
      perception: 3,
      damage_vulnerabilities: 'fire',
      damage_resistances: 'cold; bludgeoning, piercing, and slashing from nonmagical attacks',
      damage_immunities: 'poison',
      condition_immunities: 'charmed, poisoned',
      challenge_rating: '10',
      special_abilities: [{ name: 'Amorphous', desc: 'It can move through a space as narrow as 1 inch wide.' }],
      actions: [{ name: 'Pseudopod', desc: 'Melee Weapon Attack: +6 to hit, reach 5 ft.\nHit: 8 (1d10 + 3) bludgeoning damage.' }],
      bonus_actions: [{ name: 'Quick Step', desc: 'It moves 10 feet.' }],
      reactions: [{ name: 'Parry', desc: 'It adds 2 to its AC against one melee attack that would hit it.' }],
      legendary_desc:
        "The blob can take 2 legendary actions, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. The blob regains spent legendary actions at the start of its turn.",
      legendary_actions: [{ name: 'Wobble', desc: 'It wobbles.' }],
    }).statBlock

    expect(statBlock).toMatchObject({
      savingThrows: { dex: 5, wis: 3 },
      skills: { 'Sleight of Hand': 4, Perception: 3 },
      damageVulnerabilities: 'fire',
      damageResistances: 'cold; bludgeoning, piercing, and slashing from nonmagical attacks',
      damageImmunities: 'poison',
      conditionImmunities: 'charmed, poisoned',
      challenge: '10 (5,900 XP)',
      traits: [{ name: 'Amorphous', text: 'It can move through a space as narrow as 1 inch wide.' }],
      actions: [{ name: 'Pseudopod', text: 'Melee Weapon Attack: +6 to hit, reach 5 ft.\nHit: 8 (1d10 + 3) bludgeoning damage.' }],
      bonusActions: [{ name: 'Quick Step', text: 'It moves 10 feet.' }],
      reactions: [{ name: 'Parry', text: 'It adds 2 to its AC against one melee attack that would hit it.' }],
      legendaryActions: [{ name: 'Wobble', text: 'It wobbles.' }],
      legendaryActionsPerRound: 2,
    })
    expect(statBlock?.text).toBeUndefined()
  })

  it('reads a perception bonus given outside the skills', () => {
    expect(imported({ ...bare, skills: { stealth: 2 }, perception: 5 }).statBlock?.skills).toEqual({ Stealth: 2, Perception: 5 })
  })

  it('reads the challenge from the numeric cr when challenge_rating is missing', () => {
    expect(imported({ ...bare, cr: 0.125 }).statBlock?.challenge).toBe('1/8 (25 XP)')
  })

  it('folds what the Library Schema has no field for into the notes, and says so', () => {
    const entry = imported({
      ...bare,
      desc: 'A wobbling heap of jelly.\n\nIt hates salt.',
      legendary_desc: 'The blob wobbles in ways mortals cannot follow.',
      legendary_actions: [{ name: 'Wobble', desc: 'It wobbles.' }],
    })

    expect(entry.statBlock?.text).toBe(
      'A wobbling heap of jelly.\n\nIt hates salt.\n\nLegendary Actions: The blob wobbles in ways mortals cannot follow.',
    )
    expect(entry.statBlock?.legendaryActionsPerRound).toBeUndefined()
    expect(entry.notes).toEqual(['Legendary action intro added to the notes'])
  })

  it('keeps an img_main web URL for Reload to download and shrink, and ignores other values', () => {
    expect(imported({ ...bare, img_main: 'https://example.com/blob.png' }).statBlock?.image).toBe('https://example.com/blob.png')
    expect(imported({ ...bare, img_main: '/static/blob.png' }).statBlock?.image).toBeUndefined()
  })

  it('reads a bare list of monsters as well as an API page', () => {
    const result = open5e.importFile(JSON.stringify([bare]))
    expect(result.ok && result.entries[0]?.statBlock?.name).toBe('Blob')
  })

  it.each([
    ['not JSON', '{', 'not valid JSON'],
    ['not a monster file', JSON.stringify({ spells: [] }), '"results"'],
  ])('refuses a file that is %s', (_, text, message) => {
    expect(open5e.importFile(text)).toEqual({ ok: false, error: expect.stringContaining(message) })
  })
})

describe('Open5e export', () => {
  const library = sample.statBlocks as StatBlock[]
  const roundTrip = (statBlocks: StatBlock[]) => {
    const result = open5e.importFile(open5e.exportFile(statBlocks).text)
    if (!result.ok) throw new Error(result.error)
    return result.entries
  }

  it('writes an Open5e API page of monster records', () => {
    const file = JSON.parse(open5e.exportFile([library[0]!]).text)

    expect(file).toMatchObject({ count: 1, next: null, previous: null })
    expect(file.results[0]).toMatchObject({
      slug: 'goblin',
      name: 'Goblin',
      desc: '',
      size: 'Small',
      type: 'humanoid',
      subtype: 'goblinoid',
      alignment: 'neutral evil',
      armor_class: 15,
      armor_desc: 'leather armor, shield',
      hit_points: 7,
      hit_dice: '2d6',
      speed: { walk: 30 },
      strength: 8,
      dexterity: 14,
      dexterity_save: null,
      perception: null,
      skills: { stealth: 6 },
      damage_resistances: '',
      senses: 'darkvision 60 ft., passive Perception 9',
      languages: 'Common, Goblin',
      challenge_rating: '1/4',
      cr: 0.25,
      special_abilities: [{ name: 'Nimble Escape', desc: expect.stringContaining('Disengage') }],
      actions: [expect.objectContaining({ name: 'Scimitar' }), expect.objectContaining({ name: 'Shortbow' })],
      legendary_desc: '',
      img_main: null,
    })
  })

  it('writes the standard legendary action intro with its count', () => {
    const file = JSON.parse(open5e.exportFile([{ ...library[0]!, legendaryActions: [{ name: 'Move', text: 'It moves.' }] }]).text)
    expect(file.results[0].legendary_desc).toBe(
      "The Goblin can take 3 legendary actions, choosing from the options below. Only one legendary action option can be used at a time and only at the end of another creature's turn. The Goblin regains spent legendary actions at the start of its turn.",
    )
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
    ['several speeds', { speed: '30 ft., burrow 10 ft., climb 20 ft., fly 60 ft. (hover), swim 40 ft.' }],
    ['a speed without walking', { speed: 'swim 40 ft.' }],
    ['a tiny size', { size: 'tiny' as const }],
    ['a gargantuan size', { size: 'gargantuan' as const }],
    ['a type with no alignment', { type: 'ooze' }],
    ['an odd type and alignment', { type: 'ooze-thing, sometimes chaotic' }],
    ['a known type with an odd alignment', { type: 'fiend (demon), chaotic evil (75%) or chaotic neutral (25%)' }],
    ['an odd challenge', { challenge: '1/4 (60 XP)' }],
    ['legendary actions per round', { legendaryActions: [{ name: 'Move', text: 'It moves.' }], legendaryActionsPerRound: 2 }],
    ['saving throws', { savingThrows: { dex: 4, wis: -1 } }],
    ['an initiative bonus', { initiativeBonus: 5 }],
    ['a negative initiative bonus', { initiativeBonus: -1 }],
    ['multi-word skills', { skills: { 'Sleight of Hand': 4, Perception: 5 } }],
    ['a web URL image', { image: 'https://example.com/blob.png' }],
    ['a source', { source: 'SRD 5.1 · CC-BY-4.0, via Open5e' }],
  ])('keeps %s through a round trip', (_, change) => {
    const statBlock: StatBlock = { id: 'blob', name: 'Blob', size: 'medium', ac: 12, hp: 10, speed: '20 ft.', ...change }
    expect(roundTrip([statBlock])[0]?.statBlock).toEqual(statBlock)
  })

  it('notes what Open5e cannot hold', () => {
    const blob: StatBlock = { id: 'blob', name: 'Blob', size: 'medium', ac: 12, hp: 10, speed: 'as fast as the wind', colour: '#aa3300', image: 'images/blob.webp', lairActions: [{ name: 'Ooze', text: 'Slime spreads.' }] }
    expect(open5e.exportFile([blob]).notes).toEqual([
      { label: 'Blob', message: 'Its speed "as fast as the wind" is not in feet, so it is written as 0 ft.' },
      { label: 'Blob', message: 'Its colour has no Open5e field and is left out' },
      { label: 'Blob', message: 'Its lair actions are left out' },
      { label: 'Blob', message: 'Its Token Image is a file in the Library folder and is left out; only web URLs are exported' },
    ])
    expect(open5e.exportFile([{ ...blob, speed: '30 ft. (60 ft. in wolf form), fly 30 ft.', colour: undefined, image: undefined, lairActions: undefined }]).notes).toEqual([
      { label: 'Blob', message: 'Part of its speed, "30 ft. (60 ft. in wolf form)", is left out' },
    ])
  })
})

describe('Open5e initiative (ADR-0015)', () => {
  const imported = (monster: object) => {
    const result = open5e.importFile(file({ ...goblin, ...monster }))
    return result.ok ? result.entries[0]?.statBlock?.initiativeBonus : undefined
  }
  const blob: StatBlock = { id: 'blob', name: 'Blob', size: 'medium', ac: 12, hp: 10, speed: '20 ft.' }
  const exported = (statBlock: StatBlock) => JSON.parse(open5e.exportFile([statBlock]).text).results[0]

  it('reads initiative_bonus, as Open5e v2 records carry it', () => {
    expect(imported({ initiative_bonus: 6 })).toBe(6)
  })

  it('leaves the bonus out for a v1 record, which has none, so the Dex modifier is used', () => {
    expect(imported({})).toBeUndefined()
    expect(imported({ initiative_bonus: null })).toBeUndefined()
  })

  it('writes initiative_bonus only when the Stat Block has one, keeping the v1 shape otherwise', () => {
    expect(exported({ ...blob, initiativeBonus: 5 }).initiative_bonus).toBe(5)
    expect(exported(blob)).not.toHaveProperty('initiative_bonus')
  })
})

describe('Open5e v2 records (ADR-0021)', () => {
  const imported = (...records: unknown[]) => {
    const result = open5e.importFile(JSON.stringify(creaturePage(records, records.length)))
    if (!result.ok) throw new Error(result.error)
    return result.entries
  }

  it('turns a v2 creature into a Stat Block, with actions in stat block order and legendary costs in the name', () => {
    expect(imported(aboleth)).toEqual([
      {
        index: 0,
        label: 'Aboleth',
        kind: 'statBlock',
        notes: [],
        statBlock: {
          id: 'aboleth',
          name: 'Aboleth',
          size: 'large',
          type: 'aberration, lawful evil',
          ac: 17,
          acNote: 'natural armor',
          hp: 135,
          hpFormula: '18d10+36',
          speed: '10 ft., swim 40 ft.',
          abilities: { str: 21, dex: 9, con: 15, int: 18, wis: 15, cha: 18 },
          savingThrows: { con: 6, int: 8, wis: 6 },
          skills: { History: 12, Perception: 10 },
          senses: 'darkvision 120 ft., passive Perception 20',
          languages: 'Deep Speech, telepathy 120 ft.',
          challenge: '10 (5,900 XP)',
          traits: [
            { name: 'Amphibious', text: 'The aboleth can breathe air and water.' },
            { name: 'Mucous Cloud', text: 'While underwater, the aboleth is surrounded by transformative mucus.' },
          ],
          actions: [
            { name: 'Multiattack', text: 'The aboleth makes three tentacle attacks.' },
            { name: 'Tentacle', text: 'Melee Weapon Attack: +9 to hit, reach 10 ft., one target. Hit: 12 (2d6 + 5) bludgeoning damage.' },
            { name: 'Enslave (3/Day)', text: 'The aboleth targets one creature it can see within 30 feet of it.' },
          ],
          legendaryActions: [
            { name: 'Detect', text: 'The aboleth makes a Wisdom (Perception) check.' },
            { name: 'Tail Swipe', text: 'The aboleth makes one tail attack.' },
            { name: 'Psychic Drain (Costs 2 Actions)', text: 'One creature charmed by the aboleth takes 10 (3d6) psychic damage.' },
          ],
          image: 'https://api.open5e.com/static/img/object_illustrations/open5e-illustrations/monsters/aboleth.png',
          source: 'SRD 5.1',
        },
      },
    ])
  })

  it('reads senses, defences, bonus actions, reactions, recharges and an initiative bonus that differs from Dex', () => {
    expect(imported(emberImp)[0]?.statBlock).toEqual({
      id: 'ember-imp',
      name: 'Ember Imp',
      size: 'tiny',
      type: 'fiend, chaotic evil',
      ac: 13,
      hp: 10,
      hpFormula: '4d4',
      speed: '20 ft., fly 40 ft. (hover)',
      abilities: { str: 6, dex: 17, con: 10, int: 11, wis: 12, cha: 14 },
      skills: { 'Sleight of Hand': 5 },
      damageVulnerabilities: 'radiant',
      damageResistances: 'cold',
      damageImmunities: 'fire, poison',
      conditionImmunities: 'poisoned',
      senses: 'blindsight 10 ft., darkvision 120 ft., truesight 30 ft., passive Perception 11',
      challenge: '1/4 (50 XP)',
      initiativeBonus: 5,
      actions: [{ name: 'Ember Breath (Recharge 5-6)', text: 'Fire in a 15-foot cone.' }],
      bonusActions: [{ name: 'Flit', text: 'The imp moves 10 feet.' }],
      reactions: [{ name: 'Spiteful Spark (Recharge 6)', text: 'When hit, it sparks.' }],
      source: 'SRD 5.1',
    })
  })

  it('names the source by the document, with short names for the two SRDs', () => {
    const fromDocument = (document: object) => imported({ ...emberImp, document })[0]?.statBlock?.source
    expect(fromDocument({ key: 'srd-2024', name: 'System Reference Document 5.2' })).toBe('SRD 5.2')
    expect(fromDocument({ key: 'tob', name: 'Tome of Beasts' })).toBe('Tome of Beasts')
    expect(imported({ ...emberImp, document: undefined })[0]?.statBlock?.source).toBeUndefined()
  })

  it('reads v1 and v2 records side by side, and skips a v2 record it cannot use', () => {
    const entries = imported(goblin, emberImp, { ...emberImp, name: 'No Size', size: null })

    expect(entries.map((e) => e.statBlock?.name ?? e.skipped)).toEqual(['Goblin', 'Ember Imp', expect.stringContaining('size')])
  })
})
