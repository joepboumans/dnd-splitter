// The Turn Order Strip (ADR-0013): an HTML overlay above the Map, on one physical edge of the Player Display. It sits
// outside the pixi world, so it neither turns with the Player Viewport nor scales with Table Scale.
import { fiveELabel, type FiveECondition } from '../../../core/conditions'
import type { StripCombatantView, StripEdge, TurnOrderStripView } from '../../../core/types'
import { api } from '../api'
import { stripLayout } from './stripLayout'

/** Sizes in Player Display pixels; the Windowed letterbox shrinks them with the Map. */
const THICKNESS_PX = 150
const CARD_PX = 112
const HEADING_PX = 76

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

function conditionIcon(condition: FiveECondition): HTMLElement {
  const icon = document.createElement('span')
  icon.className = 'condition'
  icon.setAttribute('role', 'img')
  icon.setAttribute('aria-label', fiveELabel(condition))
  icon.title = fiveELabel(condition)
  icon.textContent = CONDITION_GLYPHS[condition]
  return icon
}

const STYLE = `
.turn-order-strip { position: fixed; left: 0; top: 0; transform-origin: 0 0; display: flex; align-items: stretch;
  pointer-events: none; font-family: system-ui, sans-serif; color: #f2ead7; z-index: 1; }
.turn-order-strip[hidden] { display: none; }
.turn-order-strip .round { flex: none; display: flex; align-items: center; justify-content: center; text-align: center;
  background: rgba(20, 17, 12, 0.92); border: 2px solid #6b5a33; border-radius: 0.4em; box-sizing: border-box;
  font-weight: 700; line-height: 1.1; }
.turn-order-strip ol { position: relative; flex: 1; margin: 0; padding: 0; list-style: none; }
.turn-order-strip li { position: absolute; top: 0; bottom: 0; box-sizing: border-box; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 0.2em; background: rgba(28, 24, 18, 0.95);
  border: 2px solid #6b5a33; border-radius: 0.4em; overflow: hidden; }
.turn-order-strip li[aria-current="step"] { border-color: #ffd34d; box-shadow: 0 0 0.6em #ffd34d; background: rgba(60, 48, 18, 0.97); }
.turn-order-strip li.dead { filter: grayscale(1); opacity: 0.5; }
.turn-order-strip .disc { width: 2.4em; height: 2.4em; border-radius: 50%; border: 2px solid #f2ead7; background-size: cover;
  background-position: center; flex: none; }
.turn-order-strip .name { font-weight: 700; max-width: 95%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.turn-order-strip .health { font-size: 0.8em; color: #d8c9a3; white-space: nowrap; }
.turn-order-strip .conditions { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.15em; max-width: 95%; }
.turn-order-strip .condition { display: inline-flex; align-items: center; justify-content: center; width: 1.1em; height: 1.1em;
  border-radius: 50%; background: #7a1f1f; color: #fff; font-size: 0.8em; line-height: 1; }
`

/** Draws the Turn Order Strip into the page; `draw` again on every Player Screen model or layout change. */
export class TurnOrderStrip {
  private readonly root = document.createElement('div')
  private readonly heading = document.createElement('div')
  private readonly list = document.createElement('ol')
  /** Token Images as blob URLs, by image id; null while loading or after a failed load. */
  private readonly images = new Map<string, string | null>()
  private last: { strip: TurnOrderStripView | null; box: { left: number; top: number; width: number; height: number }; scale: number } | null = null

  constructor() {
    const style = document.createElement('style')
    style.textContent = STYLE
    document.head.appendChild(style)
    this.root.className = 'turn-order-strip'
    this.heading.className = 'round'
    this.list.setAttribute('aria-label', 'Turn Order Strip')
    this.root.append(this.heading, this.list)
    this.root.hidden = true
    document.body.appendChild(this.root)
  }

  /**
   * Shows `strip` (or nothing while there is no Combat) on its edge of `box`, the Player Display's rectangle in CSS
   * pixels; `scale` is CSS pixels per Player Display pixel.
   */
  draw(strip: TurnOrderStripView | null, box: { left: number; top: number; width: number; height: number }, scale: number) {
    this.last = { strip, box, scale }
    this.root.hidden = !strip
    if (!strip) {
      this.list.replaceChildren()
      return
    }
    const thickness = THICKNESS_PX * scale
    const horizontal = strip.edge === 'top' || strip.edge === 'bottom'
    const length = horizontal ? box.width : box.height
    const cardPx = CARD_PX * scale
    const headingPx = HEADING_PX * scale
    Object.assign(this.root.style, {
      width: `${length}px`,
      height: `${thickness}px`,
      fontSize: `${18 * scale}px`,
      transform: `translate(${box.left}px, ${box.top}px) ${edgeTransform(strip.edge, box.width, box.height, thickness)}`,
    })
    Object.assign(this.heading.style, { width: `${headingPx}px` })
    this.heading.textContent = `Round ${strip.round}`

    const active = strip.combatants.findIndex((c) => c.active)
    const layout = stripLayout({ count: strip.combatants.length, activeIndex: Math.max(0, active), lengthPx: length - headingPx, cardPx })
    this.list.replaceChildren(
      ...strip.combatants.map((c, i) => {
        const card = this.card(c)
        const { start, full, z } = layout[i]
        Object.assign(card.style, { left: `${start}px`, width: `${cardPx}px`, zIndex: String(z) })
        card.dataset.full = String(full)
        return card
      }),
    )
  }

  private card(c: StripCombatantView): HTMLLIElement {
    const card = document.createElement('li')
    card.setAttribute('aria-label', c.name)
    if (c.active) card.setAttribute('aria-current', 'step')
    if (c.dead) card.classList.add('dead')
    if (c.kind === 'monster') {
      const disc = document.createElement('span')
      disc.className = 'disc'
      disc.style.backgroundColor = c.colour ?? '#888888'
      const url = c.imageId ? this.image(c.imageId) : null
      if (url) disc.style.backgroundImage = `url("${url}")`
      card.append(disc)
    }
    const name = document.createElement('span')
    name.className = 'name'
    name.textContent = c.name
    card.append(name)
    if (c.health) {
      const health = document.createElement('span')
      health.className = 'health'
      health.textContent = c.health
      card.append(health)
    }
    if (c.conditions.length) {
      const conditions = document.createElement('span')
      conditions.className = 'conditions'
      conditions.append(...c.conditions.map(conditionIcon))
      card.append(conditions)
    }
    return card
  }

  /** The Token Image's blob URL, or null while it loads (the strip redraws once it has). */
  private image(imageId: string): string | null {
    if (this.images.has(imageId)) return this.images.get(imageId)!
    this.images.set(imageId, null)
    void api.tokenImage(imageId).then((response) => {
      if (!response.ok) return
      this.images.set(imageId, URL.createObjectURL(new Blob([response.bytes as BlobPart], { type: 'image/webp' })))
      if (this.last) this.draw(this.last.strip, this.last.box, this.last.scale)
    })
    return null
  }
}
