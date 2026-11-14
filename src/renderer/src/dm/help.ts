import { MARKER_NAMES, MARKER_TOOLS, RAIL_GROUPS, isMarkerTool } from './tools/rail'

/** One line of the help overlay: the keys or mouse action, and what it does. */
export interface HelpRow {
  keys: string
  action: string
  /** Longer how-to, shown on hover. */
  detail?: string
}

export interface HelpSection {
  title: string
  rows: HelpRow[]
  /** Plain sentences, for what is not a key or mouse control. */
  notes?: string[]
}

/**
 * The tool shortcuts, read from the rail so a new tool shows up without editing the help. The Effect Marker tools
 * share M, so they are one row.
 */
export function toolHelp(): HelpRow[] {
  const rows: HelpRow[] = []
  for (const tool of RAIL_GROUPS.flat()) {
    const keys = tool.key.toUpperCase()
    if (rows.some((r) => r.keys === keys)) continue
    const action = isMarkerTool(tool.tool)
      ? `Effect Marker tools; each press cycles ${MARKER_TOOLS.map((k) => MARKER_NAMES[k]).join(' → ')}`
      : tool.tool === 'select'
        ? `${tool.name} (default)`
        : tool.name
    rows.push({ keys, action, detail: tool.hint })
  }
  return rows
}
