import type { ReactNode } from 'react'
import { BoundingBoxIcon, BroadcastIcon, CloudFogIcon, CornersOutIcon, CrosshairSimpleIcon, FootprintsIcon, GridNineIcon, ImagesIcon, MapPinIcon, PolygonIcon, QuestionIcon, RulerIcon, ShapesIcon, SquareIcon } from '@phosphor-icons/react'
import { isFogTool, isMarkerTool, MARKER_ICONS, MARKER_NAMES, nameWithShortcut, RAIL_GROUPS, type Tool, type ToolInfo } from './tools/rail'
import { type InterfaceIcon, SelectIcon } from './keptLucideIcons'
import { RailMenu } from './RailMenu'

const ICONS: Record<Tool, InterfaceIcon> = {
  select: SelectIcon,
  tableViewRect: CornersOutIcon,
  path: FootprintsIcon,
  ping: BroadcastIcon,
  ruler: RulerIcon,
  polygon: PolygonIcon,
  rectangle: SquareIcon,
  corners: BoundingBoxIcon,
  fogRectangle: CloudFogIcon,
  fogBrush: CloudFogIcon,
  // Not on the rail: setting up a Map starts from its Map tab's menu.
  pieces: ImagesIcon,
  calibrate: GridNineIcon,
  // Not on the rail: placing Tokens starts from the Library.
  token: MapPinIcon,
  // Not on the rail: placing an area starts from a Token's Stat Block.
  area: CrosshairSimpleIcon,
  ...MARKER_ICONS,
}

/**
 * Sphere, Cone, Line and Cube as one rail button (ADR-0033): it shows the active one, or a shapes icon when none is,
 * and opens a menu of the four. M still cycles them.
 */
function EffectMarkerMenu({ group, tool, onPick }: { group: ToolInfo[]; tool: Tool; onPick: (tool: Tool) => void }) {
  const Icon = isMarkerTool(tool) ? ICONS[tool] : ShapesIcon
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
 * The DM View's tool rail on the left: one icon per tool, the active one highlighted. Under the tools sit the
 * buttons passed as children (ADR-0033: the Combat Tracker, Library, Table View settings and File), then Help; they are not
 * tools.
 */
export function ToolRail({ tool, onPick, helpOpen, onHelp, children }: { tool: Tool; onPick: (tool: Tool) => void; helpOpen: boolean; onHelp: () => void; children: ReactNode }) {
  return (
    <nav className="rail" aria-label="Tools">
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
      <div className="rail-group bottom">{children}</div>
      <div className="rail-group">
        <button className={`icon${helpOpen ? ' active' : ''}`} aria-label="Help" aria-pressed={helpOpen} title={`Help (?)\nEvery shortcut and mouse control on the DM View`} onClick={onHelp}>
          <QuestionIcon size={20} />
        </button>
      </div>
    </nav>
  )
}
