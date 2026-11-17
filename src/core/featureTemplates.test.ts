import { describe, expect, it } from 'vitest'
import { fillTemplate, parseFeature, parseFeatureVersion, templateProblem } from './featureTemplates'
import { FEATURE_SECTIONS, type StatBlock } from './library'
import sampleLibrary from './sampleLibrary.json'

/** A bugbear: Str 15 (+2), Dex 14 (+2), Con 13 (+1), Int 8 (-1), Wis 11 (+0), Cha 9 (-1), CR 1 (proficiency +2). */
const bugbear = {
  name: 'Bugbear',
  abilities: { str: 15, dex: 14, con: 13, int: 8, wis: 11, cha: 9 },
  challenge: '1 (200 XP)',
}

/** An ogre: Str 19 (+4), Dex 8 (-1), CR 2 (proficiency +2). */
const ogre = { name: 'Ogre', abilities: { str: 19, dex: 8, con: 16, int: 5, wis: 7, cha: 7 }, challenge: '2 (450 XP)' }

describe('filling a Feature Template from a Stat Block', () => {
  it('fills an attack bonus with the ability modifier plus proficiency', () => {
    expect(fillTemplate('Melee Weapon Attack: {atk:str} to hit', ogre)).toBe('Melee Weapon Attack: +6 to hit')
  })

  it('fills a modifier, a save DC and the proficiency bonus', () => {
    expect(fillTemplate('{mod:dex} and {mod:int}', bugbear)).toBe('+2 and -1')
    expect(fillTemplate('DC {dc:con} Constitution saving throw', ogre)).toBe('DC 13 Constitution saving throw')
    expect(fillTemplate('adds {pb}', { ...ogre, challenge: '9 (5,000 XP)' })).toBe('adds +4')
  })

  it('takes the higher of Str and Dex for finesse', () => {
    expect(fillTemplate('{atk:finesse}', ogre)).toBe('+6')
    expect(fillTemplate('{atk:finesse}', { ...ogre, abilities: { ...ogre.abilities, dex: 20 } })).toBe('+7')
  })

  it('reads fractional challenges', () => {
    expect(fillTemplate('{atk:dex}', { ...bugbear, challenge: '1/4 (50 XP)' })).toBe('+4')
    expect(fillTemplate('{atk:dex}', { ...bugbear, challenge: '0' })).toBe('+4')
    expect(fillTemplate('{atk:dex}', { ...bugbear, challenge: '17 (18,000 XP)' })).toBe('+8')
  })

  it('fills damage with its average and formula', () => {
    expect(fillTemplate('Hit: {dmg:1d6+str} slashing damage.', bugbear)).toBe('Hit: 5 (1d6 + 2) slashing damage.')
    expect(fillTemplate('{dmg:2d8+str}', ogre)).toBe('13 (2d8 + 4)')
    expect(fillTemplate('{dmg:1d4+int}', bugbear)).toBe('1 (1d4 - 1)')
    expect(fillTemplate('{dmg:1d4+cha}', { ...bugbear, abilities: { ...bugbear.abilities, cha: 1 } })).toBe('1 (1d4 - 5)')
    expect(fillTemplate('{dmg:2d6+wis}', bugbear)).toBe('7 (2d6)')
    expect(fillTemplate('{dmg:10d8}', bugbear)).toBe('45 (10d8)')
  })

  it('fills the name as "the bugbear", capitalised where a sentence starts', () => {
    expect(fillTemplate('{name} can take the Hide action. If {name} surprises', bugbear)).toBe('The bugbear can take the Hide action. If the bugbear surprises')
  })

  it('leaves a placeholder it cannot read as written', () => {
    expect(fillTemplate('{atk:de} to hit, {dmg:str}, {atk}', ogre)).toBe('{atk:de} to hit, {dmg:str}, {atk}')
  })

  it('gives nothing without ability scores or a readable challenge', () => {
    expect(fillTemplate('{atk:str}', { name: 'Blob', challenge: '1' })).toBeNull()
    expect(fillTemplate('{atk:str}', { ...ogre, challenge: '' })).toBeNull()
    expect(fillTemplate('{atk:str}', { ...ogre, challenge: 'unknown' })).toBeNull()
  })
})

describe('checking a Feature Template', () => {
  it('accepts every placeholder', () => {
    expect(templateProblem('{atk:finesse} to hit, {dmg:2d6+1d4+str}, DC {dc:wis}, {mod:cha}, {pb}, {name}, {braces} kept')).toBeNull()
  })

  it('names a placeholder with an unknown ability or bad damage', () => {
    expect(templateProblem('{atk:strength} to hit')).toBe('"{atk:strength}" needs an ability: str, dex, con, int, wis, cha or finesse')
    expect(templateProblem('{dmg:str}')).toBe('"{dmg:str}" needs dice and an ability, such as {dmg:1d6+str}')
    expect(templateProblem('{pb:str}')).toBe('"{pb:str}" takes nothing after "pb"')
  })
})

/** A goblin: Str 8 (-1), Dex 14 (+2), CR 1/4. */
const goblin = { name: 'Goblin', abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 }, challenge: '1/4 (50 XP)' }

