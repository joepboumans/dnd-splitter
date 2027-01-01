/**
 * Embeds (`![[Note]]`, `![[Note#Heading]]`), Link previews and front matter properties (#312): the pure parts, shared
 * by the live preview.
 */

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/

/**
 * The section of `markdown` under the heading named `name` (without case): its heading line to the next heading of the
 * same or higher level. Null when there is no such heading.
 * shortcut: `#` lines inside fenced code count as headings; tell them apart if a DM hits one.
 */
export function noteSection(markdown: string, name: string): string | null {
  const [lines, start] = linesAndHeading(markdown, name)
  if (start < 0) return null
  const level = HEADING.exec(lines[start])![1].length
  const end = lines.findIndex((l, i) => i > start && (HEADING.exec(l)?.[1].length ?? 7) <= level)
  return lines.slice(start, end < 0 ? undefined : end).join('\n').trimEnd()
}

/** The Note from the heading called `name` to its end, what a Story Board's card pointed at a heading shows; null when the Note has no such heading. */
export function noteFrom(markdown: string, name: string): string | null {
  const [lines, start] = linesAndHeading(markdown, name)
  return start < 0 ? null : lines.slice(start).join('\n')
}

function linesAndHeading(markdown: string, name: string): [lines: string[], heading: number] {
  const lines = markdown.split(/\r?\n/)
  const wanted = name.trim().toLowerCase()
  return [lines, lines.findIndex((l) => HEADING.exec(l)?.[2].toLowerCase() === wanted)]
}

/** How many Embeds may nest inside each other. */
export const EMBED_DEPTH = 3

/**
 * Whether to show an Embed of `key` (a Note's path, with `#Heading` for a section) inside `shown`: the Note it is in
 * first, then each Embed it sits inside. A Note or section shown inside itself is a loop.
 */
export function embedStatus(key: string, shown: readonly string[]): 'show' | 'loop' | 'too deep' {
  if (shown.includes(key)) return 'loop'
  return shown.length > EMBED_DEPTH ? 'too deep' : 'show'
}

export interface NoteProperty {
  key: string
  value: string | string[]
}

export interface FrontMatter {
  properties: NoteProperty[]
  /** Where the closing `---` line ends, and where the body after it starts. */
  end: number
  bodyStart: number
}

function scalar(raw: string): string {
  const text = raw.trim()
  if (/^'.*'$/.test(text)) return text.slice(1, -1).replace(/''/g, "'")
  if (/^".*"$/.test(text)) return text.slice(1, -1).replace(/\\(.)/g, '$1')
  return text
}

/**
 * A Note's front matter: the `---` block at its very top, read as the subset of YAML the Obsidian Notion import writes
 * (`key: value`, quoted keys and values, `[a, b]` and `- item` lists). Null when the Note has none.
 * shortcut: nested maps and multi-line strings keep only their first line; read them if a DM's Notes have them.
 */
export function parseFrontMatter(markdown: string): FrontMatter | null {
  const open = /^---\r?\n/.exec(markdown)
  if (!open) return null
  const close = /^(?:---|\.\.\.)[ \t]*$/m
  const rest = markdown.slice(open[0].length)
  const at = close.exec(rest)
  if (!at) return null
  const end = open[0].length + at.index + at[0].length
  const properties: NoteProperty[] = []
  for (const line of rest.slice(0, at.index).split(/\r?\n/)) {
    const item = /^\s+-\s*(.*)$/.exec(line)
    const last = properties[properties.length - 1]
    if (item && last) {
      last.value = [...(Array.isArray(last.value) ? last.value : []), scalar(item[1])]
      continue
    }
    const pair = /^("(?:\\.|[^"\\])*"|'(?:''|[^'])*'|[^\s#:][^:]*):(?:\s+(.*))?$/.exec(line)
    if (!pair) continue
    const value = (pair[2] ?? '').trim()
    properties.push({ key: scalar(pair[1]), value: /^\[.*\]$/.test(value) ? value.slice(1, -1).split(',').map(scalar).filter(Boolean) : scalar(value) })
  }
  return { properties, end, bodyStart: end + (/^\r?\n/.exec(markdown.slice(end))?.[0].length ?? 0) }
}
