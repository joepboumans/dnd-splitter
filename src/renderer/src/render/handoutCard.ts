// A Handout's card (#319), drawn the same on the Table View window and, as its outline, on the DM Map.
import { sanitizeHandoutHtml } from './handoutHtml'

/** The CSS width a card is laid out at before it is scaled to its width on the Map, so its text scales with it. */
export const CARD_BASE = 360

/**
 * A card's element: the image, or the Note cut down to plain formatting (again, here). Each `<img>` has `data-image`,
 * its index in the Handout's images, for the caller to fill in.
 */
export function cardElement(html: string | null): HTMLDivElement {
  const el = document.createElement('div')
  el.className = 'handout-card'
  el.style.cssText = `position:absolute;left:0;top:0;width:${CARD_BASE}px;transform-origin:0 0;`
  if (html === null) el.append(Object.assign(document.createElement('img'), { alt: '' }))
  else {
    const note = document.createElement('div')
    note.className = 'note'
    note.innerHTML = sanitizeHandoutHtml(html)
    el.append(note)
  }
  el.querySelector('img:not([data-image])')?.setAttribute('data-image', '0')
  return el
}

/** The transform that centres a card on the screen point `at`, turned `deg` and scaled `scale`. */
export const cardTransform = (at: { x: number; y: number }, deg: number, scale: number): string =>
  `translate(${at.x}px, ${at.y}px) rotate(${deg}deg) scale(${scale}) translate(-50%, -50%)`

/** Styles both screens share. */
export const CARD_CSS = `
.handout-card { box-sizing: border-box; overflow: hidden; max-height: ${CARD_BASE * 1.4}px; border-radius: 10px; box-shadow: 0 6px 30px #000c; background: #f4ecd8; }
.handout-card img { display: block; width: 100%; }
.handout-card .note { padding: 18px 22px; color: #222; font: 15px/1.45 Georgia, serif; }
.handout-card .note h1 { font-size: 22px; margin: 0 0 8px; }
.handout-card .note img { margin: 8px 0; }
.handout-card .note-embed { margin: 8px 0; padding: 2px 12px; border: 1px solid #0003; border-left: 3px solid #8a6d3b; border-radius: 6px; background: #0000000a; }
.handout-card .note-embed-title { margin: 4px 0; font-size: 12px; font-weight: 700; }
.handout-card .note table { border-collapse: collapse; }
.handout-card .note th, .handout-card .note td { border: 1px solid #0004; padding: 0.3em 0.6em; }
`