describe('working out a template from a plain Feature', () => {
  it("finds the ability behind an attack's to-hit and damage", () => {
    const scimitar = 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.'
    expect(parseFeature(scimitar, goblin)).toEqual({
      kind: 'scaled',
      template: 'Melee Weapon Attack: {atk:dex} to hit, reach 5 ft., one target. Hit: {dmg:1d6+dex} slashing damage.',
    })
  })

  it('treats a Str and Dex tie as finesse', () => {
    const morningstar = 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 11 (2d8 + 2) piercing damage.'
    expect(parseFeature(morningstar, bugbear)).toEqual({
      kind: 'scaled',
      template: 'Melee Weapon Attack: {atk:finesse} to hit, reach 5 ft., one target. Hit: {dmg:2d8+finesse} piercing damage.',
    })
  })

  it('reads a negative modifier and a save DC', () => {
    const club = 'Melee Weapon Attack: +1 to hit, reach 5 ft., one target. Hit: 1 (1d4 − 1) bludgeoning damage.'
    expect(parseFeature(club, goblin)).toEqual({ kind: 'scaled', template: 'Melee Weapon Attack: {atk:str} to hit, reach 5 ft., one target. Hit: {dmg:1d4+str} bludgeoning damage.' })
    const breath = 'The ogre exhales poison. Each creature in a 15-foot cone must make a DC 13 Constitution saving throw, taking 21 (6d6) poison damage.'
    expect(parseFeature(breath, ogre)).toEqual({
      kind: 'scaled',
      template: '{name} exhales poison. Each creature in a 15-foot cone must make a DC {dc:con} Constitution saving throw, taking {dmg:6d6} poison damage.',
    })
  })

  it('puts in the name alone when there are no numbers', () => {
    expect(parseFeature('The goblin can take the Disengage or Hide action as a bonus action.', goblin)).toEqual({
      kind: 'scaled',
      template: '{name} can take the Disengage or Hide action as a bonus action.',
    })
    expect(parseFeature('Keen smell.', goblin)).toEqual({ kind: 'plain' })
  })

  it('leaves numbers that do not add up not scaled', () => {
    expect(parseFeature('Melee Weapon Attack: +5 to hit, reach 5 ft. Hit: 6 (1d6 + 3) slashing damage.', goblin)).toEqual({ kind: 'notScaled' })
    expect(parseFeature('Hit: 9 (1d6 + 2) slashing damage.', goblin)).toEqual({ kind: 'notScaled' })
    expect(parseFeature('Melee Weapon Attack: +4 to hit.', { name: 'Goblin', challenge: '1/4' })).toEqual({ kind: 'notScaled' })
  })

  it('settles a Str and Dex tie by another Stat Block of the same version', () => {
    const brute = { name: 'Brute', abilities: { str: 18, dex: 12, con: 14, int: 8, wis: 10, cha: 8 }, challenge: '2' }
    const result = parseFeatureVersion([
      { text: 'Melee Weapon Attack: +4 to hit. Hit: 11 (2d8 + 2) piercing damage.', source: bugbear },
      { text: 'Melee Weapon Attack: +6 to hit. Hit: 13 (2d8 + 4) piercing damage.', source: brute },
    ])
    expect(result).toEqual({ kind: 'scaled', template: 'Melee Weapon Attack: {atk:str} to hit. Hit: {dmg:2d8+str} piercing damage.' })
  })

  it('gives back every sample Feature word for word when filled in from its own Stat Block', () => {
    let scaled = 0
    for (const statBlock of sampleLibrary.statBlocks as StatBlock[])
      for (const section of FEATURE_SECTIONS)
        for (const feature of statBlock[section] ?? []) {
          const parsed = parseFeature(feature.text, statBlock)
          if (parsed.kind !== 'scaled') continue
          scaled++
          expect(fillTemplate(parsed.template, statBlock)).toBe(feature.text.replace(/−/g, '-'))
        }
    expect(scaled).toBeGreaterThan(10)
  })

  it('scales a weapon attack only by Str or Dex', () => {
    const cat = { name: 'Cat', abilities: { str: 3, dex: 15, con: 10, int: 3, wis: 12, cha: 7 }, challenge: '0 (10 XP)' }
    expect(parseFeature('Melee Weapon Attack: +0 to hit, reach 5 ft., one target. Hit: 1 slashing damage.', cat)).toEqual({ kind: 'notScaled' })
  })

  it('settles a save DC tie by a fixed order, not by the saving throw the target makes', () => {
    const wolf = { name: 'Wolf', abilities: { str: 12, dex: 15, con: 12, int: 3, wis: 12, cha: 6 }, challenge: '1/4' }
    expect(parseFeature('It must succeed on a DC 11 Strength saving throw.', wolf)).toEqual({ kind: 'scaled', template: 'It must succeed on a DC {dc:con} Strength saving throw.' })
  })

  it('prefers a spellcasting ability for spell attacks', () => {
    const mage = { name: 'Mage', abilities: { str: 9, dex: 14, con: 11, int: 17, wis: 12, cha: 11 }, challenge: '6 (2,300 XP)' }
    expect(parseFeature('Its spellcasting ability is Intelligence (spell save DC 14, +6 to hit with spell attacks).', mage)).toEqual({
      kind: 'scaled',
      template: 'Its spellcasting ability is Intelligence (spell save DC {dc:int}, {atk:int} to hit with spell attacks).',
    })
  })
})
