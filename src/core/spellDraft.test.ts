import { describe, expect, it } from 'vitest'
import { blankSpellDraft, draftFromSpell, editedSpell, spellFromDraft } from './spellDraft'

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
      source: 'XPHB · p. 293',
    }

    const draft = draftFromSpell(full)

    expect(draft.size).toBe('100')
    expect(draft.width).toBe('5')
    expect(spellFromDraft(draft)).toEqual({ ok: true, spell: full })
  })

  it('saves a texture only when the DM changed it, taken off as put back to From damage type; a new Spell always has its own (#447)', () => {
    const mist = { name: 'Mist', shape: 'sphere' as const, size: 20 }
    const smoke = { builtIn: 'smoke' as const }
    const green = { builtIn: 'smoke' as const, colour: '#35c94a' }
    const putBack = { ...mist, texture: { default: true } }

    expect(editedSpell({ ...mist, texture: smoke }, smoke, false)).toEqual(mist)
    expect(editedSpell({ ...mist, texture: green }, smoke, false)).toEqual({ ...mist, texture: green })
    expect(editedSpell({ ...mist, texture: green }, null, false)).toEqual({ ...mist, texture: green })
    expect(editedSpell(mist, smoke, false)).toEqual(putBack)
    expect(editedSpell(mist, null, false)).toEqual(mist)

    // The Library copy of a built-in Spell with a texture of its own, such as Fog Cloud.
    expect(editedSpell({ ...mist, texture: smoke }, smoke, true)).toEqual({ ...mist, texture: smoke })
    expect(editedSpell(mist, smoke, true)).toEqual(putBack)
    expect(editedSpell(mist, null, true)).toEqual(mist)
  })

  it('keeps its own Marker Texture until the DM takes it off (#286)', () => {
    const spell = { name: 'Mist', shape: 'sphere' as const, size: 20, texture: { image: 'marker-texture-1f-33', frames: 3, layout: 'row' as const } }
    const draft = draftFromSpell(spell)

    expect(spellFromDraft(draft)).toEqual({ ok: true, spell })
    expect(spellFromDraft({ ...draft, texture: null })).toEqual({ ok: true, spell: { name: 'Mist', shape: 'sphere', size: 20 } })
  })

  it('keeps the level, casting time, range and save, a cantrip’s 0 too (#488)', () => {
    const spell = { name: 'Ember Darts', shape: 'cone' as const, size: 15, level: 0, castingTime: '1 bonus action', range: 'Self', save: 'Dex' }
    const draft = draftFromSpell(spell)
    expect(draft).toMatchObject({ level: '0', castingTime: '1 bonus action', range: 'Self', save: 'Dex' })
    expect(spellFromDraft(draft)).toEqual({ ok: true, spell })
    expect(spellFromDraft({ ...draft, level: ' ', castingTime: '', range: ' 60 ft ', save: '' })).toEqual({ ok: true, spell: { name: 'Ember Darts', shape: 'cone', size: 15, range: '60 ft' } })
    expect(spellFromDraft({ ...draft, level: 'third' })).toEqual({ ok: false, error: '"level" must be a whole number from 0 (a cantrip) to 9' })
  })

  it('has no shape for a Spell without an area, and then no size or width either (#488)', () => {
    const guidance = { name: 'Guidance', damageType: 'radiant' as const, duration: 'Up to 1 minute', concentration: true }
    const draft = draftFromSpell(guidance)
    expect(draft).toMatchObject({ shape: '', size: '', width: '' })
    expect(spellFromDraft(draft)).toEqual({ ok: true, spell: guidance })
    expect(spellFromDraft({ ...draft, size: '20', width: '5' })).toEqual({ ok: true, spell: guidance })
    expect(spellFromDraft({ ...draft, shape: 'cube', size: '' })).toEqual({ ok: false, error: '"size" must be a whole number of feet above 0' })
  })

  it('leaves blank optional fields out', () => {
    const draft = { ...blankSpellDraft(), name: '  Mist  ', size: ' 20 ' }

    expect(spellFromDraft(draft)).toEqual({ ok: true, spell: { name: 'Mist', shape: 'sphere', size: 20 } })
  })

  it('keeps concentration only when ticked (#124)', () => {
    const spell = { name: 'Cloudkill', shape: 'sphere' as const, size: 20, duration: 'Up to 10 minutes', concentration: true }

    const draft = draftFromSpell(spell)

    expect(draft.concentration).toBe(true)
    expect(spellFromDraft(draft)).toEqual({ ok: true, spell })
    expect(spellFromDraft({ ...draft, concentration: false })).toEqual({ ok: true, spell: { name: 'Cloudkill', shape: 'sphere', size: 20, duration: 'Up to 10 minutes' } })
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
