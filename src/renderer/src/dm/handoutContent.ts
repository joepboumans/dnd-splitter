// What a Handout shows (#319), read from the Notes folder through the main process: bytes and HTML, never paths.
import { resolveLibraryRef, type LibraryEntry } from '../../../core/libraryRefs'
import { isImagePath, parseLinks } from '../../../core/noteLinks'
import type { HandoutContent } from '../../../core/types'
import { api } from '../api'
import { sanitizeHandoutHtml } from '../render/handoutHtml'
import { renderNoteWithEmbeds } from './noteRender'

/**
 * The image, or the Note rendered with its Embeds and cut down to plain formatting (an image that cannot be read left
 * out); null when it is not there. `files` is every path it read, to watch for changes. Library references (#327) resolve
 * against `library`, an embedded Stat Block adding its AC and HP with `stats`; `statBlock` tells whether one is embedded.
 */
export async function readHandoutContent(
  path: string,
  paths: readonly string[],
  library: readonly LibraryEntry[] = [],
  stats = false,
): Promise<{ content: HandoutContent | null; files: string[]; statBlock?: boolean }> {
  if (!paths.includes(path)) return { content: null, files: [] }
  if (isImagePath(path)) {
    const r = await api.readNoteFile(path)
    return { content: r.ok ? { html: null, images: [r.value] } : null, files: [path] }
  }
  const note = await api.readNote(path)
  if (!note.ok) return { content: null, files: [path] }
  const notes = [path]
  const texts = [note.value]
  const readEmbedded = (p: string) => (notes.push(p), api.readNote(p).then((r) => (r.ok ? (texts.push(r.value), r.value) : null)))
  const rendered = await renderNoteWithEmbeds(note.value, path, paths, readEmbedded, { library, stats })
  // shortcut: an embedded Note's Stat Block counts even past the Embed depth limit; fine unless a DM nests that deep.
  const statBlock = texts.some((t) => parseLinks(t).some((l) => l.kind === 'library' && l.embed && resolveLibraryRef(l.target, library)?.kind === 'Stat Block'))
  const embedded: string[] = []
  sanitizeHandoutHtml(rendered, (file) => embedded.push(file))
  const files = [...new Set(embedded)]
  const bytes = await Promise.all(files.map((file) => api.readNoteFile(file).then((r) => (r.ok ? r.value : null))))
  const read = files.filter((_, i) => bytes[i])
  const html = sanitizeHandoutHtml(rendered, (file) => (read.includes(file) ? read.indexOf(file) : null))
  return { content: { html, images: bytes.filter((b): b is Uint8Array => !!b) }, files: [...new Set(notes), ...files], statBlock }
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i])

export function sameContent(a: HandoutContent | null, b: HandoutContent | null): boolean {
  if (!a || !b) return a === b
  return a.html === b.html && a.images.length === b.images.length && a.images.every((x, i) => sameBytes(x, b.images[i]))
}
