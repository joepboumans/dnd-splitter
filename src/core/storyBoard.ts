import { rewriteLinks } from './noteLinks'

/** The text of a Story Board: a `.canvas` file in the Notes folder, in the JSON Canvas 1.0 format (ADR-0042). */

// shortcut: a string with millions of escapes (3 million still works) overflows the match; scan it by hand if a board ever holds one.
/** A string in JSON text, with the `:` after it when it is a key. */
const STRING = /"[^"\\]*(?:\\.[^"\\]*)*"(\s*:)?/g

/** Where a node of each type names a file: by its path, or in the links of its Markdown. */
const FILE_KEY = new Map([['file', 'file'], ['group', 'background'], ['text', 'text']])

/**
 * The board at `fromPath` with its paths, and the links in its text cards, rewritten after the files in `moves` (old
 * path to new path) moved, as `rewriteLinks` does for a Note. Only the strings that change are replaced, so the rest of
 * the file stays as it was; an empty or damaged board stays as it is.
 */
export function rewriteBoardPaths(board: string, fromPath: string, paths: readonly string[], moves: ReadonlyMap<string, string>): string {
  const nodes = nodesOf(board)
  // The same nodes, but with each string replaced by where it starts in the text.
  const starts = nodesOf(board.replace(STRING, (string, colon, start) => (colon ? string : start)))
  const changed = new Map<number, string>()
  for (const [i, node] of nodes.entries()) {
    const key = FILE_KEY.get(node?.type)
    if (!key || typeof node[key] !== 'string') continue
    const old = node[key]
    const now = key === 'text' ? rewriteLinks(old, fromPath, paths, moves) : (moves.get(old) ?? old)
    if (now !== old) changed.set(starts[i][key], now)
  }
  return board.replace(STRING, (string, _colon, start) => (changed.has(start) ? JSON.stringify(changed.get(start)) : string))
}

/** The nodes in a board's text; none when it is empty or damaged. */
function nodesOf(board: string) {
  try {
    const { nodes } = JSON.parse(board)
    return Array.isArray(nodes) ? nodes : []
  } catch {
    return []
  }
}
