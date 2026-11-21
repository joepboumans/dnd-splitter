// PROTOTYPE (throwaway, branch prototype/strip-look, never merge): how should the Turn Order Strip look?
// Three structurally different variants on the real Player Screen, drawn from FAKE Combatants (not the model) so every
// case shows at once: PCs (default and custom colour), monsters at each Health Description, a Group, a Dead one,
// 5e and Custom Conditions with turns left / start-end / whose turn, and Concentrating.
// Keys in the Player window: ← → variant, ↑ ↓ Strip size (1×–3×), H flips a Health Description (flash), T next turn.
import { handLayout } from './stripLayout'
import { edgeTransform, type Box } from './strip'
import type { StripEdge } from '../../../core/types'

type Health = 'Healthy' | 'Hurt' | 'Bloodied' | 'Looking Rough' | 'Dead'
interface Cond {
  /** 5e glyph, or null for a Custom Condition (drawn as text). */
  glyph: string | null
  name: string
  turnsLeft: number | null
  edge: 'start' | 'end' | null
  /** Whose turn it ends on; null when it is this card's own Combatant. */
  owner: string | null
}
interface Fake {
  id: string
  /** A friendly NPC: green band instead of red. */
  friendly?: boolean
  kind: 'pc' | 'monster' | 'lair'
  name: string
  health: Health | null
  colour?: string
  concentrating?: boolean
  conditions: Cond[]
}
interface FakeGroup {
  id: string
  kind: 'group'
  friendly?: boolean
  name: string
  members: Fake[]
}
type Entry = Fake | FakeGroup

const DEFAULT_PC = '#3d8bfd'
const NPC_BAND = '#b3261e'
const FRIENDLY_BAND = '#0f7a3a'
const c5 = (glyph: string, name: string, turnsLeft: number | null = null, edge: Cond['edge'] = null, owner: string | null = null): Cond => ({ glyph, name, turnsLeft, edge, owner })
const cc = (name: string, turnsLeft: number | null = null, edge: Cond['edge'] = null, owner: string | null = null): Cond => ({ glyph: null, name, turnsLeft, edge, owner })

const ENTRIES: Entry[] = [
  { id: 'aria', kind: 'pc', name: 'Aria', health: null, conditions: [cc('Blessed', 7, 'end', 'Tom')] },
  { id: 'g1', kind: 'monster', name: 'G1', health: 'Hurt', conditions: [c5('☠', 'Poisoned', 2, 'end'), c5('⤓', 'Prone')] },
  { id: 'tom', kind: 'pc', name: 'Brother Tom', health: null, colour: '#b06bff', concentrating: true, conditions: [] },
  {
    id: 'gob',
    kind: 'group',
    name: 'Goblins',
    members: [
      { id: 'g2', kind: 'monster', name: 'G2', health: 'Bloodied', conditions: [c5('!', 'Frightened', 1, 'start', 'Tom')] },
      { id: 'g3', kind: 'monster', name: 'G3', health: 'Healthy', conditions: [] },
      { id: 'g4', kind: 'monster', name: 'G4', health: 'Dead', conditions: [] },
    ],
  },
  { id: 'm1', kind: 'monster', name: 'M1', health: 'Looking Rough', concentrating: true, conditions: [cc('Hexed', 3, 'end', 'Kael'), c5('✷', 'Stunned', 1, 'start')] },
  { id: 'kael', kind: 'pc', name: 'Kael', health: null, colour: '#2fbf71', conditions: [c5('⛓', 'Restrained', 2, 'end', 'M1')] },
  { id: 'wolf', kind: 'monster', name: 'Guard', friendly: true, health: 'Bloodied', conditions: [] },
  { id: 'lair', kind: 'lair', name: 'Lair', health: null, conditions: [] },
]

