// The area a spell on a Character Sheet has (#488), from the sheet's own short words: its range cell ("S:15-ft cone"), else the first one its
// summary names ("20-ft rad; 8d6 Fire dmg"). A Spell without an area can still be read, one with a wrong area is placed wrong, so
// anything unclear is no area. Pure.
import type { SpellArea } from './areaEffects'
import { distanceInFeet, inAppWords } from './spellWording'

/** A number of feet or meters, such as "1,000" or "4.5"; five digits is far above any area. */
const COUNT = String.raw`(?<![\d.,])(\d{1,3}(?:,\d{3})+|\d{1,5}(?:[.,]\d{1,2})?)`
const UNIT = String.raw`(ft|feet|foot|m)\b\.?`
const GAP = String.raw`[\s-]*`
const TIMES = String.raw`\s*[\u00D7x]\s*`
/** A distance that may grow with the spell slot, of which the first number counts: "20-ft", "20-ft+20-ft/SL", "10+5/SL-ft". */
const GROWING = String.raw`${COUNT}(?:${GAP}${UNIT}(?:\s*\+\s*\d+(?:${GAP}${UNIT})?\/SL)?|\s*\+\s*\d+\/SL${GAP}${UNIT})${GAP}`
const ONE_LENGTH = String.raw`\d[\d.,]*${GAP}(?:ft|feet|foot|m)\b\.?${GAP}`

const inFeet = (count: string, ...units: (string | undefined)[]) => distanceInFeet(count, units.find(Boolean)!)

/** The ways a summary names an area. A wall is a line: of its length, thickness and height the last does not count. */
const AREAS: { pattern: string; area: (match: RegExpExecArray) => SpellArea }[] = [
  {
    pattern: String.raw`${GROWING}(?:rad(?:ius)?|(dia(?:m(?:eter)?)?))\b(,?\s*(?:${ONE_LENGTH}(?:high|tall)\b|cyl))?`,
    area: ([, count, a, b, c, diameter, high]) => ({ shape: high ? 'cylinder' : 'sphere', size: inFeet(count, a, b, c) / (diameter ? 2 : 1) }),
  },
  { pattern: String.raw`${GROWING}cones?\b`, area: ([, count, a, b, c]) => ({ shape: 'cone', size: inFeet(count, a, b, c) }) },
  { pattern: String.raw`${GROWING}(?:cubes?|sq(?:uares?)?)\b`, area: ([, count, a, b, c]) => ({ shape: 'cube', size: inFeet(count, a, b, c) }) },
  { pattern: String.raw`${COUNT}${GAP}${UNIT}${GAP}long\b,?\s*${COUNT}${GAP}${UNIT}${GAP}wide\b`, area: ([, length, unit, width, ofWidth]) => ({ shape: 'line', size: inFeet(length, unit), width: inFeet(width, ofWidth) }) },
  { pattern: String.raw`${COUNT}${TIMES}${COUNT}(?:${TIMES}\d[\d.,]*${GAP}${UNIT}|${GAP}${UNIT}${GAP}line\b)`, area: ([, length, width, a, b]) => ({ shape: 'line', size: inFeet(length, a, b), width: inFeet(width, a, b) }) },
]

/** What makes a size no area beside it: how far a light or a sound goes, a place elsewhere, how large a target may be, or what is made into something else. */
const NO_AREA = /\b(?:\w*lights?|bright|dim|audible|demiplane)\b/i
const A_TARGETS_SIZE = /\b(?:up to|fits? (?:in(?:to|side)?|within))\s+(?:an?\s+|\d+\s+)?$/i
const A_MATERIAL = /^\s*of\s+(?:\w+\s+){1,3}into\b/i
/** An area in miles, too large to place. One after it is the same in another place, such as underground. */
const IN_MILES = /\d[\s-]*(?:miles?|km)\b[\s-]*(?:rad|dia|cone|cube|sq)/i
/** A square: anything smaller is the size of an object. */
const SMALLEST = 5

const isWhole = (size: number) => Number.isInteger(size) && size > 0

/** The area the words give, or null. `range` is the base version's, in any wording. */
export function areaInSheetWords(range: string | null | undefined, summary: string | null): SpellArea | null {
  const found = areaInRange(inAppWords({ range }).range ?? '') ?? areaInSummary(summary ?? '')
  if (!found || !isWhole(found.size) || found.size < SMALLEST) return null
  if (found.shape !== 'line') return found
  const width = found.width ?? widthIn(summary ?? '') ?? 5
  return isWhole(width) ? { ...found, width } : null
}

/** From the app's wording of a range, such as "Self (15-ft cone)". */
function areaInRange(range: string): SpellArea | null {
  const [, size, shape] = /^Self \(([\d,]{1,6})-ft (radius|cone|cube|line)\)$/.exec(range) ?? []
  return size ? { shape: shape === 'radius' ? 'sphere' : (shape as 'cone' | 'cube' | 'line'), size: Number(size.replace(/,/g, '')) } : null
}

function areaInSummary(whole: string): SpellArea | null {
  const [summary] = whole.split(IN_MILES)
  const named = AREAS.flatMap(({ pattern, area }) => [...summary.matchAll(new RegExp(pattern, 'gi'))].map((match) => ({ match, area }))).sort((a, b) => a.match.index - b.match.index)
  const first = named.find(({ match }) => {
    const before = summary.slice(0, match.index)
    const clause = before.split(/;|\.(?!\d)/).at(-1)! + summary.slice(match.index).split(/;|\.(?!\d)/)[0]
    return !A_TARGETS_SIZE.test(before) && !A_MATERIAL.test(summary.slice(match.index + match[0].length)) && !NO_AREA.test(clause)
  })
  return first ? first.area(first.match) : null
}

function widthIn(summary: string): number | undefined {
  const match = new RegExp(`${COUNT}${GAP}${UNIT}${GAP}wide\\b`, 'i').exec(summary)
  return match ? inFeet(match[1], match[2]) : undefined
}
