// The Turn Order Strip (ADR-0013, ADR-0014): an HTML overlay above the Map, on one physical edge of the Table Display,
// drawn as a hand of cards sized at Table Scale. It sits outside the pixi world, so it does not turn with the Table
// View rectangle, and keeps Table Scale whatever the Table Zoom. Each card is its side's colour, a monster's
// health filling the rest of it (ADR-0039).
import { stripCards, type StripCard } from '../../../core/turnOrderStrip'
import type { StripCombatantView, StripConditionView, StripEdge, TurnOrderStripView } from '../../../core/types'
import { handLayout } from './stripLayout'
import { CardFlashes, FLASH_MS } from './cardFlashes'
import { CONCENTRATION_BLUE_CSS } from '../render/concentrationRing'
import { BUILT_IN_ICON_BOX, conditionIconLook } from '../render/conditionIcons'
import { INK } from '../render/edgedLine'
import { mapColour } from '../render/mapColours'
import { MAP_FONT, MAP_NUMBER_FONT } from '../render/mapFonts'
import { conditionIconBlob, ImageUrls } from '../render/tokenImage'
import { type Chip, chipLabels, chipsSize, chipWidth, conditionLine, conditionsShown, healthFill, iconsSize, iconsWidth, nameAlone, nameColour, raisedName, sideColour, SIZES, type StripConditionIcon, TEXT_IN } from './stripLook'

/** A rectangle on the page, in CSS pixels. */
export interface Box {
  left: number
  top: number
  width: number
  height: number
}

const { name: NAME, disc: DISC, below: BELOW, health: HEALTH, lines: LINES, icon: ICON, chip: CHIP } = SIZES
/** What a card keeps free at both sides of the text below its name, in heights of its text. */
const SIDE_PADDING = NAME.side + BELOW.end
/** What stays free at the edge of a waiting card, past its icons or chips. */
const FOOT = 0.2
/** The height of a waiting card's name, with what is free above and below it and at the card's edge, in heights of its text. */
const NAME_HEIGHT = NAME.above + NAME.lineHeight + NAME.under + BELOW.above + BELOW.row + FOOT
/** The same across a turned card, whose name row is lower, and what a health word takes there. */
const TURNED_NAME_HEIGHT = NAME.turnedAbove + NAME.lineHeight + NAME.turnedUnder + BELOW.turnedAbove + BELOW.turnedRow + FOOT
const HEALTH_WORD_HEIGHT = HEALTH.text * (HEALTH.lineHeight + HEALTH.turnedUnder)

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

/** The light edge of a card, inside a dark one, so it stands out on any Map. */
const LIGHT = '#f4f1ea'
/** The picture in a square Condition Icon fills it, edge to edge. */
const ICON_PICTURE = ICON.height - 2 * ICON.border

