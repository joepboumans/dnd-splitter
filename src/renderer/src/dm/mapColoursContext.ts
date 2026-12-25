import { createContext } from 'react'
import { DEFAULT, mapColours } from '../../../shared/theme'

/** The Theme's Map colours for a colour field, which needs a value; elsewhere use `tokenColour` or `markerColour`. */
export const MapColoursContext = createContext(mapColours(DEFAULT))

/** A Token's colour, for CSS: the Theme's when it has none of its own. */
export const tokenColour = (colour: string | null | undefined): string => colour ?? 'var(--map-token)'
/** An Effect Marker's colour, for CSS: the Theme's when it has none of its own. */
export const markerColour = (colour: string | null | undefined): string => colour ?? 'var(--map-marker)'
