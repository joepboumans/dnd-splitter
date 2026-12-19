/** A Note to search: its path in the Notes folder and its headings. */
export interface SearchableNote {
  path: string
  headings: readonly string[]
}

/** A search hit: the Note, or one heading in it. */
export interface NoteHit {
  path: string
  heading?: string
}

const wordChar = /[\p{L}\p{N}]/u

/**
 * How well `query` fuzzily matches `text`, like Telescope: its letters in order, case ignored; null when they are not
 * all there. Letters in a row and at the start of a word count extra.
 * shortcut: takes the leftmost match for each letter, not the best-scoring one; fine for Note names and headings.
 */
export function fuzzyScore(query: string, text: string): number | null {
  const q = query.toLowerCase()
  const t = text.toLowerCase()
  let score = 0
  let at = -1
  for (const ch of q) {
    const found = t.indexOf(ch, at + 1)
    if (found < 0) return null
    score += 1 + (found === at + 1 ? 2 : 0) + (found === 0 || !wordChar.test(t[found - 1]) ? 2 : 0)
    at = found
  }
  return score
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

/** The Notes and headings that fuzzily match `query`, best first (a Note's name before its headings on a tie); every Note by name for an empty query. */
export function searchNotes(query: string, notes: readonly SearchableNote[]): NoteHit[] {
  const q = query.trim()
  if (!q) return notes.map(({ path }) => ({ path }))
  const hits: { hit: NoteHit; score: number; order: number }[] = []
  for (const { path, headings } of notes) {
    const name = fuzzyScore(q, nameOf(path))
    if (name !== null) hits.push({ hit: { path }, score: name, order: hits.length })
    for (const heading of headings) {
      const score = fuzzyScore(q, heading)
      if (score !== null) hits.push({ hit: { path, heading }, score, order: hits.length })
    }
  }
  return hits.sort((a, b) => b.score - a.score || a.order - b.order).map((h) => h.hit)
}
