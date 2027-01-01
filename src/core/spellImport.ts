// Importing and exporting Spells (ADR-0028): what every converter shares when it turns a format's spell into a
// Library Spell and back. The area comes from the format's fields where it has any, else from the spell's text; a spell
// with no area after both is no Spell. Pure.
import { areaFromText, damageTypeIn, isDamageType, type AreaShape, type DamageType, type SpellArea, type WithArea } from './areaEffects'
import { capitalise } from './library'
import type { SpellFields } from './spellDraft'

/** What a format says about one spell, already read out of its own fields. */
export interface SpellFacts {
  name: string
  /** The spell's text, as plain text. */
  text?: string
  source?: string
  /** The shape and size the format's fields give, when they give both. */
  area?: { shape: AreaShape; size: number }
  /** A shape the fields give without a size, such as a 5etools area tag; it tells a cylinder from a sphere in the text. */
  shapeHint?: AreaShape
  /** The damage types the fields list; the first 5e damage type among them counts. */
  damageTypes?: unknown[]
  duration?: string
  concentration?: boolean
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

/** The width a text gives a line, such as "5 feet wide" or "5-foot-wide". */
function widthInText(text: string): number | undefined {
  const m = new RegExp(String.raw`(\d+)${FEET}wide`, 'i').exec(text)
  return m ? Number(m[1]) : undefined
}

/**
 * The Library Spell a format's spell makes, or null when it has no area (ADR-0028): shape and size from the fields,
 * else from the text; a Line's width from the text, else 5 ft; the damage type from the fields, else the text.
 */
export function spellFromFacts(facts: SpellFacts): WithArea<SpellFields> | null {
  const text = facts.text?.trim() || undefined
  const area = facts.area ?? (text ? spellAreaFromText(text, facts.shapeHint) : null)
  if (!area || !Number.isInteger(area.size) || area.size <= 0) return null
  const listed = facts.damageTypes?.map((t) => (typeof t === 'string' ? t.toLowerCase() : t)).find(isDamageType)
  const damageType: DamageType | undefined = listed ?? (text ? damageTypeIn(text) : undefined)
  const duration = facts.duration?.trim()
  const source = facts.source?.trim()
  return {
    name: facts.name.trim(),
    shape: area.shape,
    size: area.size,
    ...(area.shape === 'line' ? { width: (text && widthInText(text)) || 5 } : {}),
    ...(damageType ? { damageType } : {}),
    ...(duration ? { duration } : {}),
    ...(facts.concentration ? { concentration: true } : {}),
    ...(text ? { text } : {}),
    ...(source ? { source } : {}),
  }
}

/**
 * The export note for a Line whose width a format has no field for (ADR-0028), when its text does not give the width
 * either and it is not the 5 ft an import assumes; undefined when nothing is lost.
 */
export function lineWidthNote(spell: Pick<SpellFields, 'shape' | 'width' | 'text'>, format: string): string | undefined {
  const width = spell.width ?? 5
  if (spell.shape !== 'line' || width === 5 || widthInText(spell.text ?? '') === width) return undefined
  return `${format} has no field for its ${width} ft line width, and its text does not give it, so it comes back 5 ft wide`
}

/** A duration word as a spell gives it: "Instantaneous" for "instantaneous", "Up to 1 minute" with concentration. */
export function spellDuration(duration: string, concentration: boolean): string {
  const text = duration.trim()
  if (concentration && !/^up to\b/i.test(text) && /^\d/.test(text)) return `Up to ${text}`
  return capitalise(text)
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
