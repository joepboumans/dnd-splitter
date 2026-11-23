// The Turn Order Strip (ADR-0013, ADR-0014): an HTML overlay above the Map, on one physical edge of the Player Display,
// drawn as a hand of cards sized at Table Scale. It sits outside the pixi world, so it does not turn with the Player
// Viewport, and keeps Table Scale whatever the Player Zoom. Cards show their side and health in colour (ADR-0027).
import { stripCards, type StripCard } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripConditionView, StripEdge, TurnOrderStripView } from '../../../core/types'
import { handLayout } from './stripLayout'
import { cardFill, conditionLine, healthFlashes, HEALTH_COLOURS, sideColour, type HealthFlash } from './stripLook'

/** A rectangle on the page, in CSS pixels. */
export interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** Text height on a card, in inches at Table Scale. */
const TEXT_IN = 0.17

/**
 * CSS transform (origin top left) taking the strip, laid out as if on the bottom edge (`length` long, `thickness`
 * thick, cards reading left to right), to `edge` of a `width` x `height` box. Its bottom always faces the edge, so it
 * reads upright for players sitting there.
 */
export function edgeTransform(edge: StripEdge, width: number, height: number, thickness: number): string {
  switch (edge) {
    case 'bottom':
      return `translate(0px, ${height - thickness}px)`
    case 'top':
      return `translate(${width}px, ${thickness}px) rotate(180deg)`
    case 'left':
      return `translate(${thickness}px, 0px) rotate(90deg)`
    case 'right':
      return `translate(${width - thickness}px, ${height}px) rotate(-90deg)`
  }
}

/** The Restrained glyph: two chain links, drawn rather than ⛓, which the Player Screen's font lacks (ADR-0027). */
const CHAIN_SVG = `<svg viewBox="0 0 16 16" width="1em" height="1em" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2">
<rect x="1" y="5" width="8" height="6" rx="3" transform="rotate(-30 5 8)"/><rect x="7" y="5" width="8" height="6" rx="3" transform="rotate(-30 11 8)"/></svg>`

/** How long a card flashes when its Health Description changes, in ms; matches the CSS animation. */
const FLASH_MS = 1400

const STYLE = `
.turn-order-strip { position: fixed; left: 0; top: 0; transform-origin: 0 0; overflow: hidden; pointer-events: none;
  font-family: system-ui, sans-serif; color: #1d1a14; z-index: 1; }
.turn-order-strip[hidden] { display: none; }
.turn-order-strip ol { position: absolute; inset: 0; margin: 0; padding: 0; list-style: none; }
.turn-order-strip .card { position: absolute; box-sizing: border-box; background: #fbf6e9; color: #1d1a14;
  border: 0.14em solid #1d1a14; border-radius: 0.35em; overflow: hidden; transition: top 0.25s ease-out;
  box-shadow: 0 0.1em 0.4em rgba(0, 0, 0, 0.7); }
.turn-order-strip .band { position: absolute; left: 0; right: 0; top: 0; height: 0.45em; border-bottom: 0.07em solid #1d1a14; }
.turn-order-strip .face { position: absolute; left: 0; right: 0; top: 0; display: flex; flex-direction: column;
  align-items: stretch; justify-content: center; gap: 0.12em; padding: 0.5em 0.2em 0.1em; box-sizing: border-box; }
.turn-order-strip .round { background: #1d1a14; color: #fbf6e9; border-width: 0.08em; font-weight: 800; line-height: 1.1; text-align: center; }
.turn-order-strip .round .face { padding: 0 0.2em; align-items: center; }
.turn-order-strip li[aria-current="step"] { outline: 0.22em solid #000; outline-offset: 0; box-shadow: 0 0 0.6em 0.15em rgba(0, 0, 0, 0.9); }
.turn-order-strip li.dead { filter: grayscale(1); opacity: 0.5; }
.turn-order-strip .name { font-weight: 800; text-align: center; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.turn-order-strip .health { font-size: 0.8em; font-weight: 700; text-align: center; white-space: nowrap; }
.turn-order-strip .lines { display: flex; flex-direction: column; gap: 0.02em; min-width: 0; font-size: 0.66em; line-height: 1.12; text-align: left; }
.turn-order-strip .line { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.turn-order-strip .line .glyph { font-weight: 800; }
.turn-order-strip .line .glyph svg { vertical-align: -0.12em; }
.turn-order-strip .line.custom .condition-name { font-style: italic; }
.turn-order-strip .concentrating { font-weight: 900; }
.turn-order-strip .group { background: #1b1b1b; color: #fff; }
.turn-order-strip .members { display: flex; flex-direction: column; align-items: stretch; gap: 0.04em; max-width: 100%;
  font-size: 0.78em; line-height: 1.1; }
.turn-order-strip .member { padding: 0 0.2em; border-left: 0.25em solid transparent; border-radius: 0.2em; overflow: hidden; }
.turn-order-strip .member-head { display: flex; justify-content: space-between; gap: 0.2em; white-space: nowrap; }
.turn-order-strip .member.active { background: #ffd34d; color: #1c1812; font-weight: 700; }
.turn-order-strip .member.active .member-health { color: inherit !important; }
.turn-order-strip .member s { opacity: 0.6; }
@keyframes strip-flash-worse { 0%, 100% { box-shadow: 0 0 0 0 transparent; } 20%, 60% { box-shadow: 0 0 0.25em 0.18em #ff3b30; } }
@keyframes strip-flash-better { 0%, 100% { box-shadow: 0 0 0 0 transparent; } 20%, 60% { box-shadow: 0 0 0.25em 0.18em #34c759; } }
.turn-order-strip .flash-worse { animation: strip-flash-worse ${FLASH_MS}ms ease-out; }
.turn-order-strip .flash-better { animation: strip-flash-better ${FLASH_MS}ms ease-out; }
`

