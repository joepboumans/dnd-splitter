// PROTOTYPE (#315): a shown Note Pin's card, drawn the same on the DM Screen (its outline) and the Player Screen.
import type { NoteCard } from '../../../core/types'
import { sanitizeHandoutHtml } from './handoutHtml'

/** The CSS width a card is laid out at before it is scaled to its width on the Map, so text scales with the card. */
export const CARD_BASE = 360

/** A card's element: the image, or the Note cut down to plain formatting (again, here) with its images filled in. */
export function cardElement(card: NoteCard): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'note-pin-card'
  el.style.cssText = `position:absolute;left:0;top:0;width:${CARD_BASE}px;transform-origin:0 0;`
  if (card.html === null) el.append(Object.assign(document.createElement('img'), { alt: '', src: card.images[0] ?? '' }))
  else {
    const note = document.createElement('div')
    note.className = 'note'
    note.innerHTML = sanitizeHandoutHtml(card.html)
    note.querySelectorAll('img').forEach((img) => (img.src = card.images[Number(img.dataset.image ?? -1)] ?? ''))
    el.append(note)
  }
  return el
}

/** The transform that centres a card on the canvas point `at`, turned `deg` and scaled `scale`. */
export const cardTransform = (at: { x: number; y: number }, deg: number, scale: number): string => `translate(${at.x}px, ${at.y}px) rotate(${deg}deg) scale(${scale}) translate(-50%, -50%)`

export function placeCard(el: HTMLElement, at: { x: number; y: number }, deg: number, scale: number): void {
  el.style.transform = cardTransform(at, deg, scale)
}

/** Styles both screens share. */
export const CARD_CSS = `
.note-pin-card { box-sizing: border-box; overflow: hidden; max-height: ${CARD_BASE * 1.4}px; border-radius: 10px; box-shadow: 0 6px 30px #000c; background: #f4ecd8; }
.note-pin-card img { display: block; width: 100%; }
.note-pin-card .note { padding: 18px 22px; color: #222; font: 15px/1.45 Georgia, serif; }
.note-pin-card .note h1 { font-size: 22px; margin: 0 0 8px; }
.note-pin-card .note img { margin: 8px 0; }
`