// Set on the strip as it is drawn: --turn, --turn-ink (text on it), --condition and --custom-condition, the Theme's
// colours of the turn ring and of the ground of a Condition Icon. On a card, --ink is its name's colour, --width its size
// along the strip, and --covered how much of its end the next card lies over; on a raised one --name-size is the size of
// its name and --name-lines the lines that may take. The strip is cut off at the edge of the Table Display, but toward the
// Map the raised card's point and a card's glow reach past it. A card's face is behind its outline (z-index -1).
const STYLE = `
.turn-order-strip { position: fixed; left: 0; top: 0; transform-origin: 0 0; clip-path: inset(-2em 0 0 0); pointer-events: none;
  font-family: ${MAP_FONT}; z-index: 1; }
.turn-order-strip[hidden] { display: none; }
.turn-order-strip ol { position: absolute; inset: 0; margin: 0; padding: 0; list-style: none; }
.turn-order-strip .card { --edge: 0.09em; --glow: 0.6em 0.45em; --dark: 0 0 0 0.09em ${INK}; position: absolute; width: var(--width); z-index: var(--z);
  color: var(--ink); border-radius: 0.35em;
  outline: var(--edge) solid ${LIGHT}; outline-offset: calc(-1 * var(--edge)); box-shadow: var(--dark); transition: top 0.25s ease-out, left 0.25s ease-out; }
.turn-order-strip .face { position: absolute; left: 0; right: 0; top: 0; display: flex; flex-direction: column; overflow: hidden;
  z-index: -1; border-radius: 0.35em; line-height: ${NAME.lineHeight}; transition: height 0.25s ease-out; }
.turn-order-strip .round { --ink: ${LIGHT}; background: #1d1a14; font-weight: 700; text-align: center; }
.turn-order-strip .round .face { justify-content: center; padding-right: var(--covered); }
.turn-order-strip .round-number { font-family: ${MAP_NUMBER_FONT}; }
.turn-order-strip li[aria-current="step"] { --edge: 0.2em; outline-color: var(--turn); }
.turn-order-strip li[aria-current="step"]::before, .turn-order-strip li[aria-current="step"]::after { content: ''; position: absolute; left: 50%;
  bottom: calc(100% - 0.1em); transform: translateX(-50%); clip-path: polygon(50% 0, 100% 100%, 0 100%); }
.turn-order-strip li[aria-current="step"]::before { width: 1.9em; height: 0.87em; background: ${INK}; }
.turn-order-strip li[aria-current="step"]::after { width: 1.56em; height: 0.71em; background: var(--turn); }
.turn-order-strip li.dead { background: #5a5a5a !important; }
.turn-order-strip li.dead .face { filter: grayscale(1); opacity: 0.6; }
.turn-order-strip .dead .name { text-decoration: line-through; text-decoration-thickness: 0.1em; }
.turn-order-strip .name-row { flex: none; display: flex; align-items: center; gap: ${DISC.above}em ${DISC.beside}em;
  padding: ${NAME.above}em calc(0.25em + var(--covered)) ${NAME.under}em ${NAME.side}em; }
.turn-order-strip .name { flex: 0 1 auto; min-width: 0; font-weight: 700; text-align: left; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* The card taking its turn: a larger name, on more lines when it is long, with ◎ below it when both do not fit on one; alone on the card, in the middle of it. */
.turn-order-strip li[aria-current="step"] .face > .name-row { flex-wrap: wrap; padding-right: ${NAME.side}em; }
.turn-order-strip li[aria-current="step"] .face > .name-row .name { font-size: calc(1em * var(--name-size)); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: var(--name-lines);
  white-space: normal; overflow-wrap: anywhere; line-height: ${NAME.raisedLineHeight}; }
.turn-order-strip li[aria-current="step"].alone .face > .name-row { flex: 1; justify-content: center; align-content: center; }
.turn-order-strip li[aria-current="step"].alone .face > .name-row .name { text-align: center; }
.turn-order-strip .concentrating { flex: none; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; width: ${DISC.size}em;
  height: ${DISC.size}em; border: 0.1em solid #fff; border-radius: 50%; background: ${CONCENTRATION_BLUE_CSS}; color: #fff; }
.turn-order-strip .below { flex: 1 0 auto; padding: ${BELOW.above}em calc(${BELOW.end}em + var(--covered)) 0 ${NAME.side}em; }
.turn-order-strip .health-part { border-top: ${BELOW.line}em solid ${INK}; color: ${INK}; }
.turn-order-strip .health { display: block; font-size: ${HEALTH.text}em; line-height: ${HEALTH.lineHeight}; font-weight: 700; white-space: nowrap; }
.turn-order-strip .lines { display: flex; flex-direction: column; gap: ${LINES.gap}em; min-width: 0; font-size: min(${LINES.text}em, ${LINES.together}em / var(--count)); font-weight: 500; line-height: ${LINES.lineHeight}; }
.turn-order-strip .line { display: flex; align-items: center; min-width: 0; white-space: nowrap; }
.turn-order-strip .condition-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.turn-order-strip .ends { flex: none; white-space: pre; }
.turn-order-strip .turns { font-family: ${MAP_NUMBER_FONT}; }
.turn-order-strip .line .icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 1.2em; height: 1.2em;
  margin-right: 0.25em; }
.turn-order-strip .line .icon svg { width: 100%; height: 100%; }
.turn-order-strip .line img.icon { object-fit: cover; border-radius: 0.15em; }
.turn-order-strip .line .letters { font-size: 0.72em; font-weight: 700; letter-spacing: -0.02em; line-height: 1;
  border-bottom: 0.08em solid currentColor; }
.turn-order-strip .conditions { display: flex; flex-wrap: wrap; gap: ${ICON.gap}em; padding: ${BELOW.row}em 0 0 0.05em; }
.turn-order-strip .condition { flex: none; display: inline-flex; align-items: center; box-sizing: border-box; height: ${ICON.height}em; border: ${ICON.border}em solid #fff;
  border-radius: 0.28em; box-shadow: 0 0 0 ${ICON.border}em ${INK}; background: var(--condition); color: #fff; overflow: hidden; }
.turn-order-strip .condition.custom { background: var(--custom-condition); }
.turn-order-strip .condition .icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: ${ICON_PICTURE}em; height: ${ICON_PICTURE}em; }
.turn-order-strip .condition .icon svg { width: 90%; height: 90%; }
.turn-order-strip .condition img.icon { object-fit: cover; }
.turn-order-strip .condition .letters { font-size: 0.8em; font-weight: 700; letter-spacing: -0.02em; line-height: 1; }
.turn-order-strip .condition .turns { font-size: ${ICON.turns}em; font-weight: 700; line-height: 1; letter-spacing: -0.05em; padding: 0 ${ICON.afterTurns}em 0 ${ICON.beforeTurns}em; }
/* A Group's members: chips while it waits, and a row each on its turn. */
.turn-order-strip .chips { display: flex; flex-wrap: wrap; align-content: flex-start; gap: ${CHIP.gap}em; padding-top: ${BELOW.row}em; }
.turn-order-strip .chip { flex: none; box-sizing: border-box; display: flex; align-items: center; gap: ${CHIP.beforeDisc}em; height: ${CHIP.height}em; max-width: 100%; padding: 0 ${CHIP.side}em;
  border-radius: 0.25em; box-shadow: 0 0 0 0.07em ${INK}; font-family: ${MAP_NUMBER_FONT}; font-weight: 700; line-height: 1; white-space: nowrap; }
.turn-order-strip .chip .label { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; text-align: center; text-decoration: inherit; }
.turn-order-strip .chip .concentrating { width: ${CHIP.disc}em; height: ${CHIP.disc}em; font-family: ${MAP_FONT}; }
.turn-order-strip .chip.dead, .turn-order-strip .member.dead .member-health { text-decoration: line-through; text-decoration-thickness: 0.12em; }
/* A full Strip's waiting cards: their text runs from the edge toward the Map, across a card as narrow as it needs to be. */
.turn-order-strip .turned { --covered: 0px; right: auto; border-radius: 0 0.35em 0.35em 0; transform-origin: 0 0; transition: none; }
.turn-order-strip.flipped .turned { border-radius: 0.35em 0 0 0.35em; }
/* The next card's name is near its edge, so a glow reaches less far over it. */
.turn-order-strip .card:has(> .turned) { --glow: 0.5em 0.3em; }
.turn-order-strip .turned .name-row { padding-top: ${NAME.turnedAbove}em; padding-bottom: ${NAME.turnedUnder}em; }
.turn-order-strip .turned .below { padding-top: ${BELOW.turnedAbove}em; }
/* Clear of the dark edge of the icons beside it. */
.turn-order-strip .turned .health { margin-bottom: ${HEALTH.turnedUnder}em; }
.turn-order-strip .turned .conditions, .turn-order-strip .turned .chips { padding-top: ${BELOW.turnedRow}em; }
/* A Group's rows share the height below the name (cqh), up to a size, and all they hold is sized by theirs: --chip and
   --icons are how wide the widest chip and a row's icons are, in heights of their own text. */
.turn-order-strip .members { flex: 1 1 0; min-height: 0; margin-bottom: 0.3em; padding-right: 0.35em; padding-left: 0.35em; padding-top: 0; container-type: size; }
.turn-order-strip .member { --row: min(2em, 100cqh / var(--count)); --chip-text: min(var(--row) * 0.66, 42cqw / var(--chip)); --beside: calc(100cqw - var(--chip) * var(--chip-text) - 0.5em);
  box-sizing: border-box; display: flex; align-items: center; gap: 0.2em; height: var(--row); padding: 0 0.1em; border-radius: 0.25em; }
.turn-order-strip .member .chip { min-width: calc(var(--chip) * 1em); font-size: var(--chip-text); }
.turn-order-strip .member-about { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 0.25em; }
.turn-order-strip .member-health { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 600; line-height: 1.2;
  font-size: min(var(--row) * 0.7, var(--beside) / 7.4); }
.turn-order-strip .member .conditions { flex: none; flex-wrap: nowrap; padding: 0; margin-left: auto; font-size: min(var(--row) * 0.6, var(--beside) * 0.6 / var(--icons)); }
.turn-order-strip .members.tall .member-about { flex-direction: column; align-items: flex-start; gap: 0.06em; }
.turn-order-strip .members.tall .member-health { flex: none; max-width: 100%; font-size: min(var(--row) * 0.4, var(--beside) / 7.4); line-height: 1.1; }
.turn-order-strip .members.tall .conditions { margin-left: 0.07em; font-size: min(var(--row) * 0.34, var(--beside) / var(--icons)); }
/* Four or more on two lines, so that they can be larger. */
.turn-order-strip .members.tall .many .member-health { font-size: min(var(--row) * 0.34, var(--beside) / 7.4); }
.turn-order-strip .members.tall .many .conditions { flex-wrap: wrap; font-size: min(var(--row) * 0.2, var(--beside) * 1.6 / var(--icons)); }
/* No border: the browser draws one at least a pixel wide, which many small icons have no room for. */
.turn-order-strip .member .condition { border: 0; padding: ${ICON.border}em; box-shadow: inset 0 0 0 ${ICON.border}em #fff, 0 0 0 ${ICON.border}em ${INK}; }
.turn-order-strip .member.active { background: var(--turn); color: var(--turn-ink); }
@keyframes strip-flash-worse { 0%, 100% { box-shadow: var(--dark), 0 0 0 0 transparent; } 20%, 60% { box-shadow: var(--dark), 0 0 var(--glow) #ff3b30; } }
@keyframes strip-flash-better { 0%, 100% { box-shadow: var(--dark), 0 0 0 0 transparent; } 20%, 60% { box-shadow: var(--dark), 0 0 var(--glow) #34c759; } }
/* While it glows, a card lies on top but is only as wide as what showed of it, so that the glow goes all around that. */
.turn-order-strip .flash-worse, .turn-order-strip .flash-better { width: calc(var(--width) - var(--covered)); z-index: var(--glow-z); }
.turn-order-strip.flipped .flash-worse, .turn-order-strip.flipped .flash-better { margin-left: var(--covered); }
.turn-order-strip .flash-worse .face, .turn-order-strip .flash-better .face { --covered: 0px; }
.turn-order-strip .flash-worse { animation: strip-flash-worse ${FLASH_MS}ms ease-out; }
.turn-order-strip .flash-better { animation: strip-flash-better ${FLASH_MS}ms ease-out; }
`