/** Draws the Turn Order Strip into the page; `draw` again on every Player Screen model or layout change. */
export class TurnOrderStrip {
  private readonly root = document.createElement('div')
  private readonly round = document.createElement('div')
  private readonly roundFace = face()
  private readonly list = document.createElement('ol')
  /** Each card, by Combatant or Group id, kept from draw to draw. */
  private cards = new Map<string, Card>()
  /** The Strip last drawn, to see whose Health Description changed. */
  private previous: TurnOrderStripView | null = null
  /** Cards flashing now, by card id, until their timer ends it. */
  private flashing = new Map<string, { flash: HealthFlash; timer: ReturnType<typeof setTimeout> }>()

  constructor() {
    const style = document.createElement('style')
    style.textContent = STYLE
    document.head.appendChild(style)
    this.root.className = 'turn-order-strip'
    this.round.className = 'card round'
    this.round.append(this.roundFace)
    this.list.setAttribute('aria-label', 'Turn Order Strip')
    this.root.append(this.round, this.list)
    this.root.hidden = true
    document.body.appendChild(this.root)
  }

  /**
   * Shows `strip` (or nothing while there is no Combat) on its edge of `box`, the Player Display's rectangle in CSS
   * pixels; `scale` is CSS pixels per Player Display pixel, and `inchPx` Player Display pixels per inch (Table Scale).
   */
  draw(strip: TurnOrderStripView | null, box: Box, scale: number, inchPx: number) {
    this.root.hidden = !strip
    // Health flashes come from comparing with the Strip last drawn, so nothing flashes as Combat starts.
    const flashes = strip ? healthFlashes(this.previous, strip) : new Map<string, HealthFlash>()
    this.previous = strip
    if (!strip) {
      this.list.replaceChildren()
      this.cards.clear()
      for (const { timer } of this.flashing.values()) clearTimeout(timer)
      this.flashing.clear()
      return
    }
    const horizontal = strip.edge === 'top' || strip.edge === 'bottom'
    const length = (horizontal ? box.width : box.height) / scale
    const stripCardList = stripCards(strip)
    const hand = handLayout({
      count: stripCardList.length,
      activeIndex: stripCardList.findIndex((c) => c.active),
      lengthPx: length,
      inchPx,
      flipped: strip.flipped,
      size: strip.size,
    })
    const px = (v: number) => `${v * scale}px`
    const { width, depth, shown } = hand.card
    Object.assign(this.root.style, {
      width: px(length),
      height: px(depth),
      fontSize: px(TEXT_IN * inchPx * strip.size),
      transform: `translate(${box.left}px, ${box.top}px) ${edgeTransform(strip.edge, box.width, box.height, depth * scale)}`,
    })
    // Laid out as if on the bottom edge: a card's lower half is past the strip's bottom, off the screen, unless raised.
    const place = (card: HTMLElement, cardFace: HTMLElement, start: number, cardWidth: number, raised: boolean, z: number) => {
      Object.assign(card.style, { left: px(start), width: px(cardWidth), height: px(depth), top: px(raised ? 0 : depth - shown), zIndex: String(z) })
      Object.assign(cardFace.style, { height: px(shown), transform: strip.flipped ? 'rotate(180deg)' : '' })
    }
    place(this.round, this.roundFace, hand.round.start, hand.round.width, false, 0)
    this.roundFace.textContent = `Round ${strip.round}`

    // Each Combatant, and each Group, keeps its card element from draw to draw, so a turn moves the cards (and the
    // active one slides out) rather than replacing them.
    const cards = new Map<string, Card>()
    const ordered = stripCardList.map((c, i) => {
      const kept = this.cards.get(c.id) ?? { card: document.createElement('li'), cardFace: face() }
      cards.set(c.id, kept)
      fill(kept, c)
      this.flash(c.id, kept.card, flashes.get(c.id))
      const { start, raised, z } = hand.cards[i]
      place(kept.card, kept.cardFace, start, width, raised, z)
      return kept.card
    })
    this.cards = cards
    // Only reorder the list when the turn order changed: moving an element would cut its slide short.
    const inOrder = ordered.length === this.list.children.length && ordered.every((card, i) => this.list.children[i] === card)
    if (!inOrder) this.list.replaceChildren(...ordered)
  }