const HEALTH_COLOUR: Record<Health, string> = {
  Healthy: '#3fb950',
  Hurt: '#e3c341',
  Bloodied: '#f0883e',
  'Looking Rough': '#f85149',
  Dead: '#8b8b8b',
}
const ORDER: Health[] = ['Healthy', 'Hurt', 'Bloodied', 'Looking Rough', 'Dead']
const CONC = '◎'

const VARIANTS = ['D', 'E', 'A', 'B', 'C'] as const
type Variant = (typeof VARIANTS)[number]
const NAMES: Record<Variant, string> = {
  D: 'A + NPC card in its bright health colour + B Groups',
  E: 'A + NPC card in a deep health tint (as C) + B Groups',
  A: 'Bright cards, colour band on top',
  B: 'Solid edge rail, PCs filled with colour',
  C: 'Shaped cards, health tints the card, condition lines',
}
const SIZES = [1, 1.5, 2, 2.5, 3]

const STYLE = `
.slp { position: fixed; left: 0; top: 0; transform-origin: 0 0; overflow: hidden; pointer-events: none; font-family: system-ui, sans-serif; z-index: 1; }
.slp ol { position: absolute; inset: 0; margin: 0; padding: 0; list-style: none; }
.slp .card { position: absolute; box-sizing: border-box; overflow: hidden; transition: top 0.25s ease-out; }
.slp .face { position: absolute; left: 0; right: 0; top: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 0.12em; padding: 0.1em 0.2em; box-sizing: border-box; }
.slp .name { font-weight: 800; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.slp .badges { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.12em; max-width: 100%; }
.slp .dead { filter: grayscale(1); opacity: 0.45; }
@keyframes slp-worse { 0%,100% { box-shadow: 0 0 0 0 transparent; } 20%,60% { box-shadow: 0 0 0.25em 0.18em #ff3b30; } }
@keyframes slp-better { 0%,100% { box-shadow: 0 0 0 0 transparent; } 20%,60% { box-shadow: 0 0 0.25em 0.18em #34c759; } }
.slp .flash-worse { animation: slp-worse 1.4s ease-out; }
.slp .flash-better { animation: slp-better 1.4s ease-out; }

/* ---------- A: light parchment cards that pop off any dark map, a coloured band on top says PC/NPC ---------- */
.slp.A .card { background: #fbf6e9; color: #1d1a14; border: 0.08em solid #1d1a14; border-radius: 0.35em; box-shadow: 0 0.1em 0.4em rgba(0,0,0,0.7); }
.slp.A .card .band { position: absolute; left: 0; right: 0; top: 0; height: 0.32em; }
.slp.A .card.monster .band { background: #7a1f1f; } .slp.A .card.lair .band { background: #444; }
.slp.A .card.round { background: #1d1a14; color: #fbf6e9; font-weight: 800; }
.slp.A .card[aria-current] { outline: 0.18em solid #ffcc00; outline-offset: -0.18em; }
.slp.A .face { padding-top: 0.4em; }
.slp.A .health { font-size: 0.8em; font-weight: 700; padding: 0 0.4em; border-radius: 1em; color: #111; }
.slp.A .b { display: inline-flex; align-items: center; gap: 0.05em; font-size: 0.72em; line-height: 1; padding: 0.1em 0.25em; border-radius: 0.6em; background: #7a1f1f; color: #fff; white-space: nowrap; }
.slp.A .b.custom { background: #2f4f7a; }
.slp.A .b sup { font-size: 0.8em; font-weight: 800; }
.slp.A .b .own { opacity: 0.85; font-size: 0.85em; }
.slp.A .conc { color: #b06bff; font-weight: 900; }
.slp.A .members { font-size: 0.8em; display: flex; flex-direction: column; gap: 0.05em; width: 100%; }
.slp.A .member { display: flex; align-items: center; justify-content: center; gap: 0.25em; border-radius: 0.3em; }
.slp.A .member.on { background: #ffcc00; }
.slp.A .member .dot { width: 0.6em; height: 0.6em; border-radius: 50%; display: inline-block; }

/* ---------- B: a solid black rail along the whole edge; PC cards solid in their colour, NPC cards dark outline ---------- */
.slp.B .rail { position: absolute; left: 0; right: 0; bottom: 0; background: #0b0b0b; border-top: 0.12em solid #ffcc00; }
.slp.B .card { background: #1b1b1b; color: #fff; border: 0.1em solid #9a9a9a; border-radius: 0.2em 0.2em 0 0; }
.slp.B .card.pc { border-color: transparent; color: #fff; }
.slp.B .card.round { background: #ffcc00; color: #000; font-weight: 900; border-color: #ffcc00; }
.slp.B .card[aria-current] { border-color: #ffcc00; border-width: 0.18em; }
.slp.B .card.pc[aria-current] { box-shadow: inset 0 0 0 0.18em #ffcc00; }
.slp.B .hbar { position: absolute; left: 0; right: 0; height: 0.22em; }
.slp.B .health { font-size: 0.75em; font-weight: 700; }
.slp.B .b { font-size: 0.72em; font-weight: 700; line-height: 1; white-space: nowrap; padding: 0.08em 0.2em; border-radius: 0.2em; background: rgba(255,255,255,0.14); }
.slp.B .b.custom { font-style: italic; background: rgba(120,170,255,0.25); }
.slp.B .b .edge { color: #ffcc00; }
.slp.B .conc { position: absolute; right: 0.12em; top: 0.08em; font-size: 0.9em; color: #ffcc00; }
.slp.B .members { font-size: 0.78em; width: 100%; display: flex; flex-direction: column; gap: 0.04em; }
.slp.B .member { display: flex; justify-content: space-between; gap: 0.2em; padding: 0 0.2em; border-left: 0.25em solid transparent; }
.slp.B .member.on { background: #ffcc00; color: #000; }

/* ---------- C: PCs are round-topped shields, NPCs notched; the whole card is tinted by health; conditions are lines ---------- */
.slp.C .card { color: #fff; border: 0.08em solid rgba(255,255,255,0.85); box-shadow: 0 0 0.35em rgba(0,0,0,0.9); }
.slp.C .card.pc { border-radius: 0.7em 0.7em 0.15em 0.15em; border-width: 0.16em; }
.slp.C .card.monster, .slp.C .card.group { clip-path: polygon(0.35em 0, calc(100% - 0.35em) 0, 100% 0.35em, 100% 100%, 0 100%, 0 0.35em); border-radius: 0; }
.slp.C .card.lair { background: #3a3a3a; }
.slp.C .card.round { background: #fff; color: #000; font-weight: 900; }
.slp.C .card[aria-current] { border-color: #ffcc00; border-width: 0.2em; }
.slp.C .face { align-items: stretch; justify-content: flex-start; }
.slp.C .top { display: flex; justify-content: space-between; align-items: center; gap: 0.2em; }
.slp.C .health { font-size: 0.72em; text-align: left; opacity: 0.95; }
.slp.C .lines { display: flex; flex-direction: column; gap: 0.02em; font-size: 0.66em; line-height: 1.12; }
.slp.C .line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.slp.C .line .n { font-weight: 800; }
.slp.C .line.custom .t { font-style: italic; }
.slp.C .conc { font-weight: 900; color: #ffcc00; }
.slp.C .members { font-size: 0.72em; display: flex; flex-direction: column; gap: 0.05em; }
.slp.C .member { display: flex; justify-content: space-between; padding: 0 0.2em; border-radius: 0.2em; }
.slp.C .member.on { outline: 0.12em solid #ffcc00; }


/* ---------- D/E: A's cards; NPC cards take their health colour; Groups as in B ---------- */
.slp.D .card, .slp.E .card { background: #fbf6e9; color: #1d1a14; border: 0.08em solid #1d1a14; border-radius: 0.35em; box-shadow: 0 0.1em 0.4em rgba(0,0,0,0.7); }
.slp.D .card .band, .slp.E .card .band { position: absolute; left: 0; right: 0; top: 0; height: 0.45em; border-bottom: 0.07em solid #1d1a14; }
.slp.D .card:not(.round), .slp.E .card:not(.round) { border-width: 0.14em; }
.slp.D .card.round, .slp.E .card.round { background: #1d1a14; color: #fbf6e9; font-weight: 800; }
.slp.D .card[aria-current], .slp.E .card[aria-current] { outline: 0.22em solid #000; outline-offset: 0; box-shadow: 0 0 0.6em 0.15em rgba(0,0,0,0.9); }
.slp.D .face, .slp.E .face { align-items: stretch; }
.slp.D .name, .slp.D .health, .slp.E .name, .slp.E .health { text-align: center; }
.slp.D .lines, .slp.E .lines { display: flex; flex-direction: column; gap: 0.02em; font-size: 0.66em; line-height: 1.12; text-align: left; }
.slp.D .line, .slp.E .line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.slp.D .line .n, .slp.E .line .n { font-weight: 800; }
.slp.D .line.custom .t, .slp.E .line.custom .t { font-style: italic; }
.slp.D .face, .slp.E .face { padding-top: 0.5em; }
.slp.D .health, .slp.E .health { font-size: 0.8em; font-weight: 700; }
.slp.E .card.monster { color: #fff; }
.slp.D .b, .slp.E .b { display: inline-flex; align-items: center; gap: 0.05em; font-size: 0.72em; line-height: 1; padding: 0.1em 0.25em; border-radius: 0.6em; background: #1d1a14; color: #fff; white-space: nowrap; }
.slp.D .b.custom, .slp.E .b.custom { background: #2f4f7a; }
.slp.D .b sup, .slp.E .b sup { font-size: 0.8em; font-weight: 800; }
.slp.D .b .own, .slp.E .b .own { opacity: 0.85; font-size: 0.85em; }
.slp.D .conc, .slp.E .conc { font-weight: 900; }
.slp.D .card.group, .slp.E .card.group { background: #1b1b1b; color: #fff; border-color: #9a9a9a; }
.slp.D .members, .slp.E .members { font-size: 0.78em; width: 100%; display: flex; flex-direction: column; gap: 0.04em; }
.slp.D .member, .slp.E .member { display: flex; justify-content: space-between; gap: 0.2em; padding: 0 0.2em; border-left: 0.25em solid transparent; }
.slp.D .member .b, .slp.E .member .b { background: rgba(255,255,255,0.18); }
.slp-bar { position: fixed; left: 50%; top: 12px; transform: translateX(-50%); z-index: 10; background: #ff2d95; color: #fff; font: 600 14px system-ui, sans-serif; padding: 6px 14px; border-radius: 999px; box-shadow: 0 2px 10px rgba(0,0,0,0.6); display: flex; gap: 12px; align-items: center; }
.slp-bar button { all: unset; cursor: pointer; padding: 0 6px; font-size: 16px; }
.slp-bar small { opacity: 0.85; font-weight: 400; }
`

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

