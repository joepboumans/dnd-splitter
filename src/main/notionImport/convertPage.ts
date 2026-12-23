import { posix } from 'node:path'
import { isImagePath } from '../../core/noteLinks'
import type { LinkTargets } from './linkTargets'
import { cleanName, FILE_SUFFIX, splitId } from './names'

/**
 * Step 3: the Markdown of the page at `exportPath`, as Notion exported it, as the text of its Note. Links to pages and
 * files of the export become `[[…]]` and `![[…]]`, `<aside>` callouts become `> [!note]`; code and other HTML (toggles
 * and synced blocks too) stay as exported.
 */
export function convertPage(markdown: string, exportPath: string, targets: LinkTargets): string {
  const folder = posix.dirname(exportPath)
  return convertCallouts(markdown, (line) => convertLinks(line, folder, targets))
}

/** What opens a fenced code block, also in a quote or as a list item's first line; and what ends one. */
const FENCE = /^[\s>]*(?:(?:[-*+]|\d+[.)])\s+)?(`{3,}(?!.*`)|~{3,})/
const FENCE_END = /^[\s>]*(`{3,}|~{3,})\s*$/
const ASIDE = /^([ \t]*)(<aside\b[^>]*>)(.*)$/
const ASIDE_END = /^(.*)<\/aside>\s*$/
/** An emoji on its own at the start of a line: a flag, a keycap, or a pictograph with its modifiers and joined parts. */
const EMOJI = /^\s*((?:\p{RI}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}(?:\uFE0F|\p{EMod}|\u200D\p{Extended_Pictographic}|[\u{E0020}-\u{E007F}])*))(?:\s+|$)/u

/** The lines of the page, or of an `<aside>` not closed yet. */
interface Block {
  indent: string
  /** The `<aside>` tag as exported, with its indent. */
  tag: string
  /** Whether the first line stood on the same line as the tag. */
  inline: boolean
  lines: string[]
  /** Whether the last line is a callout's, which text right under it would join. */
  afterCallout: boolean
}

/** The page with each `<aside>` as a callout, and `convertLine` done to every line outside code. */
function convertCallouts(markdown: string, convertLine: (line: string) => string): string {
  const block = (indent = '', tag = '', inline = false): Block => ({ indent, tag, inline, lines: [], afterCallout: false })
  const open = [block()]
  const push = (...lines: string[]) => {
    const to = open.at(-1)!
    if (to.afterCallout && lines[0].trim()) to.lines.push('')
    to.afterCallout = false
    to.lines.push(...lines)
  }
  let fence: string | null = null
  for (const line of markdown.split(/\r?\n/)) {
    if (fence) {
      push(line)
      if (FENCE_END.exec(line)?.[1].startsWith(fence)) fence = null
      continue
    }
    fence = FENCE.exec(line)?.[1] ?? null
    if (fence) {
      push(line)
      continue
    }
    const aside = ASIDE.exec(line)
    if (aside) open.push(block(aside[1], aside[1] + aside[2], !!aside[3].trim()))
    const rest = aside ? aside[3] : line
    const end = open.length > 1 ? ASIDE_END.exec(rest) : null
    const text = end ? end[1] : rest
    if (end || aside ? text.trim() : true) push(convertLine(text))
    if (end) {
      const callout = calloutLines(open.pop()!)
      push(...callout)
      open.at(-1)!.afterCallout = true
    }
  }
  // An <aside> that never ends stays as exported.
  while (open.length > 1) {
    const { tag, inline, lines } = open.pop()!
    if (inline) push(tag + lines[0], ...lines.slice(1))
    else push(tag, ...lines)
  }
  return open[0].lines.join('\n')
}

function calloutLines({ indent, lines }: Block): string[] {
  const body = lines.map((l) => (l.startsWith(indent) ? l.slice(indent.length) : l.trimStart()))
  const dropBlank = () => {
    while (body.length && !body[0].trim()) body.shift()
  }
  dropBlank()
  while (body.length && !body.at(-1)!.trim()) body.pop()
  const emoji = EMOJI.exec(body[0] ?? '')
  if (emoji) {
    body[0] = body[0].slice(emoji[0].length)
    dropBlank()
  }
  return [`> [!note]${emoji ? ` ${emoji[1]}` : ''}`, ...body.map((l) => (l.trim() ? `> ${l}` : '>'))].map((l) => indent + l)
}

/** One line with its Markdown links converted, outside inline code. Read in one pass, so links inside links work. */
function convertLinks(line: string, folder: string, targets: LinkTargets, inTable = line.trimStart().startsWith('|')): string {
  /** The brackets open here, each with the text read since. */
  const open: { bracket: string; text: string }[] = [{ bracket: '', text: '' }]
  const add = (text: string) => (open.at(-1)!.text += text)
  for (let at = 0; at < line.length; ) {
    const char = line[at]
    if (char === '\\') {
      add(line.slice(at, at + 2))
      at += 2
    } else if (char === '`') {
      const ticks = /^`+/.exec(line.slice(at))![0]
      const code = new RegExp(`(?<!\`)${ticks}(?!\`)`, 'g')
      code.lastIndex = at + ticks.length
      const end = code.exec(line) ? code.lastIndex : at + ticks.length
      add(line.slice(at, end))
      at = end
    } else if (char === '[' || (char === '!' && line[at + 1] === '[')) {
      const bracket = char === '[' ? '[' : '!['
      open.push({ bracket, text: '' })
      at += bracket.length
    } else if (char === ']' && open.length > 1) {
      const { bracket, text } = open.pop()!
      const image = bracket === '!['
      const link = line[at + 1] === '(' ? readLink(line, at + 2, (href) => findTarget(href, image, folder, targets)) : null
      if (!link || link.target === 'keep') {
        // The address goes along unread: brackets and ticks in it are its own.
        const end = link ? link.end : at + 1
        add(bracket + text + line.slice(at, end))
        at = end
      } else {
        add(link.target ? wikilink(link.target, text, exportName(link.href), inTable) : text || exportName(link.href))
        at = link.end
      }
    } else {
      add(char)
      at++
    }
  }
  return open.map((o) => o.bracket + o.text).join('')
}

