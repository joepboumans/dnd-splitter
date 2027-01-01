// Importing and exporting Spells (ADR-0028, ADR-0041): what every converter shares when it turns a format's spell into a
// Library Spell and back. The area comes from the format's fields where it has any, else from the spell's text; a spell
// with no area after both is a Spell without one. Pure.
import { areaFromText, damageTypeIn, isDamageType, type AreaShape, type DamageType, type SpellArea } from './areaEffects'
import { ABILITIES, type Ability } from './library'
import type { SpellFields } from './spellDraft'
import { inAppWords, type WrittenDetails } from './spellWording'

/** What a format says about one spell, already read out of its own fields; its details in the format's words, a concentration with the duration or apart. */
export interface SpellFacts extends WrittenDetails {
  name: string
  /** The spell's text, as plain text. */
  text?: string
  source?: string
  /** The area the format's fields give, when they give both a shape and a size; a width only where an export wrote one. Null when they say it has none: then its text is not read for one. */
  area?: SpellArea | null
  /** A shape the fields give without a size, such as a 5etools area tag; it tells a cylinder from a sphere in the text. */
  shapeHint?: AreaShape
  /** The damage types the fields list; the first 5e damage type among them counts. Null likewise when they say it has none. */
  damageTypes?: unknown[] | null
}

const FEET = String.raw`\s*-?\s*(?:feet|foot|ft\.?)\s*-?\s*`

/** Spell wordings `areaFromText` does not know, newest rules first: "15-foot Emanation", "100-foot-long, 5-foot-wide Line". */
const SPELL_AREA_PATTERNS: { pattern: RegExp; area: (m: RegExpExecArray) => { shape: AreaShape; size: number } }[] = [
  { pattern: new RegExp(String.raw`(\d+)${FEET}emanation`, 'i'), area: (m) => ({ shape: 'sphere', size: Number(m[1]) }) },
  { pattern: new RegExp(String.raw`(\d+)${FEET}long,?\s+\d+${FEET}wide\s+line`, 'i'), area: (m) => ({ shape: 'line', size: Number(m[1]) }) },
]

/**
 * The area a spell's text names, such as "20-foot-radius sphere" or "10-foot-radius, 40-foot-high cylinder", or null.
 * A radius is a sphere unless the text (or `shapeHint`) says cylinder.
 */
export function spellAreaFromText(text: string, shapeHint?: AreaShape): { shape: AreaShape; size: number } | null {
  const own = SPELL_AREA_PATTERNS.map(({ pattern, area }) => {
    const m = pattern.exec(text)
    return m && area(m)
  }).find(Boolean)
  const found = areaFromText(text)
  const area = own ?? (found && { shape: found.kind as AreaShape, size: found.sizeFt })
  if (!area) return null
  if (area.shape !== 'sphere') return area
  const cylinder = new RegExp(String.raw`${area.size}${FEET}radius,?(?:\s+\d+${FEET}(?:high|tall),?)?\s+cylinder`, 'i').test(text) || shapeHint === 'cylinder'
  return cylinder ? { ...area, shape: 'cylinder' } : area
}

/** The width an import gives a Line with this text: what the text says, such as "5 feet wide" or "5-foot-wide", else 5. */
function widthOf(text: string | undefined): number {
  const m = new RegExp(String.raw`(\d+)${FEET}wide`, 'i').exec(text ?? '')
  return Number(m?.[1]) || 5
}

/** Whether a format without a field for a Line's width keeps this Spell's: it is what an import makes of its text, or the Spell is no Line. */
export const widthInText = (spell: Pick<SpellFields, 'shape' | 'width' | 'text'>) => spell.shape !== 'line' || (spell.width ?? 5) === widthOf(spell.text)

/** A level a spell can have, 0 for a cantrip; undefined for anything else a file holds. */
export const spellLevel = (level: unknown): number | undefined => (typeof level === 'number' && Number.isInteger(level) && level >= 0 && level <= 9 ? level : undefined)

/**
 * The Library Spell a format's spell makes (ADR-0028): shape and size from the fields, else from the text, and no area when
 * neither gives one (ADR-0041); a Line's width from the text, else 5 ft; the damage type from the fields, else the text;
 * the details in the app's words.
 */
