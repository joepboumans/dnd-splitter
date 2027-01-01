// The words of a spell's details (#488, ADR-0041). A Character Sheet, 5etools, Open5e, Improved Initiative and the DM each
// write a casting time, range, save and duration their own way. This reads any of them: into the app's own words, and to tell
// whether two say the same. What it can't read it keeps as written, never guessing. Pure.
import type { Spell } from './library'

/** The details of a spell two sources may agree on; the text never counts. */
export const SPELL_DETAILS = ['level', 'castingTime', 'range', 'save', 'duration', 'concentration'] as const
export type SpellDetail = (typeof SPELL_DETAILS)[number]
export type SpellDetails = Pick<Spell, SpellDetail>
/** Those that are text, in the order the app shows them, each with what it is called and an example. */
export const TEXT_DETAILS = [
  { detail: 'castingTime', name: 'Casting time', example: '1 action' },
  { detail: 'range', name: 'Range', example: '120 ft' },
  { detail: 'save', name: 'Save', example: 'Dex' },
  { detail: 'duration', name: 'Duration', example: 'Up to 1 minute' },
] as const satisfies readonly { detail: SpellDetail; name: string; example: string }[]
export type TextDetail = (typeof TEXT_DETAILS)[number]['detail']
/** Details in anyone's words; null and a dash are blank too, as on a sheet. */
export type WrittenDetails = { [D in SpellDetail]?: SpellDetails[D] | null }

/** What of a turn casting a spell takes. */
export type TurnPart = 'action' | 'bonus action' | 'reaction'

/** What one detail says: in the app's words, and a key that two wordings of the same share. */
interface Reading<T = string> {
  value: T
  key: string
  /** What some wordings add and others leave out, such as the area in "Self (15-ft cone)"; it counts only where both say it. */
  also?: string
}

/** As written but for spaces at the ends; null when that is nothing, or the dash a sheet has for it. */
function written(text: string | null | undefined): string | null {
  const trimmed = text?.trim()
  return trimmed && !/^[-\u2013\u2014]+$/.test(trimmed) ? trimmed : null
}

/** What could not be read, which only says the same as the same words; a span of time among them may be written short or in full. */
const unread = (text: string): Reading => ({
  value: text,
  key: text.toLowerCase().replace(/\s+/g, ' ').replace(/\d+ ?[a-z]+/g, (span) => readSpan(span)?.key ?? span),
})

/** Spans of time in Rounds, to compare; each unit by the ways it is written. */
const SPAN_UNITS: [RegExp, unit: string, rounds: number][] = [
  [/^(?:rnds?|rounds?)$/, 'round', 1],
  [/^(?:mins?|minutes?)$/, 'minute', 10],
  [/^(?:h|hrs?|hours?)$/, 'hour', 600],
  [/^(?:d|days?)$/, 'day', 14_400],
  [/^(?:wks?|weeks?)$/, 'week', 100_800],
  [/^(?:yrs?|years?)$/, 'year', 5_256_000],
]

/** A span of time, such as "10 min" or "8 hours"; null for anything else. */
function readSpan(text: string): Reading | null {
  const match = /^(\d+)\s*([a-z]+)\.?$/i.exec(text.trim())
  const unit = match && SPAN_UNITS.find(([pattern]) => pattern.test(match[2].toLowerCase()))
  if (!match || !unit) return null
  const count = Number(match[1])
  return { value: `${count} ${unit[1]}${count === 1 ? '' : 's'}`, key: `${count * unit[2]} rounds` }
}

/** A choice between readings, such as "1 action or 8 hours"; which one comes first does not count. */
const eitherOf = (choices: Reading[]): Reading => ({ value: choices.map((c) => c.value).join(' or '), key: choices.map((c) => c.key).sort().join('/') })

/** A part of a turn by the ways it is written, after an optional "1". */
const TURN_PARTS: [RegExp, TurnPart][] = [
  [/^(?:a|act|action)$/, 'action'],
  [/^(?:bns|bonus[ -]?action)$/, 'bonus action'],
  [/^(?:rea|react|reaction)$/, 'reaction'],
]

interface CastingTime extends Reading {
  turn: TurnPart[] | null
}

