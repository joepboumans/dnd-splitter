import { describe, expect, it } from 'vitest'
import { areaEffectOfSpell, damageColour, placeableSpells, type WithArea } from '../../../core/areaEffects'
import type { CombatantView, CombatView } from '../../../core/types'
import { emptySelection, selectMarker, selectPc, selectToken } from './selectTool'
import type { Spell } from '../../../core/library'
import { afterEscape } from './escape'
import { pickSheetSpell, pickSpell, recentSpellCommand, spellCaster, spellInShort, spellLines, spellSummary, toolBeforePlacing } from './spellSearch'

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
  it('remembers whichever tool was active when Place was pressed in the Vault', () => {
    const fireball = placeableSpells().find((s) => s.name === 'Fireball')!
    expect(pickSpell(fireball, null, 'select').returnTo).toBe('select')
    expect(afterEscape('area', pickSpell(fireball, 'token-mage', 'select'), selectToken('token-mage'))).toEqual({ tool: 'select', selection: selectToken('token-mage') })
  })

  const burningHands = placeableSpells().find((s) => s.name === 'Burning Hands')!

  it('places the Spell as an area from the caster, remembering the Effect Marker tool it came from', () => {
    expect(pickSpell(burningHands, 'token-mage', 'cone')).toEqual({
      effect: { label: 'Burning Hands', kind: 'cone', sizeFt: 15, colour: damageColour('fire'), damageType: 'fire', spellId: burningHands.id, durationRounds: null },
      casterTokenId: 'token-mage',
      returnTo: 'cone',
      recentSpell: 'Burning Hands',
    })
  })

  it('records the Spell in the Recent Spells once placed', () => {
    expect(recentSpellCommand(pickSpell(burningHands, null, 'cone'))).toEqual({ type: 'addRecentSpell', name: 'Burning Hands' })
  })

  it('records nothing for an area placed from a Stat Block', () => {
    expect(recentSpellCommand({ effect: areaEffectOfSpell(burningHands), casterTokenId: 'token-mage' })).toBeNull()
  })
})

describe('placing a spell from a Character Sheet', () => {
  const burningHands = placeableSpells().find((s) => s.name === 'Burning Hands')!
  const placing = pickSheetSpell(burningHands, 'pc-mira', 'fogBrush')

  it('is cast by the PC, from no Token', () => {
    expect(placing).toMatchObject({ effect: { label: 'Burning Hands', kind: 'cone', sizeFt: 15 }, casterTokenId: null, casterPcId: 'pc-mira' })
  })

  it('goes back to the tool used before on Esc, with the PC still selected', () => {
    expect(afterEscape('area', placing, selectPc('pc-mira'))).toEqual({ tool: 'fogBrush', selection: selectPc('pc-mira') })
  })

  it('adds nothing to the Recent Spells', () => {
    expect(recentSpellCommand(placing)).toBeNull()
  })

  it('needs concentration when the sheet says so and the Library’s Spell does not; else the Spell’s own counts', () => {
    const web: WithArea<Spell> = { id: 'my-web', name: 'Web', shape: 'cube', size: 20 }
    expect(pickSheetSpell(web, 'pc-mira', 'select', { rounds: 10 }).effect.concentration).toEqual({ rounds: 10 })
    expect(pickSheetSpell(web, 'pc-mira', 'select', null).effect.concentration).toBeUndefined()
    expect(pickSheetSpell({ ...web, concentration: true, duration: 'Up to 1 hour' }, 'pc-mira', 'select', { rounds: 10 }).effect.concentration).toEqual({})
    expect(pickSheetSpell({ ...web, concentration: true }, 'pc-mira', 'select', null).effect.concentration).toEqual({})
  })

  it('goes back to the tool before the first when another is picked while placing', () => {
    expect(toolBeforePlacing('sphere', null)).toBe('sphere')
    expect(toolBeforePlacing('area', placing)).toBe('fogBrush')
    // An area from a Stat Block goes back to Select.
    expect(toolBeforePlacing('area', { effect: areaEffectOfSpell(burningHands), casterTokenId: 'token-mage' })).toBe('select')
  })

  it('goes back to Select when picked while placing a Stat Block, which picking the Spell ends', () => {
    expect(toolBeforePlacing('token', null)).toBe('select')
    expect(toolBeforePlacing('notePin', null)).toBe('select')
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

  it('says so when it has no area (#488)', () => {
    expect(spellSummary({ id: 'guidance', name: 'Guidance', range: 'Touch' })).toBe('No area')
    expect(spellSummary({ id: 'bolt', name: 'Spark Bolt', damageType: 'fire' })).toBe('No area · fire')
  })

  it('starts with its level, when that is known (#488)', () => {
    expect(spellSummary({ ...spell('cone', 15), level: 3, damageType: 'fire' })).toBe('3rd level · Cone · 15 ft · fire')
    expect(spellSummary({ id: 'guidance', name: 'Guidance', level: 0 })).toBe('Cantrip · No area')
  })
})

describe('a Spell that a Character Sheet offers, in one line (#488)', () => {
  it('says what there is, in the order of a card', () => {
    expect(spellInShort({ name: 'Ashfall', level: 3, castingTime: '1 action', range: '150 ft', save: 'Dex', shape: 'cylinder', size: 20, damageType: 'fire', text: 'Ash rains down.' })).toBe('3rd level · 1 action · 150 ft · Cylinder · 20 ft radius · fire')
  })

  it('leaves out what is not known, also that it has no area', () => {
    expect(spellInShort({ name: 'Far Ember', level: 0, range: 'Touch' })).toBe('Cantrip · Touch')
    expect(spellInShort({ name: 'Hollow Bell', castingTime: '1 bonus action' })).toBe('1 bonus action')
  })
})

describe('the details of a Spell, as its card lists them (#488)', () => {
  const ward: Spell = { id: 'ward', name: 'Ward', level: 1, castingTime: '1 reaction', range: '60 ft', save: 'Dex', duration: 'Up to 1 minute', concentration: true }

  it('are its casting time, range, save and duration, with concentration at the duration', () => {
    expect(spellLines(ward)).toEqual([['Casting time', '1 reaction'], ['Range', '60 ft'], ['Save', 'Dex'], ['Duration', 'Up to 1 minute · Concentration']])
  })

  it('leave out what is not known, and keep concentration without a duration', () => {
    expect(spellLines({ id: 'x', name: 'X', range: 'Self' })).toEqual([['Range', 'Self']])
    expect(spellLines({ id: 'x', name: 'X', concentration: true })).toEqual([['Duration', 'Concentration']])
    expect(spellLines({ id: 'x', name: 'X' })).toEqual([])
  })
})