/** Draws the Turn Order Strip into the page; `draw` again when what it is given changes. */
export class TurnOrderStrip {
  private readonly root = document.createElement('div')
  private readonly round = document.createElement('div')
  private readonly roundFace = face()
  private readonly list = document.createElement('ol')
  /** Each card, by Combatant or Group id, kept from draw to draw. */
  private cards = new Map<string, Card>()
  private readonly flashes = new CardFlashes()
  /** Uploaded Condition Icons (ADR-0032), fetched as for Tokens; the Strip draws again once one has loaded. */
  private readonly icons = new ImageUrls(() => this.last && this.draw(...this.last), conditionIconBlob)
  private last: Parameters<TurnOrderStrip['draw']> | null = null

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
   * Shows `strip` (or nothing while there is no Combat) on its edge of `box`, the Table Display's rectangle in CSS
   * pixels; `scale` is CSS pixels per Table Display pixel, `inchPx` Table Display pixels per inch (Table Scale), and
   * `resolution` screen pixels per CSS pixel.
   */
  draw(strip: TurnOrderStripView | null, box: Box, scale: number, inchPx: number, resolution: number) {
    this.last = [strip, box, scale, inchPx, resolution]
    this.root.hidden = !strip
    this.icons.keepOnly(strip ? strip.combatants.flatMap((c) => c.conditions.flatMap((k) => (k.icon ? [k.icon] : []))) : [])
    if (!strip) {
      this.list.replaceChildren()
      this.cards.clear()
      this.flashes.draw(null, () => undefined)
      return
    }
    // On whole pixels of the screen: the browser draws the Strip as one picture and turns that, which smears every letter
    // over two pixels when it lands between them.
    const whole = (v: number) => Math.round(v * resolution) / resolution
    const px = (v: number) => `${whole(v * scale)}px`
    // Also over the pixels the Table Display covers in part, or the Map would show there beside the Strip; but not over one that only a rounding reaches.
    const [left, top] = [box.left, box.top].map((v) => Math.floor(v * resolution + 0.01) / resolution)
    const [right, bottom] = [box.left + box.width, box.top + box.height].map((v) => Math.ceil(v * resolution - 0.01) / resolution)
    const horizontal = strip.edge === 'top' || strip.edge === 'bottom'
    const length = (horizontal ? right - left : bottom - top) / scale
    const stripCardList = stripCards(strip)
    const hand = handLayout({
      count: stripCardList.length,
      activeIndex: stripCardList.findIndex((c) => c.active),
      lengthPx: length,
      inchPx,
      flipped: strip.flipped,
      size: strip.size,
    })
    this.root.classList.toggle('flipped', strip.flipped)
    const { depth, shown } = hand.card
    const { turned } = hand
    const textPx = TEXT_IN * inchPx * strip.size
    Object.assign(this.root.style, {
      width: px(length),
      height: px(depth),
      fontSize: `${textPx * scale}px`,
      transform: `translate(${left}px, ${top}px) ${edgeTransform(strip.edge, right - left, bottom - top, whole(depth * scale))}`,
    })
    this.root.style.setProperty('--turn', mapColour('map-turn'))
    this.root.style.setProperty('--turn-ink', nameColour(mapColour('map-turn')))
    this.root.style.setProperty('--condition', mapColour('map-condition'))
    this.root.style.setProperty('--custom-condition', mapColour('map-custom-condition'))
    // Laid out as if on the bottom edge: the rest of a card than `out` is past the strip's bottom, off the screen. Its
    // face is the part on the screen, so flipped text too stays clear of the edge.
    const place = (card: HTMLElement, cardFace: HTMLElement, { start, width, out, z, turned = false }: { start: number; width: number; out: number; z: number; turned?: boolean }) => {
      // To where its end is rounded, so that the next card starts right there.
      const widthPx = `${whole((start + width) * scale) - whole(start * scale)}px`
      Object.assign(card.style, { left: px(start), height: px(depth), top: `${whole(depth * scale) - whole(out * scale)}px` })
      card.style.setProperty('--width', widthPx)
      card.style.setProperty('--z', String(z))
      cardFace.classList.toggle('turned', turned)
      // Turned, the face is as wide as the card stands out and as high as the card is wide, a quarter turn about its corner.
      const turn = strip.flipped ? `translateX(${widthPx}) rotate(90deg)` : `translateY(${px(out)}) rotate(-90deg)`
      Object.assign(cardFace.style, turned ? { width: px(out), height: widthPx, transform: turn } : { width: '', height: px(out), transform: strip.flipped ? 'rotate(180deg)' : '' })
    }
    this.round.style.setProperty('--covered', px(hand.round.covered))
    place(this.round, this.roundFace, { ...hand.round, out: hand.round.shown, z: 0 })
    this.roundFace.replaceChildren('Round ', span('round-number', String(strip.round)))

    // Each Combatant, and each Group, keeps its card element from draw to draw, so a turn moves the cards (and the
    // active one slides out) rather than replacing them.
    const cards = new Map<string, Card>()
    const ordered = stripCardList.map((c, i) => {
      const kept = this.cards.get(c.id) ?? { card: document.createElement('li'), cardFace: face() }
      cards.set(c.id, kept)
      const { start, width, covered, raised, z } = hand.cards[i]
      const room = turned
        ? { width: shown / textPx - SIDE_PADDING, height: width / textPx - TURNED_NAME_HEIGHT }
        : { width: (width - covered) / textPx - SIDE_PADDING, height: shown / textPx - NAME_HEIGHT }
      fill(kept, c, { room, raised, turned: turned && !raised, healthWord: hand.healthWords || raised }, (id) => this.icons.get(id))
      kept.card.style.setProperty('--covered', px(covered))
      // A card that lies all under others stays there while it glows.
      kept.card.style.setProperty('--glow-z', String(covered < width ? stripCardList.length + 2 : z))
      place(kept.card, kept.cardFace, { start, width, out: raised ? depth : shown, z, turned: turned && !raised })
      return kept.card
    })
    this.cards = cards
    // Health flashes come from comparing with the Strip last drawn, so nothing flashes as Combat starts.
    this.flashes.draw(strip, (id) => cards.get(id)?.card)
    // Move only the elements that are out of order, as Combatants come and go: moving one cuts its slide short.
    for (const card of [...this.list.children]) if (!(ordered as Element[]).includes(card)) card.remove()
    ordered.forEach((card, i) => this.list.children[i] !== card && this.list.insertBefore(card, this.list.children[i] ?? null))
  }
}

