// The Spell search (ADR-0022): finding a Spell in the catalogue (`spellCatalogue` in ./areaEffects) by a fuzzy query,
// the Project's Recent Spells, what makes two Spell names the same Spell, and telling same-named Spells apart by
// source (ADR-0028). Pure.
import { hasArea, type AreaShape, type DamageType } from './areaEffects'
import { sourceGroup, type FilterOption, type Spell } from './library'

/** What makes two Spell names the same Spell: case and surrounding spaces do not count (ADR-0022). */
export function spellKey(name: string): string {
  return name.trim().toLowerCase()
}

/** How many Recent Spells a Project keeps. */
export const MAX_RECENT_SPELLS = 10

/**
 * The Recent Spells after placing `name`: it goes first, an earlier entry with that name (ignoring case) goes, and
 * only the MAX_RECENT_SPELLS most recent are kept.
 */
export function withRecentSpell(recent: readonly string[], name: string): string[] {
  const key = spellKey(name)
  return [name.trim(), ...recent.filter((n) => spellKey(n) !== key)].slice(0, MAX_RECENT_SPELLS)
}

/** True when the letters of `query` appear in `text` in order, such as "dbf" in "delayed blast fireball". */
function inOrder(query: string, text: string): boolean {
  let at = 0
  for (const letter of text) if (letter === query[at]) at++
  return at === query.length
}

/** The part of a Spell's source before the first " · ", such as "XPHB" or "SRD 5.2"; undefined without a source. */
function sourceBook(spell: Spell): string | undefined {
  return spell.source?.split(' · ')[0]!.trim() || undefined
}

/** How well one query word matches a Spell; 0 when it does not. */
function wordScore(word: string, spell: Spell): number {
  const name = spell.name.toLowerCase()
  if (name.split(/[^a-z0-9]+/).some((part) => part.startsWith(word))) return 4
  if (name.includes(word)) return 3
  if ([spell.shape, spell.damageType].some((field) => field?.startsWith(word))) return 2
  if (spell.source?.toLowerCase().split(/[^a-z0-9.]+/).some((part) => part.startsWith(word))) return 2
  if (word.length > 1 && inOrder(word, name)) return 1
  return 0
}

/**
 * A Spell's name as the Spell search shows it: with its source after it, such as "Fireball · XPHB", when another
 * Spell in `spells` has the same name (#124); the name alone otherwise, or when it has no source.
 */
export function spellTitle(spell: Spell, spells: readonly Spell[]): string {
  const book = sourceBook(spell)
  const key = spellKey(spell.name)
  const clash = spells.some((s) => s.id !== spell.id && spellKey(s.name) === key)
  return clash && book ? `${spell.name} · ${book}` : spell.name
}

/** How well a query matches a Spell; 0 unless every word matches its name, shape, damage type or source. */
function score(words: string[], query: string, spell: Spell): number {
  const name = spell.name.toLowerCase()
  let total = name === query ? 11 : name.startsWith(query) ? 10 : 0
  for (const word of words) {
    const s = wordScore(word, spell)
    if (!s) return 0
    total += s
  }
  return total
}

/** Orders a Spell with an area before one without, which Enter in the Spell search can't place (ADR-0041). */
const withAreaFirst = (a: Spell, b: Spell) => Number(hasArea(b)) - Number(hasArea(a))

/**
 * The Spell search: the Spells that match `query` fuzzily on name, shape, damage type and source, best match first, so
 * "fire cone" finds Burning Hands and "fireb" puts Fireball first. Each query word must match; of equal matches those with an
 * area come first. For an empty query every Spell is listed by name, the `recent` names (most recent first, ignoring case)
 * ahead of the rest.
 */
export function searchSpells<T extends Spell>(spells: readonly T[], query: string, recent: readonly string[] = []): T[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!q) {
    const rank = new Map(recent.map((name, i) => [spellKey(name), i]))
    const order = (s: T) => rank.get(spellKey(s.name)) ?? Infinity
    return [...spells].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name) || withAreaFirst(a, b))
  }
  const words = q.split(' ')
  return spells
    .map((spell) => ({ spell, score: score(words, q, spell) }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || withAreaFirst(a.spell, b.spell) || a.spell.name.localeCompare(b.spell.name))
    .map((m) => m.spell)
}

/**
 * The Spells filters (ADR-0031), like the Library filters: an empty list is a filter that is off. Damage type null
 * picks Spells without one, Level null those whose level is not known, Source null those without a source; Area (whether it
 * has one, ADR-0041) and Concentration pick true, false or both.
 */
export interface SpellFilters {
  areas: boolean[]
  levels: (number | null)[]
  shapes: AreaShape[]
  damageTypes: (DamageType | null)[]
  /** Source groups, the part before the first " · ". */
  sources: (string | null)[]
  concentration: boolean[]
}

export const NO_SPELL_FILTERS: SpellFilters = { areas: [], levels: [], shapes: [], damageTypes: [], sources: [], concentration: [] }

/** How many of the Spells filters are on. */
export function activeSpellFilterCount(filters: SpellFilters): number {
  return Object.values(filters).filter((picks) => picks.length > 0).length
}

/** The Spells the filters show, in the order given: OR within one filter, AND between filters. */
export function filterSpells<T extends Spell>(spells: readonly T[], filters: SpellFilters): T[] {
  const { areas, levels, shapes, damageTypes, sources, concentration } = filters
  return spells.filter(
    (s) =>
      (!areas.length || areas.includes(hasArea(s))) &&
      (!levels.length || levels.includes(s.level ?? null)) &&
      (!shapes.length || (s.shape !== undefined && shapes.includes(s.shape))) &&
      (!damageTypes.length || damageTypes.includes(s.damageType ?? null)) &&
      (!sources.length || sources.includes(sourceGroup(s))) &&
      (!concentration.length || concentration.includes(s.concentration === true)),
  )
}

/** What each Spells filter's checklist offers: only the values among `spells`, with counts; most used Source first. No shape for a Spell without an area. */
export function spellFilterOptions(spells: readonly Spell[]): {
  areas: FilterOption<boolean>[]
  levels: FilterOption<number | null>[]
  shapes: FilterOption<AreaShape>[]
  damageTypes: FilterOption<DamageType | null>[]
  sources: FilterOption<string | null>[]
} {
  const count = <V>(values: V[]) => {
    const counts = new Map<V, number>()
    for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1)
    return [...counts].map(([value, count]) => ({ value, count }))
  }
  const az = <V extends string | null>(a: FilterOption<V>, b: FilterOption<V>) => Number(a.value === null) - Number(b.value === null) || (a.value ?? '').localeCompare(b.value ?? '')
  return {
    areas: count(spells.map(hasArea)).sort((a, b) => Number(b.value) - Number(a.value)),
    levels: count(spells.map((s) => s.level ?? null)).sort((a, b) => (a.value ?? Infinity) - (b.value ?? Infinity)),
    shapes: count(spells.flatMap((s) => s.shape ?? [])).sort(az),
    damageTypes: count(spells.map((s) => s.damageType ?? null)).sort(az),
    sources: count(spells.map(sourceGroup)).sort((a, b) => Number(a.value === null) - Number(b.value === null) || b.count - a.count || az(a, b)),
  }
}
