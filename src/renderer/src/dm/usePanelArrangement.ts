import { useEffect, useRef, useState } from 'react'
import type { AppStatus } from '../../../shared/api'
import type { PanelWidths } from '../../../shared/panelWidths'
import { initialArrangement, type PanelArrangement } from './panelArrangement'

/**
 * Holds the DM View's panel arrangement, and follows the widths the app remembers (`status`). `widthsKnown` once those are
 * in `panels`.
 */
export function usePanelArrangement(status: AppStatus | null) {
  const [panels, arrange] = useState<PanelArrangement>(initialArrangement)
  /** The arrangement as last drawn, for the keyboard handler. */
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

  return { panels, panelsRef, widthsKnown, arrange }
}