/** A Combatant's card and the part of it on the screen. */
interface Card {
  card: HTMLLIElement
  cardFace: HTMLElement
}

/** What a waiting card has free below its name for its text, in heights of that text: along its lines, and across them. */
interface Room {
  width: number
  height: number
}

/** How a card is written: with what `room` below its name, `raised` on its turn, its text `turned` or upright, and with its health word or only its colour. */
interface Writing {
  room: Room
  raised: boolean
  turned: boolean
  healthWord: boolean
}

/** An uploaded Condition Icon's URL, or null while it loads. */
type IconUrl = (iconId: string) => string | null

/**
 * Writes a card (ADR-0039) in its side's colour: its name at the start (◎ while Concentrating), and below it either a
 * monster's health part or, without one, straight on the side's colour, its Conditions. The name is larger on the card
 * taking its turn, and in the middle of it when nothing is below. No image (ADR-0014).
 */
function fill({ card, cardFace }: Card, c: StripCard, writing: Writing, iconUrl: IconUrl) {
  const { kind, name, dead, concentrating, below } = written(c, writing, iconUrl)
  card.className = ['card', kind, dead && 'dead', nameAlone(c) && 'alone'].filter(Boolean).join(' ')
  card.setAttribute('aria-label', name)
  if (writing.raised) {
    const { size, lines } = raisedName(c)
    card.setAttribute('aria-current', 'step')
    card.style.setProperty('--name-size', String(size))
    card.style.setProperty('--name-lines', String(lines))
  } else card.removeAttribute('aria-current')
  const side = sideColour(c)
  card.style.setProperty('--ink', nameColour(side))
  card.style.background = side
  cardFace.style.background = side
  cardFace.replaceChildren(nameRow(name, concentrating), ...below)
  if (cardFace.parentNode !== card) card.append(cardFace)
}

