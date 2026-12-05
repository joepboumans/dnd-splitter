import type { ReactNode } from 'react'
import { CircleQuestionMark, CloudFog, Footprints, Images, Crosshair, MapPin, MousePointer2, Pentagon, Ruler, Scan, Square, VectorSquare, type LucideIcon } from 'lucide-react'
import { isFogTool, MARKER_ICONS, nameWithShortcut, RAIL_GROUPS, type Tool } from './tools/rail'
import { RailFlyout, useRailVariant } from './prototypeRail'
import { Shapes } from 'lucide-react'

const ICONS: Record<Tool, LucideIcon> = {
  select: MousePointer2,
  viewport: Scan,
  path: Footprints,
  polygon: Pentagon,
  rectangle: Square,
  corners: VectorSquare,
  fogRectangle: CloudFog,
  fogBrush: CloudFog,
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
export function ToolRail({ tool, onPick, helpOpen, onHelp, top, bottom }: { tool: Tool; onPick: (tool: Tool) => void; helpOpen: boolean; onHelp: () => void; top?: ReactNode; bottom?: ReactNode }) {
  const [railVariant] = useRailVariant()
  return (
    <nav className={`rail proto-rail-${railVariant}`} aria-label="Tools">
      {top}
      {RAIL_GROUPS.map((group, i) => (
        <div key={i} className={`rail-group${i === RAIL_GROUPS.length - 1 ? ' bottom' : ''}`}>
          {railVariant === 'C' && group[0].key === 'm' ? (
            // PROTOTYPE C: Sphere, Cone, Line and Cube behind one button; M still cycles them.
            <RailFlyout
              label="Effect Markers (M)"
              active={group.some((t) => t.tool === tool)}
              icon={(() => {
                const Icon = group.some((t) => t.tool === tool) ? ICONS[tool] : Shapes
                return <Icon size={20} />
              })()}
            >
              {(close) =>
                group.map((t) => {
                  const Icon = ICONS[t.tool]
                  return (
                    <button key={t.tool} className={t.tool === tool ? 'active' : undefined} onClick={() => (onPick(t.tool), close())}>
                      <Icon size={16} className={t.tool === 'line' ? 'diagonal' : undefined} /> {t.name}
                    </button>
                  )
                })
              }
            </RailFlyout>
          ) : group.map((t) => {
            const Icon = ICONS[t.tool]
            // The Fog tool is one button for both its modes.
            const active = t.tool === tool || (isFogTool(t.tool) && isFogTool(tool))
            return (
              <button
                key={t.tool}
                className={`icon${active ? ' active' : ''}`}
                aria-label={t.name}
                aria-pressed={active}
                title={`${nameWithShortcut(t)}\n${t.hint}`}
                onClick={() => onPick(t.tool)}
              >
                <Icon size={20} className={t.tool === 'line' ? 'diagonal' : undefined} />
              </button>
            )
          })}
        </div>
      ))}
      {bottom}
      <div className="rail-group">
        <button className={`icon${helpOpen ? ' active' : ''}`} aria-label="Help" aria-pressed={helpOpen} title={`Help (?)\nEvery shortcut and mouse control on the DM Screen`} onClick={onHelp}>
          <CircleQuestionMark size={20} />
        </button>
      </div>
    </nav>
  )
}
