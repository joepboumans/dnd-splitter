/**
 * PROTOTYPE (#353), never merged: three Turn Order Strips in the Forged style of #352, beside today's.
 *  A Hand (chosen by the DM, 2026-12-23): today's hand of cards half off the screen; the raised card uses its whole height.
 *  B Now and next: the order stays put, nothing is off the screen; the card taking its turn is big, the next one medium.
 *  C Queue: whoever takes the turn is always first, then who comes next; a marker shows where the next Round starts.
 * Kept in localStorage, which both windows share.
 */
import { stripCards, type StripCard } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripConditionView, TurnOrderStripView } from '../../../core/types'
import { CONCENTRATION_BLUE_CSS } from '../render/concentrationRing'
import { colour } from '../render/mapLook'
import { CardFlashes, FLASH_MS } from './cardFlashes'
import { conditionLine, HEALTH_COLOURS, sideColour, type StripConditionIcon } from './stripLook'
import { handLayout } from './stripLayout'
import { edgeTransform, type Box } from './strip'

export const STRIP_LOOKS = { today: 'Today', a: 'A Hand', b: 'B Now and next', c: 'C Queue' } as const
export type StripLookId = keyof typeof STRIP_LOOKS
const KEY = 'stripLook353'
const read = (): StripLookId => {
  const saved = localStorage.getItem(KEY)
  return saved && saved in STRIP_LOOKS ? (saved as StripLookId) : 'a'
}
const listeners = new Set<() => void>()
export const stripLook = read
export const onStripLook = (f: () => void) => (listeners.add(f), () => void listeners.delete(f))
export function setStripLook(id: StripLookId) {
  localStorage.setItem(KEY, id)
  listeners.forEach((f) => f())
}
window.addEventListener('storage', (e) => e.key === KEY && listeners.forEach((f) => f()))

