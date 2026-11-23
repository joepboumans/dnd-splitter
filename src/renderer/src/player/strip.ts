// The Turn Order Strip (ADR-0013, ADR-0014): an HTML overlay above the Map, on one physical edge of the Player Display,
// drawn as a hand of cards sized at Table Scale. It sits outside the pixi world, so it does not turn with the Player
// Viewport, and keeps Table Scale whatever the Player Zoom.
import { fiveELabel, type FiveECondition, type PlayerCondition } from '../../../core/conditions'
import { stripCards, type StripCard } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripEdge, TurnOrderStripView } from '../../../core/types'
import { handLayout } from './stripLayout'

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

/** A glyph per 5e condition, drawn in a badge; the name is its accessible label and tooltip. */
const CONDITION_GLYPHS: Record<FiveECondition, string> = {
  blinded: '◉',
  charmed: '♥',
  deafened: '♪',
  exhaustion: '☾',
  frightened: '!',
  grappled: '✊',
  incapacitated: '✕',
  invisible: '◌',
  paralyzed: '⚡',
  petrified: '◆',
  poisoned: '☠',
  prone: '⤓',
  restrained: '⛓',
  stunned: '✷',
  unconscious: 'z',
}

/**
 * A 5e condition as its glyph badge; a Custom Condition (ADR-0025), which has no icon, as a small text chip with its
 * name until the Strip's final look for it is decided (#145).
 */
function conditionIcon(condition: PlayerCondition): HTMLElement {
  if (condition.kind === 'custom') return span('condition custom', condition.name)
  return fiveEIcon(condition.condition)
}

function fiveEIcon(condition: FiveECondition): HTMLElement {
  const icon = document.createElement('span')
  icon.className = 'condition'
  icon.setAttribute('role', 'img')
  icon.setAttribute('aria-label', fiveELabel(condition))
  icon.title = fiveELabel(condition)
  icon.textContent = CONDITION_GLYPHS[condition]
  return icon
}

/** The Concentrating symbol (GLOSSARY): players see only that it is there, never the spell or its duration. */
function concentrationIcon(): HTMLElement {
  const icon = document.createElement('span')
  icon.className = 'condition concentrating'
  icon.setAttribute('role', 'img')
  icon.setAttribute('aria-label', 'Concentrating')
  icon.title = 'Concentrating'
  icon.textContent = '◎'
  return icon
}

const STYLE = `
.turn-order-strip { position: fixed; left: 0; top: 0; transform-origin: 0 0; overflow: hidden; pointer-events: none;
  font-family: system-ui, sans-serif; color: #f2ead7; z-index: 1; }
.turn-order-strip[hidden] { display: none; }
.turn-order-strip ol { position: absolute; inset: 0; margin: 0; padding: 0; list-style: none; }
.turn-order-strip .card { position: absolute; box-sizing: border-box; background: rgba(28, 24, 18, 0.95);
  border: 2px solid #6b5a33; border-radius: 0.5em; overflow: hidden; transition: top 0.25s ease-out;
  box-shadow: 0 0 0.4em rgba(0, 0, 0, 0.6); }
.turn-order-strip .face { position: absolute; left: 0; right: 0; top: 0; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 0.15em; padding: 0 0.2em; box-sizing: border-box; }
.turn-order-strip .round { background: rgba(20, 17, 12, 0.92); font-weight: 700; line-height: 1.1; text-align: center; }
.turn-order-strip li[aria-current="step"] { border-color: #ffd34d; box-shadow: 0 0 0.6em #ffd34d; background: rgba(60, 48, 18, 0.97); }
.turn-order-strip li.dead { filter: grayscale(1); opacity: 0.5; }
.turn-order-strip .name { font-weight: 700; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.turn-order-strip .health { font-size: 0.85em; color: #d8c9a3; white-space: nowrap; }
.turn-order-strip .conditions { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.15em; max-width: 100%; }
.turn-order-strip .members { display: flex; flex-direction: column; align-items: stretch; gap: 0.05em; max-width: 100%;
  font-size: 0.85em; line-height: 1.1; }
.turn-order-strip .member { display: flex; align-items: center; justify-content: center; gap: 0.25em; padding: 0 0.2em;
  border-radius: 0.3em; white-space: nowrap; overflow: hidden; }
.turn-order-strip .member.active { background: #ffd34d; color: #1c1812; font-weight: 700; }
.turn-order-strip .member s { opacity: 0.6; }
.turn-order-strip .condition { display: inline-flex; align-items: center; justify-content: center; width: 1.1em; height: 1.1em;
  border-radius: 50%; background: #7a1f1f; color: #fff; font-size: 0.8em; line-height: 1; }
.turn-order-strip .condition.custom { width: auto; height: auto; padding: 0.05em 0.35em; border-radius: 0.5em; background: #1f5a52;
  white-space: nowrap; }
.turn-order-strip .condition.concentrating { background: #5a3d8a; }
`

