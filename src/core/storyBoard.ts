import { parseLinks, rewriteLinks } from './noteLinks'
import type { Point, Rect } from './types'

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
export type TextCard = Extract<BoardCard, { type: 'text' }>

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
  const drawn = drawnNodes(file.nodes)
  const ids = new Set(drawn.keys())
  const all = [...drawn.values()]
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
  return { cards: all.flatMap((d) => d.card ?? []), frames: all.flatMap((d) => d.frame ?? []), lines }
}

/** What of `nodes` can be drawn, by its id: as what, and its place in the list. */
function drawnNodes(nodes: Json[]): Map<string, { at: number; card?: BoardCard; frame?: BoardFrame }> {
  const drawn = new Map<string, { at: number; card?: BoardCard; frame?: BoardFrame }>()
  for (const [at, node] of nodes.entries()) {
    const box = boxOf(node)
    if (!box || drawn.has(box.id)) continue
    if (node.type === 'file' && typeof node.file === 'string') drawn.set(box.id, { at, card: { ...box, type: 'file', path: node.file, ...headingOf(node.subpath) } })
    else if (node.type === 'text' && typeof node.text === 'string') drawn.set(box.id, { at, card: { ...box, type: 'text', text: node.text } })
    else if (node.type === 'link' && typeof node.url === 'string') drawn.set(box.id, { at, card: { ...box, type: 'link', url: node.url } })
    else if (node.type === 'group') drawn.set(box.id, { at, frame: { ...box, title: textOf(node.label) } })
  }
  return drawn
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

/** What a change made of a board's text. */
export interface BoardChanged {
  text: string
  /** Something it was about is no longer on the board: nothing was done for that, and what it was about that is there did change. */
  gone: boolean
}

/**
 * One change to a board, made in whatever its file holds by then. Only what changes is replaced in the text, so the fields, nodes and order
 * another app gave it stay as they were. A damaged text stays as it is.
 */
export type BoardChange = (board: string) => BoardChanged

/** Moves or resizes cards and Frames, by their ids: what `places` names of each, in whole numbers as the format has them. */
export function placeCards(board: string, places: ReadonlyMap<string, Partial<Rect>>): BoardChanged {
  const drawn = drawnNodes(parsed(board)?.nodes ?? [])
  const nodes = drawn.size ? listIn(board, 'nodes')!.items : []
  const edits: Edit[] = []
  let gone = false
  for (const [id, place] of places) {
    const found = drawn.get(id)
    if (!found) gone = true
    else
      for (const [key, value] of Object.entries(place)) {
        if (value !== (found.card ?? found.frame)![key as keyof Rect]) edits.push({ ...nodes[found.at].keys.get(key)!, by: String(Math.round(value)) })
      }
  }
  return { text: edited(board, edits), gone }
}

/** Puts new cards on top of the others. */
export function addCards(board: string, cards: readonly BoardCard[]): BoardChanged {
  return { text: parsed(board) ? withAdded(board, 'nodes', cards.map(nodeOf)) : board, gone: false }
}

/** Gives a text card the text it has here. One that is new, or that another app took off the board, comes on it: what the DM typed is never lost. */
export function typeCard(board: string, card: TextCard): BoardChanged {
  const drawn = drawnNodes(parsed(board)?.nodes ?? [])
  const found = drawn.get(card.id)
  if (!found) return addCards(board, [card])
  // Another app made a Note or something else of it, which stays.
  if (found.card?.type !== 'text') return typeCard(board, { ...card, id: `${card.id}-text` })
  if (found.card.text === card.text) return { text: board, gone: false }
  return { text: edited(board, [{ ...listIn(board, 'nodes')!.items[found.at].keys.get('text')!, by: JSON.stringify(card.text) }]), gone: false }
}

/** Takes cards off the board, with every line to or from them. One that is gone already is as it should be. */
export function removeCards(board: string, ids: readonly string[]): BoardChanged {
  const file = parsed(board)
  if (!file) return { text: board, gone: false }
  const drawn = drawnNodes(file.nodes)
  const gone = new Set(ids.filter((id) => drawn.has(id)))
  const nodes = [...gone].map((id) => drawn.get(id)!.at)
  const edges = [...file.edges.keys()].filter((at) => gone.has(file.edges[at]?.fromNode) || gone.has(file.edges[at]?.toNode))
  return { text: edited(board, [...withoutItems(listIn(board, 'nodes'), nodes), ...withoutItems(listIn(board, 'edges'), edges)]), gone: false }
}

/** A card as the format has it, its fields in the order Obsidian gives them. */
function nodeOf({ id, x, y, width, height, colour, ...card }: BoardCard): object {
  const holds = card.type === 'file' ? { file: card.path } : card.type === 'text' ? { text: card.text } : { url: card.url }
  return { id, type: card.type, ...holds, x: whole(x), y: whole(y), width: whole(width), height: whole(height), ...(colour && { color: colour }) }
}
/** Without the minus of a 0. */
const whole = (n: number) => Math.round(n) + 0

/** Where a node of each type names a file: by its path, or in the links of its Markdown. */
const FILE_KEY = new Map([['file', 'file'], ['group', 'background'], ['text', 'text']])

/**
 * The board at `fromPath` with its paths, and the links in its text cards, rewritten after the files in `moves` (old
 * path to new path) moved, as `rewriteLinks` does for a Note. Only the strings that change are replaced, so the rest of
 * the file stays as it was; an empty or damaged board stays as it is.
 */
export function rewriteBoardPaths(board: string, fromPath: string, paths: readonly string[], moves: ReadonlyMap<string, string>): string {
  const edits: Edit[] = []
  let places: Place[] | undefined
  for (const [i, node] of (parsed(board)?.nodes ?? []).entries()) {
    const key = FILE_KEY.get(node?.type)
    if (!key || typeof node[key] !== 'string') continue
    const old = node[key]
    const now = key === 'text' ? rewriteLinks(old, fromPath, paths, moves) : (moves.get(old) ?? old)
    if (now !== old) edits.push({ ...(places ??= listIn(board, 'nodes')!.items)[i].keys.get(key)!, by: JSON.stringify(now) })
  }
  return edited(board, edits)
}

/** A part of the text, and what comes in its place. */
interface Edit {
  from: number
  to: number
  by: string
}
function edited(text: string, edits: Edit[]): string {
  let [out, at] = ['', 0]
  for (const { from, to, by } of edits.sort((a, b) => a.from - b.from)) {
    out += text.slice(at, from) + by
    at = to
  }
  return out + text.slice(at)
}

/** Where a value lies in the file's text, and what is in it: of a list its items, of an object its values by their keys. */
interface Place {
  from: number
  to: number
  items: Place[]
  keys: Map<string, Place>
}

// shortcut: a string with millions of escapes (3 million still works) overflows the match; scan it by hand if a board ever holds one.
const TOKEN = /"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\]:,]|[^\s"{}[\]:,]+/g