const TEXT_IN = 0.17
const STYLE = `
.strip-proto { --ink: #11111b; --body: #1e1e2e; --text: #eef1fb; position: fixed; left: 0; top: 0; transform-origin: 0 0; overflow: hidden;
  pointer-events: none; z-index: 1; font-family: 'Space Grotesk', system-ui, sans-serif; font-weight: 700; color: var(--text); line-height: 1.1; }
.strip-proto[hidden] { display: none; }
.strip-proto ol { list-style: none; margin: 0; padding: 0; }
.strip-proto li, .strip-proto .chip { position: absolute; box-sizing: border-box; transition: left .3s ease-out, top .3s ease-out, width .3s ease-out, height .3s ease-out; }
.strip-proto .chip { display: grid; place-items: center; align-content: center; background: var(--body); border: .08em solid var(--text); box-shadow: 0 0 0 .08em var(--ink); border-radius: .25em; font-size: .85em; text-align: center; }
.strip-proto .chip b { font-family: 'Space Mono', monospace; font-size: 1.5em; line-height: 1; }
/* A light edge inside a dark one: the card stands out on dark and on light Maps. */
.strip-proto .body { position: absolute; inset: 0; box-sizing: border-box; overflow: hidden; display: flex; flex-direction: column; background: var(--body);
  border: .08em solid var(--text); border-radius: .3em; box-shadow: 0 0 0 .08em var(--ink), 0 .1em .5em .1em #000a; }
.strip-proto .flip { transform: rotate(180deg); }
.strip-proto li.now .body { border: .17em solid var(--turn); box-shadow: 0 0 0 .1em var(--ink), inset 0 0 0 .08em var(--ink), 0 .1em .6em .15em #000c; }
.strip-proto .point { position: absolute; left: 50%; top: -.62em; width: 1.5em; height: .75em; margin-left: -.75em; }
.strip-proto li.dead .body > * { opacity: .55; filter: grayscale(1); }
.strip-proto .side { flex: none; height: .42em; background: var(--side); border-bottom: .07em solid var(--ink); }
.strip-proto .name { flex: none; display: flex; justify-content: center; gap: .2em; padding: .1em .3em .14em; min-width: 0; }
.strip-proto .name span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; min-width: 0; }
.strip-proto .name i, .strip-proto .row i { flex: none; align-self: center; width: .95em; height: .95em; box-sizing: border-box; border-radius: 50%; background: radial-gradient(circle, ${CONCENTRATION_BLUE_CSS} 32%, #fff 36%, #fff 50%, ${CONCENTRATION_BLUE_CSS} 54%); border: .08em solid #fff; font-size: 1em; color: transparent; overflow: hidden; }
.strip-proto .health { flex: none; background: var(--health); color: var(--ink); text-align: center; white-space: nowrap; font-size: .8em; padding: .12em 0 .16em; letter-spacing: -.02em; }
.strip-proto .rest { flex: 1; min-height: 0; padding: .15em .3em; display: flex; flex-direction: column; gap: .06em; overflow: hidden; font-weight: 600; }
.strip-proto .hand .rest { padding-left: .85em; padding-right: .5em; }
.strip-proto .hand:not(.full) .name { justify-content: flex-start; padding-left: .5em; }
.strip-proto .hand:not(.full) .health { text-align: left; padding-left: .62em; }
.strip-proto .hand:not(.full) .rest { padding-left: .5em; }
.strip-proto .hand .members, .strip-proto .hand .tiles { justify-content: flex-start; }
.strip-proto .narrow .health { font-size: .66em; padding: .25em 0 .3em; }
.strip-proto .narrow .member { padding: 0 .16em; }
.strip-proto .full .name { font-size: 1.35em; }
.strip-proto .full.alone .name { font-size: 1.7em; margin: auto 0; }
.strip-proto .full .line { font-size: .82em; }
.strip-proto .filled { background: var(--health); color: var(--ink); }
.strip-proto .line { font-size: .72em; white-space: nowrap; display: flex; align-items: center; gap: .3em; }
.strip-proto .line span:nth-child(2) { overflow: hidden; text-overflow: ellipsis; }
.strip-proto .turns { font-family: 'Space Mono', monospace; }
.strip-proto .icon { flex: none; display: inline-grid; place-items: center; width: 1.25em; height: 1.25em; overflow: hidden; }
.strip-proto .icon svg, .strip-proto img.icon { width: 100%; height: 100%; object-fit: cover; }
.strip-proto .icon .letters { font-size: .8em; }
.strip-proto .tiles { display: flex; gap: .2em; justify-content: center; flex-wrap: wrap; font-size: .92em; }
.strip-proto .tile { display: inline-flex; align-items: center; background: #1e1e2e; color: #fff; border: .07em solid #fff; outline: .06em solid var(--ink); border-radius: .28em; }
.strip-proto .tile.custom { background: #574a78; }
.strip-proto .tile .turns { font-size: .85em; padding-right: .22em; }
.strip-proto .members { display: flex; justify-content: center; gap: .18em; }
.strip-proto .member { background: var(--health, #cdd6f4); color: var(--ink); border-radius: .2em; padding: 0 .28em; min-width: 0; text-align: center; box-sizing: border-box; max-width: 100%; overflow: hidden; white-space: nowrap; }
.strip-proto .member.dead { text-decoration: line-through; text-decoration-thickness: .12em; opacity: .7; }
.strip-proto .row { display: flex; gap: .3em; align-items: center; font-size: .78em; white-space: nowrap; padding: .02em .15em; border-radius: .2em; }
.strip-proto .row.now { background: var(--turn); color: var(--ink); }
.strip-proto .row .word { flex: 1; overflow: hidden; text-overflow: ellipsis; }
.strip-proto .row .tiles { flex-wrap: nowrap; }
.strip-proto .pips { display: flex; gap: .12em; }
.strip-proto .pips i { flex: 1; height: .3em; border: .07em solid var(--ink); background: var(--ink); }
.strip-proto .pips i.off { background: transparent; }
.strip-proto .flash-worse .body { animation: strip-proto-worse ${FLASH_MS}ms ease-out; }
.strip-proto .flash-better .body { animation: strip-proto-better ${FLASH_MS}ms ease-out; }
@keyframes strip-proto-worse { 20%, 60% { box-shadow: 0 0 0 .08em var(--ink), 0 0 .3em .4em #ff3b30; } }
@keyframes strip-proto-better { 20%, 60% { box-shadow: 0 0 0 .08em var(--ink), 0 0 .3em .4em #34c759; } }
`

