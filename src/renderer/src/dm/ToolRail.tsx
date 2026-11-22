import { Box, CircleQuestionMark, Images, Crosshair, Circle, Cone, MapPin, Minus, MousePointer2, Pentagon, Ruler, Scan, Square, VectorSquare, type LucideIcon } from 'lucide-react'
import type { EffectKind } from '../../../core/types'
import { nameWithShortcut, RAIL_GROUPS, type Tool } from './tools/rail'

/** The icon for each kind of Effect Marker, on the rail and wherever a marker is listed. */
export const MARKER_ICONS: Record<EffectKind, LucideIcon> = { sphere: Circle, cone: Cone, line: Minus, cube: Box }

const ICONS: Record<Tool, LucideIcon> = {
  select: MousePointer2,
  viewport: Scan,
  polygon: Pentagon,
  rectangle: Square,
  corners: VectorSquare,
  pieces: Images,
  calibrate: Ruler,
  // Not on the rail: placing Tokens starts from the Library.
  token: MapPin,
  // Not on the rail: placing an area starts from a Token's Stat Block.
  area: Crosshair,
  ...MARKER_ICONS,
}

/**
 * The DM Screen's tool rail on the left: one icon per tool, the active one highlighted. The help button sits under
 * the tools, apart from them: it is not a tool.
 */
export function ToolRail({ tool, onPick, helpOpen, onHelp }: { tool: Tool; onPick: (tool: Tool) => void; helpOpen: boolean; onHelp: () => void }) {
  return (
    <nav className="rail" aria-label="Tools">
      {RAIL_GROUPS.map((group, i) => (
        <div key={i} className={`rail-group${i === RAIL_GROUPS.length - 1 ? ' bottom' : ''}`}>
          {group.map((t) => {
            const Icon = ICONS[t.tool]
            return (
              <button
                key={t.tool}
                className={`icon${t.tool === tool ? ' active' : ''}`}
                aria-label={t.name}
                aria-pressed={t.tool === tool}
                title={`${nameWithShortcut(t)}\n${t.hint}`}
                onClick={() => onPick(t.tool)}
              >
                <Icon size={20} className={t.tool === 'line' ? 'diagonal' : undefined} />
              </button>
            )
          })}
        </div>
      ))}
      <div className="rail-group">
        <button className={`icon${helpOpen ? ' active' : ''}`} aria-label="Help" aria-pressed={helpOpen} title={`Help (?)\nEvery shortcut and mouse control on the DM Screen`} onClick={onHelp}>
          <CircleQuestionMark size={20} />
        </button>
      </div>
    </nav>
  )
}