/** What a card says, a Combatant's or a Group's: `below` its name is nothing when the name is alone on it. */
function written(c: StripCard, writing: Writing, iconUrl: IconUrl): { kind: string; name: string; dead: boolean; concentrating?: boolean; below: HTMLElement[] } {
  if (c.kind === 'group') {
    const below = writing.raised ? memberRows(c.members, iconUrl) : memberChips(c.members, writing.room)
    return { kind: 'group', name: c.name, dead: c.dead, below: [below] }
  }
  const { kind, name, dead, concentrating } = c.combatant
  return { kind, name, dead, concentrating, below: nameAlone(c) ? [] : [belowName(c.combatant, writing, iconUrl)] }
}

/** The rest of a Combatant's card: its health part, filled with its Health Description's colour, or just its Conditions. */
function belowName(c: StripCombatantView, { room, raised, turned, healthWord }: Writing, iconUrl: IconUrl): HTMLElement {
  const healthColour = healthFill(c)
  const below = div(healthColour ? 'below health-part' : 'below')
  if (healthColour) below.style.background = healthColour
  const word = healthWord ? c.health : null
  if (word) below.append(span('health', word))
  if (c.conditions.length) {
    const shown = conditionsShown(c.conditions.length, { raised, turned })
    if (shown === 'icons') {
      const icons = conditionIcons(c.conditions, iconUrl)
      // Many are smaller, so that they fit.
      const height = turned ? room.height - (word ? HEALTH_WORD_HEIGHT : 0) : undefined
      icons.style.fontSize = `${iconsSize(turnsOf(c.conditions), room.width, height)}em`
      below.append(icons)
    } else below.append(conditionLines(c.conditions, iconUrl))
  }
  return below
}

