import { parseLinks, rewriteLinks } from './noteLinks'
import type { Point } from './types'

/** The text of a Story Board: a `.canvas` file in the Notes folder, in the JSON Canvas 1.0 format (ADR-0042). */

export const BOARD_SIDES = ['top', 'right', 'bottom', 'left'] as const
export type BoardSide = (typeof BOARD_SIDES)[number]

/** Where a card or Frame lies on its board, in the board's own units: pixels at 100%. */
export interface BoardBox {
  id: string
  x: number
  y: number
  width: number
  height: number
  /** One of the format's six, `1` to `6`, whose tones the Theme gives, or a hex colour of another app's own. */
  colour?: string
}

/** A file in the Notes folder, pointed at a heading or not; a text of the card's own, in Markdown; or a web page. */
export type BoardCard = BoardBox & ({ type: 'file'; path: string; heading?: string } | { type: 'text'; text: string } | { type: 'link'; url: string })

export interface BoardFrame extends BoardBox {
  title: string
}

/** Where a line starts or ends: at which card or Frame, and at which side if the file says so. */
interface BoardLineEnd {
  id: string
  side?: BoardSide
  arrow: boolean
}

export interface BoardLine {
  id: string
  from: BoardLineEnd
  to: BoardLineEnd
  text: string
  colour?: string
}

/** What is on a board and can be drawn, each list in the file's order: of two cards that overlap, the later lies on top. */
export interface StoryBoard {
  cards: BoardCard[]
  frames: BoardFrame[]
  lines: BoardLine[]
}

/** Reads a board's text; null when the file is damaged. What the format or the app does not know is left out here and stays in the file. */
export function readBoard(text: string): StoryBoard | null {
  const file = parsed(text)
  if (!file) return null
  const [cards, frames]: [BoardCard[], BoardFrame[]] = [[], []]
  const ids = new Set<string>()
  for (const node of file.nodes) {
    const box = boxOf(node)
    if (!box || ids.has(box.id)) continue
    if (node.type === 'file' && typeof node.file === 'string') cards.push({ ...box, type: 'file', path: node.file, ...headingOf(node.subpath) })
    else if (node.type === 'text' && typeof node.text === 'string') cards.push({ ...box, type: 'text', text: node.text })
    else if (node.type === 'link' && typeof node.url === 'string') cards.push({ ...box, type: 'link', url: node.url })
    else if (node.type === 'group') frames.push({ ...box, title: textOf(node.label) })
    else continue
    ids.add(box.id)
  }
  const lines: BoardLine[] = []
  for (const edge of file.edges) {
    if (typeof edge?.id !== 'string' || lines.some((l) => l.id === edge.id) || !ids.has(edge.fromNode) || !ids.has(edge.toNode)) continue
    lines.push({
      id: edge.id,
      from: { id: edge.fromNode, ...sideOf(edge.fromSide), arrow: edge.fromEnd === 'arrow' },
      to: { id: edge.toNode, ...sideOf(edge.toSide), arrow: edge.toEnd !== 'none' },
      text: textOf(edge.label),
      ...colourOf(edge.color),
    })
  }
  return { cards, frames, lines }
}

/** What a text card is called where there is no room for its text: its first line, or how that starts, without the Markdown. */
export function textCardName(text: string): string {
  const line = text.split('\n').find((l) => l.trim()) ?? ''
  const plain = parseLinks(line)
    .reduce((left, link) => left.replace(link.text, () => link.alias || link.target), line)
    .replace(/^[\s>]*(#+|[-*+]|\d+[.)])?\s+(\[.\]\s)?/, '')
    .replace(/[*~`=]+/g, '')
    .trim()
  if (plain.length <= LONGEST_NAME) return plain
  const word = plain.lastIndexOf(' ', LONGEST_NAME)
  return `${plain.slice(0, word > 0 ? word : LONGEST_NAME)}…`
}
const LONGEST_NAME = 60

const textOf = (value: unknown) => (typeof value === 'string' ? value : '')
const sideOf = (side: unknown) => (BOARD_SIDES.includes(side as BoardSide) ? { side: side as BoardSide } : {})
const colourOf = (colour: unknown) => (typeof colour === 'string' && /^([1-6]|#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8}))$/i.test(colour) ? { colour } : {})

/** The heading in a `subpath`: the last of `#Heading` or `#Heading#Heading under it`. Obsidian also points at a block, `#^id`. */
function headingOf(subpath: unknown): { heading?: string } {
  const heading = textOf(subpath).split('#').pop()
  return heading && !heading.startsWith('^') ? { heading } : {}
}

function boxOf(node: Json): BoardBox | null {
  if (typeof node?.id !== 'string' || ![node.x, node.y, node.width, node.height].every(Number.isFinite)) return null
  return { id: node.id, x: node.x, y: node.y, width: node.width, height: node.height, ...colourOf(node.color) }
}

/** The middle of a side of a card or Frame, where a line starts or ends. */
export const sideMiddle = ({ x, y, width, height }: BoardBox, side: BoardSide): Point => ({
  x: side === 'left' ? x : side === 'right' ? x + width : x + width / 2,
  y: side === 'top' ? y : side === 'bottom' ? y + height : y + height / 2,
})

/** The sides a line is drawn between, at `from` and at `to`: those in the file, and for an end without one the nearest. */
export function lineSides(line: BoardLine, from: BoardBox, to: BoardBox): [BoardSide, BoardSide] {
  const pairs = (line.from.side ? [line.from.side] : BOARD_SIDES).flatMap((a) => (line.to.side ? [line.to.side] : BOARD_SIDES).map((b): [BoardSide, BoardSide] => [a, b]))
  const length = ([a, b]: [BoardSide, BoardSide]) => {
    const [start, end] = [sideMiddle(from, a), sideMiddle(to, b)]
    return Math.hypot(end.x - start.x, end.y - start.y)
  }
  return pairs.reduce((best, pair) => (length(pair) < length(best) ? pair : best))
}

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
  const nodes = parsed(board)?.nodes ?? []
  // The same nodes, but with each string replaced by where it starts in the text.
  const starts = parsed(board.replace(STRING, (string, colon, start) => (colon ? string : start)))?.nodes ?? []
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

/** Anything in the file, which anyone may have written. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any

/** What is in a board's text, as it is; an empty file is an empty board, and a damaged one null. */
function parsed(board: string): { nodes: Json[]; edges: Json[] } | null {
  // JSON.parse refuses the mark some editors put at the start of a file.
  const text = board.replace(/^\uFEFF/, '')
  if (!text.trim()) return { nodes: [], edges: [] }
  try {
    const file = JSON.parse(text)
    const { nodes = [], edges = [] } = file
    return !Array.isArray(file) && typeof file === 'object' && Array.isArray(nodes) && Array.isArray(edges) ? { nodes, edges } : null
  } catch {
    return null
  }
}