type Kid = Node | string | false | null | undefined
function h(cls: string, ...kids: Kid[]): HTMLElement {
  const el = document.createElement('div')
  el.className = cls
  el.append(...kids.filter((k): k is Node | string => !!k))
  return el
}
const tag = (name: string, text: string, cls = '') => Object.assign(document.createElement(name), { textContent: text, className: cls })
type IconOf = (icon: StripConditionIcon) => Node

const nameOf = (name: string, concentrating?: boolean) => h('name', tag('span', name), concentrating && tag('i', '◎'))
const lines = (cs: StripConditionView[], icon: IconOf) =>
  cs.map((c) => {
    const l = conditionLine(c)
    return h('line', icon(l.icon), tag('span', l.name), c.turnsLeft !== null && tag('span', String(c.turnsLeft), 'turns'))
  })
const tiles = (cs: StripConditionView[], icon: IconOf) =>
  cs.length > 0 &&
  h('tiles', ...cs.map((c) => {
    const l = conditionLine(c)
    return h(l.icon.kind === 'letters' ? 'tile custom' : 'tile', icon(l.icon), c.turnsLeft !== null && tag('span', String(c.turnsLeft), 'turns'))
  }))
const withHealth = (el: HTMLElement, m: StripCombatantView) => (m.health && el.style.setProperty('--health', HEALTH_COLOURS[m.health]), el)

/** What tells the members apart: "Goblin 1", "Goblin 2" are 1 and 2. */
function shortNames(ms: StripCombatantView[]): string[] {
  const words = ms.map((m) => m.name.split(' '))
  const same = words[0].length > 1 && words.every((w) => w.length > 1 && w.slice(0, -1).join() === words[0].slice(0, -1).join())
  return ms.map((m, i) => (same ? words[i].at(-1)! : m.name))
}
const memberChips = (ms: StripCombatantView[]) => {
  const names = shortNames(ms)
  return h('members', ...ms.map((m, i) => withHealth(h(m.dead ? 'member dead' : 'member', names[i]), m)))
}
const memberRows = (ms: StripCombatantView[], icon: IconOf) => {
  const names = shortNames(ms)
  return ms.map((m, i) =>
    h(m.active ? 'row now' : 'row', withHealth(h(m.dead ? 'member dead' : 'member', names[i]), m), tag('span', m.health ?? '', 'word'), m.concentrating && tag('i', '◎'), tiles(m.conditions, icon)))
}
const HEALTH_PIPS = { Healthy: 4, Hurt: 3, Bloodied: 2, 'Looking Rough': 1, Dead: 0 } as const

/** The inside of a card. `full`: everything in words, for the card taking its turn. */
function inside(c: StripCard, look: StripLookId, size: 'full' | 'next' | 'small', icon: IconOf): HTMLElement {
  const side = h('side')
  if (c.kind === 'group') {
    const rest = size === 'full' ? h('rest', ...memberRows(c.members, icon)) : h('rest', memberChips(c.members))
    return h('body', side, nameOf(c.name), rest)
  }
  const m = c.combatant
  const name = nameOf(m.name, m.concentrating)
  const health = m.health && h('health', m.health)
  // One Condition fits in words; more only on the card taking its turn.
  const words = size === 'full' || ((look === 'a' || size === 'next') && m.conditions.length < 2)
  const rest = h(m.health && look === 'a' ? 'rest filled' : 'rest', ...(words ? lines(m.conditions, icon) : [tiles(m.conditions, icon)]))
  if (look === 'c' && size === 'small') {
    // The name on its health colour, with steps so it is not told by colour alone.
    const pips = m.health && h('pips', ...[0, 1, 2, 3].map((i) => tag('i', '', i < HEALTH_PIPS[m.health!] ? '' : 'off')))
    const face = h(m.health ? 'rest filled' : 'rest', name, pips, tiles(m.conditions, icon))
    return withHealth(h('body', side, face), m)
  }
  const alone = !m.health && m.conditions.length === 0
  return withHealth(h('body', side, name, health, !(alone && size === 'full') && rest), m)
}

