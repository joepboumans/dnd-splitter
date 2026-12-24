import { isTableScale, zoomLabel } from '../../../core/playerZoom'

/**
 * The warning next to Send when the Table View window is, or is about to be, off Table Scale (ADR 0009), so the DM does
 * not start combat at the wrong scale. Null when players see, and will see, one Square per inch.
 */
export function zoomWarning(live: number, sent: number | null): string | null {
  if (!isTableScale(live)) return `Table Zoom ${zoomLabel(live)} · 0 for Table Scale`
  if (sent !== null && !isTableScale(sent)) return `Players still at ${zoomLabel(sent)} · Send for Table Scale`
  return null
}
