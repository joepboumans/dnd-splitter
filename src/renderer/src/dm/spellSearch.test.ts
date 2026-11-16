import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, damageColour, spellCatalogue } from '../../../core/areaEffects'
import type { CombatantView, CombatView } from '../../../core/types'
import { emptySelection, selectMarker, selectPc, selectToken } from './selectTool'
import type { Spell } from '../../../core/library'
import { pickSpell, recentSpellCommand, spellCaster, spellShapeText, toolAfterEscape } from './spellSearch'

const combatant = (id: string, extra: Partial<CombatantView> = {}): CombatantView => ({
  id,
  kind: 'monster',
  name: id,
  initiative: 10,
  tokenId: `token-${id}`,
  pcId: null,
  active: false,
  dead: false,
  hp: null,
  health: null,
  healthHidden: false,
  reactionUsed: null,
  legendary: null,
  lair: null,
  conditions: [],
  groupId: null,
  isNew: false,
  ...extra,
})
const combat = (combatants: CombatantView[]): CombatView => ({ round: 1, groups: [], combatants, ended: [] })
const goblinsTurn = combat([combatant('mage'), combatant('goblin', { active: true })])

describe('the Spell search caster', () => {
  it('is the selected Token when exactly one is selected', () => {
    expect(spellCaster(selectToken('token-mage'), goblinsTurn)).toBe('token-mage')
  })

  it('is the Token whose turn it is when several Tokens are selected', () => {
    const several = { ...selectToken('token-mage'), tokenIds: ['token-mage', 'token-orc'] }
    expect(spellCaster(several, goblinsTurn)).toBe('token-goblin')
  })

  it('is the Token whose turn it is when no Token is selected', () => {
    expect(spellCaster(emptySelection, goblinsTurn)).toBe('token-goblin')
    expect(spellCaster(selectMarker('wall'), goblinsTurn)).toBe('token-goblin')
  })

  it('is none outside Combat without one selected Token', () => {
    expect(spellCaster(emptySelection, null)).toBeNull()
  })

  it("is none when it is a PC's turn, as a PC has no Token", () => {
    const pcsTurn = combat([combatant('mira', { kind: 'pc', tokenId: null, pcId: 'pc-mira', active: true })])
    expect(spellCaster(selectPc('pc-mira'), pcsTurn)).toBeNull()
  })
})

describe('placing a Spell from the Spell search', () => {
  const burningHands = spellCatalogue().find((s) => s.name === 'Burning Hands')!

  it('places the Spell as an area from the caster, remembering the Effect Marker tool it came from', () => {
    expect(pickSpell(burningHands, 'token-mage', 'cone')).toEqual({
      effect: { label: 'Burning Hands', kind: 'cone', sizeFt: 15, colour: damageColour('fire'), damageType: 'fire', durationRounds: null },
      casterTokenId: 'token-mage',
      spellName: 'Burning Hands',
      returnTo: 'cone',
    })
  })

  it('records the Spell in the Recent Spells once placed', () => {
    expect(recentSpellCommand(pickSpell(burningHands, null, 'cone'))).toEqual({ type: 'addRecentSpell', name: 'Burning Hands' })
  })

  it('records nothing for an area placed from a Stat Block', () => {
    expect(recentSpellCommand({ effect: areaEffectOfSpell(burningHands), casterTokenId: 'token-mage' })).toBeNull()
  })
})

describe('a Spell search result', () => {
  const spell = (shape: Spell['shape'], size: number, width?: number): Spell => ({ id: 'x', name: 'X', shape, size, ...(width ? { width } : {}) })

  it('shows its shape and size', () => {
    expect(spellShapeText(spell('cone', 15))).toBe('Cone · 15 ft')
    expect(spellShapeText(spell('cube', 10))).toBe('Cube · 10 ft')
  })

  it("gives a sphere's and a cylinder's size as a radius", () => {
    expect(spellShapeText(spell('sphere', 20))).toBe('Sphere · 20 ft radius')
    expect(spellShapeText(spell('cylinder', 10))).toBe('Cylinder · 10 ft radius')
  })

  it("gives a line's length and width, 5 ft when left out", () => {
    expect(spellShapeText(spell('line', 100))).toBe('Line · 100 × 5 ft')
    expect(spellShapeText(spell('line', 60, 10))).toBe('Line · 60 × 10 ft')
  })
})

describe('Esc', () => {
  const fireball = spellCatalogue().find((s) => s.name === 'Fireball')!

  it('goes back to the Effect Marker tool while placing a Spell picked in the Spell search', () => {
    expect(toolAfterEscape('area', pickSpell(fireball, null, 'cube'))).toBe('cube')
  })

  it('goes to Select while placing an area from a Stat Block', () => {
    expect(toolAfterEscape('area', { effect: areaEffectOfSpell(fireball), casterTokenId: null })).toBe('select')
  })

  it('leaves an Effect Marker tool or Place Token for Select, and keeps any other tool', () => {
    expect(toolAfterEscape('sphere', null)).toBe('select')
    expect(toolAfterEscape('token', null)).toBe('select')
    expect(toolAfterEscape('polygon', null)).toBe('polygon')
  })
})
