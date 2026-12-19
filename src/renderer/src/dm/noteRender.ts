import { Marked, type Tokens } from 'marked'
import { parseLinks, resolveLink, type NoteLink } from '../../../core/noteLinks'

const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)$/i
const SCHEME = /^[a-z][a-z0-9+.-]*:/i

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

const imageHtml = (path: string, alt: string) => `<img data-file="${escape(path)}" alt="${escape(alt)}">`

/**
 * A Note's Markdown as HTML for the Notes drawer (#272): wikilinks and Markdown links resolve inside the Notes folder
 * (`paths` is every file in it), images in it are left for the drawer to load, and raw HTML is shown as text.
 */
export function renderNote(markdown: string, fromPath: string, paths: readonly string[]): string {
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
          const match = /^!?\[\[[^\]]*?\]\]/.exec(src)
          if (!match) return undefined
          return { type: 'wikilink', raw: match[0], link: parseLinks(match[0])[0] }
        },
        renderer(token) {
          const link = (token as unknown as { link: NoteLink }).link
          const resolved = resolveLink(link, fromPath, paths)
          const shown = link.alias ?? (link.target ? link.target + (link.heading ? ` > ${link.heading}` : '') : (link.heading ?? ''))
          if (link.embed && resolved && IMAGE.test(resolved)) return imageHtml(resolved, link.alias ?? link.target)
          return linkHtml(resolved, link.heading, escape(shown), `No Note named ${link.target}`)
        },
      },
    ],
    renderer: {
      html({ text }: Tokens.HTML | Tokens.Tag) {
        return escape(text)
      },
      link({ href, tokens }: Tokens.Link) {
        const html = this.parser.parseInline(tokens)
        // shortcut: web links show as text, since the drawer cannot open a browser; add an open-in-browser call if DMs ask.
        if (SCHEME.test(href)) return `<span class="note-external" title="${escape(href)}">${html}</span>`
        const hash = href.indexOf('#')
        const target = decode(hash < 0 ? href : href.slice(0, hash))
        const heading = hash < 0 ? undefined : decode(href.slice(hash + 1))
        return linkHtml(resolveLink({ kind: 'markdown', target }, fromPath, paths), heading, html, `No file ${target}`)
      },
      image({ href, text }: Tokens.Image) {
        const resolved = SCHEME.test(href) ? null : resolveLink({ kind: 'markdown', target: decode(href) }, fromPath, paths)
        return resolved ? imageHtml(resolved, text) : escape(text)
      },
    },
  })
  return marked.parse(markdown, { async: false })
}