/** How Notion writes a relation or page mention outside a page's text: this after the page's title. */
const MENTION = new RegExp(String.raw` \((\S*[0-9a-f]{32}${FILE_SUFFIX}?(?:\?[^\s)]*)?)\)`, 'g')

/**
 * A database property's value, on one line, with its links converted: Markdown links, `Title (address)` for a relation,
 * and the bare address of a page or file. Its `|` are not escaped for a table.
 */
export function convertValue(value: string, folder: string, targets: LinkTargets): string {
  const text = convertLinks(value, folder, targets, false)
  let out = ''
  let at = 0
  for (const mention of text.matchAll(MENTION)) {
    const [between, title] = /^((?:, *)?)(.*)$/.exec(text.slice(at, mention.index))!.slice(1)
    const target = findTarget(mention[1], false, folder, targets)
    at = mention.index + mention[0].length
    if (target === 'keep') out += between + title + mention[0]
    else if (!target) out += between + title
    else {
      // Words may stand in front of the title.
      const name = target.name.slice(target.name.lastIndexOf('/') + 1)
      const own = title.endsWith(` ${name}`) ? name : title
      out += between + title.slice(0, title.length - own.length) + wikilink(target, own, '', false)
    }
  }
  if (at || text !== value) return out + text.slice(at)
  return value
    .split(', ')
    .map((part) => {
      const target = /^\S+$/.test(part) ? findTarget(part, false, folder, targets) : null
      return target && target !== 'keep' ? wikilink(target, '', '', false) : part
    })
    .join(', ')
}

/** What a link points at: a Note or file of this import by its name in a link, nothing in it (null), or `keep` for a web address. */
type Target = { name: string; embed: boolean } | 'keep' | null

const WEB = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i
const NOTION = /^https?:\/\/(?:[\w-]+\.)*notion\.(?:so|site|com)\//i
/** The id a page's or database's address ends in: `Title <id>.md`, `Title <id>_all.csv`, or `Title-<id>` on the web. */
const PAGE_ID = new RegExp(String.raw`(?:^|[ /-])([0-9a-f]{32})${FILE_SUFFIX}?(?:[?#].*)?$`)

