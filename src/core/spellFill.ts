// Filling in a Spell's details (#488, ADR-0041): what a file or a Character Sheet tells of a spell that the Library leaves blank.
// What the Library has stays, so its area, Marker Texture and own text do too. Pure.
import type { Spell } from './library'
import { inAppWords, sameDetail, SPELL_DETAILS, type SpellDetails, type WrittenDetails } from './spellWording'

/** What can be filled in: the details and the text. */
export type Fillable = SpellDetails & Pick<Spell, 'text'>

/** What a fillable part of a Spell is called where the app names it. */
export const FILLABLE_NAMES: Record<keyof Fillable, string> = { level: 'level', castingTime: 'casting time', range: 'range', save: 'save', duration: 'duration', concentration: 'concentration', text: 'text' }

/** Whether two spells say the same in every detail that both have; one that either leaves blank is no difference. */
export function sameWhereBothSay(a: WrittenDetails, b: WrittenDetails): boolean {
  return SPELL_DETAILS.every((detail) => sameDetail(detail, a, b) !== false)
}

/**
 * What `from`, in anyone's words, has that `spell` leaves blank, in the app's words: put over the Spell as it is written, it fills
 * it in. Empty when that is nothing. Concentration that is not ticked is blank. A blank duration means instantaneous and a blank concentration
 * none, so that much is nothing new.
 */
export function fillsIn(spell: WrittenDetails & Pick<Spell, 'text'>, from: WrittenDetails & Pick<Spell, 'text'>): Fillable {
  const [has, told] = [inAppWords(spell), inAppWords(from)]
  const nothingNew = (detail: keyof SpellDetails) => (has[detail] !== undefined && has[detail] !== false) || told[detail] === undefined || told[detail] === false || (detail === 'duration' && told.duration === 'Instantaneous')
  const text = from.text?.trim()
  return {
    ...Object.fromEntries(SPELL_DETAILS.filter((detail) => !nothingNew(detail)).map((detail) => [detail, told[detail]])),
    ...(text && !spell.text?.trim() ? { text } : {}),
  }
}
