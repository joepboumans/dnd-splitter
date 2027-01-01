import { hasArea, type CatalogueSpell, type WithArea } from '../../../core/areaEffects'
import type { LibraryEntry, LibraryKind } from '../../../core/libraryRefs'
import { isImagePath } from '../../../core/noteLinks'

/** A Note to search: its path in the Notes folder, its headings and, once read, its text. */
export interface SearchableNote {
  path: string
  headings: readonly string[]
  text?: string
}

/** A search hit: the Note, one heading in it, or one line of its text (`line` counts from 1). */
export interface NoteHit {
  path: string
  heading?: string
  line?: number
  text?: string
}

const wordChar = /[\p{L}\p{N}]/u

/**
 * How well `query` fuzzily matches `text`, like Telescope: its letters in order, case ignored; null when they are not
 * all there. Letters in a row and at the start of a word count extra, at the start of the text most.
 * shortcut: tries each place the first letter appears, then takes the leftmost match for the rest; upgrade to a full
 * best-alignment search if text hits rank badly.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase()
  const t = text.toLowerCase()
  if (!q) return 0
  let best: number | null = null
  for (let start = t.indexOf(q[0]); start >= 0; start = t.indexOf(q[0], start + 1)) {
    let score = 0
    let at = start - 1
    for (const ch of q) {
      const found = t.indexOf(ch, at + 1)
      if (found < 0) return best
      score += 1 + (found === at + 1 ? 2 : 0) + (found === 0 ? 3 : !wordChar.test(t[found - 1]) ? 2 : 0)
      at = found
    }
    if (best === null || score > best) best = score
  }
  return best
}

/** The Markdown headings of a Note (ATX `#` lines outside code blocks), without the hashes. */
export function headingsOf(text: string): string[] {
  const headings: string[] = []
  let fenced = false
  for (const line of text.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    const m = !fenced && /^#{1,6}\s+(.*?)(\s+#+)?\s*$/.exec(line)
    if (m && m[1]) headings.push(m[1])
  }
  return headings
}

const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/i, '')

/** A Library item found by its name. */
export interface LibraryHit {
  entry: LibraryEntry
}
export type SearchHit = NoteHit | LibraryHit

/** What a hit is, to label its row: a Note, an Image in the Notes folder, or the Library item's kind. */
export const hitKind = (hit: SearchHit): 'Note' | 'Image' | LibraryKind => ('entry' in hit ? hit.entry.kind : isImagePath(hit.path) ? 'Image' : 'Note')

/** A Library item that can be placed on the Map: a Stat Block, or a Spell with an area. */
export type PlaceableEntry = Extract<LibraryEntry, { kind: 'Stat Block' }> | (Extract<LibraryEntry, { kind: 'Spell' }> & { spell: WithArea<CatalogueSpell> })
export const isPlaceable = (entry: LibraryEntry): entry is PlaceableEntry => entry.kind === 'Stat Block' || (entry.kind === 'Spell' && hasArea(entry.spell))
/** The item a hit's Place button places (#343); null for a hit that can't be placed. */
export const placeableOf = (hit: SearchHit): PlaceableEntry | null => ('entry' in hit && isPlaceable(hit.entry) ? hit.entry : null)

/** Enough hits to pick from; the rest are a few more letters away. */
const SHOWN = 50
/** The first 50 hits to list, and how many more there are. */
export const firstHits = <T>(hits: readonly T[]): { shown: T[]; more: number } => ({ shown: hits.slice(0, SHOWN), more: Math.max(0, hits.length - SHOWN) })

/**
 * The Notes, headings and Library items (by name) that fuzzily match `query`, best first (on a tie: Notes in order, a
 * Note's name before its headings, then the Library); nothing for an empty query. With `inText`, the
 * matching lines of each Note's text follow, best first.
 */
export function searchNotes(query: string, notes: readonly SearchableNote[], inText?: boolean): NoteHit[]
export function searchNotes(query: string, notes: readonly SearchableNote[], inText: boolean, library: readonly LibraryEntry[]): SearchHit[]
export function searchNotes(query: string, notes: readonly SearchableNote[], inText = false, library: readonly LibraryEntry[] = []): SearchHit[] {
  const q = query.trim()
  if (!q) return []
  const hits: { hit: SearchHit; score: number; order: number }[] = []
  for (const { path, headings } of notes) {
    const name = fuzzyScore(q, nameOf(path))
    if (name !== null) hits.push({ hit: { path }, score: name, order: hits.length })
    for (const heading of headings) {
      const score = fuzzyScore(q, heading)
      if (score !== null) hits.push({ hit: { path, heading }, score, order: hits.length })
    }
  }
  for (const entry of library) {
    const score = fuzzyScore(q, entry.name)
    if (score !== null) hits.push({ hit: { entry }, score, order: hits.length })
  }
  const lines: typeof hits = []
  if (inText) {
    for (const { path, text } of notes) {
      text?.split('\n').forEach((raw, i) => {
        const line = raw.trim()
        // Heading lines are already heading hits.
        const score = line && !/^#{1,6}\s/.test(line) ? fuzzyScore(q, line) : null
        if (score !== null) lines.push({ hit: { path, line: i + 1, text: line }, score, order: lines.length })
      })
    }
  }
  const best = (list: typeof hits) => list.sort((a, b) => b.score - a.score || a.order - b.order).map((h) => h.hit)
  return [...best(hits), ...best(lines)]
}