/**
 * A name, with ◎ on a blue disc after it while Concentrating (a symbol only, never the spell or its duration). The disc
 * stands beside the name rather than in it, so a waiting card's long name cut short with "…" keeps it. On a raised card it
 * goes below a name that leaves it no room (`raisedName`).
 */
function nameRow(name: string, concentrating = false): HTMLElement {
  const row = div('name-row')
  row.append(span('name', name))
  if (concentrating) row.append(concentratingMark())
  return row
}

/** ◎ on a blue disc with a white edge. */
function concentratingMark(): HTMLElement {
  const mark = span('concentrating', '◎')
  mark.setAttribute('role', 'img')
  mark.setAttribute('aria-label', 'Concentrating')
  return mark
}

/**
 * A chip per member of a Group (ADR-0039), filled with its Health Description's colour, with its label and ◎ while
 * Concentrating, struck through when Dead. One with a hidden Health Description has the colours of what it is on.
 */
function chipsOf(members: StripCombatantView[]): HTMLElement[] {
  const held = chipContents(members)
  return members.map((m, i) => {
    const chip = div(m.dead ? 'chip dead' : 'chip')
    const healthColour = healthFill(m)
    if (healthColour) Object.assign(chip.style, { background: healthColour, color: INK })
    chip.append(span('label', held[i].label))
    if (m.concentrating) chip.append(concentratingMark())
    return chip
  })
}

