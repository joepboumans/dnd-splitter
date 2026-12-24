import { createContext } from 'react'
import { DEFAULT, mapColours } from '../../../shared/theme'

/** The Theme's Map colours for a colour field, which needs a value; elsewhere use the CSS variable (`var(--map-token)`). */
export const MapColoursContext = createContext(mapColours(DEFAULT))
