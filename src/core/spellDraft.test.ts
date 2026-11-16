import { describe, expect, it } from 'vitest'
import { blankSpellDraft, draftFromSpell, spellFromDraft } from './spellDraft'

describe('the Spell editor draft', () => {
  it('turns a full Spell into form text and back unchanged', () => {
    const full = {
      name: 'Lightning Bolt',
      shape: 'line' as const,
      size: 100,
      width: 5,
      damageType: 'lightning' as const,
      duration: 'Instantaneous',
      text: 'Dex save, 8d6 lightning.',
    }

    const draft = draftFromSpell(full)

    expect(draft.size).toBe('100')
    expect(draft.width).toBe('5')
    expect(spellFromDraft(draft)).toEqual({ ok: true, spell: full })
  })

  it('leaves blank optional fields out', () => {
    const draft = { ...blankSpellDraft(), name: '  Mist  ', size: ' 20 ' }

    expect(spellFromDraft(draft)).toEqual({ ok: true, spell: { name: 'Mist', shape: 'sphere', size: 20 } })
  })

  it('keeps a width only for a line', () => {
    const draft = { ...blankSpellDraft(), name: 'Gust', shape: 'cone' as const, size: '15', width: '10' }

    expect(spellFromDraft(draft)).toEqual({ ok: true, spell: { name: 'Gust', shape: 'cone', size: 15 } })
  })

  it.each([
    [{ name: '' }, 'Needs a "name"'],
    [{ size: '' }, '"size" must be a whole number of feet above 0'],
    [{ size: 'big' }, '"size" must be a whole number of feet above 0'],
    [{ size: '0' }, '"size" must be a whole number of feet above 0'],
    [{ shape: 'line' as const, width: '2.5' }, '"width" must be a whole number of feet above 0'],
  ])('says what is wrong with %o', (patch, error) => {
    const draft = { ...blankSpellDraft(), name: 'Mist', size: '20', ...patch }

    expect(spellFromDraft(draft)).toEqual({ ok: false, error })
  })
})
