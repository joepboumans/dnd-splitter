// A PC's version of its Character Sheet's spells (ADR-0041): the Library's Spell, with what that PC's features changed. Worked out
// each time it is shown and never stored, so an edit in the Library shows at every PC. Pure.
import { hasArea, spellCatalogue, type CatalogueSpell, type WithArea } from './areaEffects'
import { fullSpellName, withoutRitual, type CharacterSheetData, type SheetSpell, type SheetSpellBase } from './characterSheet'
import type { Spell } from './library'
import type { SheetTracking } from './sheetTracking'
import { baseVersions, differences, differsInLibrary, rowDetails, spellMatcher } from './sheetSpellMatch'
import { answerAbout } from './spellAnswers'
import { inAppWords, SPELL_DETAILS, type SpellDetail, type SpellDetails } from './spellWording'

/** A spell as one PC casts it. */
export interface PcSpell {
  /** In full. */
  name: string
  /** Its name where spells are listed: with the sheet's mark of a ritual, "(R)", behind it. */
  listed: string
  /** The Library's Spell or the built-in one it is; null when there is none, and the sheet's words are all there is. */
  spell: CatalogueSpell | null
  /**
   * What Place puts on the Map: that Spell, or when it has no area the one of its name that does, with the PC's duration and
   * concentration. Null when none has an area.
   */
  toPlace: WithArea<Spell> | null
  /** What holds for this PC, left out where nothing says it. A detail nobody changed is in the Library's own words. */
  details: SpellDetails
  /** Why a detail is this PC's: the features that changed it, or "this PC". The duration and its concentration go together. */
  changed: Partial<Record<SpellDetail, string>>
  /** The sheet's one-line summary, with the PC's own numbers. */
  summary: string | null
  /** The features that changed the spell, but none of its `details`. */
  summaryChangedBy: string[]
  /** The Library's text; null when it has none, or when it is the summary but for its numbers. */
  text: string | null
}

/** What the DM sees beside a detail that the sheet names no feature for. */
const THIS_PC = 'this PC'

/** The cell of a spell's row that holds a detail. The save's is not among those a feature changes. */
const CELL: Partial<Record<SpellDetail, keyof SheetSpellBase>> = { level: 'level', castingTime: 'time', range: 'range', duration: 'duration', concentration: 'duration' }

/** The details with the others of the same cell, which a PC has from one place: a duration and its concentration. */
const wholeCells = (details: readonly SpellDetail[]) => SPELL_DETAILS.filter((detail) => details.some((d) => d === detail || (CELL[d] !== undefined && CELL[d] === CELL[detail])))

/**
 * Gives the PC's version of each spell on its Character Sheet. One of its details is the sheet's when a feature changed it or the
 * DM kept it as the PC's own (`tracking`), else the Library's, and the sheet's again where the Library's Spell leaves it blank.
 */
export function pcSpells({ data }: { data: Pick<CharacterSheetData, 'spells'> }, librarySpells: readonly Spell[], tracking?: Pick<SheetTracking, 'spellAnswers'>): (spell: SheetSpell) => PcSpell {
  const catalogue = spellCatalogue(librarySpells)
  const [match, matchToPlace] = [spellMatcher(catalogue), spellMatcher(catalogue.filter(hasArea))]
  const baseOf = baseVersions(data.spells)
  return (row) => {
    const base = baseOf(row)
    const spell = match(row, base)
    const ofPc = inAppWords(rowDetails(row))
    // What the DM kept is no longer the PC's own once the Library says the same.
    const kept = spell && differsInLibrary(spell, rowDetails(row)).filter((detail) => answerAbout(row, base, tracking?.spellAnswers)?.own?.includes(detail))
    const own = wholeCells([...differences(rowDetails(row), base), ...(kept ?? [])])
    const features = row.changedBy ?? []
    const named = (detail: SpellDetail) => features.filter(({ details }) => details.some((cell) => cell === CELL[detail])).map(({ feature }) => feature)
    const name = spell?.name ?? fullSpellName(row)
    const details: SpellDetails = { ...ofPc, ...inAppWords(base), ...(spell && libraryDetails(spell)), ...only(ofPc, own) }
    const toPlace = matchToPlace(row, base)
    return {
      name,
      listed: withoutRitual(row.name) === row.name ? name : `${name} (R)`,
      spell,
      toPlace: toPlace && { ...toPlace, duration: details.duration, concentration: details.concentration },
      details,
      changed: Object.fromEntries(own.map((detail) => [detail, named(detail).join(', ') || THIS_PC])),
      summary: row.description,
      summaryChangedBy: features.filter(({ feature }) => !own.some((detail) => named(detail).includes(feature))).map(({ feature }) => feature),
      text: spell?.text && !sameButForNumbers(spell.text, row.description ?? '') ? spell.text : null,
    }
  }
}

const only = (details: SpellDetails, wanted: readonly SpellDetail[]): SpellDetails => Object.fromEntries(Object.entries(details).filter(([detail]) => wanted.includes(detail as SpellDetail)))

/** What the Library's Spell says, in the words it has there. Its concentration only when it takes any: not ticked is not said. */
function libraryDetails(spell: Spell): SpellDetails {
  const { concentration, ...read } = inAppWords(spell)
  return { ...Object.fromEntries(Object.keys(read).map((detail) => [detail, spell[detail as SpellDetail]])), ...(concentration && { concentration }) }
}

/** Whether two texts differ at most in numbers, dice and what is added to them: "1d10 Fire dmg" and "2d10+3 Fire dmg". */
function sameButForNumbers(a: string, b: string): boolean {
  const words = (text: string) => text.replace(/[+\-\u2212]?\s*\d[\d.,]*(?:d\d+)?/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
  return words(a) === words(b)
}
