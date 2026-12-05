import type { DmScreenModel } from '../../../core/types'
import type { AppStatus } from '../../../shared/api'
import { describeUnsent } from './unsentText'
import { switchTo } from './mapTabRules'

/**
 * What the Send box (GLOSSARY) shows: ready to Send the Unsent Changes, why they can't be Sent (the Player Screen is
 * hidden), or a pill when players see everything. Null without a Map: then there is no Send box.
 */
export type SendBoxState =
  | { kind: 'ready' | 'hidden'; heading: string; detail: string; canRevert: boolean }
  | { kind: 'pill'; heading: string }

export function sendBoxState(
  model: Pick<DmScreenModel, 'map' | 'unsent' | 'maps' | 'openMapId' | 'shownMapId'>,
  status: Pick<AppStatus, 'playerScreenShown'> | null,
): SendBoxState | null {
  if (!model.map) return null
  const { count, nothingSent } = model.unsent
  const heading = count === 0 ? 'No Unsent Changes' : `${count} Unsent Change${count === 1 ? '' : 's'}`
  const canRevert = !nothingSent && count > 0
  if (!status?.playerScreenShown) return { kind: 'hidden', heading, detail: 'The Player Screen is hidden, so nothing can be Sent.', canRevert }
  if (count === 0) return { kind: 'pill', heading: 'Players see everything' }
  return { kind: 'ready', heading, detail: describeUnsent(model.unsent, switchTo(model)), canRevert }
}

/** The Send box's width and its gap to the Map's edge (px); styles.css sets the same on `.send-box`. */
const SEND_BOX_WIDTH = 280
const SEND_BOX_MARGIN = 10
/** About the widest Map box (the Effect Marker's, ~415 px), plus a gap on each side of it (px). */
const MAP_BOX_WIDTH = 440

/**
 * Whether the Map box docks as a strip under the Map: floating centred at the bottom it would reach the Send box in
 * the bottom-right corner, so it needs the Send box's room on both sides.
 */
export function mapBoxDocks(mapWidth: number): boolean {
  return mapWidth < MAP_BOX_WIDTH + 2 * (SEND_BOX_WIDTH + SEND_BOX_MARGIN)
}
