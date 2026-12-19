/** The DM Screen's resizable side panels (ADR-0014, ADR-0015): app settings, not Project data. */
export type ResizablePanel = 'rightPanel' | 'libraryDrawer' | 'notesDrawer' | 'combatTracker' | 'detailWindow'

const PANELS: ResizablePanel[] = ['rightPanel', 'libraryDrawer', 'notesDrawer', 'combatTracker', 'detailWindow']

/** Panels on the right of the Map, whose inner edge is their left one; the others sit left of the Map. */
const ON_THE_RIGHT: ReadonlySet<ResizablePanel> = new Set(['rightPanel', 'libraryDrawer', 'notesDrawer'])

export type PanelWidths = Record<ResizablePanel, number>

export const MIN_PANEL_WIDTH = 280
export const MAX_PANEL_WIDTH = 700

export const DEFAULT_PANEL_WIDTHS: PanelWidths = { rightPanel: 330, libraryDrawer: 380, notesDrawer: 420, combatTracker: 440, detailWindow: 400 }

/** A panel width the DM can drag to: whole pixels, between about 280 and 700. */
export function clampPanelWidth(width: number): number {
  return Math.round(Math.min(MAX_PANEL_WIDTH, Math.max(MIN_PANEL_WIDTH, width)))
}

/**
 * The width of `panel` after the DM dragged its inner edge `dx` CSS pixels to the right from where it was
 * `startWidth` wide. The right panel's and the drawers' inner edge is their left one, so they widen when dragged
 * left; the Combat Tracker's and detail window's is their right one.
 */
export function draggedPanelWidth(panel: ResizablePanel, startWidth: number, dx: number): number {
  return clampPanelWidth(ON_THE_RIGHT.has(panel) ? startWidth - dx : startWidth + dx)
}

/** Panel widths read back from the settings file: a missing or hand-edited width gets the default or is clamped. */
export function usablePanelWidths(saved: unknown): PanelWidths {
  const widths = (saved ?? {}) as Partial<Record<ResizablePanel, unknown>>
  const usable = (panel: ResizablePanel) => {
    const width = widths[panel]
    return typeof width === 'number' && Number.isFinite(width) ? clampPanelWidth(width) : DEFAULT_PANEL_WIDTHS[panel]
  }
  return Object.fromEntries(PANELS.map((panel) => [panel, usable(panel)])) as PanelWidths
}
