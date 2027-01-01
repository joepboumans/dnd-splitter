// Which Spell a spell on a Character Sheet is (#441, ADR-0041): the one the PC's version comes from, that an import compares it
// with, and that Place places. Pure.
import { fullSpellName, lettersOf, withoutRitual, type KnownSheetSpell, type SheetSpell, type SheetSpells } from './characterSheet'
import type { Spell } from './library'
import { inAppWords, sameDetail, SPELL_DETAILS, type SpellDetail, type WrittenDetails } from './spellWording'

/** What a sheet spell's row says of it, in the sheet's words. */
export const rowDetails = ({ level, time, range, save, duration }: SheetSpell): WrittenDetails => ({ level, castingTime: time, range, save, duration })

/** What a sheet spell's base version says: its row as it was before the PC's features changed it, in the sheet's words. */
const baseDetails = (spell: SheetSpell): WrittenDetails => rowDetails({ ...spell, ...spell.base })

const fromItem = (spell: SheetSpell) => (spell as Partial<KnownSheetSpell>).group === 'item'

/**
 * Gives what the base version of each spell of a sheet says. A magic item gives a cut-down version, so its row goes by another row
 * of the same spell where there is one: for its save, and for the rest unless its own tooltip told.
 */
export function baseVersions({ known, canPrepare }: SheetSpells): (spell: SheetSpell) => WrittenDetails {
  const others = new Map([...known.filter((spell) => !fromItem(spell)), ...canPrepare].filter(({ time, range, duration }) => time || range || duration).reverse().map((spell) => [spell.key, spell]))
  return (spell) => {
    const other = fromItem(spell) && spell.key !== null && others.get(spell.key)
    if (!other) return baseDetails(spell)
    return spell.base ? { ...baseDetails(spell), save: other.save } : baseDetails(other)
  }
}

/** The details of which two say something else, each in any words; one that either leaves blank is no difference. */
export const differences = (a: WrittenDetails, b: WrittenDetails): SpellDetail[] => SPELL_DETAILS.filter((detail) => sameDetail(detail, a, b) === false)

/**
 * Whether a Library Spell says the same of `detail` as a sheet does; null when one of them leaves it blank. Concentration that is not ticked
 * is not said, for the DM may have left it so: then the sheet's counts (ADR-0041).
 */
const sameInLibrary = (detail: SpellDetail, spell: WrittenDetails, says: WrittenDetails) => (detail === 'concentration' && !inAppWords(spell).concentration ? null : sameDetail(detail, spell, says))

/** The details of which a Library Spell says something else than a sheet does. */
export const differsInLibrary = (spell: WrittenDetails, says: WrittenDetails): SpellDetail[] => SPELL_DETAILS.filter((detail) => sameInLibrary(detail, spell, says) === false)

/**
 * Finds the Spell a sheet spell is among `catalogue` (`spellCatalogue`, or `placeableSpells` for the one to place): with its key as
 * name, else its full name, else its printed one without "(R)"; case, accents and punctuation don't count. Null when there
 * is none, never guessed. Of several Spells of one name it is the one that agrees most with the sheet spell's base version (`says`),
 * so that an edit of that Spell shows at the PC instead of making another the best: with the most details the same, then with the
 * fewest that say something else, then the first.
 */
export function spellMatcher<T extends Spell>(catalogue: readonly T[]): (spell: SheetSpell, says?: WrittenDetails) => T | null {
  const byName = new Map<string, T[]>()
  for (const spell of catalogue) {
    const letters = lettersOf(spell.name)
    const named = byName.get(letters)
    if (named) named.push(spell)
    else byName.set(letters, [spell])
  }
  return (spell, says = baseDetails(spell)) => {
    for (const name of [spell.key, fullSpellName(spell), withoutRitual(spell.name)]) {
      const letters = name && lettersOf(name)
      const named = letters && byName.get(letters)
      if (named) return named.length === 1 ? named[0] : mostAgreeing(named, says)
    }
    return null
  }
}

/** The first of those that agree most with `says`. */
export function mostAgreeing<T extends Spell>(spells: readonly T[], says: WrittenDetails): T {
  const scored = spells.map((spell) => {
    const details = SPELL_DETAILS.map((detail) => sameInLibrary(detail, spell, says))
    return { spell, same: details.filter((same) => same === true).length, other: details.filter((same) => same === false).length }
  })
  return scored.reduce((best, next) => (next.same > best.same || (next.same === best.same && next.other < best.other) ? next : best)).spell
}
