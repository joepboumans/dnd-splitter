import { isMarkerChange } from '../../../../core/effectMarkers'
import type { EffectMarkerView, InProgressEffectMarker } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'

/**
 * Shows players the Effect Marker the DM is dragging (ADR 0008), then commits it as one undo step. Every Effect
 * Marker drag (dragging one out, moving one, and handles that resize, turn or widen one) goes through this: a gesture
 * only says what the in-progress Effect Marker is right now.
 */
export class LiveMarkerDrag {
  /** What players were last shown, as sent, or null when they see no in-progress Effect Marker. */
  private shownKey: string | null = null

  constructor(
    private readonly dispatch: Dispatch,
    private readonly onError: (message: string) => void = () => {},
  ) {}

  /**
   * Call on every pointer move with the in-progress Effect Marker, or null when the drag would change nothing (such
   * as a move back to where it started). Sends only when it differs from what players see. Effect Markers hidden
   * from players are never sent. `markers` are the DM Screen's current Effect Markers.
   */
  show(inProgress: InProgressEffectMarker | null, markers: EffectMarkerView[]) {
    const visible = inProgress && shownToPlayers(inProgress, markers) ? inProgress : null
    const key = visible && JSON.stringify(visible)
    if (key === this.shownKey) return
    this.shownKey = key
    // Not awaited: pointer moves must not wait for the main process. A refused one is simply not shown; the commit
    // reports the problem if it is still there on release.
    void this.dispatch({ type: 'showInProgressEffectMarker', inProgress: visible })
  }

  /**
   * Forgets what players were shown, without telling them: a committed change such as an Undo mid-drag may have
   * made the Session drop the in-progress Effect Marker, so the next `show` sends it again.
   */
  resync() {
    this.shownKey = null
  }

  /** Stops showing players the in-progress Effect Marker: Esc, a tool change, or any drag that ends without a commit. */
  cancel() {
    if (this.shownKey === null) return
    this.shownKey = null
    void this.dispatch({ type: 'showInProgressEffectMarker', inProgress: null })
  }

  /**
   * Commits the drag as one add or update, one undo step. The Session stops showing the in-progress Effect Marker
   * as it applies it, so players never see the old one return in between. A refused commit leaves the Session as it
   * was, in-progress Effect Marker included, so the drag is then cancelled like Esc. Resolves to the new marker's id,
   * if any.
   */
  async commit(inProgress: InProgressEffectMarker): Promise<string | undefined> {
    this.shownKey = null
    const response = await this.dispatch(
      isMarkerChange(inProgress)
        ? { type: 'updateEffectMarker', markerId: inProgress.markerId, changes: inProgress.changes }
        : { type: 'addEffectMarker', marker: inProgress.marker },
    )
    if (!response.ok) {
      this.onError(response.error)
      void this.dispatch({ type: 'showInProgressEffectMarker', inProgress: null })
      return undefined
    }
    return response.result.createdId
  }
}

function shownToPlayers(inProgress: InProgressEffectMarker, markers: EffectMarkerView[]): boolean {
  if (!isMarkerChange(inProgress)) return !inProgress.marker.hiddenFromPlayers
  const marker = markers.find((m) => m.id === inProgress.markerId)
  return !!marker && !marker.hiddenFromPlayers
}
