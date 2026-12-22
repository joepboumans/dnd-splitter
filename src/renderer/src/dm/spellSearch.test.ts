import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, damageColour, spellCatalogue } from '../../../core/areaEffects'
import type { CombatantView, CombatView } from '../../../core/types'
import { emptySelection, selectAreas, selectMarker, selectPc, selectRuler, selectToken } from './selectTool'
import type { Spell } from '../../../core/library'
import { pickSpell, recentSpellCommand, spellCaster, spellSummary, afterEscape, escapeClearsRuler } from './spellSearch'

const combatant = (id: string, extra: Partial<CombatantView> = {}): CombatantView => ({
  id,
  kind: 'monster',
  name: id,
  initiative: 10,
  tokenId: `token-${id}`,
  mapId: null,
  statBlock: null,
  pcId: null,
  active: false,
  dead: false,
  hp: null,
  health: null,
  healthHidden: false,
  friendly: false,
  reactionUsed: null,
  legendary: null,
  lair: null,
  conditions: [],
  concentrating: null,
  groupId: null,
  isNew: false,
  ...extra,
})
const combat = (combatants: CombatantView[]): CombatView => ({ round: 1, groups: [], combatants, ended: [], concentrationNotices: [] })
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
  it('remembers whichever tool was active when Place was pressed in the Library drawer', () => {
    const fireball = spellCatalogue().find((s) => s.name === 'Fireball')!
    expect(pickSpell(fireball, null, 'select').spell).toEqual({ name: 'Fireball', returnTo: 'select' })
    expect(afterEscape('area', pickSpell(fireball, 'token-mage', 'select'), selectToken('token-mage'))).toEqual({ tool: 'select', selection: selectToken('token-mage') })
  })

  const burningHands = spellCatalogue().find((s) => s.name === 'Burning Hands')!

  it('places the Spell as an area from the caster, remembering the Effect Marker tool it came from', () => {
    expect(pickSpell(burningHands, 'token-mage', 'cone')).toEqual({
      effect: { label: 'Burning Hands', kind: 'cone', sizeFt: 15, colour: damageColour('fire'), damageType: 'fire', spellId: burningHands.id, durationRounds: null },
      casterTokenId: 'token-mage',
      spell: { name: 'Burning Hands', returnTo: 'cone' },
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
    expect(spellSummary(spell('cone', 15))).toBe('Cone · 15 ft')
    expect(spellSummary(spell('cube', 10))).toBe('Cube · 10 ft')
  })

  it('shows its damage type after them', () => {
    expect(spellSummary({ ...spell('cone', 15), damageType: 'fire' })).toBe('Cone · 15 ft · fire')
  })

  it("gives a sphere's and a cylinder's size as a radius", () => {
    expect(spellSummary(spell('sphere', 20))).toBe('Sphere · 20 ft radius')
    expect(spellSummary(spell('cylinder', 10))).toBe('Cylinder · 10 ft radius')
  })

  it("gives a line's length and width, 5 ft when left out", () => {
    expect(spellSummary(spell('line', 100))).toBe('Line · 100 × 5 ft')
    expect(spellSummary(spell('line', 60, 10))).toBe('Line · 60 × 10 ft')
  })
})

describe('Esc', () => {
  const fireball = spellCatalogue().find((s) => s.name === 'Fireball')!
  const caster = selectToken('token-mage')

  it('goes back to the Effect Marker tool while placing a Spell picked in the Spell search, keeping the caster selected', () => {
    expect(afterEscape('area', pickSpell(fireball, 'token-mage', 'cube'), caster)).toEqual({ tool: 'cube', selection: caster })
  })

  it('goes to Select and clears the selection while placing an area from a Stat Block', () => {
    expect(afterEscape('area', { effect: areaEffectOfSpell(fireball), casterTokenId: null }, caster)).toEqual({ tool: 'select', selection: emptySelection })
  })

  it('leaves an Effect Marker tool, Place Token, Map Pieces, Calibrate, the Ping tool or the Ruler tool for Select, keeps any other tool, and clears the selection', () => {
    expect(afterEscape('sphere', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('ping', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('ruler', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('token', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('pieces', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('calibrate', null, caster)).toEqual({ tool: 'select', selection: emptySelection })
    expect(afterEscape('polygon', null, caster)).toEqual({ tool: 'polygon', selection: emptySelection })
  })

  it('takes the Ruler off when it is selected or Esc has nothing else to do', () => {
    expect(escapeClearsRuler('select', 'select', selectRuler())).toBe(true)
    expect(escapeClearsRuler('select', 'select', emptySelection)).toBe(true)
    expect(escapeClearsRuler('polygon', 'polygon', emptySelection)).toBe(true)
  })

  it('leaves the Ruler while Esc leaves a tool or clears another selection', () => {
    expect(escapeClearsRuler('area', 'select', emptySelection)).toBe(false)
    expect(escapeClearsRuler('area', 'select', selectRuler())).toBe(false)
    expect(escapeClearsRuler('ruler', 'select', emptySelection)).toBe(false)
    for (const selection of [caster, selectMarker('m1'), selectAreas(['a1']), selectPc('p1'), { ...emptySelection, tokenIds: ['t1', 't2'] }]) expect(escapeClearsRuler('select', 'select', selection)).toBe(false)
  })
})