export function spellFromFacts(facts: SpellFacts): SpellFields {
  const text = facts.text?.trim() || undefined
  const found = facts.area === undefined && text ? spellAreaFromText(text, facts.shapeHint) : facts.area
  const area: SpellArea | null = found && Number.isInteger(found.size) && found.size > 0 ? found : null
  const listed = facts.damageTypes?.map((t) => (typeof t === 'string' ? t.toLowerCase() : t)).find(isDamageType)
  const damageType: DamageType | undefined = listed ?? (text && facts.damageTypes !== null ? damageTypeIn(text) : undefined)
  const { concentration, ...details } = inAppWords(facts)
  const source = facts.source?.trim()
  return {
    name: facts.name.trim(),
    ...(area ? { shape: area.shape, size: area.size } : {}),
    ...(area?.shape === 'line' ? { width: area.width ?? widthOf(text) } : {}),
    ...(damageType ? { damageType } : {}),
    ...details,
    ...(concentration ? { concentration } : {}),
    ...(text ? { text } : {}),
    ...(source ? { source } : {}),
  }
}

/** The export note for a Line whose width a format has no field for (ADR-0028), when its text does not give it either; undefined when nothing is lost. */
export function lineWidthNote(spell: Pick<SpellFields, 'shape' | 'width' | 'text'>, format: string): string | undefined {
  if (widthInText(spell)) return undefined
  return `${format} has no field for its ${spell.width ?? 5} ft line width, and its text does not give it, so it comes back ${widthOf(spell.text)} ft wide`
}

/** A Spell's area as a spell's text words it, such as "20-foot-radius sphere" or "100-foot line that is 5 feet wide". */
export function spellAreaWords(spell: SpellArea): string {
  switch (spell.shape) {
    case 'sphere':
    case 'cylinder':
      return `${spell.size}-foot-radius ${spell.shape}`
    case 'line':
      return `${spell.size}-foot line that is ${spell.width ?? 5} feet wide`
    default:
      return `${spell.size}-foot ${spell.shape}`
  }
}

/** The area of words that are `spellAreaWords` and nothing more, as an export writes it before a spell's text; undefined for any other words. */
export function areaFromWords(words: string): SpellArea | undefined {
  const found = spellAreaFromText(words)
  const area: SpellArea | null = found && (found.shape === 'line' ? { ...found, width: widthOf(words) } : found)
  return area && spellAreaWords(area) === words.trim() ? area : undefined
}

/** A casting time in the app's words, such as "1 reaction, which you take when you are hit", with what a reaction is taken on apart. */
export function takenOn(castingTime: string): { time: string; on?: string } {
  const [, time, on] = /^(1 reaction), (.+)$/s.exec(castingTime) ?? []
  return time ? { time, on } : { time: castingTime }
}

/** What an import would read from the text of a Spell that has none of it, such as the light of a lantern for its area. An export then says that it has none. */
export function misread(spell: Pick<SpellFields, 'shape' | 'damageType' | 'text'>): { area: boolean; damageType: boolean } {
  const text = spell.text ?? ''
  return { area: !spell.shape && !!spellAreaFromText(text), damageType: !spell.damageType && !!damageTypeIn(text) }
}

/** What an export writes where the area goes, for a Spell whose text would give it one (`misread`). */
export const NO_AREA_WORDS = 'No area'

/** The abilities a save in the app's words is of, such as "Str/Dex"; undefined when it is none or says something else. */
export function saveAbilities(save: string | undefined): Ability[] | undefined {
  const abilities = save?.split('/').map((short) => ABILITIES.find((ability) => ability === short.toLowerCase()))
  return abilities?.every((ability) => ability !== undefined) ? abilities : undefined
}

/** A range in the app's words as a book prints it, such as "150 feet" or "Self (15-foot cone)". */
export const printedRange = (range: string) => range.replace(/^([\d,]+) ft$/, '$1 feet').replace(/^(Self \([\d,]+)-ft\b/, '$1-foot')
