// The spells of an MPMB sheet. They sit in two places: the rows of the spell pages, which have names and levels, and
// `CurrentSpells.Stringified`, the sheet's own memory of where each spell comes from. Neither is complete alone.
import JSON5 from 'json5'
import { fullSpellName, lettersOf, nameFromKey, withoutRitual, type KnownSheetSpell, type SheetSpell, type SheetSpellGroup, type SheetSpells, type SheetSpellSlots, type SpellTexts } from '../core/characterSheet'
import { isRecord } from '../core/library'
import { changesTold, oneLine, plainLetters, readSpellTooltip, type SpellTooltip } from './characterSheetTooltips'
import type { FieldReader } from './pdfFields'

/** Which spells the player chose to print: the usual ones, only those prepared, or the class list with the PC's ticked. */
type Printed = 'usual' | 'prepared-only' | 'full-list'

/** What the sheet draws before a spell's name; `other` is any mark that says nothing here, such as "at will". */
type Mark = 'none' | 'box' | 'ticked-box' | 'always-prepared-box' | 'other'

/** One class, race, feat or item that gives spells. Spells are named by key: their full name in lower case. */
interface SpellSource {
  /** Set for a source that is no class. */
  kind: 'race' | 'feat' | 'item' | null
  /** The level in this class; null when the sheet does not say. */
  classLevel: number | null
  /** The slots it gives: a warlock's, which come back on a short rest, or others. Null for one that gives none. */
  gives: 'warlock-slots' | 'other-slots' | null
  prepares: boolean
  /** Whether it picks from the whole class list, not from a spellbook. */
  fromClassList: boolean
  /** Cantrips are picked from the whole list each day too, as the 2024 rules have for some classes. */
  preparesCantrips: boolean
  prints: Printed
  cantrips: string[]
  /** Given on top of what the player picks, such as a domain's spells. */
  given: string[]
  bonus: string[]
  chosen: string[]
}

/** What a spell row says besides its name. */
type SpellDetails = Pick<SheetSpell, 'time' | 'range' | 'save' | 'duration' | 'description'>

/** What a row's tooltips have that the row does not. */
type Told = Pick<SheetSpell, 'fullName' | 'base' | 'changedBy'>

interface SpellRow {
  name: string
  key: string
  level: number | null
  details: SpellDetails
  told: Told
  /** The full rules text; null when no tooltip has it. */
  text: string | null
  /** The key of its source; null when the row has no note of it. */
  source: string | null
  mark: Mark
  /** Whether it is on a spell page, not only in the sheet's memory. */
  printed: boolean
  /** Whether the column of marks is headed for preparing, or for a spellbook. */
  underPrepare: boolean
}

export function readSpells(reader: FieldReader, slots: SheetSpellSlots[]): Omit<SheetSpells, 'slots'> & { spellTexts: SpellTexts } {
  const sources = readSources(reader)
  const rows = readRows(reader)
  for (const row of rows) row.source ??= sourceListing(row.key, sources)
  const spells = [...rows, ...unprinted(sources, rows)]
  if (rows.length === 0 && spells.length > 0) reader.unread.add('PN.SSfront.spells.name.N')

  const anyPrepares = [...sources.values()].some((source) => source.prepares)
  const highestSlot = slots.length > 0 ? Math.max(...slots.map((slot) => slot.level)) : null
  const known: KnownSheetSpell[] = []
  const canPrepare: SheetSpell[] = []
  const texts = new Map<string, string>()
  const itemTexts = new Map<string, string>()
  for (const row of spells) {
    const source = row.source === null ? undefined : sources.get(row.source)
    const spell: SheetSpell = { name: row.name, level: row.level, key: row.key, ...row.details, ...row.told, ...(row.source && { source: row.source }) }
    const group = source ? groupInSource(row, source) : groupByNotes(row, row.source === null && anyPrepares)
    if (group === null) continue
    if (row.text) (group === 'item' ? itemTexts : texts).set(row.key, row.text)
    if (group === 'can-prepare') {
      if ((row.level ?? 0) <= highestPreparable(source, highestSlot)) canPrepare.push(spell)
    } else known.push({ ...spell, group })
  }
  const given = new Set([...sources.values()].flatMap(({ gives }) => gives ?? []))
  // A magic item may have a spell in words of its own.
  return { spellTexts: new Map([...itemTexts, ...texts]), known, canPrepare, ...(given.has('warlock-slots') && !given.has('other-slots') && { slotsBackOnShortRest: true }) }
}