function findTarget(href: string, image: boolean, folder: string, targets: LinkTargets): Target {
  const web = WEB.test(href)
  if (href.startsWith('#') || (web && !NOTION.test(href))) return 'keep'
  const address = decode(href)
  const id = image ? undefined : PAGE_ID.exec(address)?.[1]
  const note = id && targets.note(id)
  if (note) return { name: note, embed: false }
  if (web) return 'keep'
  const file = targets.file(posix.join(folder, address))
  return file ? { name: file, embed: true } : null
}

function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

interface ReadLink {
  href: string
  target: Target
  /** Where the link ends in the line, after its `)`. */
  end: number
}

/** Longer addresses are images written into the page itself (`data:`), and stay. */
const LONGEST_ADDRESS = 8000

/**
 * The address that starts at `start`, just after `](`. Notion does not always encode brackets in it, so when the address
 * up to the `)` Markdown would end it at leads nowhere, a later `)` that makes it lead somewhere is taken.
 */
function readLink(line: string, start: number, find: (href: string) => Target): ReadLink | null {
  const rest = line.slice(start, start + LONGEST_ADDRESS)
  const angled = /^<([^<>]*)>(?:\s+"[^"]*")?\)/.exec(rest)
  if (angled) return { href: angled[1], target: find(angled[1]), end: start + angled[0].length }
  const run = /^\S*/.exec(rest)![0]
  let first: ReadLink | null = null
  const ends: number[] = []
  let depth = 0
  for (let i = 0; i < run.length; i++) {
    if (run[i] === '\\') i++
    else if (run[i] === '(') depth++
    else if (run[i] === ')') {
      if (depth-- === 0 && !first) {
        first = { href: run.slice(0, i), target: find(run.slice(0, i)), end: start + i + 1 }
        if (first.target) return first
      } else if (ends.length < 20) ends.push(i)
    }
  }
  const titled = first ? null : /^\s+"[^"]*"\)/.exec(rest.slice(run.length))
  if (titled) return { href: run, target: find(run), end: start + run.length + titled[0].length }
  for (const i of ends) {
    const target = find(run.slice(0, i))
    if (target && target !== 'keep') return { href: run.slice(0, i), target, end: start + i + 1 }
  }
  return first
}

/**
 * The `[[…]]` for a link with `text`, which it keeps when that says something else than the target's name; for a file,
 * its name in the export (`exported`) says nothing else either.
 */
function wikilink({ name, embed }: { name: string; embed: boolean }, text: string, exported: string, inTable: boolean): string {
  const bang = embed ? '!' : ''
  // An image inside the link can't be a wikilink's text, so it goes in front.
  if (text.includes('[[')) return `${text} ${bang}[[${name}]]`
  const plain = plainText(text)
  const title = name.slice(name.lastIndexOf('/') + 1)
  const names = embed ? [title, cleanName(exported)] : [title]
  // An image's text is only read out, so its name without extension says nothing new either.
  if (isImagePath(name)) names.push(...names.map((n) => n.replace(/\.[^.]*$/, '')))
  const own = plain && !names.includes(cleanName(plain))
  const alias = own ? `|${plain.replaceAll('[', '(').replaceAll(']', ')')}` : ''
  return `${bang}[[${name}${inTable ? alias.replaceAll('|', '\\|') : alias}]]`
}

/** Link text without its Markdown marks, as a wikilink shows its text as it is. */
const plainText = (markdown: string) =>
  markdown
    .replace(/(?<!\\)(?:\*\*|~~|`)/g, '')
    .replace(/(?<!\\)([*_])(.+?)(?<!\\)\1/g, (all, mark: string, inner: string) => (mark === '_' ? all : inner))
    .replace(/^_(.+)_$/, '$1')
    .replace(/\\([^\w\s])/g, '$1')
    .trim()

/** The name of a link's target in the export, without its id. */
const exportName = (href: string) => splitId(posix.basename(decode(href)).replace(/\.(?:md|csv)$/, '')).title
