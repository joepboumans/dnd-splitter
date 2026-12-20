// What a Handout shows (#319), read from the Notes folder through the main process: bytes and HTML, never paths.
import { isImagePath } from '../../../core/noteLinks'
import type { HandoutContent } from '../../../core/types'
import { api } from '../api'
import { sanitizeHandoutHtml } from '../render/handoutHtml'
import { renderNoteWithEmbeds } from './noteRender'

/** The image, or the Note rendered with its Embeds and cut down to plain formatting; null when it is not there. */
export async function readHandoutContent(path: string, paths: readonly string[]): Promise<HandoutContent | null> {
  if (!paths.includes(path)) return null
  if (isImagePath(path)) {
    const r = await api.readNoteFile(path)
    return r.ok ? { html: null, images: [r.value] } : null
  }
  const note = await api.readNote(path)
  if (!note.ok) return null
  const rendered = await renderNoteWithEmbeds(note.value, path, paths, (p) => api.readNote(p).then((r) => (r.ok ? r.value : null)))
  const files: string[] = []
  const html = sanitizeHandoutHtml(rendered, (file) => (files.includes(file) ? files.indexOf(file) : files.push(file) - 1))
  const images = await Promise.all(files.map((file) => api.readNoteFile(file).then((r) => (r.ok ? r.value : new Uint8Array()))))
  return { html, images }
}

const sameBytes = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i])

export function sameContent(a: HandoutContent | null, b: HandoutContent | null): boolean {
  if (!a || !b) return a === b
  return a.html === b.html && a.images.length === b.images.length && a.images.every((x, i) => sameBytes(x, b.images[i]))
}