function readCastingTime(text: string): CastingTime {
  // Behind a reaction, and a 2024 bonus action, may come what it is taken on, which the app keeps and does not compare.
  const [, when, trigger] = /^((?:1\s*)?(?:a|act|action|bns|bonus[ -]?action|rea|react|reaction))\s*,\s*(?=[^\s\d])(?!or\b)(.+)$/is.exec(text) ?? [null, text.replace(/\s+or\s+ritual$/i, ''), '']
  const choice = (part: string): (Reading & { turn: TurnPart[] }) | null => {
    // The same goes for what one of two is for: "Action (Overgrowth) or 8 hours (Enrichment)".
    const note = part.trimEnd().endsWith(')') ? part.slice(part.indexOf('(')).trim() : ''
    const bare = note ? part.slice(0, part.indexOf('(')) : part
    const word = bare.trim().toLowerCase().replace(/^1\s*(?=[a-z])/, '')
    const turn = TURN_PARTS.find(([pattern]) => pattern.test(word))?.[1]
    const read = turn ? { value: `1 ${turn}`, key: turn } : readSpan(bare)
    return read && { ...read, value: [read.value, note].filter(Boolean).join(' '), turn: turn ? [turn] : [] }
  }
  // "1a/bns" and "1 action or 8 hours" are a choice. One side of a "/" may be read without the other.
  const choices = when.split('/').flatMap((side) => {
    const either = side.split(/\s+or\s+/i).map(choice)
    return either.every((c) => c !== null) ? either : [null]
  })
  const read = choices.filter((c) => c !== null)
  const turn = read.flatMap((c) => c.turn)
  const all = read.length === choices.length
  const either = all ? eitherOf(read) : unread(text)
  return { ...either, value: trigger && all ? `${either.value}, ${trigger}` : either.value, turn: turn.length || all ? turn : null }
}

const RANGE_WORDS = ['Self', 'Touch', 'Sight', 'Special', 'Unlimited']

/** The shape of an area around the one who casts it, by the ways it is written; a metric sheet may cut "cone" and "cube" short. */
const SELF_SHAPES: [RegExp, string][] = [
  [/^(?:rad(?:ius)?(?:[\s-]+(?:sphere|hemisphere|cylinder|emanation))?|sphere|hemisphere|emanation)$/i, 'radius'],
  [/^cone?$/i, 'cone'],
  [/^cube?$/i, 'cube'],
  [/^line$/i, 'line'],
]

/**
 * A distance in feet or miles, also from a metric sheet, where 5 ft is 1.5 m, a mile 1.5 km (1.6, rounded to the half) and a comma
 * may be the decimal point. Null for another unit, and for one too short to tell.
 */
function readDistance(count: string, unit: string): { count: number; unit: 'ft' | 'mile' } | null {
  if (/^k?m$/i.test(unit)) {
    const metric = Number(count.replace(',', '.'))
    const read = /^m$/i.test(unit) ? ({ count: Math.round(metric / 0.3), unit: 'ft' } as const) : ({ count: Math.round(metric / 1.6), unit: 'mile' } as const)
    return read.count > 0 ? read : null
  }
  const number = Number(count.replace(/,/g, ''))
  if (/^(?:ft|feet|foot)$/i.test(unit)) return { count: number, unit: 'ft' }
  return /^mi(?:les?)?$/i.test(unit) ? { count: number, unit: 'mile' } : null
}

/** A distance of a sheet in feet, read from feet or meters. */
export const distanceInFeet = (count: string, unit: string): number => readDistance(count, unit)?.count ?? NaN

function readRange(text: string): Reading {
  const word = RANGE_WORDS.find((w) => w.toLowerCase() === text.toLowerCase())
  if (word) return { value: word, key: word }
  // "S:15-ft cone" on a sheet, "Self (15-foot cone)" in a book; a shape without "S:" starts at the caster as well.
  const fromSelf = /^s(?:elf)?\s*[:(]\s*([^)]+?)\s*\)?$/i.exec(text)?.[1]
  const [, number, unit, rest] = /^(\d[\d.,]*)[\s-]*([a-z]+)\.?(?:[\s-]+(.+))?$/i.exec(fromSelf ?? text) ?? []
  const distance = number ? readDistance(number, unit) : null
  if (!distance || !Number.isFinite(distance.count)) return unread(text)
  const count = distance.count.toLocaleString('en-US')
  if (rest) {
    const shape = SELF_SHAPES.find(([pattern]) => pattern.test(rest))?.[1]
    const area = `${count}-${distance.unit} ${shape}`
    return shape ? { value: `Self (${area})`, key: 'Self', also: area } : unread(text)
  }
  const length = `${count} ${distance.unit}${distance.unit === 'mile' && distance.count !== 1 ? 's' : ''}`
  return fromSelf ? { value: `Self (${length})`, key: 'Self', also: length } : { value: length, key: length }
}

const ABILITIES = ['strength', 'dexterity', 'constitution', 'intelligence', 'wisdom', 'charisma']
const SAVE_WORDS = new Map([
  ['var', 'Varies'],
  ['varies', 'Varies'],
  ['sp', 'Special'],
  ['special', 'Special'],
])

function readSave(text: string): Reading {
  const word = SAVE_WORDS.get(text.toLowerCase())
  if (word) return { value: word, key: word }
  const parts = text.toLowerCase().replace(/\s+(?:saves?|saving throws?)$/, '').split(/\s*(?:\/|,|\bor\b)\s*/)
  // The abilities each part may be: a sheet has two saves by their first letters, where a C is Constitution or Charisma.
  const abilities = parts.map((part) => ABILITIES.filter((a) => a === part || a.slice(0, 3) === part || (parts.length > 1 && a[0] === part)))
  if (abilities.some((a) => a.length === 0)) return unread(text)
  const shorts = abilities.map(([a]) => a[0].toUpperCase() + a.slice(1, 3))
  const letters = shorts.map((s) => s[0]).sort().join('/')
  return abilities.every((a) => a.length === 1) ? { value: shorts.join('/'), key: letters, also: [...shorts].sort().join('/') } : { value: text, key: letters }
}

