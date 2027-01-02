/**
 * Links between files in a Notes folder: Obsidian wikilinks (`[[Note]]`, `[[Note#Heading]]`, `[[Note|text]]`,
 * `![[image.png]]`) and Markdown links (`[text](Folder/Note.md)`). Paths are relative to the Notes folder, with `/`.
 * Shared by the main-process store (rewriting links on a move) and the reader (following them).
 */

export interface NoteLink {
  /** `library`: a Library reference (#327), `[[@Name]]`, whose `target` is the name after the `@`. */
  kind: 'wiki' | 'markdown' | 'library'
  /** `![[…]]` or `![…](…)`: shows the target in place. */
  embed: boolean
  /** The file part as written (Markdown links URL-decoded); empty for a heading in the same Note. */
  target: string
  heading?: string
  /** The text shown: a wikilink's `|text`, or a Markdown link's `[text]`. */
  alias?: string
  /** The whole link as it stands in the Note, and where it starts. */
  text: string
  start: number
}

// shortcut: links inside code blocks and `<…>` Markdown destinations are not told apart; handle them if a DM hits one.
/**
 * A wikilink, `[[…]]` or `![[…]]`. It may hold `[…]` pairs, as in a file added before #333 made names link-safe, so
 * Rename can fix its links, and a name may end in one (`[[Handout [1]]]`). A lone `[` or `]` ends no link; that also
 * keeps the match linear on a long unclosed `[[`. Shared with the Note reader's tokenizer.
 */
export const WIKILINK = /(!?)\[\[((?:[^[\]]|\[[^[\]]*\])*?)\]\]/
const LINK = new RegExp(`${WIKILINK.source}|(!?)\\[([^\\]]*)\\]\\(([^)\\s]*)\\)`, 'g')

function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

function splitHeading(target: string): { target: string; heading?: string } {
  const hash = target.indexOf('#')
  return hash < 0 ? { target } : { target: target.slice(0, hash), heading: target.slice(hash + 1) }
}

/** What a file in the Notes folder opens as. A `File` is any other kind, which opens in the computer's default app. */
export type FileKind = 'Note' | 'Image' | 'Story Board' | 'File'

/** The one place that says what a file opens as, by its extension: everything that opens a file asks it. */
export function fileKind(path: string): FileKind {
  if (/\.md$/i.test(path)) return 'Note'
  if (/\.canvas$/i.test(path)) return 'Story Board'
  return /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i.test(path) ? 'Image' : 'File'
}

export const isImagePath = (path: string): boolean => fileKind(path) === 'Image'

/** Whether the Reading window shows it, and a Handout can: a Story Board has a window of its own and is never for players. */
export const isNoteOrImage = (path: string): boolean => ['Note', 'Image'].includes(fileKind(path))

/** The web page `text` is the address of, `http` or `https`; null for anything else, which the computer could open as a program. */
export function webAddress(text: unknown): string | null {
  const url = typeof text === 'string' && URL.canParse(text) ? new URL(text) : null
  return url && /^https?:$/.test(url.protocol) ? url.href : null
}

export function parseLinks(markdown: string): NoteLink[] {
  const links: NoteLink[] = []
  for (const m of markdown.matchAll(LINK)) {
    const base = { text: m[0], start: m.index }
    if (m[2] !== undefined) {
      const bar = m[2].indexOf('|')
      const alias = bar < 0 ? {} : { alias: m[2].slice(bar + 1) }
      // In a table the bar is written `\|`.
      const written = bar < 0 ? m[2] : m[2].slice(0, bar).replace(/\\$/, '')
      if (written.startsWith('@')) {
        links.push({ kind: 'library', embed: m[1] === '!', target: written.slice(1), ...alias, ...base })
        continue
      }
      const { target, heading } = splitHeading(written)
      links.push({ kind: 'wiki', embed: m[1] === '!', target, ...(heading !== undefined ? { heading } : {}), ...alias, ...base })
    } else {
      // A web or other scheme link (https:, obsidian:, mailto:) is not a file in the folder.
      if (/^[a-z][a-z0-9+.-]*:/i.test(m[5])) continue
      const { target, heading } = splitHeading(m[5])
      links.push({ kind: 'markdown', embed: m[3] === '!', target: decode(target), ...(heading !== undefined ? { heading: decode(heading) } : {}), alias: m[4], ...base })
    }
  }
  return links
}

/** A Markdown link destination: what would end it early (a space or `)`) and `(` encoded; `parseLinks` decodes them. */
const encodeDestination = (text: string) => text.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')

const folderOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1)
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1)