/**
 * The highest spell level a PC can prepare. The slots alone say too much for a PC of several classes, which add up to
 * higher slots than any one class prepares for; no class prepares above half its level, rounded up.
 */
function highestPreparable(source: SpellSource | undefined, highestSlot: number | null): number {
  return Math.min(highestSlot ?? 9, source?.classLevel ? Math.ceil(source.classLevel / 2) : 9)
}

/** Null for a spell that is only printed: the PC does not have it and cannot prepare it. A cantrip is never prepared. */
function groupInSource({ key, level, mark, printed }: SpellRow, source: SpellSource): SheetSpellGroup | 'can-prepare' | null {
  if (source.prints === 'full-list' && (mark === 'box' || mark === 'none') && !lists(source, key)) {
    return source.prepares && source.fromClassList && level !== 0 ? 'can-prepare' : null
  }
  if (source.kind) return source.kind
  if (level === 0 || source.cantrips.includes(key)) {
    const saysWhichPicked = source.cantrips.length > 0 || source.preparesCantrips
    return saysWhichPicked && mark !== 'always-prepared-box' && !lists(source, key) ? null : 'cantrip'
  }
  if (!source.prepares) return 'known'
  if (source.given.includes(key) || mark === 'always-prepared-box') return 'always-prepared'
  return source.bonus.includes(key) || (source.prints === 'prepared-only' && printed) ? 'known' : 'can-prepare'
}

/** For a spell whose source is unknown: what the row itself shows. */
function groupByNotes({ level, mark, underPrepare }: SpellRow, sheetPrepares: boolean): SheetSpellGroup | 'can-prepare' {
  if (level === 0) return 'cantrip'
  if (mark === 'always-prepared-box') return 'always-prepared'
  return (underPrepare || sheetPrepares) && mark !== 'other' ? 'can-prepare' : 'known'
}

/** The sheet's own words for its marks. */
const MARKS = new Map<string, Mark>([
  ['', 'none'],
  ['checkbox', 'box'],
  ['checkedbox', 'ticked-box'],
  ['markedbox', 'always-prepared-box'],
])
/** The sheet's own numbers (`typeList`) for what to print; any other prints the usual. */
const PRINTED = new Map<unknown, Printed>([
  [3, 'prepared-only'],
  [4, 'full-list'],
])

const ROW_NAME = /^P(\d+)\.SS(?:front|more)\.spells\.name\.(\d+)$/
/** A 2024 sheet's mark behind the name of a spell whose target the caster must see. */
const TARGET_SEEN = /\s?\u25C9/g
/** A 2024 sheet explains some spells in rows under them, with keys such as "confusion-1-d10 roll". Those are no spells. */
const EXPLANATION_ROW = /-\d+-/
const HEADER_ROW = /^(SPELL|PSIONIC POWER|_+)$/

