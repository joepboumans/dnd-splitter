import { describe, expect, it } from 'vitest'
import { canPick, featureFromVersion, pickerGroups } from './featurePicker'
import type { StatBlock } from './library'

const scores = (str: number, dex: number) => ({ str, dex, con: 12, int: 10, wis: 10, cha: 8 })
const monster = (name: string, str: number, dex: number, challenge: string, actions: { name: string; text: string; effect?: object }[]): StatBlock => ({
  id: name.toLowerCase(),
  name,
  size: 'medium',
  ac: 12,
  hp: 10,
  speed: '30 ft.',
  abilities: scores(str, dex),
  challenge,
  actions: actions as StatBlock['actions'],
})

const bite = (bonus: number, average: number, mod: number) => ({
  name: 'Bite',
  text: `Melee Weapon Attack: +${bonus} to hit, reach 5 ft., one target. Hit: ${average} (1d6 + ${mod}) piercing damage.`,
})

const library: StatBlock[] = [
  monster('Wolf', 12, 15, '1/4', [bite(4, 5, 2)]),
  monster('Jackal', 8, 15, '0', [bite(4, 5, 2)]),
  monster('Hyena', 11, 13, '0', [{ ...bite(2, 3, 0), text: 'Melee Weapon Attack: +3 to hit, reach 5 ft., one creature. Hit: 3 (1d6) piercing damage.' }]),
  monster('Rat', 2, 11, '0', [{ name: 'Bite', text: 'Melee Weapon Attack: +0 to hit, reach 5 ft., one target. Hit: 1 piercing damage.' }]),
  monster('Fire Beetle', 8, 10, '0', [{ name: 'Flame Spit', text: 'The fire beetle spits fire.', effect: { shape: 'line', size: 15, damageType: 'fire' } }]),
]

describe('the "Add from Library…" picker', () => {
  it('groups Features by name and then by version, most used first', () => {
    const groups = pickerGroups(library, [], '')

    expect(groups.map((g) => [g.name, g.count])).toEqual([
      ['Bite', 4],
      ['Flame Spit', 1],
    ])
    expect(groups[0].versions.map((v) => v.label)).toEqual([
      'Bite · 1d6 piercing · 2 monsters',
      'Bite · 1d6 piercing · 1 monster',
      'Bite · Melee Weapon Attack: +0 to hit, reach 5 ft., one… · 1 monster',
    ])
  })

  it('puts Features whose text differs only in numbers, such as reach, in one version', () => {
    const giant = monster('Giant', 20, 10, '5', [
      { name: 'Bite', text: 'Melee Weapon Attack: +8 to hit, reach 10 ft., one target. Hit: 14 (2d8 + 5) piercing damage.' },
    ])
    const [bites] = pickerGroups([library[0], giant], [], 'bite')
    expect(bites.versions.map((v) => v.label)).toEqual(['Bite · 1d6 piercing · 2 monsters'])
  })

  it('settles a Str and Dex tie by another Stat Block with a Feature of that name, in any version', () => {
    const tied = monster('Thug', 14, 14, '1/4', [{ name: 'Slash', text: 'Melee Weapon Attack: +4 to hit, one target. Hit: 5 (1d6 + 2) slashing damage.' }])
    const brute = monster('Brute', 18, 10, '2', [{ name: 'Slash', text: 'Melee Weapon Attack: +6 to hit, one creature. Hit: 7 (1d6 + 4) slashing damage.' }])
    const [slash] = pickerGroups([tied, brute], [], 'slash')
    const tiedVersion = slash.versions.find((v) => v.sourceText.includes('one target'))!
    expect(tiedVersion.parsed).toEqual({ kind: 'scaled', template: 'Melee Weapon Attack: {atk:str} to hit, one target. Hit: {dmg:1d6+str} slashing damage.' })
  })

  it('searches Feature names and text', () => {
    expect(pickerGroups(library, [], 'spits').map((g) => g.name)).toEqual(['Flame Spit'])
    expect(pickerGroups(library, [], 'BITE').map((g) => g.name)).toEqual(['Bite'])
  })

  it('lists hand-made templates first in their group', () => {
    const claw = { id: 'x', index: 0, name: 'Bite', section: 'actions' as const, template: 'Hit: {dmg:2d6+str} piercing damage.' }
    const groups = pickerGroups(library, [claw], 'bite')
    expect(groups[0].versions[0]).toMatchObject({ label: 'Bite · your template', handMade: 0 })
  })

  it('scales a picked version to the monster being edited, effect and all', () => {
    const ogre = { name: 'Ogre', abilities: scores(19, 8), challenge: '2 (450 XP)' }
    const [bites, spit] = pickerGroups(library, [], '')

    expect(featureFromVersion(bites.versions[0], ogre)).toEqual({
      name: 'Bite',
      text: 'Melee Weapon Attack: +1 to hit, reach 5 ft., one target. Hit: 2 (1d6 - 1) piercing damage.',
      template: 'Melee Weapon Attack: {atk:dex} to hit, reach 5 ft., one target. Hit: {dmg:1d6+dex} piercing damage.',
    })
    expect(featureFromVersion(bites.versions[2], ogre)).toEqual({ name: 'Bite', text: 'Melee Weapon Attack: +0 to hit, reach 5 ft., one target. Hit: 1 piercing damage.' })
    expect(featureFromVersion(spit.versions[0], ogre)).toEqual({
      name: 'Flame Spit',
      text: 'The ogre spits fire.',
      template: '{name} spits fire.',
      effect: { shape: 'line', size: 15, damageType: 'fire' },
    })
  })

  it('offers a hand-made template only once the monster being edited can scale, as it has no wording of its own', () => {
    const claw = { id: 'x', index: 0, name: 'Bite', section: 'actions' as const, template: 'Hit: {dmg:2d6+str} piercing damage.' }
    const [bites] = pickerGroups(library, [claw], 'bite')
    const ogre = { name: 'Ogre', abilities: scores(19, 8), challenge: '2' }
    expect(canPick(bites.versions[0], { name: 'Blob' })).toBe(false)
    expect(canPick(bites.versions[0], ogre)).toBe(true)
    expect(canPick(bites.versions[1], { name: 'Blob' })).toBe(true)
  })

  it('copies the source wording while the monster being edited cannot scale', () => {
    const [bites] = pickerGroups(library, [], '')
    expect(featureFromVersion(bites.versions[0], { name: 'Blob' }).text).toBe(library[0].actions![0].text)
  })
})
