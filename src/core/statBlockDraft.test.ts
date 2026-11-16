import { describe, expect, it } from 'vitest'
import { blankDraft, draftFromStatBlock, statBlockFromDraft } from './statBlockDraft'

const goblin = { name: 'Goblin', size: 'small' as const, ac: 15, hp: 7, speed: '30 ft.' }

describe('the Stat Block editor draft', () => {
  it('turns a full Stat Block into form text and back unchanged', () => {
    const full = {
      ...goblin,
      type: 'humanoid (goblinoid), neutral evil',
      acNote: 'leather armor, shield',
      hpFormula: '2d6',
      abilities: { str: 8, dex: 14, con: 10, int: 10, wis: 8, cha: 8 },
      savingThrows: { dex: 4, wis: -1 },
      skills: { Stealth: 6, 'Sleight of Hand': 4 },
      senses: 'darkvision 60 ft., passive Perception 9',
      challenge: '1/4 (50 XP)',
      traits: [{ name: 'Nimble Escape', text: 'Disengage or Hide as a bonus action.' }],
      actions: [{ name: 'Flame Burst', text: 'Burns.', effect: { shape: 'sphere' as const, size: 10, damageType: 'fire' as const } }],
      legendaryActions: [{ name: 'Detect', text: 'Perception check.' }],
      legendaryActionsPerRound: 2,
      initiativeBonus: 5,
      colour: '#5b8c3a',
      image: 'images/goblin.webp',
      text: 'Line one.\nLine two.',
      source: 'MM · p. 166',
    }

    const draft = draftFromStatBlock(full)

    expect(draft.savingThrows).toBe('Dex +4, Wis -1')
    expect(draft.skills).toBe('Stealth +6, Sleight of Hand +4')
    expect(draft.ac).toBe('15')
    expect(draft.initiativeBonus).toBe('+5')
    expect(statBlockFromDraft(draft)).toEqual({ ok: true, statBlock: full })
  })

  it.each([
    ['+5', 5],
    ['5', 5],
    ['-1', -1],
    ['\u22121', -1],
    [' +0 ', 0],
  ])('reads an initiative bonus typed as %s', (typed, bonus) => {
    const draft = { ...blankDraft(), name: 'Wolf', ac: '13', hp: '11', initiativeBonus: typed }

    expect(statBlockFromDraft(draft)).toMatchObject({ ok: true, statBlock: { initiativeBonus: bonus } })
  })

  it('flags an initiative bonus that is not a whole number', () => {
    const draft = { ...blankDraft(), name: 'Wolf', ac: '13', hp: '11', initiativeBonus: 'fast' }

    expect(statBlockFromDraft(draft)).toMatchObject({ ok: false })
  })

  it('leaves out what was left blank', () => {
    const draft = { ...blankDraft(), name: ' Wolf ', ac: '13', hp: '11', speed: '40 ft.', traits: [{ name: '', text: '' }] }

    expect(statBlockFromDraft(draft)).toEqual({ ok: true, statBlock: { name: 'Wolf', size: 'medium', ac: 13, hp: 11, speed: '40 ft.' } })
  })

  it('reads skills and saving throws as a stat block writes them', () => {
    const draft = { ...blankDraft(), name: 'Wolf', ac: '13', hp: '11', speed: '40 ft.', savingThrows: 'Dexterity +4; con −1', skills: 'Perception +3' }

    const result = statBlockFromDraft(draft)

    expect(result.ok && result.statBlock).toMatchObject({ savingThrows: { dex: 4, con: -1 }, skills: { Perception: 3 } })
  })

  it.each([
    ['a missing name', { name: '' }, 'Needs a "name"'],
    ['an AC that is not a number', { ac: 'fifteen' }, '"ac" must be a whole number above 0'],
    ['a missing HP', { hp: '' }, '"hp" must be a whole number above 0'],
    ['one ability score left out', { abilities: { str: '10', dex: '10', con: '10', int: '10', wis: '10', cha: '' } }, '"abilities" needs'],
    ['a skill without a bonus', { skills: 'Stealth' }, 'Skills: write them like "Stealth +6, Perception +3"'],
    ['a saving throw for no ability', { savingThrows: 'Luck +2' }, 'Saving throws: write them like "Dex +4, Con +6"'],
    ['an action with text but no name', { actions: [{ name: '', text: 'Hits.' }] }, '"actions" must be a list of { "name", "text" }'],
    ['a bad colour', { colour: 'green' }, '"colour" must look like #rrggbb'],
  ])('flags %s before saving', (_case, change, message) => {
    const draft = { ...blankDraft(), name: 'Wolf', ac: '13', hp: '11', speed: '40 ft.', ...change }

    const result = statBlockFromDraft(draft)

    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toContain(message)
  })
})