interface Placed { id: string; start: number; width: number; depth: number; top: number; z: number; size: 'full' | 'next' | 'small'; card: StripCard }
interface Chip { start: number; width: number; depth: number; label: string; big?: string }

export class StripProto {
  private readonly root = document.createElement('div')
  private readonly list = document.createElement('ol')
  private cards = new Map<string, HTMLLIElement>()
  private readonly flashes = new CardFlashes()

  constructor(private readonly icon: IconOf) {
    document.head.append(tag('style', STYLE))
    this.root.className = 'strip-proto'
    this.root.append(this.list)
    this.root.hidden = true
    document.body.append(this.root)
  }

  hide() {
    this.root.hidden = true
    this.list.replaceChildren()
    this.cards.clear()
    this.flashes.draw(null, () => undefined)
  }

  draw(strip: TurnOrderStripView, look: Exclude<StripLookId, 'today'>, box: Box, scale: number, inchPx: number) {
    this.root.hidden = false
    // Everything below is in inches at Strip size 1, laid out as if on the bottom edge.
    const inch = inchPx * strip.size * scale
    const horizontal = strip.edge === 'top' || strip.edge === 'bottom'
    const length = (horizontal ? box.width : box.height) / inch
    const all = stripCards(strip)
    const { depth, placed, chips } = look === 'a' ? hand(strip, all, length) : look === 'b' ? nowAndNext(strip, all, length) : queue(strip, all, length)
    const px = (v: number) => `${v * inch}px`
    Object.assign(this.root.style, {
      width: px(length), height: px(depth), fontSize: px(TEXT_IN),
      transform: `translate(${box.left}px, ${box.top}px) ${edgeTransform(strip.edge, box.width, box.height, depth * inch)}`,
    })
    this.root.style.setProperty('--turn', colour('turn'))
    const along = (start: number, w: number) => px(strip.flipped ? length - start - w : start)
    const cards = new Map<string, HTMLLIElement>()
    for (const p of placed) {
      const li = this.cards.get(p.id) ?? document.createElement('li')
      cards.set(p.id, li)
      const c = p.card
      const dead = c.kind === 'group' ? c.dead : c.combatant.dead
      li.className = [c.active && 'now', dead && 'dead'].filter(Boolean).join(' ')
      li.setAttribute('aria-label', c.kind === 'group' ? c.name : c.combatant.name)
      li.style.setProperty('--side', sideColour(c))
      Object.assign(li.style, { left: along(p.start, p.width), width: px(p.width), height: px(p.depth), top: px(p.top), zIndex: String(p.z) })
      const body = inside(c, look, p.size, this.icon)
      if (look === 'a' && !c.active) Object.assign(body.style, { bottom: 'auto', height: px(SHOWN) })
      if (strip.flipped) body.classList.add('flip')
      if (look === 'a') body.classList.add('hand')
      if (p.size === 'full') body.classList.add('full')
      if (p.width < 1) body.classList.add('narrow')
      if (p.size === 'full' && !body.querySelector('.rest')) body.classList.add('alone')
      li.replaceChildren(body, ...(c.active ? [point()] : []))
      if (!li.parentNode) this.list.append(li)
    }
    for (const [id, li] of this.cards) if (!cards.has(id)) li.remove()
    this.cards = cards
    this.root.querySelectorAll('.chip').forEach((c) => c.remove())
    for (const c of chips) {
      const el = h('chip', c.label, c.big && tag('b', c.big))
      if (strip.flipped) el.classList.add('flip')
      Object.assign(el.style, { left: along(c.start, c.width), width: px(c.width), height: px(c.depth), top: px(depth - c.depth - 0.03), zIndex: '0' })
      this.root.append(el)
    }
    this.flashes.draw(strip, (id) => cards.get(id))
  }
}

/** The point on the card taking its turn, toward the Map, as the points of the turn ring. */
function point(): Element {
  const holder = document.createElement('div')
  holder.innerHTML = '<svg class="point" viewBox="0 0 30 15"><path d="M2 15 15 2 28 15Z" fill="var(--turn)" stroke="var(--ink)" stroke-width="2.4" stroke-linejoin="round"/></svg>'
  return holder.firstElementChild!
}
/** Room above the cards for the point. */
const TIP = 0.13
const SHOWN = 0.75