/** What each member's chip holds. */
const chipContents = (members: StripCombatantView[]): Chip[] => {
  const labels = chipLabels(members.map((m) => m.name))
  return members.map((m, i) => ({ label: labels[i], concentrating: m.concentrating }))
}

/** A waiting Group's members: a chip each, on up to two lines, smaller when there are many. Their Conditions show on its turn. */
function memberChips(members: StripCombatantView[], room: Room): HTMLElement {
  const below = div('below')
  const chips = div('chips')
  chips.style.fontSize = `${chipsSize(chipContents(members), room)}em`
  chips.append(...chipsOf(members))
  below.append(chips)
  return below
}

/**
 * A row per member on the card of a Group taking its turn: its chip, its Health Description and its Condition Icons, with
 * the member taking its turn on the turn ring's colour. Rows get smaller with their number, so that all fit. Up to four
 * are tall enough to have the icons below the Health Description, where both can be larger; more have them beside it.
 */
function memberRows(members: StripCombatantView[], iconUrl: IconUrl): HTMLElement {
  const tall = members.length <= 4 && members.some((m) => m.conditions.length)
  const rows = div(tall ? 'below members tall' : 'below members')
  rows.style.setProperty('--count', String(members.length))
  rows.style.setProperty('--chip', String(Math.max(...chipContents(members).map(chipWidth))))
  const chips = chipsOf(members)
  rows.append(
    ...members.map((m, i) => {
      const row = div(['member', m.active && 'active', m.dead && 'dead'].filter(Boolean).join(' '))
      row.dataset.combatantId = m.id
      const about = div(m.conditions.length > 3 ? 'member-about many' : 'member-about')
      if (m.health) about.append(span('member-health', m.health))
      if (m.conditions.length) {
        const icons = conditionIcons(m.conditions, iconUrl)
        icons.style.setProperty('--icons', String(iconsWidth(turnsOf(m.conditions))))
        about.append(icons)
      }
      row.append(chips[i], about)
      return row
    }),
  )
  return rows
}