/** A duration without its concentration and "Up to"; the words that can't be read stay. */
function readLasting(text: string): Reading {
  if (/^dispel\/trigger$/i.test(text)) return readLasting('until dispelled or triggered')
  const until = /^(?:un)?till?\s+(.+)$/is.exec(text)?.[1]
  if (until) return { ...unread(`until ${until}`), value: `until ${until}` }
  // "1 h + 1 h/SL" grows with the spell slot, which a book says in its text.
  const [first, perSlot] = (/^([^+]+)\+([^+]+)\/SL$/i.exec(text)?.slice(1) ?? []).map(readSpan)
  if (first && perSlot) return { value: text, key: first.key, also: perSlot.key }
  const choices = text.split(/\s+or\s+/i).map((c) => (/^inst(?:ant(?:aneous)?)?\.?$/i.test(c) ? { value: 'instantaneous', key: 'instantaneous' } : readSpan(c)))
  return choices.every((c) => c !== null) ? eitherOf(choices) : unread(text)
}

/**
 * The duration and whether it takes concentration, which a sheet has in one cell ("Conc, 1 min") and others apart. Null
 * concentration is one nobody said: of no duration, of "Up to 1 minute", and of a choice such as "1m | Conc, 1h".
 */
function readDuration(details: WrittenDetails): { duration: Reading | null; concentration: boolean | null } {
  const text = written(details.duration)
  const said = details.concentration ?? null
  if (text === null) return { duration: null, concentration: said }
  const lead = /^conc(?:entration)?\b\*?\s*[,:]?\s*/i.exec(text)?.[0] ?? ''
  const rest = text.slice(lead.length)
  // A feature may give a choice with and without it. "1 h/SL" is no choice: it grows with the slot.
  if (/\bconc/i.test(rest) || (lead && /\||\/(?!\s*SL\b)/i.test(rest))) return { duration: unread(text), concentration: said }
  const upTo = /^up to\s+/i.exec(rest)?.[0] ?? ''
  const concentration = lead ? true : (said ?? (upTo ? null : false))
  // That it can be dismissed, "(D)" in a row and "(dismiss as 1 action)" in its tooltip, is no difference in how long it lasts.
  const lasting = rest && readLasting(rest.slice(upTo.length).replace(/\s*\((?:D|dismiss[^()]*)\)$/i, ''))
  if (!lasting) return { duration: null, concentration }
  const value = `${upTo || (concentration && /^\d/.test(lasting.value)) ? 'up to ' : ''}${lasting.value}`
  return { duration: { ...lasting, value: value[0].toUpperCase() + value.slice(1) }, concentration }
}

const READERS: Record<Exclude<SpellDetail, 'level' | 'duration' | 'concentration'>, (text: string) => Reading> = {
  castingTime: readCastingTime,
  range: readRange,
  save: readSave,
}

/** What the details say of one of them, or null when they leave it blank. */
function read(detail: SpellDetail, details: WrittenDetails): Reading<string | number | boolean> | null {
  const plain = (value: number | boolean | null | undefined) => (value === null || value === undefined ? null : { value, key: String(value) })
  if (detail === 'level') return plain(details.level)
  if (detail === 'duration') return readDuration(details).duration
  if (detail === 'concentration') return plain(readDuration(details).concentration)
  const text = written(details[detail])
  return text === null ? null : READERS[detail](text)
}

/** What of a turn a casting time in any words takes: any one of these. None for a minute or longer; null when it is blank or can't be read. */
export function turnPartsOf(castingTime: string | null | undefined): TurnPart[] | null {
  const text = written(castingTime)
  return text === null ? null : readCastingTime(text).turn
}

/**
 * The details in the app's own words, such as "1 action", "120 ft", "Dex" and "Up to 1 minute"; the blank ones left out. Words it
 * can't read stay as they are. `concentration` is false where the duration says so, and left out where nothing does.
 */
export function inAppWords(details: WrittenDetails): SpellDetails {
  return Object.fromEntries(
    SPELL_DETAILS.flatMap((detail) => {
      const reading = read(detail, details)
      return reading ? [[detail, reading.value]] : []
    }),
  )
}

/** Whether `a` and `b`, each in any words, say the same of `detail`; null when one of them leaves it blank. */
export function sameDetail(detail: SpellDetail, a: WrittenDetails, b: WrittenDetails): boolean | null {
  const [x, y] = [read(detail, a), read(detail, b)]
  return x && y && x.key === y.key && (x.also === undefined || y.also === undefined || x.also === y.also)
}

/** The details of which two say something else, each in any words; one that either leaves blank is no difference. */
export const differences = (a: WrittenDetails, b: WrittenDetails): SpellDetail[] => SPELL_DETAILS.filter((detail) => sameDetail(detail, a, b) === false)
