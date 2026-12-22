import { isImagePath, resolveLink } from '../../../core/noteLinks'
import { nameOf } from './noteFiles'

/**
 * The link a dropped or pasted file gets in the Note at `from` (#326): `![[…]]` for an image, `[[…]]` for anything else,
 * by name when that finds it among `paths` (which hold it), else by its path; a Note without `.md`.
 */
export function fileLink(path: string, from: string, paths: readonly string[]): string {
  const written = path.replace(/\.md$/i, '')
  const target = resolveLink({ kind: 'wiki', target: nameOf(written) }, from, paths) === path ? nameOf(written) : written
  return `${isImagePath(path) ? '!' : ''}[[${target}]]`
}

/** The text that inserts `links` after `before` (the text up to where they go): a space between them, and one before when the text there isn't. */
export function linksText(links: readonly string[], before: string): string {
  return (before && !/\s$/.test(before) ? ' ' : '') + links.join(' ')
}

const IMAGE_EXTENSIONS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }

/** Obsidian's name for a pasted image: `Pasted image YYYYMMDDHHmmss.png`, in local time, with the extension of its MIME `type`. */
export function pastedImageName(at: Date, type: string): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `Pasted image ${at.getFullYear()}${two(at.getMonth() + 1)}${two(at.getDate())}${two(at.getHours())}${two(at.getMinutes())}${two(at.getSeconds())}.${IMAGE_EXTENSIONS[type] ?? 'png'}`
}