/** "² ▸Tom": turns left, start/end, whose turn (left out when it's the card's own). */
function endsText(c: Cond, arrows = true): string {
  const parts: string[] = []
  if (c.turnsLeft !== null) parts.push(String(c.turnsLeft))
  if (c.edge) parts.push(arrows ? (c.edge === 'start' ? '▸' : '◂') : c.edge)
  if (c.owner) parts.push(c.owner)
  return parts.join(arrows ? '' : ' ')
}

export class StripLookPrototype {
  private root = el('div', 'slp A')
  private rail = el('div', 'rail')
  private list = el('ol')
  private bar = el('div', 'slp-bar')
  private variant: Variant = (VARIANTS.includes(localStorage.getItem('slp-variant') as Variant) ? (localStorage.getItem('slp-variant') as Variant) : 'D')
  private size = Number(localStorage.getItem('slp-size')) || 1
  private active = 1
  private flash = new Map<string, 'flash-worse' | 'flash-better'>()
  private last: { box: Box; scale: number; inchPx: number; edge: StripEdge; flipped: boolean } | null = null

  constructor() {
    const style = el('style')
    style.textContent = STYLE
    document.head.append(style)
    this.root.append(this.rail, this.list)
    document.body.append(this.root, this.bar)
    window.addEventListener('keydown', (e) => {
      const i = VARIANTS.indexOf(this.variant)
      if (e.key === 'ArrowRight') this.variant = VARIANTS[(i + 1) % VARIANTS.length]
      else if (e.key === 'ArrowLeft') this.variant = VARIANTS[(i + VARIANTS.length - 1) % VARIANTS.length]
      else if (e.key === 'ArrowUp') this.size = SIZES[Math.min(SIZES.length - 1, SIZES.indexOf(this.size) + 1)] ?? 1
      else if (e.key === 'ArrowDown') this.size = SIZES[Math.max(0, SIZES.indexOf(this.size) - 1)] ?? 1
      else if (e.key.toLowerCase() === 'h') this.changeHealth()
      else if (e.key.toLowerCase() === 't') this.active = (this.active + 1) % ENTRIES.length
      else return
      localStorage.setItem('slp-variant', this.variant)
      localStorage.setItem('slp-size', String(this.size))
      this.redraw()
    })
    setInterval(() => {
      this.changeHealth()
      this.redraw()
    }, 6000)
  }