/** The spells on the spell pages, in page order. Dividers, headers and blank lines only set what follows. */
function readRows(reader: FieldReader): SpellRow[] {
  const fields = reader
    .names()
    .flatMap((field) => {
      const match = ROW_NAME.exec(field)
      return match ? [{ field, page: Number(match[1]), row: Number(match[2]) }] : []
    })
    .sort((a, b) => a.page - b.page || a.row - b.row)
  const rows: SpellRow[] = []
  let level: number | null = null
  let underPrepare = false
  let lastPage: number | null = null
  for (const { field, page } of fields) {
    if (page !== lastPage && field.includes('.SSfront.')) level = levelAtTop(reader, field)
    lastPage = page
    const noteField = field.replace('.name.', '.remember.')
    const hasNote = reader.has(noteField)
    // `<spell key>##<mark>##<source key>`, or a word for a row that is no spell.
    const [key = '', mark = '', source = ''] = (hasNote ? (reader.text(noteField) ?? '') : '').split('##')
    if (key === 'setheader') level = null
    if (key === 'setdivider') level = /^\d$/.test(mark) ? Number(mark) : null
    if (key.endsWith('setcaptions')) underPrepare = mark === 'pr' || mark === 'sb'
    const name = plainLetters(reader.text(field) ?? '').replace('\u00AE', '(R)').replace(TARGET_SEEN, '').replace(/\s+/g, ' ').trim()
    if (EXPLANATION_ROW.test(key) || !name || HEADER_ROW.test(name) || /^(set(header|divider|glossary)|\w*setcaptions|hidethisline)$/.test(key)) continue
    if (!hasNote) reader.unread.add('PN.SSfront.spells.remember.N')
    const tooltip = readSpellTooltip(reader.tooltip(field.replace('.name.', '.description.')))
    const spell = { name, key: key || keyOf(name), level: level ?? tooltip?.level ?? null }
    const details = readDetails(reader, field)
    const told = { ...fuller(reader.tooltip(field), tooltip, spell), ...(tooltip && changesTold({ ...spell, ...details }, tooltip)) }
    rows.push({ ...spell, details, told, text: tooltip?.text ?? null, source: source || null, mark: MARKS.get(mark) ?? 'other', printed: true, underPrepare })
  }
  return rows
}

/**
 * The level of the first spells on the front spell page. The sheet draws a divider at the very top without a row for it, so
 * its level is only in the divider's own text: "Cantrips (0 Level)", "1st Level". Null when that divider is further down.
 */
