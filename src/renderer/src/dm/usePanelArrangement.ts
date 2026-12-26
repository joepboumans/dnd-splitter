import { useCallback, useEffect, useRef, useState } from 'react'
import type { AppStatus } from '../../../shared/api'
import type { NotesPane } from '../../../shared/notesPane'
import type { PanelWidths } from '../../../shared/panelWidths'
import { initialArrangement, placeNotes, toggleDrawer as toggled, toggleOnThisMap as toggledOnThisMap, openFogEdge as openedFogEdge, type Drawer, type PanelArrangement } from './panelArrangement'

/**
 * Holds the DM View's panel arrangement, and follows the widths and Notes place the app remembers (`status`). `leave`
 * asks about unsaved edits in `drawer`, the open one, before it closes; false when the DM stays in it. `widthsKnown` once the
 * remembered widths are in `panels`.
 */
export function usePanelArrangement(status: AppStatus | null, leave: (drawer: Drawer | null) => Promise<boolean>) {
  const [panels, arrange] = useState<PanelArrangement>(initialArrangement)
  /** The arrangement as last drawn, for the keyboard handler and for after a question. */
  const panelsRef = useRef(panels)
  panelsRef.current = panels

  // Each status is a new object, so follow the values only: a drag is not reset.
  const [widthsKnown, setWidthsKnown] = useState(false)
  const savedWidths = status && JSON.stringify(status.panelWidths)
  useEffect(() => {
    if (!savedWidths) return
    arrange((now) => ({ ...now, widths: JSON.parse(savedWidths) as PanelWidths }))
    setWidthsKnown(true)
  }, [savedWidths])
  const savedNotesPane = status && JSON.stringify(status.notesPane)
  useEffect(() => {
    if (savedNotesPane) arrange((now) => placeNotes(now, JSON.parse(savedNotesPane) as NotesPane))
  }, [savedNotesPane])

  /** Asks about unsaved edits in the open drawer, before it closes; false when the DM stays in it. */
  const leaveDrawer = useCallback(() => leave(panelsRef.current.drawer), [leave])
  /** Arranges the panels as `next` says; asks first when that closes an open drawer. */
  const rearrange = useCallback(
    async (next: (now: PanelArrangement) => PanelArrangement) => {
      const now = panelsRef.current
      if (next(now).drawer === now.drawer || (await leaveDrawer())) arrange(next)
    },
    [leaveDrawer],
  )
  /** Opens or closes a drawer: L, J, the Dock, its ✕, Esc. */
  const toggleDrawer = useCallback((drawer: Drawer) => rearrange((now) => toggled(now, drawer)), [rearrange])
  const toggleOnThisMap = useCallback(() => rearrange(toggledOnThisMap), [rearrange])
  const openFogEdge = useCallback(() => rearrange(openedFogEdge), [rearrange])

  return { panels, panelsRef, widthsKnown, arrange, leaveDrawer, toggleDrawer, toggleOnThisMap, openFogEdge }
}
