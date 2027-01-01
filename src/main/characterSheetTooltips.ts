// The tooltips of an MPMB sheet's spell rows (#488). That of a spell's description is built from the spell as the book has
// it, so it still has what a row lost when a feature changed it. Read tolerantly: a tooltip that is anything else gives
// null, and a part that is missing or odd is left out.
import { nameFromKey, type SheetSpell, type SheetSpellBase, type SheetSpellChange } from '../core/characterSheet'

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
  const above = text.slice(0, found[0].start).split('\n')
  const level = levelIn(above.slice(1).join('\n')) ?? levelIn(above[0])
  // The line of the last heading, the rules text, and then the block of changes.
  const below = text.slice(found.at(-1)!.end)
  const block = CHANGES.exec(below)
  const rules = below.slice(0, block?.index).replace(/^.*/, '').replace(/\n{3,}/g, '\n\n').trim()
  const name = oneLine(above[0])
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

/** From the block at the end, a heading for each feature with its words below it: "Changes by Warlock: Agonizing Blast". */
function readChanges(block: string): SpellTooltip['changes'] {
  const changes = new Map<string, string>()
  let feature: string | null = null
  for (const line of block.split('\n')) {
    const heading = CHANGE.exec(line)
    if (heading) feature = oneLine(heading[1] ?? '')?.replace(/[ :.]+$/, '') || null
    if (feature) changes.set(feature, `${changes.get(feature) ?? ''}${heading ? '' : line}\n`)
  }
  return [...changes].map(([feature, words]) => ({ feature, words }))
}

/** From "Evocation cantrip", "1st-level evocation" or "Level 1 Evocation". */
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
      return told === undefined || inShort(told) === inShort(row[detail] ?? '') ? [] : [[detail, told]]
    })),
  }
  const changed = Object.keys(base) as (keyof SheetSpellBase)[]
  const speaksOf = (words: string, detail: keyof SheetSpellBase) => SPEAKS_OF[detail].test(words) || (detail === 'range' && inShort(row.range ?? '') === 's' && ON_SELF.test(words))
  const changedBy = tooltip.changes.map(({ feature, words }): SheetSpellChange => ({ feature, details: changed.filter((detail) => speaksOf(words, detail)) }))
  return { ...(changed.length && { base }), ...(changedBy.length && { changedBy }) }
}

/** The words of a tooltip by how a row shortens them, of both editions; what a row leaves out is left out. */
const SHORT_FORMS: [RegExp, string][] = [
  // What a reaction is taken on, and whether the spell is a ritual too.
  [/^((?:1 )?reaction),.*$/, '$1'],
  [/ or ritual$/, ''],
  [/\bbonus action\b/g, 'bns'],
  [/\breact(?:ion)?\b/g, 'rea'],
  [/\bact(?:ion)?\b/g, 'a'],
  [/ or /g, '/'],
  [/\bminutes?\b/g, 'min'],
  [/\bhours?\b/g, 'h'],
  [/\b(round|rnd|day|mile)s\b/g, '$1'],
  [/\bround\b/g, 'rnd'],
  [/\b(?:feet|foot)\b/g, 'ft'],
  [/\b(?:radius|emanation)\b/g, 'rad'],
  [/\b(?:hemi)?sphere\b/g, ''],
  [/^self\b/, 's'],
  [/\bconcentration, up to\b/g, 'conc'],
  [/\binstant(?:aneous)?\b/g, 'instant'],
  [/\buntil\b/g, 'till'],
  [/\(d\)$/, ''],
]

/** To see whether a row says the same as its tooltip, in fewer words. Wordings not known here count as different. */
function inShort(words: string): string {
  return SHORT_FORMS.reduce((text, [long, short]) => text.replace(long, short), words.toLowerCase()).replace(/[^a-z0-9+/]/g, '')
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
