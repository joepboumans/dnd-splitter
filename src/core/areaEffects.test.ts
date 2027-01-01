import { describe, expect, it } from 'vitest'
import { areaEffectsOf, areaFromText, damageColour, durationRounds, markerFromAreaEffect } from './areaEffects'

describe('areaFromText reads common area phrasings', () => {
  it.each([
    ['exhales fire in a 60-foot cone. Each creature in that area', { kind: 'cone', sizeFt: 60 }],
    ['Each creature in a 20-foot-radius sphere centered on that point', { kind: 'sphere', sizeFt: 20 }],
    ['in a 30-foot line that is 5 feet wide', { kind: 'line', sizeFt: 30, widthFt: 5 }],
    ['acid in a 90-foot line that is 10 feet wide', { kind: 'line', sizeFt: 90, widthFt: 10 }],
    ['a line 100 feet long and 5 feet wide blasts out', { kind: 'line', sizeFt: 100, widthFt: 5 }],
    ['fills a 15-foot cube originating from it', { kind: 'cube', sizeFt: 15 }],
    ['a 10-foot-radius, 40-foot-high cylinder', { kind: 'sphere', sizeFt: 10 }],
    ['a 20-foot radius sphere', { kind: 'sphere', sizeFt: 20 }],
    ['a 15 ft. cone', { kind: 'cone', sizeFt: 15 }],
    ['a 30-ft.-radius sphere', { kind: 'sphere', sizeFt: 30 }],
  ])('%s', (text, area) => {
    expect(areaFromText(text)).toEqual(area)
  })

  it('reads nothing from text without an area', () => {
    expect(areaFromText('Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.')).toBeNull()
    expect(areaFromText('It can see 60 feet in darkness.')).toBeNull()
  })
})

describe('durationRounds', () => {
  it.each([
    ['Instantaneous', null],
    ['1 round', 1],
    ['Up to 1 minute', 10],
    ['1 minute', 10],
    ['Up to 10 minutes', 100],
    ['Up to 1 hour', 600],
    ['Until dispelled', undefined],
    ['Special', undefined],
    // Nothing a Round could be counted to, as a Character Sheet's PDF may say.
    ['0 minutes', undefined],
    ['99999999999999999999 minutes', undefined],
  ])('%s', (text, rounds) => {
    expect(durationRounds(text)).toBe(rounds)
  })
})

describe('areaEffectsOf', () => {
  it('reads an action whose text names its area, coloured and named after it', () => {
    const breath = { name: 'Fire Breath (Recharge 5–6)', text: 'The dragon exhales fire in a 60-foot cone. Each creature in that area must make a DC 21 Dexterity saving throw, taking 63 (18d6) fire damage on a failed save.' }
    expect(areaEffectsOf(breath)).toEqual([{ label: 'Fire Breath', kind: 'cone', sizeFt: 60, colour: damageColour('fire'), damageType: 'fire', durationRounds: null }])
  })

  it('finds area spells in Spellcasting text through the SRD table', () => {
    const spellcasting = {
      name: 'Spellcasting',
      text: 'The mage is a 9th-level spellcaster. It has the following wizard spells prepared:\nCantrips (at will): fire bolt, light\n3rd level (3 slots): counterspell, fireball, fly\n4th level (3 slots): greater invisibility, ice storm\n5th level (1 slot): cone of cold',
    }
    const effects = areaEffectsOf(spellcasting)
    expect(effects.map((e) => e.label)).toEqual(['Fireball', 'Ice Storm', 'Cone of Cold'])
    expect(effects[0]).toEqual({ label: 'Fireball', kind: 'sphere', sizeFt: 20, colour: '#e8452c', damageType: 'fire', spellId: 'srd:fireball', durationRounds: null })
    // A cylinder draws as a circle.
    expect(effects[1]).toMatchObject({ kind: 'sphere', sizeFt: 20, damageType: 'bludgeoning' })
    expect(effects[2]).toMatchObject({ kind: 'cone', sizeFt: 60, colour: '#3d8bfd' })
  })

  it('does not take spells that only share part of a name', () => {
    const spellcasting = { name: 'Innate Spellcasting', text: 'At will: delayed blast fireball' }
    expect(areaEffectsOf(spellcasting).map((e) => e.label)).toEqual(['Delayed Blast Fireball'])
  })

  it('gives a spell its duration in Rounds', () => {
    const [web] = areaEffectsOf({ name: 'Spellcasting', text: '2nd level (2 slots): web' })
    expect(web).toMatchObject({ label: 'Web', kind: 'cube', sizeFt: 20, durationRounds: 600 })
  })

  it.each([
    ['A 20-foot-radius sphere of yellowish fog spreads. The fog lasts for 1 minute or until a strong wind disperses it.', 10, undefined],
    ['The dragon exhales a 30-foot cone of smoke that heavily obscures the area for 1 hour.', 600, undefined],
    ['A 15-foot cube of acid hangs in the air until the end of its next turn.', 1, 'end'],
    ["Magma fills a 20-foot-radius sphere until the start of the dragon's next turn.", 1, 'start'],
    ['A 10-foot-radius sphere of darkness lasts for 3 rounds.', 3, undefined],
  ] as const)('reads a duration from action text: %s', (text, rounds, at) => {
    const [area] = areaEffectsOf({ name: 'Cloud', text })
    expect(area.durationRounds).toBe(rounds)
    expect(area.durationAt).toBe(at)
  })

  it('keeps an area without a duration phrase instantaneous, even when the text names a recharge time', () => {
    const [area] = areaEffectsOf({ name: 'Frost Breath', text: 'A 30-foot cone of frost. Each creature in it is restrained; it can try again after 1 minute of rest.' })
    expect(area.durationRounds).toBeNull()
  })

  it('lets the schema field win over the text', () => {
    const feature = { name: 'Odd Breath', text: 'A 30-foot cone of frost.', effect: { shape: 'line' as const, size: 40, width: 10, damageType: 'cold' as const } }
    expect(areaEffectsOf(feature)).toEqual([{ label: 'Odd Breath', kind: 'line', sizeFt: 40, widthFt: 10, colour: damageColour('cold'), damageType: 'cold', durationRounds: null }])
  })

  it('has no area for a plain attack', () => {
    expect(areaEffectsOf({ name: 'Scimitar', text: 'Melee Weapon Attack: +4 to hit, reach 5 ft., one target. Hit: 5 (1d6 + 2) slashing damage.' })).toEqual([])
  })

  it('has no colour of its own without a damage type, so its Effect Marker follows the Theme (#422)', () => {
    const [fog] = areaEffectsOf({ name: 'Spellcasting', text: '1st level: fog cloud' })
    expect(fog.colour).toBeNull()
    expect(markerFromAreaEffect(fog, { origin: { x: 0, y: 0 }, rotation: 0, offGrid: false })).not.toHaveProperty('colour')
    expect(fog.damageType).toBeUndefined()
  })
})
