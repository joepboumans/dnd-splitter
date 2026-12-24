import type { DmScreenModel } from '../../../core/types'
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
  model: Pick<DmScreenModel, 'map' | 'unsent' | 'maps' | 'openMapId' | 'shownMapId'>,
  status: Pick<AppStatus, 'tableViewWindowShown'> | null,
): SendBoxState | null {
  if (!model.map) return null
  const { count, nothingSent } = model.unsent
  const heading = count === 0 ? 'No Unsent Changes' : `${count} Unsent Change${count === 1 ? '' : 's'}`
  const canRevert = !nothingSent && count > 0
  if (!status?.tableViewWindowShown) return { kind: 'hidden', heading, detail: 'The Table View window is hidden, so nothing can be Sent.', canRevert }
  if (count === 0) return { kind: 'pill', heading: 'Players see everything' }
  return { kind: 'ready', heading, detail: describeUnsent(model.unsent, switchTo(model)), canRevert }
}