  /** G1 and M1 take turns getting worse and better, to show the flash. */
  private tick = 0
  private changeHealth() {
    const pick = this.tick++ % 2 === 0 ? (ENTRIES[1] as Fake) : (ENTRIES[4] as Fake)
    const h = ORDER.indexOf(pick.health!)
    const worse = h < 3 && (this.tick % 4 < 2 || h === 0)
    const next = ORDER[worse ? h + 1 : Math.max(0, h - 1)]
    if (next === pick.health) return
    this.flash.set(pick.id, worse ? 'flash-worse' : 'flash-better')
    pick.health = next
    setTimeout(() => this.flash.delete(pick.id), 1500)
  }

  private redraw() {
    if (this.last) this.draw(this.last.box, this.last.scale, this.last.inchPx, this.last.edge, this.last.flipped)
  }

  draw(box: Box, scale: number, baseInchPx: number, edge: StripEdge, flipped: boolean) {
    this.last = { box, scale, inchPx: baseInchPx, edge, flipped }
    const inchPx = baseInchPx * this.size
    this.root.className = `slp ${this.variant}`
    this.bar.replaceChildren(
      Object.assign(el('button', '', '◀'), { onclick: () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft' })) }),
      el('span', '', `PROTOTYPE ${this.variant}: ${NAMES[this.variant]} · size ${this.size}×`),
      Object.assign(el('button', '', '▶'), { onclick: () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })) }),
      el('small', '', '←→ variant · ↑↓ size · H health · T turn'),
    )
    const horizontal = edge === 'top' || edge === 'bottom'
    const length = (horizontal ? box.width : box.height) / scale
    const hand = handLayout({ count: ENTRIES.length, activeIndex: this.active, lengthPx: length, inchPx, flipped })
    const px = (v: number) => `${v * scale}px`
    const { width, depth, shown } = hand.card
    Object.assign(this.root.style, {
      width: px(length),
      height: px(depth),
      fontSize: px(0.17 * inchPx),
      transform: `translate(${box.left}px, ${box.top}px) ${edgeTransform(edge, box.width, box.height, depth * scale)}`,
    })
    Object.assign(this.rail.style, { height: px(shown * 0.82), display: this.variant === 'B' ? '' : 'none' })
    const place = (card: HTMLElement, face: HTMLElement, start: number, w: number, raised: boolean, z: number) => {
      Object.assign(card.style, { left: px(start), width: px(w), height: px(depth), top: px(raised ? 0 : depth - shown), zIndex: String(z) })
      Object.assign(face.style, { height: px(shown), transform: flipped ? 'rotate(180deg)' : '' })
    }
    const round = el('li', 'card round')
    const roundFace = el('div', 'face', 'Round 3')
    round.append(roundFace)
    place(round, roundFace, hand.round.start, hand.round.width, false, 0)
    const cards = ENTRIES.map((entry, i) => {
      const card = el('li', `card ${entry.kind}`)
      const face = el('div', 'face')
      card.append(face)
      if (i === this.active) card.setAttribute('aria-current', 'step')
      this.fill(card, face, entry, shown, px)
      const { start, raised, z } = hand.cards[i]
      place(card, face, start, width, raised, z)
      return card
    })
    this.list.replaceChildren(round, ...cards)
  }

  private fill(card: HTMLElement, face: HTMLElement, e: Entry, shown: number, px: (v: number) => string) {
    const v = this.variant
    const fl = this.flash.get(e.id) ?? (e.kind === 'group' ? e.members.map((m) => this.flash.get(m.id)).find(Boolean) : undefined)
    if (fl) card.classList.add(fl)
    if (e.kind !== 'group' && e.health === 'Dead') card.classList.add('dead')
    const pcColour = e.kind === 'pc' ? (e.colour ?? DEFAULT_PC) : null

    if (v === 'D' || v === 'E') {
      const band = el('div', 'band')
      card.prepend(band)
      const side = pcColour ?? (e.kind === 'lair' ? '#444' : e.friendly ? FRIENDLY_BAND : NPC_BAND)
      band.style.background = side
      card.style.borderColor = side
      if (e.kind === 'group') {
        face.append(el('span', 'name', e.name), this.membersB(e.members))
        return
      }
      if (e.health) card.style.background = v === 'D' ? HEALTH_COLOUR[e.health] : tint(HEALTH_COLOUR[e.health])
      const name = el('span', 'name', e.name)
      if (e.concentrating) name.append(el('span', 'conc', ` ${CONC}`))
      face.append(name)
      if (e.health) face.append(el('span', 'health', e.health))
      if (e.conditions.length) face.append(this.linesC(e.conditions))
      return
    }

    if (v === 'A') {
      const band = el('div', 'band')
      if (pcColour) band.style.background = pcColour
      card.prepend(band)
      if (pcColour) card.style.borderColor = pcColour
      if (e.kind === 'group') {
        face.append(el('span', 'name', e.name), this.membersA(e.members))
        return
      }
      const name = el('span', 'name', e.name)
      if (e.concentrating) name.append(el('span', 'conc', ` ${CONC}`))
      face.append(name)
      if (e.health) {
        const h = el('span', 'health', e.health)
        h.style.background = HEALTH_COLOUR[e.health]
        face.append(h)
      }
      if (e.conditions.length) face.append(this.badgesA(e.conditions))
      return
    }

    if (v === 'B') {
      if (pcColour) card.style.background = pcColour
      if (e.kind === 'group') {
        face.append(el('span', 'name', e.name), this.membersB(e.members))
        return
      }
      if (e.health) {
        const bar = el('div', 'hbar')
        bar.style.background = HEALTH_COLOUR[e.health]
        bar.style.top = px(shown - shown * 0.14)
        card.append(bar)
      }
      if (e.concentrating) card.append(el('span', 'conc', CONC))
      face.append(el('span', 'name', e.name))
      if (e.health) {
        const h = el('span', 'health', e.health)
        h.style.color = HEALTH_COLOUR[e.health]
        face.append(h)
      }
      if (e.conditions.length) face.append(this.badgesB(e.conditions))
      return
    }

    // C
    if (e.kind === 'group') {
      card.style.background = '#2a2a2a'
      face.append(el('span', 'name', e.name), this.membersC(e.members))
      return
    }
    card.style.background = e.health ? tint(HEALTH_COLOUR[e.health]) : pcColour ? tint(pcColour) : ''
    if (pcColour) card.style.borderColor = pcColour
    const top = el('div', 'top')
    top.append(el('span', 'name', e.name))
    if (e.concentrating) top.append(el('span', 'conc', CONC))
    face.append(top)
    if (e.health) face.append(el('span', 'health', e.health))
    if (e.conditions.length) face.append(this.linesC(e.conditions))
  }

  /** C's Conditions: one written-out line each, "☠ Poisoned · 2 end Tom". */
  private linesC(conds: Cond[]) {
    const lines = el('div', 'lines')
    for (const c of conds) {
      const line = el('div', `line ${c.glyph ? '' : 'custom'}`)
      line.append(el('span', 'n', `${c.glyph ?? '✦'} `), el('span', 't', c.name))
      const ends = endsText(c, false)
      if (ends) line.append(el('span', '', ` · ${ends}`))
      lines.append(line)
    }
    return lines
  }

  private badgesA(conds: Cond[]) {
    const w = el('div', 'badges')
    for (const c of conds) {
      const b = el('span', `b ${c.glyph ? '' : 'custom'}`, c.glyph ?? c.name)
      b.title = c.name
      if (c.turnsLeft !== null) b.append(el('sup', '', String(c.turnsLeft)))
      if (c.edge || c.owner) b.append(el('span', 'own', `${c.edge === 'start' ? '▸' : c.edge === 'end' ? '◂' : ''}${c.owner ?? ''}`))
      w.append(b)
    }
    return w
  }

  private badgesB(conds: Cond[]) {
    const w = el('div', 'badges')
    for (const c of conds) {
      const b = el('span', `b ${c.glyph ? '' : 'custom'}`, c.glyph ? `${c.glyph}` : c.name)
      if (c.turnsLeft !== null) b.append(` ${c.turnsLeft}`)
      if (c.edge) b.append(el('span', 'edge', c.edge === 'start' ? '▸' : '◂'))
      if (c.owner) b.append(` ${c.owner}`)
      w.append(b)
    }
    return w
  }

  private membersA(ms: Fake[]) {
    const w = el('div', 'members')
    for (const m of ms) {
      const line = el('div', `member ${ENTRIES[this.active].id === m.id ? 'on' : ''}`)
      const dot = el('span', 'dot')
      dot.style.background = HEALTH_COLOUR[m.health!]
      line.append(dot, el('span', '', m.name))
      if (m.health === 'Dead') line.classList.add('dead')
      if (m.conditions.length) line.append(this.badgesA(m.conditions))
      w.append(line)
    }
    return w
  }

  private membersB(ms: Fake[]) {
    const w = el('div', 'members')
    for (const m of ms) {
      const line = el('div', 'member')
      line.style.borderLeftColor = HEALTH_COLOUR[m.health!]
      line.append(el('span', '', m.name))
      const h = el('span', '', m.health!)
      h.style.color = HEALTH_COLOUR[m.health!]
      line.append(h)
      if (m.health === 'Dead') line.classList.add('dead')
      if (m.conditions.length) line.append(this.badgesB(m.conditions))
      w.append(line)
    }
    return w
  }

  private membersC(ms: Fake[]) {
    const w = el('div', 'members')
    for (const m of ms) {
      const line = el('div', 'member')
      line.style.background = tint(HEALTH_COLOUR[m.health!])
      line.append(el('span', '', m.name), el('span', '', m.conditions.map((c) => `${c.glyph ?? '✦'}${endsText(c)}`).join(' ') || m.health!))
      if (m.health === 'Dead') line.classList.add('dead')
      w.append(line)
    }
    return w
  }
}

/** A darkened version of `hex`, so white text stays readable on it. */
function tint(hex: string): string {
  const n = parseInt(hex.slice(1), 16)
  const f = (v: number) => Math.round(v * 0.55)
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`
}
