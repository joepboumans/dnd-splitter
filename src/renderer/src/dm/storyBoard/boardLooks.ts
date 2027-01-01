import type { CSSProperties } from 'react'

/** Below half size cards show only their names, and lines no text. */
export const isFar = ({ transform }: { transform: [x: number, y: number, zoom: number] }) => transform[2] < 0.5

/** A card's, Frame's or line's colour in CSS: one of the format's six in the Theme's tone (`styles.css`), or another app's own. */
export const boardColour = (colour: string | undefined) => (colour && colour.length === 1 ? `var(--board-colour-${colour})` : colour)
/** As `--c`, which the board's styles draw it in; each has its own for what has no colour. */
export const inColour = (colour: string | undefined) => ({ '--c': boardColour(colour) }) as CSSProperties
