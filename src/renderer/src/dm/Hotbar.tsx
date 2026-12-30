import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { ArrowUUpLeftIcon, ArrowUUpRightIcon, BoundingBoxIcon, BroadcastIcon, CloudFogIcon, CornersOutIcon, CrosshairSimpleIcon, FootprintsIcon, GridNineIcon, ImagesIcon, MapPinIcon, PolygonIcon, PushPinIcon, RulerIcon, ShapesIcon, SquareIcon } from '@phosphor-icons/react'
import { isFogTool, isMarkerTool, MARKER_ICONS, MARKER_NAMES, nameWithShortcut, RAIL_GROUPS, type Tool, type ToolInfo } from './tools/rail'
import { type InterfaceIcon, SelectIcon } from './keptLucideIcons'
import { HotbarMenu } from './HotbarMenu'
import { optionsPlace, paddingAround } from './hotbarPlace'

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
  // Not on the Hotbar: setting up a Map starts from its Map tab's menu.
  pieces: ImagesIcon,
  calibrate: GridNineIcon,
  // Not on the Hotbar: placing Tokens starts from the Vault or Search all.
  token: MapPinIcon,
  // Not on the Hotbar: placing an area starts from a Token's Stat Block, or a Spell in the Vault or Search all.
  area: CrosshairSimpleIcon,
  notePin: PushPinIcon,
  ...MARKER_ICONS,
}

/**
 * Sphere, Cone, Line and Cube as one Hotbar button (ADR-0033): it shows the active one, or a shapes icon when none is,
 * and opens a menu of the four. M still cycles them.
 */
function EffectMarkerMenu({ group, tool, onPick }: { group: ToolInfo[]; tool: Tool; onPick: (tool: Tool) => void }) {
  const Icon = isMarkerTool(tool) ? ICONS[tool] : ShapesIcon
  return (
    <HotbarMenu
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
    </HotbarMenu>
  )
}

/** The Hotbar (GLOSSARY, ADR-0038): Undo and Redo, then one icon per tool, the one in hand highlighted. */
export function Hotbar({
  tool,
  onPick,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}: {
  tool: Tool
  onPick: (tool: Tool) => void
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
}) {
  const ref = useRef<HTMLElement>(null)
  // In a narrow room it takes two rows: what stands above it in the window (messages, the update notice) follows, in styles.css.
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => ref.current && document.documentElement.style.setProperty('--hotbar-height', `${ref.current.offsetHeight}px`))
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return (
    <nav ref={ref} className="hotbar" aria-label="Hotbar">
      <div className="hotbar-group">
        <button className="icon" aria-label="Undo" disabled={!canUndo} onClick={onUndo} title="Undo (Ctrl+Z)">
          <ArrowUUpLeftIcon size={20} />
        </button>
        <button className="icon" aria-label="Redo" disabled={!canRedo} onClick={onRedo} title="Redo (Ctrl+Shift+Z)">
          <ArrowUUpRightIcon size={20} />
        </button>
      </div>
      {RAIL_GROUPS.map((group, i) => (
        <div key={i} className="hotbar-group">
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
    </nav>
  )
}

/**
 * The foot of the room between the panels: the Hotbar, and right above it `above`, the one thing that sits there, if any.
 * `place` is where (hotbarPlace.ts) in that room, `width` px wide; what is open under the Dock takes `under` px of it.
 */
export function HotbarPlace({ place, width, under, above, children }: { place: { beside: boolean; middle: number }; width: number; under: number; above: ReactNode; children: ReactNode }) {
  const padding = paddingAround(place.middle, width)
  const options = optionsPlace(place.middle, width, under)
  return (
    <div className={`hotbar-place${place.beside ? ' beside' : ''}`} style={padding}>
      {above && (
        <div className={`above-hotbar${options.beside ? ' beside' : ''}`} style={{ width: options.width, ...(options.beside ? { left: options.left } : { marginLeft: options.left - padding.paddingLeft }) }}>
          {above}
        </div>
      )}
      {children}
    </div>
  )
}
