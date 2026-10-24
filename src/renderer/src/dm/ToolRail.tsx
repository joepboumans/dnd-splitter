import { Box, Circle, Cone, Minus, MousePointer2, Pentagon, Ruler, Scan, Square, VectorSquare, type LucideIcon } from 'lucide-react'
import { RAIL_GROUPS, tooltip, type RailTool } from './tools'

const ICONS: Record<RailTool, LucideIcon> = {
  select: MousePointer2,
  viewport: Scan,
  polygon: Pentagon,
  rectangle: Square,
  corners: VectorSquare,
  sphere: Circle,
  cone: Cone,
  line: Minus,
  cube: Box,
  calibrate: Ruler,
}

/** The DM Screen's tool rail on the left: one icon per tool, the active one highlighted. */
export function ToolRail({ tool, onPick }: { tool: RailTool; onPick: (tool: RailTool) => void }) {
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
                title={`${tooltip(t)}\n${t.hint}`}
                onClick={() => onPick(t.tool)}
              >
                <Icon size={20} className={t.tool === 'line' ? 'diagonal' : undefined} />
              </button>
            )
          })}
        </div>
      ))}
    </nav>
  )
}
