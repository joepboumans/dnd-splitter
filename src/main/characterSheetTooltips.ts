// The tooltips of an MPMB sheet's spell rows (#488). That of a spell's description is built from the spell as the book has
// it, so it still has what a row lost when a feature changed it. Read tolerantly: a tooltip that is anything else gives
// null, and a part that is missing or odd is left out.
import { nameFromKey, type SheetSpell, type SheetSpellBase, type SheetSpellChange } from '../core/characterSheet'
import { sameDetail, type SpellDetail } from '../core/spellWording'

/** Far above the longest spell; anything longer is none, and would only take time to read. */
const LONGEST_TOOLTIP = 20_000
/** Far above a name, or what stands behind a heading. */
const LONGEST_LINE = 200

/** What the tooltip of a spell's description says; null or left out is what it does not. */
export interface SpellTooltip extends SheetSpellBase {
  name: string | null
  /** The full rules text. */
  text: string | null
  /** The features that changed the row, each with the sheet's words for what it does. */
  changes: { feature: string; words: string }[]
}

/** In the sheet's order, by what each says. */
const HEADINGS = { time: 'casting time', range: 'range', components: 'components', duration: 'duration' } as const
type Heading = keyof typeof HEADINGS

/** Null when it is not the tooltip of a spell. */
export function readSpellTooltip(tooltip: string): SpellTooltip | null {
  const text = plainText(tooltip)
  const found = findHeadings(text)
  if (found[0]?.heading !== 'time' || found.length < 2) return null
  // "Mage Armor — 1st-level abjuration" is one line.
  const above = text.slice(0, found[0].start)
  const [, title, school] = /^(.*) [\u2014\u2013] (.*)$/m.exec(above) ?? [null, above.split('\n')[0], above]
  const level = levelIn(school)
  // The line of the last heading, the rules text, and then the block of changes.
  const below = text.slice(found.at(-1)!.end)
  const block = CHANGES.exec(below)
  const rules = below.slice(0, block?.index).replace(/^.*/, '').replace(/\n{3,}/g, '\n\n').trim()
  const name = oneLine(title)
  const read: SpellTooltip = {
    name: name && name === name.toUpperCase() ? nameFromKey(name.toLowerCase()) : name,
    ...(level !== null && { level }),
    text: rules || null,
    changes: block ? readChanges(below.slice(block.index + block[0].length)) : [],
  }
  found.forEach(({ heading, end }, i) => {
    const value = oneLine(text.slice(end, found[i + 1]?.start).split('\n')[0])?.replace(/^[ :]+|[ ;,|\u2022]+$/g, '')
    if (heading !== 'components' && value && !/^[-\u2013\u2014]+$/.test(value)) read[heading] = value
  })
  return read
}

/** Where each heading stands, in the sheet's order. One is at the start of its line, or else has a colon. */
function findHeadings(text: string): { heading: Heading; start: number; end: number }[] {
  let from = 0
  return (Object.keys(HEADINGS) as Heading[]).flatMap((heading) => {
    const pattern = new RegExp(`(?:^|\\n)[^\\w\\n]{0,9}${HEADINGS[heading]}\\b|\\b${HEADINGS[heading]} ?:`, 'gi')
    pattern.lastIndex = from
    const match = pattern.exec(text)
    if (!match) return []
    from = pattern.lastIndex
    return [{ heading, start: match.index, end: from }]
  })
}

const CHANGES = /\n[^\w\n]{0,9}changes by features\b.*/i
const CHANGE = /^[^\w\n]{0,9}changes by(?: (.*))?$/i

/**
 * From the block at the end, a heading for each feature with its words below it: "Changes by Warlock: Agonizing Blast". A blank line
 * ends them, as what comes next may be a remark of the sheet's own, such as "Magic Item".
 */
