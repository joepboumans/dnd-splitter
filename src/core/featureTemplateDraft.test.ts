import { describe, expect, it } from 'vitest'
import { rescaleDraft, scalingSourceOfDraft } from './featureTemplateDraft'
import { templateOf } from './featureTemplates'
import { blankDraft, statBlockFromDraft, type StatBlockDraft } from './statBlockDraft'

const scimitar = {
  name: 'Scimitar',
  text: 'Melee Weapon Attack: +4 to hit. Hit: 5 (1d6 + 2) slashing damage.',
  template: 'Melee Weapon Attack: {atk:dex} to hit. Hit: {dmg:1d6+dex} slashing damage.',
}

function goblinDraft(): StatBlockDraft {
  return {
    ...blankDraft(),
    name: 'Goblin',
    ac: '15',
    hp: '7',
    challenge: '1/4 (50 XP)',
    abilities: { str: '8', dex: '14', con: '10', int: '10', wis: '8', cha: '8' },
    traits: [{ name: 'Nimble Escape', text: 'The goblin can take the Disengage action.' }],
    actions: [scimitar],
  }
}

describe('rescaling a Stat Block draft', () => {
  it('rewrites the text of every templated Feature from the scores, challenge and name', () => {
    const draft = { ...goblinDraft(), name: 'Goblin Boss', challenge: '9', abilities: { ...goblinDraft().abilities, dex: '18' } }

    const rescaled = rescaleDraft(draft)

    expect(rescaled.actions[0].text).toBe('Melee Weapon Attack: +8 to hit. Hit: 7 (1d6 + 4) slashing damage.')
    expect(rescaled.traits[0].text).toBe('The goblin can take the Disengage action.')
  })

  it('keeps the last filled-in text while ability scores or the challenge are missing', () => {
    const noChallenge = { ...goblinDraft(), challenge: '', actions: [{ ...scimitar, text: 'last' }] }
    const halfScores = { ...goblinDraft(), abilities: { ...goblinDraft().abilities, con: '' }, actions: [{ ...scimitar, text: 'last' }] }

    expect(rescaleDraft(noChallenge).actions[0].text).toBe('last')
    expect(rescaleDraft(halfScores).actions[0].text).toBe('last')
  })

  it('makes a template of a plain Feature from its own Stat Block, or of its text as written', () => {
    const source = scalingSourceOfDraft(goblinDraft())
    expect(templateOf('Melee Weapon Attack: +4 to hit. Hit: 5 (1d6 + 2) slashing damage.', source)).toBe(scimitar.template)
    expect(templateOf('Melee Weapon Attack: +9 to hit.', source)).toBe('Melee Weapon Attack: +9 to hit.')
    expect(templateOf('Keen smell.', source)).toBe('Keen smell.')
  })

  it('saves the template with the Feature', () => {
    const result = statBlockFromDraft(goblinDraft())
    expect(result.ok && result.statBlock.actions).toEqual([scimitar])
  })
})
