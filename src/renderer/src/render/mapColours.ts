// The Theme's colours for what is drawn on the Map (#422, ADR-0037), the same on both screens. Drawing code asks for
// one by its role as it draws, and keeps none: after `setMapColours` the screen draws everything again.
import { DEFAULT, MAP_ROLES, mapColours, type MapColours, type MapRole } from '../../../shared/theme'

let colours: MapColours = mapColours(DEFAULT)

/** Sets this window's Map colours. Returns whether any changed: the caller then redraws. */
export function setMapColours(next: MapColours): boolean {
  const changed = MAP_ROLES.some((role) => next[role] !== colours[role])
  colours = next
  return changed
}

/** The Theme's colour for `role`, `#rrggbb`. */
export const mapColour = (role: MapRole): string => colours[role]
