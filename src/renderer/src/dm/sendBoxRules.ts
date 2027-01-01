import type { DmViewModel } from '../../../core/types'
import { isTableScale, zoomLabel } from '../../../core/tableZoom'
import type { AppStatus } from '../../../shared/api'
import { describeUnsent } from './unsentText'
import { switchTo } from './mapTabRules'

/**
 * What the Send box (GLOSSARY) shows: ready to Send the Unsent Changes, why they can't be Sent (the Table View window is
 * hidden), Show and Send in place of that while nothing was Sent yet (#518), or a pill when players see everything, or while there
 * is no Map to Send. `warnings` are always in sight, the `detail` only on pointing at the count.
 */
export type SendBoxState =
  | { kind: 'ready' | 'hidden' | 'showAndSend'; heading: string; detail: string; warnings: string[]; canRevert: boolean }
  | { kind: 'pill'; heading: string }
  | { kind: 'empty'; heading: string }

export function sendBoxState(
  model: Pick<DmViewModel, 'map' | 'unsent' | 'maps' | 'openMapId' | 'shownMapId' | 'tableViewRect' | 'tableZoom'>,
  status: Pick<AppStatus, 'tableViewWindowShown'> | null,
): SendBoxState {
  if (!model.map) return { kind: 'empty', heading: 'Nothing to Send yet' }
  const { count, nothingSent } = model.unsent
  const heading = count === 0 ? 'No Unsent Changes' : `${count} Unsent Change${count === 1 ? '' : 's'}`
  const canRevert = !nothingSent && count > 0
  const warnings = sendWarnings(model)
  // Not `nothingSent`, which is about the open Map: with another one Sent there is a last Send to show.
  if (!status?.tableViewWindowShown && model.shownMapId === null)
    return { kind: 'showAndSend', heading, detail: 'Nothing was Sent yet. Show and Send opens the Table View window, and players will see what is on the DM View now.', warnings, canRevert }
  if (!status?.tableViewWindowShown) return { kind: 'hidden', heading, detail: 'The Table View window is hidden, so nothing can be Sent.', warnings, canRevert }
  if (count === 0) return { kind: 'pill', heading: 'Players see everything' }
  return { kind: 'ready', heading, detail: describeUnsent(model.unsent, switchTo(model)), warnings, canRevert }
}

/** What the DM must not miss at the table: that Send switches players to another Map, and that they are not at Table Scale (ADR 0009). */
function sendWarnings(model: Pick<DmViewModel, 'maps' | 'openMapId' | 'shownMapId' | 'tableViewRect' | 'tableZoom'>): string[] {
  const map = switchTo(model)
  // While the DM View itself is off Table Scale, the Table Zoom says so in amber.
  const { sent } = model.tableZoom
  const behind = isTableScale(model.tableViewRect.zoom) && sent !== null && !isTableScale(sent)
  return [...(map ? [`Send switches players to ${map}.`] : []), ...(behind ? [`Players are still at ${zoomLabel(sent)}, not Table Scale.`] : [])]
}
