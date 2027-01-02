import { Marked, type Tokens } from 'marked'
import { embedStatus, noteSection, parseFrontMatter, type NoteProperty } from '../../../core/noteEmbeds'
import { resolveLibraryRef, type LibraryEntry } from '../../../core/libraryRefs'
import { linkKind, parseLinks, resolveLink, shownTarget, WIKILINK, type NoteLink } from '../../../core/noteLinks'
import { libraryCardHtml } from './libraryCard'
import { shownName } from './noteFiles'

const SCHEME = /^[a-z][a-z0-9+.-]*:/i
const WIKILINK_AT_START = new RegExp(`^${WIKILINK.source}`)

const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function decode(text: string): string {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/**
 * Where a link in a rendered Note goes: `data-note` (and `data-heading`) on a link to a Note or file in the Notes
 * folder, `data-file` on an image to load from it. A missing target is shown as a `note-missing` span.
 */
function linkHtml(resolved: string | null, heading: string | undefined, html: string, missing: string): string {
  if (resolved === null) return `<span class="note-missing" title="${escape(missing)}">${html}</span>`
  return `<a href="#" data-note="${escape(resolved)}"${heading ? ` data-heading="${escape(heading)}"` : ''}>${html}</a>`
}

export const imageHtml = (path: string, alt: string) => `<img data-file="${escape(path)}" alt="${escape(alt)}">`

/** Reads Notes for Embeds: the text, null when it cannot be read, undefined while it loads. */
export interface EmbedSource {
  read: (path: string) => string | null | undefined
  /** The Note being rendered and the Embeds it sits in; left out for the Note itself. */
  shown?: readonly string[]
  /** For a Handout: a missing Embed is left out, as players cannot create it. */
  handout?: boolean
  /** What Library references (#327) resolve against; without it each shows as not in the Library. */
  library?: readonly LibraryEntry[]
  /** For a Handout with Show HP and AC (#327): an embedded Stat Block adds its AC and HP. */
  stats?: boolean
}

/** A Library reference (#327): a link to its item, its card for an Embed, or "Not in Library" (left out of a Handout). */
export function libraryHtml(link: NoteLink, source: EmbedSource | undefined): string {
  const entry = resolveLibraryRef(link.target, source?.library ?? [])
  const shown = escape(link.alias ?? entry?.name ?? link.target)
  const handout = !!source?.handout
  if (!link.embed) {
    if (handout) return shown
    return entry ? `<a href="#" data-library="${escape(`${entry.kind}:${entry.id}`)}">${shown}</a>` : `<span class="note-missing" title="Not in Library">${shown}</span>`
  }
  if (!entry) return handout ? '' : `<div class="note-embed note-embed-missing"><p>Not in Library: @${escape(link.target)}</p></div>`
  return `<div class="note-embed note-library-embed">${libraryCardHtml(entry, handout ? (source?.stats ? 'players+stats' : 'players') : 'full')}</div>`
}

/** Whether an embed `![[…]]` shows a Note (rather than an image or other file). */
export const embedsNote = (link: Pick<NoteLink, 'target'>, resolved: string | null): boolean => linkKind(link, resolved) === 'Note'

/** Whether an embed `![[…]]` reads as a link that opens its file, as the app can't show that in place: a Story Board (#531), a PDF (#369). */
export const embedIsLink = (link: Pick<NoteLink, 'kind' | 'target'>, resolved: string | null): boolean => link.kind === 'wiki' && ['Story Board', 'File'].includes(linkKind(link, resolved))

/** Where Create puts a missing Note a link in `fromPath` names: next to it, or the path the link gives. */
export const newNotePath = (target: string, fromPath: string) => `${target.includes('/') ? '' : fromPath.slice(0, fromPath.lastIndexOf('/') + 1)}${target.replace(/^\/+/, '')}.md`

/** A Note's properties as a small table. */
export const propertiesHtml = (properties: readonly NoteProperty[]) =>
  properties.length
    ? `<table class="note-properties"><tbody>${properties.map(({ key, value }) => `<tr><th>${escape(key)}</th><td>${escape(Array.isArray(value) ? value.join(', ') : value)}</td></tr>`).join('')}</tbody></table>\n`
    : ''

/** The framed block of an Embed of a Note (or its section) at `resolved`, null when missing, as HTML. */
export function embedHtml(link: NoteLink, resolved: string | null, fromPath: string, paths: readonly string[], source: EmbedSource): string {
  if (resolved === null) {
    if (source.handout) return ''
    return `<div class="note-embed note-embed-missing"><p>Not found: ${escape(link.target)} <button data-create="${escape(newNotePath(link.target, fromPath))}">Create</button></p></div>`
  }
  const shown = source.shown ?? [fromPath]
  const key = resolved + (link.heading ? `#${link.heading}` : '')
  const name = escape(link.alias ?? shownName(resolved) + (link.heading ? ` › ${link.heading}` : ''))
  const status = embedStatus(key, shown)
  const title = `<a href="#" data-note="${escape(resolved)}"${link.heading ? ` data-heading="${escape(link.heading)}"` : ''}>${name}</a>`
  if (status === 'too deep') return title
  const frame = (body: string) => `<div class="note-embed"><p class="note-embed-title">${title}</p>${body}</div>`
  if (status === 'loop') return frame('<p class="note-embed-note">already shown above</p>')
  const text = source.read(resolved)
  if (text === undefined) return frame('<p class="note-embed-note">Loading…</p>')
  if (text === null) return frame('<p class="note-embed-note">Cannot read this Note</p>')
  const fm = parseFrontMatter(text)
  const body = fm ? text.slice(fm.bodyStart) : text
  const section = link.heading ? noteSection(body, link.heading) : body
  if (section === null) return frame(`<p class="note-embed-note">No heading ${escape(link.heading!)} in it</p>`)
  return frame(renderNote(section, resolved, paths, { ...source, shown: [...shown, key] }))
}

/**
 * A Note's Markdown as HTML for a Note view (#272): wikilinks and Markdown links resolve inside the Notes folder
 * (`paths` is every file in it), images in it are left for the view to load, and raw HTML is shown as text. With
 * `embeds`, Embeds of Notes show framed (#312); the Note's own properties show as a table at the top. A Handout has no
 * link to a Story Board, nor its text (#531).
 */
export function renderNote(markdown: string, fromPath: string, paths: readonly string[], embeds?: EmbedSource): string {
  const fm = parseFrontMatter(markdown)
  /** Whether a link is to leave out: nothing of the DM's story is for players. */
  const leftOut = (link: Pick<NoteLink, 'target'>, resolved: string | null) => !!embeds?.handout && linkKind(link, resolved) === 'Story Board'
  // Properties show as written, links included. Links are left out before they are read, as that takes the brackets of an unquoted `[[…]]` for a list's.
  const front = fm && !embeds?.shown ? markdown.slice(0, fm.end) : ''
  const shownFront = parseLinks(front)
    .filter((link) => leftOut(link, resolveLink(link, fromPath, paths)))
    // In a list, `parseLinks` starts a Markdown link at the list's own `[`.
    .reduce((text, link) => text.replace(/!?\[[^[\]]*\]\([^)]*\)$/.exec(link.text)?.[0] ?? link.text, ''), front)
  const top = propertiesHtml(parseFrontMatter(shownFront)?.properties ?? [])
  const toFile = (link: Pick<NoteLink, 'target' | 'heading'>, resolved: string | null, html: string, missing: string) => (leftOut(link, resolved) ? '' : linkHtml(resolved, link.heading, html, missing))
  const marked = new Marked({
    gfm: true,
    extensions: [
      {
        name: 'wikilink',
        level: 'inline',
        start(src: string) {
          const at = src.indexOf('[[')
          return at < 0 ? undefined : at > 0 && src[at - 1] === '!' ? at - 1 : at
        },
        tokenizer(src: string) {
          const match = WIKILINK_AT_START.exec(src)
          if (!match) return undefined
          return { type: 'wikilink', raw: match[0], link: parseLinks(match[0])[0] }
        },
        renderer(token) {
          const link = (token as unknown as { link: NoteLink }).link
          if (link.kind === 'library') return libraryHtml(link, embeds)
          const resolved = resolveLink(link, fromPath, paths)
          const kind = linkKind(link, resolved)
          const target = shownTarget(link, resolved)
          const shown = link.alias ?? (target ? target + (link.heading ? ` > ${link.heading}` : '') : (link.heading ?? ''))
          if (link.embed && resolved && kind === 'Image') return imageHtml(resolved, link.alias ?? link.target)
          if (link.embed && embeds && embedsNote(link, resolved)) return embedHtml(link, resolved, fromPath, paths, embeds)
          return toFile(link, resolved, escape(shown), `No ${kind === 'Story Board' ? kind : 'Note'} named ${target}`)
        },
      },
    ],
    renderer: {
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return escape(text)
      },
      link({ href, tokens }: Tokens.Link) {
        const html = this.parser.parseInline(tokens)
        // shortcut: web links show as text, since the DM View cannot open a browser; add an open-in-browser call if DMs ask.
        if (SCHEME.test(href)) return `<span class="note-external" title="${escape(href)}">${html}</span>`
        const hash = href.indexOf('#')
        const target = decode(hash < 0 ? href : href.slice(0, hash))
        const heading = hash < 0 ? undefined : decode(href.slice(hash + 1))
        return toFile({ target, heading }, resolveLink({ kind: 'markdown', target }, fromPath, paths), html, `No file ${target}`)
      },
      image({ href, text }: Tokens.Image) {
        if (SCHEME.test(href)) return escape(text)
        const target = decode(href)
        const resolved = resolveLink({ kind: 'markdown', target }, fromPath, paths)
        if (linkKind({ target }, resolved) === 'Story Board') return toFile({ target }, resolved, escape(text), `No file ${target}`)
        return resolved ? imageHtml(resolved, text) : escape(text)
      },
    },
  })
  return top + marked.parse(fm ? markdown.slice(fm.bodyStart) : markdown, { async: false })
}

/** `renderNote` with every Note its Embeds show read first through `readNote`, for a Handout; `references` resolves its Library references. */
export async function renderNoteWithEmbeds(
  markdown: string,
  fromPath: string,
  paths: readonly string[],
  readNote: (path: string) => Promise<string | null>,
  references: Pick<EmbedSource, 'library' | 'stats'> = {},
): Promise<string> {
  const texts = new Map<string, string | null>()
  // Each round reads the Notes the last one found missing; the depth limit ends it.
  for (;;) {
    const missing = new Set<string>()
    const html = renderNote(markdown, fromPath, paths, { read: (p) => (texts.has(p) ? texts.get(p) : void missing.add(p)), handout: true, ...references })
    if (!missing.size) return html
    await Promise.all([...missing].map(async (p) => texts.set(p, await readNote(p))))
  }
}
