import { describe, expect, it } from 'vitest'
import { fillTemplate, templateProblem } from './featureTemplates'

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
