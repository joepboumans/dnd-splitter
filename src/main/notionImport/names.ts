import { linkSafeName } from '../../core/linkSafeName'

/** A file or folder name in an export, without extension: `Title <32-hex id>`. The id is the page's own (#274). */
export function splitId(name: string): { title: string; id: string | null } {
  const match = /^(?:(.*) )?([0-9a-f]{32})$/.exec(name)
  return match ? { title: match[1] ?? '', id: match[2] } : { title: name, id: null }
}

/** The id of the page an export's file holds, or null when it is not a page. */
export const pageId = (path: string): string | null => (path.endsWith('.md') ? splitId(path.slice(path.lastIndexOf('/') + 1, -'.md'.length)).id : null)

/** The id of the database whose table an export's file is, `Title <id>.csv` (its current view) or `Title <id>_all.csv`; else null. */
export const databaseId = (path: string): string | null =>
  path.endsWith('.csv') ? splitId(path.slice(path.lastIndexOf('/') + 1).replace(/(?:_all)?\.csv$/, '')).id : null

/**
 * A title as a name a `[[link]]` and every computer can hold: Notion's percent-encoded non-ASCII letters decoded,
 * without the characters Windows refuses, and never hidden (a leading dot) or a device name such as `CON`.
 */
export function cleanName(title: string): string {
  const name = linkSafeName(decodeLetters(title).normalize('NFC'))
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, '')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '')
  return name.replace(/^(con|prn|aux|nul|com\d|lpt\d)(?=\.|$)/i, '$1_') || 'Untitled'
}

/** Only bytes from 0x80 up, which Notion encodes: a `%25` or `%20` may be the DM's own text. */
export function decodeLetters(text: string): string {
  return text.replace(/(?:%[89a-f][0-9a-f])+/gi, (run) => {
    try {
      return decodeURIComponent(run)
    } catch {
      return run
    }
  })
}