interface Laid { depth: number; placed: Placed[]; chips: Chip[] }

function hand(strip: TurnOrderStripView, all: StripCard[], length: number): Laid {
  const l = handLayout({ count: all.length, activeIndex: all.findIndex((c) => c.active), lengthPx: length, inchPx: 1, flipped: false })
  return {
    depth: l.card.depth + TIP,
    placed: all.map((card, i) => {
      const at = l.cards[i]
      return { id: card.id, card, start: at.start, width: l.card.width, depth: l.card.depth, top: at.raised ? TIP : TIP + l.card.depth - SHOWN, z: at.z, size: card.active ? 'full' : 'small' }
    }),
    chips: [{ start: 0.03, width: 0.6, depth: 0.6, label: 'Round', big: String(strip.round) }],
  }
}

function nowAndNext(strip: TurnOrderStripView, all: StripCard[], length: number): Laid {
  const active = all.findIndex((c) => c.active)
  const next = all.length > 1 && active >= 0 ? (active + 1) % all.length : -1
  const GAP = 0.06
  const items = all.map((card, i) => ({ card, size: (i === active ? 'full' : i === next ? 'next' : 'small') as Placed['size'] }))
  const chip = 0.62
  const total = (small: number, n: typeof items) => n.reduce((s, x) => s + GAP + (x.size === 'full' ? 1.9 : x.size === 'next' ? 1.3 : small), 0)
  let small = 1.05
  const room = length - chip - 0.05
  let [before, after] = [0, 0]
  const kept = [...items]
  // Too many for the edge: narrower first, then the ones furthest from their turn go into a count.
  if (total(small, kept) > room) small = 0.8
  while (total(small, kept) > room - (before ? 0.4 : 0) - (after ? 0.4 : 0) && kept.length > 2) {
    if (kept[0].size === 'small' && !after) {
      kept.shift()
      before++
    } else if (kept.at(-1)!.size === 'small') {
      kept.pop()
      after++
    } else if (kept[0].size !== 'full') {
      kept.shift()
      before++
    } else break
  }
  const chips: Chip[] = [{ start: 0.03, width: chip - 0.06, depth: 0.56, label: 'Round', big: String(strip.round) }]
  let at = chip
  const count = (n: number) => {
    chips.push({ start: at + GAP, width: 0.34, depth: 0.4, label: `+${n}` })
    at += 0.4
  }
  if (before) count(before)
  const placed = kept.map(({ card, size }): Placed => {
    const width = size === 'full' ? 1.9 : size === 'next' ? 1.3 : small
    const depth = size === 'full' ? 1.3 : size === 'next' ? 0.86 : 0.76
    const start = at + GAP
    at = start + width
    return { id: card.id, card, start, width, depth, top: TIP + 1.3 - depth, z: size === 'full' ? 2 : 1, size }
  })
  if (after) count(after)
  return { depth: TIP + 1.3 + 0.03, placed, chips }
}

function queue(strip: TurnOrderStripView, all: StripCard[], length: number): Laid {
  const active = Math.max(0, all.findIndex((c) => c.active))
  const order = [...all.slice(active), ...all.slice(0, active)]
  const GAP = 0.05
  const chips: Chip[] = []
  const placed: Placed[] = []
  let at = 0.05
  for (const [i, card] of order.entries()) {
    // Where the turn order starts over, the next Round begins.
    if (i === all.length - active) {
      chips.push({ start: at, width: 0.62, depth: 0.52, label: 'Round', big: String(strip.round + 1) })
      at += 0.62 + GAP
    }
    const size = i === 0 ? 'full' : 'small'
    const width = i === 0 ? 1.9 : 1.05
    const left = order.length - i
    if (i > 0 && at + width + (left > 1 ? 0.42 : 0) > length) {
      chips.push({ start: at, width: 0.36, depth: 0.52, label: `+${left}` })
      break
    }
    const depth = i === 0 ? 1.3 : 0.66
    placed.push({ id: card.id, card, start: at, width, depth, top: TIP + 1.3 - depth, z: i === 0 ? 2 : 1, size })
    at += width + GAP
  }
  return { depth: TIP + 1.3 + 0.03, placed, chips }
}