function readChanges(block: string): SpellTooltip['changes'] {
  const changes = new Map<string, string>()
  let feature: string | null = null
  for (const line of block.split('\n')) {
    const heading = CHANGE.exec(line)
    if (!line) feature = null
    if (heading) feature = oneLine(heading[1] ?? '')?.replace(/[ :.]+$/, '') || null
    if (feature) changes.set(feature, `${changes.get(feature) ?? ''}${heading ? '' : line}\n`)
  }
  return [...changes].map(([feature, words]) => ({ feature, words }))
}

/** From "Evocation cantrip (0-level)", "1st-level evocation" or "Level 1 evocation". */
function levelIn(text: string): number | null {
  const match = /\bcantrip\b|\b(\d)(?:st|nd|rd|th)\W?level\b|\blevel (\d)\b/i.exec(text)
  return match && Number(match[1] ?? match[2] ?? 0)
}

/** How a feature's words speak of a detail it changes. */
const SPEAKS_OF: Record<keyof SheetSpellBase, RegExp> = {
  level: /\blevel\b/i,
  time: /\bcasting time\b|\baction\b|\britual\b|\bminutes? longer\b/i,
  range: /\brange\b/i,
  duration: /\bduration\b|\bconcentrat/i,
}
/** In the words of a feature that turns "Touch" into "Self". */
const ON_SELF = /\b(?:my|your|them|one)?sel(?:f|ves)\b/i

/** What the tooltip says of the details of which the row says something else, or nothing, and which features it names. */
export function changesTold(row: Pick<SheetSpell, keyof SheetSpellBase>, tooltip: SpellTooltip): Pick<SheetSpell, 'base' | 'changedBy'> {
  const base: SheetSpellBase = {
    ...(tooltip.level !== undefined && tooltip.level !== row.level && { level: tooltip.level }),
    ...Object.fromEntries((['time', 'range', 'duration'] as const).flatMap((detail) => {
      const told = tooltip[detail]
      return told === undefined || saysTheSame(detail, row[detail], told) ? [] : [[detail, told]]
    })),
  }
  const changed = Object.keys(base) as (keyof SheetSpellBase)[]
  const speaksOf = (words: string, detail: keyof SheetSpellBase) => SPEAKS_OF[detail].test(words) || (detail === 'range' && row.range === 'Self' && ON_SELF.test(words))
  const changedBy = tooltip.changes.map(({ feature, words }): SheetSpellChange => ({ feature, details: changed.filter((detail) => speaksOf(words, detail)) }))
  return { ...(changed.length && { base }), ...(changedBy.length && { changedBy }) }
}

/** What the app calls the details of a row. */
const WRITTEN_AS = { time: 'castingTime', range: 'range', duration: 'duration' } as const

/**
 * Whether the row's short words say the same as the tooltip's, `told`; not when the cell is blank. Words nobody can read only
 * say the same as the same words.
 */
function saysTheSame(detail: 'time' | 'range' | 'duration', cell: string | null, told: string): boolean {
  const row = oneLine(cell ?? '')
  const same = (compared: SpellDetail) => sameDetail(compared, { [WRITTEN_AS[detail]]: row }, { [WRITTEN_AS[detail]]: told })
  return same(WRITTEN_AS[detail]) === true && (detail !== 'duration' || same('concentration') !== false)
}

/** A name or other short text; null for none, for one of several lines and for one too long to be that. */
export function oneLine(text: string): string | null {
  const line = plainText(text)
  return line && !line.includes('\n') && line.length <= LONGEST_LINE ? line : null
}

/** Without the bold or italic of Unicode's maths letters, in which a setting of the sheet writes names and headings. */
export function plainLetters(text: string): string {
  return text.replace(/[\u{1D400}-\u{1D7FF}\u210E]/gu, (letter) => letter.normalize('NFKC'))
}

/** In plain letters, and with at most one space at a time. */
function plainText(text: string): string {
  if (text.length > LONGEST_TOOLTIP) return ''
  return plainLetters(text)
    .replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim()
}