/** Joins and normalises `.` and `..`; null when the path climbs out of the Notes folder. */
function joinPath(folder: string, target: string): string | null {
  const parts: string[] = []
  for (const part of (target.startsWith('/') ? target : folder + target).split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (!parts.length) return null
      parts.pop()
    } else parts.push(part)
  }
  return parts.join('/')
}

function relativePath(fromFolder: string, to: string): string {
  const from = fromFolder.split('/').filter(Boolean)
  const parts = to.split('/')
  let same = 0
  while (same < from.length && same < parts.length - 1 && from[same] === parts[same]) same++
  return [...from.slice(same).map(() => '..'), ...parts.slice(same)].join('/')
}

/** The file a link points at, from the Note at `fromPath`, among `paths` (every file in the folder); null if missing. */
export function resolveLink(link: Pick<NoteLink, 'kind' | 'target'>, fromPath: string, paths: readonly string[]): string | null {
  if (link.kind === 'library') return null
  if (!link.target) return fromPath
  const lower = paths.map((p) => p.toLowerCase())
  if (link.kind === 'markdown') {
    for (const candidate of [joinPath(folderOf(fromPath), link.target), joinPath('', link.target)]) {
      const at = candidate === null ? -1 : lower.indexOf(candidate.toLowerCase())
      if (at >= 0) return paths[at]
    }
    return null
  }
  // Obsidian matches names without case, takes a Note before a file of the same name, and accepts the end of a path.
  for (const wanted of [`${link.target}.md`, link.target].map((t) => t.toLowerCase().replace(/^\/+/, ''))) {
    const matches = paths.filter((_, i) => lower[i] === wanted || lower[i].endsWith(`/${wanted}`))
    if (!matches.length) continue
    const exact = matches.find((p) => p.toLowerCase() === wanted)
    if (exact) return exact
    const nextTo = matches.find((p) => folderOf(p) === folderOf(fromPath))
    if (nextTo) return nextTo
    return matches.reduce((a, b) => (b.split('/').length < a.split('/').length || (b.split('/').length === a.split('/').length && b.length < a.length) ? b : a))
  }
  return null
}

/** A Story Board's ending in a link, also with a stray space or bracket after it: `[[Plan.canvas ]]`, `[[[Plan.canvas]]]`. */
const BOARD_ENDING = /\.canvas(?=[\s\]]*$)/i

/** What a link is to: the kind of the file it leads to (`resolved`), or of the one it names when that is missing, a Note unless its ending says otherwise. */
export function linkKind(link: Pick<NoteLink, 'target'>, resolved: string | null): FileKind {
  if (resolved === null && BOARD_ENDING.test(link.target)) return 'Story Board'
  const named = fileKind(resolved ?? link.target)
  return resolved === null && named === 'File' ? 'Note' : named
}

/** The file a link names, as its text shows it: as written, but a Story Board without `.canvas`. */
export const shownTarget = (link: Pick<NoteLink, 'target'>, resolved: string | null): string =>
  linkKind(link, resolved) === 'Story Board' ? link.target.replace(BOARD_ENDING, '') : link.target

/**
 * The Note at `fromPath` with its links rewritten after the files in `moves` (old path to new path) moved, including
 * this Note itself. `paths` are every file before the move. Links to files that did not move, and missing targets,
 * stay as written.
 */
export function rewriteLinks(markdown: string, fromPath: string, paths: readonly string[], moves: ReadonlyMap<string, string>): string {
  const after = paths.map((p) => moves.get(p) ?? p)
  const newFrom = moves.get(fromPath) ?? fromPath
  let out = markdown
  for (const link of parseLinks(markdown).reverse()) {
    if (!link.target) continue
    const old = resolveLink(link, fromPath, paths)
    if (old === null) continue
    const moved = moves.get(old) ?? old
    const heading = link.heading !== undefined ? `#${link.heading}` : ''
    const bang = link.embed ? '!' : ''
    let replacement: string
    if (link.kind === 'wiki') {
      if (moved === old) continue
      const written = link.target.toLowerCase().endsWith('.md') ? moved : moved.replace(/\.md$/i, '')
      const byName = nameOf(written)
      const target = !link.target.includes('/') && resolveLink({ kind: 'wiki', target: byName }, newFrom, after) === moved ? byName : written
      const bar = /\\?\|/.exec(link.text)?.[0]
      replacement = `${bang}[[${target}${heading}${link.alias !== undefined ? `${bar}${link.alias}` : ''}]]`
    } else {
      const relative = joinPath(folderOf(fromPath), link.target) === old
      const target = relative ? relativePath(folderOf(newFrom), moved) : moved
      if (target === link.target) continue
      replacement = `${bang}[${link.alias}](${encodeDestination(target)}${encodeDestination(heading)})`
    }
    out = out.slice(0, link.start) + replacement + out.slice(link.start + link.text.length)
  }
  return out
}
