// Names monitors by where they sit in the desktop layout, since the system labels are often empty or identical.

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

export interface PositionedDisplay {
  id: number
  bounds: Bounds
}

export interface NamedDisplay {
  id: number
  /** 1-based, left to right then top to bottom; the number Identify shows on the monitor. */
  number: number
  /** Where the monitor sits, such as "Left", "Top right" or "Bottom". */
  name: string
}

interface Span {
  start: number
  end: number
  centre: number
}

const horizontal = (b: Bounds): Span => ({ start: b.x, end: b.x + b.width, centre: b.x + b.width / 2 })
const vertical = (b: Bounds): Span => ({ start: b.y, end: b.y + b.height, centre: b.y + b.height / 2 })

/**
 * Groups spans into bands (columns or rows): a span joins a band when its centre lies within a member, or a member's
 * centre lies within it. Returns each span's band index, bands ordered from low to high.
 */
function bands(spans: Span[]): number[] {
  const order = spans.map((_, i) => i).sort((a, b) => spans[a].centre - spans[b].centre)
  const band = new Array<number>(spans.length)
  let members: Span[] = []
  let current = -1
  for (const i of order) {
    const s = spans[i]
    const joins = members.some((m) => (s.centre > m.start && s.centre < m.end) || (m.centre > s.start && m.centre < s.end))
    if (!joins) {
      current++
      members = []
    }
    members.push(s)
    band[i] = current
  }
  return band
}

function columnWord(index: number, count: number): string {
  if (index === 0) return 'left'
  if (index === count - 1) return 'right'
  if (count === 3) return 'centre'
  if (count === 4) return index === 1 ? 'centre-left' : 'centre-right'
  return 'middle'
}

function rowWord(index: number, count: number): string {
  if (index === 0) return 'top'
  if (index === count - 1) return 'bottom'
  return 'middle'
}

const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/**
 * Numbers and names monitors by position. A monitor gets a column word only when another monitor sits beside it in its
 * row, and a row word only when another sits above or below it in its column, so two side by side are "Left" and
 * "Right" and two stacked are "Top" and "Bottom". Names that still collide get their number appended. Returned in number order.
 */
export function nameDisplays(displays: PositionedDisplay[]): NamedDisplay[] {
  const column = bands(displays.map((d) => horizontal(d.bounds)))
  const row = bands(displays.map((d) => vertical(d.bounds)))
  const columns = Math.max(0, ...column) + 1
  const rows = Math.max(0, ...row) + 1

  const order = displays.map((_, i) => i).sort((a, b) => column[a] - column[b] || row[a] - row[b] || displays[a].bounds.y - displays[b].bounds.y)
  const named = order.map((i, n) => {
    // Overlapping (mirrored) monitors share both bands, so only a neighbour in another band counts.
    const sharesRow = row.some((r, j) => r === row[i] && column[j] !== column[i])
    const sharesColumn = column.some((c, j) => c === column[i] && row[j] !== row[i])
    const words = [sharesColumn ? rowWord(row[i], rows) : null, sharesRow ? columnWord(column[i], columns) : null].filter(Boolean)
    return { id: displays[i].id, number: n + 1, name: capitalise(words.join(' ') || 'monitor') }
  })

  const count = new Map<string, number>()
  for (const d of named) count.set(d.name, (count.get(d.name) ?? 0) + 1)
  return named.map((d) => (count.get(d.name)! > 1 ? { ...d, name: `${d.name} ${d.number}` } : d))
}

/** How a monitor appears in the picker and the Player Display dropdown, e.g. "2 · Right · 1920×1080 · DM Screen". */
export function displayLabel(d: { number: number; name: string; width: number; height: number; dmScreen: boolean }): string {
  return `${d.number} · ${d.name} · ${d.width}×${d.height}${d.dmScreen ? ' · DM Screen' : ''}`
}
