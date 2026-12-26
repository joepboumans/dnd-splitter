import type { DmViewModel } from '../../../core/types'
import { isTableScale, zoomLabel } from '../../../core/tableZoom'
import type { AppStatus } from '../../../shared/api'
import { describeUnsent } from './unsentText'
import { switchTo } from './mapTabRules'

/**
 * What the Send box (GLOSSARY) shows: ready to Send the Unsent Changes, why they can't be Sent (the Table View window is
 * hidden), or a pill when players see everything. Null without a Map: then there is no Send box.
 */
export type SendBoxState =
  | { kind: 'ready' | 'hidden'; heading: string; detail: string; canRevert: boolean }
  | { kind: 'pill'; heading: string }

export function sendBoxState(
  model: Pick<DmViewModel, 'map' | 'unsent' | 'maps' | 'openMapId' | 'shownMapId' | 'tableViewRect' | 'tableZoom'>,
  status: Pick<AppStatus, 'tableViewWindowShown'> | null,
): SendBoxState | null {
  if (!model.map) return null
  const { count, nothingSent } = model.unsent
  const heading = count === 0 ? 'No Unsent Changes' : `${count} Unsent Change${count === 1 ? '' : 's'}`
  const canRevert = !nothingSent && count > 0
  if (!status?.tableViewWindowShown) return { kind: 'hidden', heading, detail: 'The Table View window is hidden, so nothing can be Sent.', canRevert }
  if (count === 0) return { kind: 'pill', heading: 'Players see everything' }
  // The DM is back at Table Scale (ADR 0009) but players are not yet, so Combat does not start at the wrong scale.
  const { sent } = model.tableZoom
  const behind = isTableScale(model.tableViewRect.zoom) && sent !== null && !isTableScale(sent)
  const players = behind ? ` Players are still at ${zoomLabel(sent)}, not Table Scale.` : ''
  return { kind: 'ready', heading, detail: describeUnsent(model.unsent, switchTo(model)) + players, canRevert }
}
