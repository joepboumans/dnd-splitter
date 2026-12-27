/** The DM View's resizable side panels (ADR-0014, ADR-0038): app settings, not Project data. `combatColumn` had the name `combatTracker` while that was a panel of its own, whose saved width is left alone (#392); `rightPanel` is "On this Map" and a selected Area's details, under the name settings files have had since the right panel. */
export type ResizablePanel = 'rightPanel' | 'libraryDrawer' | 'combatColumn'

const PANELS: ResizablePanel[] = ['rightPanel', 'libraryDrawer', 'combatColumn']

/** Panels on the right of the Map, whose inner edge is their left one; the other sits left of it. */
const ON_THE_RIGHT: ReadonlySet<ResizablePanel> = new Set(['rightPanel', 'libraryDrawer'])

export type PanelWidths = Record<ResizablePanel, number>

export const MIN_PANEL_WIDTH = 280
export const MAX_PANEL_WIDTH = 700
/** The Combat column goes until just before the Hotbar (`widestPanels`). */
const MAX_COMBAT_COLUMN_WIDTH = 1600

export const DEFAULT_PANEL_WIDTHS: PanelWidths = { rightPanel: 330, libraryDrawer: 380, combatColumn: 340 }

export function maxPanelWidth(panel?: ResizablePanel): number {
  return panel === 'combatColumn' ? MAX_COMBAT_COLUMN_WIDTH : MAX_PANEL_WIDTH
}

/** A panel width the DM can drag to: whole pixels, between about 280 and 700 (1600 for the Combat column). */
export function clampPanelWidth(width: number, panel?: ResizablePanel): number {
  return Math.round(Math.min(maxPanelWidth(panel), Math.max(MIN_PANEL_WIDTH, width)))
}

/**
 * The width of `panel` after the DM dragged its inner edge `dx` CSS pixels to the right from where it was
 * `startWidth` wide. The inner edge of what the Dock opens is its left one, so it gets wider when
 * dragged left; the Combat column's is its right one.
 */
export function draggedPanelWidth(panel: ResizablePanel, startWidth: number, dx: number): number {
  return clampPanelWidth(ON_THE_RIGHT.has(panel) ? startWidth - dx : startWidth + dx, panel)
}

/** Panel widths read back from the settings file: a missing or hand-edited width gets the default or is clamped. */
export function usablePanelWidths(saved: unknown): PanelWidths {
  const widths = (saved ?? {}) as Partial<Record<ResizablePanel, unknown>>
  const usable = (panel: ResizablePanel) => {
    const width = widths[panel]
    return typeof width === 'number' && Number.isFinite(width) && width > 0 ? clampPanelWidth(width, panel) : DEFAULT_PANEL_WIDTHS[panel]
  }
  return Object.fromEntries(PANELS.map((panel) => [panel, usable(panel)])) as PanelWidths
}
