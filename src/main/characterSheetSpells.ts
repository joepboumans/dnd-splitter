// The spells of an MPMB sheet. They sit in two places: the rows of the spell pages, which have names and levels, and
// `CurrentSpells.Stringified`, the sheet's own memory of where each spell comes from. Neither is complete alone.
import JSON5 from 'json5'
import type { KnownSheetSpell, SheetSpell, SheetSpellGroup } from '../core/characterSheet'
import type { FieldReader } from './pdfFields'

/** Which spells the player chose to print: the usual ones, only those prepared, or the class list with the PC's ticked. */
type Printed = 'usual' | 'prepared-only' | 'full-list'

/** What the sheet draws before a spell's name; `other` is any mark that says nothing here, such as "at will". */
type Mark = 'none' | 'box' | 'ticked-box' | 'always-prepared-box' | 'other'

/** One class, race, feat or item that gives spells. Spells are named by key: their full name in lower case. */
interface SpellSource {
  name: string | null
  /** Set for a source that is no class. */
  kind: 'race' | 'feat' | 'item' | null
  prepares: boolean
  /** Cantrips are picked from the whole list each day too, as the 2024 rules have for some classes. */
  preparesCantrips: boolean
  prints: Printed
  cantrips: string[]
  /** Given on top of what the player picks, such as a domain's spells. */
  given: string[]
  bonus: string[]
  chosen: string[]
}

interface SpellRow {
  name: string
  key: string
  level: number | null
  /** The key of its source; null when the row has no note of it. */
  source: string | null
  mark: Mark
  /** Whether it is on a spell page, not only in the sheet's memory. */
  printed: boolean
  /** Whether the column of marks is headed for preparing, or for a spellbook. */
  underPrepare: boolean
}

export function readSpells(reader: FieldReader): { known: KnownSheetSpell[]; canPrepare: SheetSpell[] } {
  const sources = readSources(reader)
  const rows = readRows(reader)
  for (const row of rows) row.source ??= sourceListing(row.key, sources)
  const spells = [...rows, ...unprinted(sources, rows)]
  if (rows.length === 0 && spells.length > 0) reader.unread.add('PN.SSfront.spells.name.N')

  const anyPrepares = [...sources.values()].some((source) => source.prepares)
  const known: KnownSheetSpell[] = []
  const canPrepare: SheetSpell[] = []
  for (const row of spells) {
    const source = row.source === null ? undefined : sources.get(row.source)
    const spell = { name: row.name, level: row.level, source: source?.name ?? null }
    const group = source ? groupInSource(row, source) : groupByNotes(row, row.source === null && anyPrepares)
    if (group === null) continue
    if (group === 'can-prepare') canPrepare.push(spell)
    else known.push({ ...spell, group })
  }
  return { known, canPrepare }
}

/** Null for a spell that is only printed: the PC does not have it, nor prepares from a list. */
function groupInSource({ key, level, mark, printed }: SpellRow, source: SpellSource): SheetSpellGroup | 'can-prepare' | null {
  if (source.prints === 'full-list' && (mark === 'box' || mark === 'none') && !lists(source, key)) return source.prepares ? 'can-prepare' : null
  if (source.kind) return source.kind
  const isGiven = source.given.includes(key)
  const isBonus = source.bonus.includes(key)
  if (level === 0 || source.cantrips.includes(key)) {
    return source.preparesCantrips && !isGiven && !isBonus && !source.cantrips.includes(key) ? 'can-prepare' : 'cantrip'
  }
  if (!source.prepares) return 'known'
  if (isGiven || mark === 'always-prepared-box') return 'always-prepared'
  return isBonus || (source.prints === 'prepared-only' && printed) ? 'known' : 'can-prepare'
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
  for (const { field } of fields) {
    const noteField = field.replace('.name.', '.remember.')
    const hasNote = reader.has(noteField)
    // `<spell key>##<mark>##<source key>`, or a word for a row that is no spell.
    const [key = '', mark = '', source = ''] = (hasNote ? (reader.text(noteField) ?? '') : '').split('##')
    if (key === 'setheader') level = null
    if (key === 'setdivider') level = /^\d$/.test(mark) ? Number(mark) : null
    if (key.endsWith('setcaptions')) underPrepare = mark === 'pr' || mark === 'sb'
    const name = reader.text(field)?.replace('\u00AE', '(R)')
    if (!name || HEADER_ROW.test(name) || /^(set(header|divider|glossary)|\w*setcaptions|hidethisline)$/.test(key)) continue
    if (!hasNote) reader.unread.add('PN.SSfront.spells.remember.N')
    rows.push({ name, key: key || keyOf(name), level, source: source || null, mark: MARKS.get(mark) ?? 'other', printed: true, underPrepare })
  }
  return rows
}

/** The key of a spell the sheet does not give one for; an abbreviated name does not find its own. */
function keyOf(name: string): string {
  return name.replace(/\s*\(R\)$/, '').toLowerCase()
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
        name: titleCase(spell),
        key: spell,
        level: source.kind === null && source.cantrips.includes(spell) ? 0 : null,
        source: key,
        mark: 'none' as const,
        printed: false,
        underPrepare: false,
      }))
  })
}

function titleCase(key: string): string {
  return key.replace(/[^\s/-]+/g, (word, at: number) => (at > 0 && /^(of|the|from|and|or|to|with|in|into|without)$/.test(word) ? word : word[0].toUpperCase() + word.slice(1)))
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
  const prepares = Object.hasOwn(known, 'prepared') && Boolean(known.prepared)
  const picksFrom = own('typeSp') ?? (typeof known.spells === 'string' ? known.spells : prepares ? 'list' : 'known')
  // `extra` is given outright to a caster with a whole class list, but only widens the choice of the others;
  // `extraSpecial` turns that around.
  const extraIsGiven = (picksFrom === 'list') !== Boolean(own('extraSpecial'))
  const name = own('name')
  return {
    name: typeof name === 'string' ? name.trim() || null : null,
    kind: (kind as SpellSource['kind']) ?? null,
    prepares,
    preparesCantrips: Boolean(own('preparedCantrips')),
    prints: PRINTED.get(own('typeList')) ?? 'usual',
    cantrips: strings(own('selectCa')),
    given: extraIsGiven ? strings(own('extra')) : [],
    bonus: strings(own('selectBo')),
    // A spellbook's spells past the twentieth are in a list of their own.
    chosen: [...strings(own('selectSp')), ...strings(own('selectSpSB'))],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item !== '') : []
}
