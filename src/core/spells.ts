// The Spell search (ADR-0022): finding a Spell in the catalogue (`spellCatalogue` in ./areaEffects) by a fuzzy query,
// the Project's Recent Spells, and what makes two Spell names the same Spell. Pure.
import type { Spell } from './library'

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

/** How well one query word matches a Spell; 0 when it does not. */
function wordScore(word: string, spell: Spell): number {
  const name = spell.name.toLowerCase()
  if (name.split(/[^a-z0-9]+/).some((part) => part.startsWith(word))) return 4
  if (name.includes(word)) return 3
  if ([spell.shape, spell.damageType].some((field) => field?.startsWith(word))) return 2
  if (word.length > 1 && inOrder(word, name)) return 1
  return 0
}

/** How well a query matches a Spell; 0 unless every word matches its name, shape or damage type. */
function score(words: string[], query: string, spell: Spell): number {
  let total = spell.name.toLowerCase().startsWith(query) ? 10 : 0
  for (const word of words) {
    const s = wordScore(word, spell)
    if (!s) return 0
    total += s
  }
  return total
}

/**
 * The Spell search: the Spells that match `query` fuzzily on name, shape and damage type, best match first, so
 * "fire cone" finds Burning Hands and "fireb" puts Fireball first. Each query word must match. For an empty query
 * every Spell is listed, the `recent` names (most recent first, ignoring case) ahead of the rest.
 */
export function searchSpells<T extends Spell>(spells: readonly T[], query: string, recent: readonly string[] = []): T[] {
  const q = query.trim().toLowerCase().replace(/\s+/g, ' ')
  if (!q) {
    const rank = new Map(recent.map((name, i) => [spellKey(name), i]))
    const order = (s: T) => rank.get(spellKey(s.name)) ?? Infinity
    return [...spells].sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name))
  }
  const words = q.split(' ')
  return spells
    .map((spell) => ({ spell, score: score(words, q, spell) }))
    .filter((m) => m.score > 0)
    .sort((a, b) => b.score - a.score || a.spell.name.localeCompare(b.spell.name))
    .map((m) => m.spell)
}