  /** Starts card `id`'s health flash (`flash`), or keeps one already going through the redraw. */
  private flash(id: string, card: HTMLElement, flash: HealthFlash | undefined) {
    const going = this.flashing.get(id)
    if (flash) {
      if (going) clearTimeout(going.timer)
      card.classList.remove('flash-worse', 'flash-better')
      // Reading the layout restarts the animation when the same flash comes again.
      void card.offsetWidth
      const timer = setTimeout(() => {
        this.flashing.delete(id)
        card.classList.remove(flash)
      }, FLASH_MS)
      this.flashing.set(id, { flash, timer })
      card.classList.add(flash)
    } else if (going) card.classList.add(going.flash)
  }
}

/** A Combatant's card and the part of it on the screen. */
interface Card {
  card: HTMLLIElement
  cardFace: HTMLElement
}

/**
 * Writes a card (ADR-0027): a band and border in its side's colour, a monster filled with its Health Description's
 * colour, its name (◎ while Concentrating), Health Description and one line per Condition; or a Group's dark card with
 * one row per member. No image (ADR-0014).
 */
function fill({ card, cardFace }: Card, c: StripCard) {
  const dead = c.kind === 'group' ? c.dead : c.combatant.dead
  card.className = ['card', c.kind === 'group' ? 'group' : c.combatant.kind, dead ? 'dead' : ''].join(' ').trim()
  card.setAttribute('aria-label', c.kind === 'group' ? c.name : c.combatant.name)
  if (c.active) card.setAttribute('aria-current', 'step')
  else card.removeAttribute('aria-current')
  const side = sideColour(c)
  card.style.borderColor = side
  card.style.background = (c.kind === 'combatant' && cardFill(c.combatant)) || ''
  card.dataset.side = side
  const band = card.querySelector<HTMLElement>(':scope > .band') ?? div('band')
  band.style.background = side
  if (c.kind === 'group') fillGroup(cardFace, c.name, c.members)
  else fillCombatant(cardFace, c.combatant)
  if (band.parentNode !== card) card.prepend(band)
  if (cardFace.parentNode !== card) card.append(cardFace)
}

function fillCombatant(cardFace: HTMLElement, c: StripCombatantView) {
  cardFace.replaceChildren(nameOf(c))
  if (c.health) cardFace.append(span('health', c.health))
  if (c.conditions.length) cardFace.append(conditionLines(c.conditions))
}

/** A name, with ◎ after it while Concentrating (a symbol only, never the spell or its duration). */
function nameOf(c: StripCombatantView): HTMLElement {
  const name = span('name', c.name)
  if (c.concentrating) {
    const mark = span('concentrating', ' ◎')
    mark.setAttribute('role', 'img')
    mark.setAttribute('aria-label', 'Concentrating')
    mark.title = 'Concentrating'
    name.append(mark)
  }
  return name
}

/**
 * A Group's card (ADR-0015): its name, then a row per member with a health-coloured left edge, its Token Label, its
 * Health Description in that colour and its Conditions. The member taking its turn is highlighted; a Dead one is
 * crossed out.
 */
function fillGroup(cardFace: HTMLElement, name: string, members: StripCombatantView[]) {
  const rows = div('members')
  rows.append(
    ...members.map((m) => {
      const row = div(m.active ? 'member active' : 'member')
      row.dataset.combatantId = m.id
      if (m.health) row.style.borderLeftColor = HEALTH_COLOURS[m.health]
      const head = div('member-head')
      const parts: (HTMLElement | string)[] = [nameOf(m)]
      if (m.health) {
        const health = span('member-health', m.health)
        health.style.color = HEALTH_COLOURS[m.health]
        parts.push(' ', health)
      }
      if (m.dead) {
        const struck = document.createElement('s')
        struck.append(...parts)
        head.append(struck)
      } else head.append(...parts)
      row.append(head)
      if (m.conditions.length) row.append(conditionLines(m.conditions))
      return row
    }),
  )
  cardFace.replaceChildren(span('name', name), rows)
}

/** One line per Condition: "☠ Poisoned · 2 end Tom", a Custom Condition's "✦ Hexed" in italics; too long ends in "…". */
function conditionLines(conditions: StripConditionView[]): HTMLElement {
  const lines = div('lines')
  lines.append(
    ...conditions.map((c) => {
      const { glyph, name, custom, when } = conditionLine(c)
      const line = div(custom ? 'line custom' : 'line')
      const mark = span('glyph', glyph ?? '')
      if (glyph === null) mark.innerHTML = CHAIN_SVG
      line.append(mark, ' ', span('condition-name', name))
      if (when) line.append(` · ${when}`)
      return line
    }),
  )
  return lines
}

function span(className: string, text: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = className
  el.textContent = text
  return el
}

function div(className: string): HTMLDivElement {
  const el = document.createElement('div')
  el.className = className
  return el
}

/** The part of a card on the screen while it is not raised; it turns 180° when the strip's text is flipped. */
function face(): HTMLDivElement {
  const f = document.createElement('div')
  f.className = 'face'
  return f
}