/** Draws the Turn Order Strip into the page; `draw` again on every Player Screen model or layout change. */
export class TurnOrderStrip {
  private readonly root = document.createElement('div')
  private readonly round = document.createElement('div')
  private readonly roundFace = face()
  private readonly list = document.createElement('ol')
  /** Each card, by Combatant or Group id, kept from draw to draw. */
  private cards = new Map<string, Card>()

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
    if (!strip) {
      this.list.replaceChildren()
      this.cards.clear()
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
      const { start, raised, z } = hand.cards[i]
      place(kept.card, kept.cardFace, start, width, raised, z)
      return kept.card
    })
    this.cards = cards
    // Only reorder the list when the turn order changed: moving an element would cut its slide short.
    const inOrder = ordered.length === this.list.children.length && ordered.every((card, i) => this.list.children[i] === card)
    if (!inOrder) this.list.replaceChildren(...ordered)
  }
}

/** A Combatant's card and the part of it on the screen. */
interface Card {
  card: HTMLLIElement
  cardFace: HTMLElement
}

/** Writes a card: a Combatant's name, Health Description and Condition icons, or a Group's name and one line per member. No image or colour (ADR-0014). */
function fill({ card, cardFace }: Card, c: StripCard) {
  const dead = c.kind === 'group' ? c.dead : c.combatant.dead
  card.className = [c.kind === 'group' ? 'card group' : 'card', dead ? 'dead' : ''].join(' ').trim()
  card.setAttribute('aria-label', c.kind === 'group' ? c.name : c.combatant.name)
  if (c.active) card.setAttribute('aria-current', 'step')
  else card.removeAttribute('aria-current')
  if (c.kind === 'group') fillGroup(cardFace, c.name, c.members)
  else fillCombatant(cardFace, c.combatant)
  if (cardFace.parentNode !== card) card.append(cardFace)
}

function fillCombatant(cardFace: HTMLElement, c: StripCombatantView) {
  cardFace.replaceChildren(span('name', c.name))
  if (c.health) cardFace.append(span('health', c.health))
  if (c.conditions.length || c.concentrating) cardFace.append(conditionIcons(c))
}

/** A Group's card (ADR-0015): its name, then each member's Token Label and Health Description ("G1 Hurt"). The member taking its turn is highlighted; a Dead one is crossed out. */
function fillGroup(cardFace: HTMLElement, name: string, members: StripCombatantView[]) {
  const lines = document.createElement('div')
  lines.className = 'members'
  lines.append(
    ...members.map((m) => {
      const line = document.createElement('div')
      line.className = m.active ? 'member active' : 'member'
      line.dataset.combatantId = m.id
      const text = [m.name, m.health].filter(Boolean).join(' ')
      if (m.dead) {
        const struck = document.createElement('s')
        struck.textContent = text
        line.append(struck)
      } else line.textContent = text
      if (m.conditions.length || m.concentrating) line.append(conditionIcons(m))
      return line
    }),
  )
  cardFace.replaceChildren(span('name', name), lines)
}

function span(className: string, text: string): HTMLSpanElement {
  const el = document.createElement('span')
  el.className = className
  el.textContent = text
  return el
}

/** The Concentrating symbol (until the Strip's own look, #136), then a Combatant's 5e condition icons. */
function conditionIcons(c: Pick<StripCombatantView, 'conditions' | 'concentrating'>): HTMLElement {
  const icons = document.createElement('span')
  icons.className = 'conditions'
  if (c.concentrating) icons.append(concentrationIcon())
  icons.append(...c.conditions.map(conditionIcon))
  return icons
}

/** The part of a card on the screen while it is not raised; it turns 180° when the strip's text is flipped. */
function face(): HTMLDivElement {
  const f = document.createElement('div')
  f.className = 'face'
  return f
}
