import { linkSafeName } from '../../core/linkSafeName'

/** A file or folder name in an export, without extension: `Title <32-hex id>`. The id is the page's own (#274). */
export function splitId(name: string): { title: string; id: string | null } {
  const match = /^(?:(.*) )?([0-9a-f]{32})$/.exec(name)
  return match ? { title: match[1] ?? '', id: match[2] } : { title: name, id: null }
}

/** The pattern of what follows `Title <id>` in the name of a page's or database's file. */
export const FILE_SUFFIX = String.raw`(?:\.md|(?:_all)?\.csv)`
const SUFFIX_AT_END = new RegExp(`${FILE_SUFFIX}$`)
export const withoutSuffix = (name: string) => name.replace(SUFFIX_AT_END, '')

/** The title and id of the page or database an export's file is of. */
export const splitPath = (path: string) => splitId(withoutSuffix(path.slice(path.lastIndexOf('/') + 1)))

/** The id of the page an export's file holds, or null when it is not a page. */
export const pageId = (path: string): string | null => (path.endsWith('.md') ? splitPath(path).id : null)

/** The id of the database whose table an export's file is, `Title <id>.csv` (its current view) or `Title <id>_all.csv`; else null. */
export const databaseId = (path: string): string | null => (path.endsWith('.csv') ? splitPath(path).id : null)

/** Windows and macOS see `Goblin` and `goblin` as one file, and macOS both ways to write `é`. */
export const nameKey = (name: string) => name.normalize('NFC').toLowerCase()

/** `stem` + `ext`, or `stem (2)` + `ext`… when `taken`, which holds each name's `nameKey`, has it; takes it. */
export function freeName(stem: string, ext: string, taken: Set<string>): string {
  let name = stem + ext
  for (let n = 2; taken.has(nameKey(name)); n++) name = `${stem} (${n})${ext}`
  taken.add(nameKey(name))
  return name
}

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