function levelAtTop(reader: FieldReader, nameField: string): number | null {
  const page = nameField.slice(0, nameField.indexOf('spells.name.'))
  const inRows = reader.names().some((name) => name.startsWith(`${page}spells.remember.`) && /^setdivider##\d+##0$/.test(reader.text(name) ?? ''))
  const divider = `${page}spellsdiv.Text.0`
  if (inRows || !reader.has(divider)) return null
  const text = reader.text(divider) ?? ''
  return /^Cantrips\b/i.test(text) ? 0 : Number(/^([1-9])(?:st|nd|rd|th) Level$/i.exec(text)?.[1]) || null
}

function readDetails(reader: FieldReader, nameField: string): SpellDetails {
  const cell = (column: string) => {
    const field = nameField.replace('.name.', `.${column}.`)
    if (reader.has(field)) return reader.text(field)
    reader.unread.add(`PN.SSfront.spells.${column}.N`)
    return null
  }
  const save = cell('save')
  // A dash is how the sheet says a spell has no save.
  return { time: cell('time'), range: cell('range'), save: save && /^[-\u2013\u2014]+$/.test(save) ? null : save, duration: cell('duration'), description: cell('description') }
}

/** For a spell on no spell page: the sheet's memory has its key and no more. */
const NO_DETAILS: SpellDetails = { time: null, range: null, save: null, duration: null, description: null }

/**
 * The full name a row's tooltips give, when its name and key do not: those shorten it or leave its accents out. The tooltip
 * of the name is only there for a name that is not the full one, and may be about something else.
 */
function fuller(nameTooltip: string, tooltip: SpellTooltip | null, spell: Pick<SheetSpell, 'name' | 'key'>): Pick<Told, 'fullName'> {
  const described = tooltip?.name
  const known = fullSpellName(spell)
  const same = [oneLine(nameTooltip), described].find((name) => name && lettersOf(name) === lettersOf(known))
  // A name the player typed may be short in the key too. One with more behind it in brackets, such as a book, is no fuller name.
  const told = same ?? (described && lettersOf(described.replace(/\s\([^()]*\)$/, '')) !== lettersOf(known) ? described : null)
  return told && told.toLowerCase() !== known.toLowerCase() ? { fullName: told } : {}
}

/** The key of a spell the sheet does not give one for; an abbreviated name does not find its own. */
function keyOf(name: string): string {
  return withoutRitual(name).toLowerCase()
}

function sourceListing(key: string, sources: Map<string, SpellSource>): string | null {
  for (const [name, source] of sources) if (lists(source, key)) return name
  return null
}

/** Whether the sheet's memory has the spell as one this source gives, or the player picked. */
function lists({ cantrips, given, bonus, chosen }: SpellSource, key: string): boolean {
  return [cantrips, given, bonus, chosen].some((list) => list.includes(key))
}

/** The spells a source gives that are on no spell page, for example because the player never made those pages. */
function unprinted(sources: Map<string, SpellSource>, rows: SpellRow[]): SpellRow[] {
  return [...sources].flatMap(([key, source]) => {
    const printed = rows.filter((row) => row.source === key)
    // A given spell missing from a printed list is one the PC has no level for yet.
    const spells = [...source.cantrips, ...(printed.length === 0 ? source.given : []), ...source.bonus, ...source.chosen]
    return [...new Set(spells)]
      .filter((spell) => !printed.some((row) => row.key === spell))
      .map((spell) => ({
        name: nameFromKey(spell),
        key: spell,
        level: source.kind === null && source.cantrips.includes(spell) ? 0 : null,
        details: NO_DETAILS,
        told: {},
        text: null,
        source: key,
        mark: 'none' as const,
        printed: false,
        underPrepare: false,
      }))
  })
}

const MEMORY_FIELD = 'CurrentSpells.Stringified'

/**
 * The sheet's memory is JavaScript source, which the sheet itself runs. This file comes from someone else, so it is only
 * ever parsed as data. Each value is checked before use, and names from the file are only keys of a Map.
 */
function readSources(reader: FieldReader): Map<string, SpellSource> {
  const sources = new Map<string, SpellSource>()
  const text = reader.text(MEMORY_FIELD)
  if (text === null) return sources
  let memory: unknown
  try {
    memory = JSON5.parse(literalOf(text.split('##########')[0]))
  } catch {
    memory = null
  }
  if (!isRecord(memory)) {
    reader.unread.add(MEMORY_FIELD)
    return sources
  }
  for (const [key, value] of Object.entries(memory)) {
    if (isRecord(value)) sources.set(key, sourceOf(value))
  }
  return sources
}

/** Without the `( )` around it, and with JavaScript's `(void 0)` as null, except inside a string. */
function literalOf(source: string): string {
  return source
    .trim()
    .replace(/^\(([^]*)\)$/, '$1')
    .replace(/"(?:[^"\\]|\\[^])*(?:"|$)|'(?:[^'\\]|\\[^])*(?:'|$)|\(void 0\)/g, (part) => (part === '(void 0)' ? 'null' : part))
}

function sourceOf(value: Record<string, unknown>): SpellSource {
  const own = (key: string) => (Object.hasOwn(value, key) ? value[key] : undefined)
  const rules = own('known')
  const known = isRecord(rules) ? rules : {}
  const kind = [own('typeSp'), own('refType')].find((type) => type === 'race' || type === 'feat' || type === 'item')
  const level = own('level')
  const prepares = Object.hasOwn(known, 'prepared') && Boolean(known.prepared)
  const picksFrom = own('typeSp') ?? (typeof known.spells === 'string' ? known.spells : prepares ? 'list' : 'known')
  // `extra` is given outright to a caster with a whole class list, but only widens the choice of the others;
  // `extraSpecial` turns that around.
  const extraIsGiven = (picksFrom === 'list') !== Boolean(own('extraSpecial'))
  return {
    kind: (kind as SpellSource['kind']) ?? null,
    classLevel: typeof level === 'number' ? level : null,
    gives: slotsGiven(own('factor')),
    prepares,
    fromClassList: picksFrom === 'list',
    preparesCantrips: Boolean(own('preparedCantrips')),
    prints: PRINTED.get(own('typeList')) ?? 'usual',
    cantrips: strings(own('selectCa')),
    given: extraIsGiven ? strings(own('extra')) : [],
    bonus: strings(own('selectBo')),
    // A spellbook's spells past the twentieth are in a list of their own.
    chosen: [...strings(own('selectSp')), ...strings(own('selectSpSB'))],
  }
}

/**
 * `factor` is the levels of the class to one caster level, and which slot table those count for: `[1, "warlock"]`,
 * `[2, "default"]`. Only a class that gives slots has it. One that can not be read counts as other slots, so that a short
 * rest never gives back too many.
 */
function slotsGiven(factor: unknown): SpellSource['gives'] {
  if (!factor) return null
  return Array.isArray(factor) && factor[1] === 'warlock' ? 'warlock-slots' : 'other-slots'
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item !== '') : []
}
