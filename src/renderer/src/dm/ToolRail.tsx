import type { ReactNode } from 'react'
import { CircleQuestionMark, CloudFog, Footprints, Grid3x3, Images, Crosshair, MapPin, MousePointer2, Pentagon, Radio, Ruler, Scan, Shapes, Square, VectorSquare, type LucideIcon } from 'lucide-react'
import { isFogTool, isMarkerTool, MARKER_ICONS, MARKER_NAMES, nameWithShortcut, RAIL_GROUPS, type Tool, type ToolInfo } from './tools/rail'
import { RailMenu } from './RailMenu'

const ICONS: Record<Tool, LucideIcon> = {
  select: MousePointer2,
  viewport: Scan,
  path: Footprints,
  ping: Radio,
  ruler: Ruler,
  polygon: Pentagon,
  rectangle: Square,
  corners: VectorSquare,
  fogRectangle: CloudFog,
  fogBrush: CloudFog,
  // Not on the rail: setting up a Map starts from its Map tab's menu.
  pieces: Images,
  calibrate: Grid3x3,
  // Not on the rail: placing Tokens starts from the Library.
  token: MapPin,
  // Not on the rail: placing an area starts from a Token's Stat Block.
  area: Crosshair,
  ...MARKER_ICONS,
}

/**
 * Sphere, Cone, Line and Cube as one rail button (ADR-0033): it shows the active one, or a shapes icon when none is,
 * and opens a menu of the four. M still cycles them.
 */
function EffectMarkerMenu({ group, tool, onPick }: { group: ToolInfo[]; tool: Tool; onPick: (tool: Tool) => void }) {
  const Icon = isMarkerTool(tool) ? ICONS[tool] : Shapes
  return (
    <RailMenu
      label="Effect Markers"
      title={`${isMarkerTool(tool) ? `${MARKER_NAMES[tool]} · ` : ''}Effect Markers (M)\nSphere, Cone, Line or Cube. ${group[0].hint}`}
      active={isMarkerTool(tool)}
      icon={<Icon size={20} className={tool === 'line' ? 'diagonal' : undefined} />}
    >
      {(close) =>
        group.map((t) => {
          const ItemIcon = ICONS[t.tool]
          return (
            <button
              key={t.tool}
              role="menuitemradio"
              aria-checked={t.tool === tool}
              className={t.tool === tool ? 'active' : undefined}
              onClick={() => {
                onPick(t.tool)
                close()
              }}
            >
              <ItemIcon size={16} className={t.tool === 'line' ? 'diagonal' : undefined} /> {t.name}
            </button>
          )
        })
      }
    </RailMenu>
  )
}

/**
 * The DM Screen's tool rail on the left: one icon per tool, the active one highlighted. Under the tools sit the
 * buttons passed as children (ADR-0033: the Combat Tracker, Library, Player Screen and File), then Help; they are not
 * tools.
 */
export function ToolRail({ tool, onPick, helpOpen, onHelp, children, floating, before }: { floating: boolean; before?: ReactNode; tool: Tool; onPick: (tool: Tool) => void; helpOpen: boolean; onHelp: () => void; children: ReactNode }) {
  // PROTOTYPE (#354): floating, what is not a tool gets a dock of its own.
  const dock = (
    <>
      <div className="rail-group bottom">{children}</div>
      <div className="rail-group">
        <button className={`icon${helpOpen ? ' active' : ''}`} aria-label="Help" aria-pressed={helpOpen} title={`Help (?)\nEvery shortcut and mouse control on the DM Screen`} onClick={onHelp}>
          <CircleQuestionMark size={20} />
        </button>
      </div>
    </>
  )
  return (
    <>
    <nav className="rail" aria-label="Tools">
      {before}
      {RAIL_GROUPS.map((group, i) => (
        <div key={i} className="rail-group">
          {isMarkerTool(group[0].tool) ? (
            <EffectMarkerMenu group={group} tool={tool} onPick={onPick} />
          ) : (
            group.map((t) => {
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
                  <Icon size={20} />
                </button>
              )
            })
          )}
        </div>
      ))}
      {!floating && dock}
    </nav>
    {floating && <nav className="dock" aria-label="Windows and settings">{dock}</nav>}
    </>
  )
}