/** Where the cards (`nodes`) or lines (`edges`) are in a board that is not damaged; undefined when it has no such list. */
const listIn = (board: string, list: 'nodes' | 'edges') => (board.trim() ? placeIn(board).keys.get(list) : undefined)

/** Finds the places of everything in a text that `JSON.parse` takes. */
function placeIn(text: string): Place {
  const tokens = text.matchAll(TOKEN)
  const next = () => tokens.next().value!
  const end = (token: RegExpExecArray) => token.index + token[0].length
  const placeOf = (first: RegExpExecArray): Place => {
    const place: Place = { from: first.index, to: end(first), items: [], keys: new Map() }
    const close = { '{': '}', '[': ']' }[first[0]]
    if (!close) return place
    let token = next()
    for (; token[0] !== close; token = next()) {
      if (token[0] === ',') continue
      if (close === ']') place.items.push(placeOf(token))
      // Past its `:`. Of a key that comes twice the last counts, as for JSON.parse.
      else place.keys.set(JSON.parse(token[0]), (next(), placeOf(next())))
    }
    return { ...place, to: end(token) }
  }
  return placeOf(next())
}

/** `board`, which is not damaged, with `items` at the end of a list, laid out as those before them, or as Obsidian writes the first. */
function withAdded(board: string, list: 'nodes' | 'edges', items: object[]): string {
  if (!board.trim()) board = '{\n\t"nodes":[],\n\t"edges":[]\n}'
  const added = items.map((item) => JSON.stringify(item))
  const all = `[\n\t\t${added.join(',\n\t\t')}\n\t]`
  const root = placeIn(board)
  const at = root.keys.get(list)
  const last = at?.items.at(-1)
  if (last) {
    const space = /\s*$/.exec(board.slice(0, last.from))![0]
    return edited(board, [{ from: last.to, to: last.to, by: added.map((text) => `,${space}${text}`).join('') }])
  }
  if (at) return edited(board, [{ ...at, by: all }])
  return edited(board, [{ from: root.from + 1, to: root.from + 1, by: `\n\t"${list}":${all}${root.keys.size ? ',' : '\n'}` }])
}

/** What takes the items at these places in `list` out of it, each with the comma that goes with it. */
function withoutItems(list: Place | undefined, out: number[]): Edit[] {
  if (!list || !out.length) return []
  const { items } = list
  const first = items.findIndex((_item, at) => !out.includes(at))
  if (first < 0) return [{ ...list, by: '[]' }]
  return [...(first ? [{ from: items[0].from, to: items[first].from, by: '' }] : []), ...out.filter((at) => at > first).map((at) => ({ from: items[at - 1].to, to: items[at].to, by: '' }))]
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