/**
 * One line per Condition (ADR-0032): "☠ Poisoned · 2", the bare Condition Icon at text height, the name and its turns
 * left; a name too long ends in "…", and the turns left always show.
 */
function conditionLines(conditions: StripConditionView[], iconUrl: IconUrl): HTMLElement {
  const lines = div('lines')
  // Many are drawn smaller, so that all of them fit on the card taking its turn.
  lines.style.setProperty('--count', String(conditions.length))
  lines.append(
    ...conditions.map((c) => {
      const { icon, name, turns } = conditionLine(c)
      const line = div('line')
      line.append(iconOf(icon, iconUrl), ' ', span('condition-name', name))
      if (turns) {
        const ends = span('ends', ' · ')
        ends.append(span('turns', turns))
        line.append(ends)
      }
      return line
    }),
  )
  return lines
}

/**
 * Two or more Conditions as square Condition Icons (ADR-0039), each on the ground it has on a Token, with its turns left
 * beside the picture, large enough to read from across the table.
 */
function conditionIcons(conditions: StripConditionView[], iconUrl: IconUrl): HTMLElement {
  const icons = div('conditions')
  icons.append(
    ...conditions.map((c) => {
      const { icon, name, turns } = conditionLine(c)
      const square = span(conditionIconLook(c, 1).ground === 'map-custom-condition' ? 'condition custom' : 'condition', '')
      square.setAttribute('role', 'img')
      square.setAttribute('aria-label', turns ? `${name}, ${turns} ${turns === '1' ? 'turn' : 'turns'} left` : name)
      square.append(iconOf(icon, iconUrl))
      if (turns) square.append(span('turns', turns))
      return square
    }),
  )
  return icons
}

/** Each Condition's turns left as its icon shows them, for how wide the icons are. */
const turnsOf = (conditions: StripConditionView[]) => conditions.map((c) => conditionLine(c).turns)

const SVG = 'http://www.w3.org/2000/svg'

/**
 * The bare picture of a Condition: a built-in one in the text's colour, an upload as it is, or an imageless Custom
 * Condition's two letters. A written line has it before the name; `conditionIcons` puts it in a bordered square on a ground.
 */
function iconOf(icon: StripConditionIcon, iconUrl: IconUrl): HTMLElement | SVGElement {
  if (icon.kind === 'upload') {
    const img = document.createElement('img')
    img.className = 'icon'
    img.dataset.icon = icon.kind
    img.alt = ''
    const url = iconUrl(icon.iconId)
    if (url) img.src = url
    return img
  }
  const box = span('icon', '')
  box.dataset.icon = icon.kind
  box.setAttribute('aria-hidden', 'true')
  if (icon.kind === 'letters') {
    box.append(span('letters', icon.letters))
    return box
  }
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', `0 0 ${BUILT_IN_ICON_BOX} ${BUILT_IN_ICON_BOX}`)
  svg.setAttribute('fill', 'currentColor')
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', icon.path)
  svg.append(path)
  box.append(svg)
  return box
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

/** The part of a card on the screen, all of it while raised; it turns 180° when the strip's text is flipped. */
function face(): HTMLDivElement {
  const f = document.createElement('div')
  f.className = 'face'
  return f
}
