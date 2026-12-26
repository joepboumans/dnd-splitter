import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CaretDownIcon, EyeIcon, PlusIcon } from '@phosphor-icons/react'
import type { DmViewModel, MapTabView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { useAsk, useEscape } from './dialogs'
import { deleteMapQuestion, moveMapCommand } from './mapTabRules'
import { MAP_SETUP_TOOLS, type MapSetupTool } from './tools/rail'

/**
 * The Map tabs above the Map (ADR-0029): one tab per Map of the Project, in order, with an eye on the shown Map's.
 * A click opens a Map, a double-click renames it, and its menu (▾ or right-click) sets it up (Map Pieces, Calibrate),
 * moves or deletes it. + adds a Map from an image file. `right` is how many px of the room beside it the Dock, or what is open
 * under it, takes: the tabs wrap before that.
 */
export function MapTabs({ model, dispatch, right, onAddMap, onSetUp }: { model: DmViewModel | null; dispatch: Dispatch; right: number; onAddMap: () => void; onSetUp: (mapId: string, tool: MapSetupTool) => void }) {
  const [renaming, setRenaming] = useState<string | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const maps = model?.maps ?? []
  return (
    <div className="map-tabs" role="tablist" aria-label="Maps" style={{ maxWidth: `calc(100% - ${right + 20}px)` }}>
      {maps.map((tab) => (
        <MapTab
          key={tab.id}
          tab={tab}
          open={tab.id === model?.openMapId}
          shown={tab.id === model?.shownMapId}
          renaming={renaming === tab.id}
          menuOpen={menu === tab.id}
          onOpen={() => tab.id !== model?.openMapId && void dispatch({ type: 'openMap', mapId: tab.id })}
          onRename={() => setRenaming(tab.id)}
          onRenamed={(name) => {
            setRenaming(null)
            if (name !== null && name.trim() && name.trim() !== tab.name) void dispatch({ type: 'renameMap', mapId: tab.id, name: name.trim() })
          }}
          onMenu={(open) => setMenu(open ? tab.id : null)}
          menu={
            <MapTabMenu
              tab={tab}
              maps={maps}
              dispatch={dispatch}
              onRename={() => setRenaming(tab.id)}
              onSetUp={(tool) => onSetUp(tab.id, tool)}
              onClose={() => setMenu(null)}
            />
          }
        />
      ))}
      {maps.length > 0 && (
        <button className="icon map-tab-add" aria-label="Add Map" onClick={onAddMap} title={`Add Map\nAdd a Map to this Project from an image or .dd2vtt; it opens. Players keep seeing their Map until you Send.`}>
          <PlusIcon size={16} />
        </button>
      )}
    </div>
  )
}

function MapTab({
  tab,
  open,
  shown,
  renaming,
  menuOpen,
  onOpen,
  onRename,
  onRenamed,
  onMenu,
  menu,
}: {
  tab: MapTabView
  open: boolean
  shown: boolean
  renaming: boolean
  menuOpen: boolean
  onOpen: () => void
  onRename: () => void
  /** The new name, or null when renaming was cancelled. */
  onRenamed: (name: string | null) => void
  onMenu: (open: boolean) => void
  menu: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // A click anywhere outside the tab closes its menu.
  useEffect(() => {
    if (!menuOpen) return
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) onMenu(false)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menuOpen, onMenu])
  return (
    <div className={`map-tab${open ? ' open' : ''}`} ref={ref}>
      {renaming ? (
        <RenameBox name={tab.name} onDone={onRenamed} />
      ) : (
        <button
          role="tab"
          aria-selected={open}
          aria-label={tab.name}
          aria-description={shown ? 'Shown to players' : undefined}
          className="map-tab-name"
          onClick={onOpen}
          onDoubleClick={onRename}
          onContextMenu={(e) => {
            e.preventDefault()
            onMenu(true)
          }}
          title={`${tab.name}${shown ? '\nPlayers see this Map.' : ''}\nClick to open, double-click to rename, right-click for its menu`}
        >
          {shown && <EyeIcon size={14} aria-hidden />}
          <span className="cut-short">{tab.name}</span>
        </button>
      )}
      <button className="icon map-tab-menu-button" aria-label={`${tab.name} menu`} aria-expanded={menuOpen} onClick={() => onMenu(!menuOpen)}>
        <CaretDownIcon size={14} />
      </button>
      {menuOpen && menu}
    </div>
  )
}

function RenameBox({ name, onDone }: { name: string; onDone: (name: string | null) => void }) {
  const [value, setValue] = useState(name)
  const done = useRef(false)
  const finish = (result: string | null) => {
    if (done.current) return
    done.current = true
    onDone(result)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') finish(value)
    else if (e.key === 'Escape') finish(null)
  }
  return <input className="map-tab-rename" aria-label="Map name" autoFocus value={value} onFocus={(e) => e.target.select()} onChange={(e) => setValue(e.target.value)} onKeyDown={onKeyDown} onBlur={() => finish(value)} />
}

function MapTabMenu({ tab, maps, dispatch, onRename, onSetUp, onClose }: { tab: MapTabView; maps: MapTabView[]; dispatch: Dispatch; onRename: () => void; onSetUp: (tool: MapSetupTool) => void; onClose: () => void }) {
  const left = moveMapCommand(maps, tab.id, -1)
  const right = moveMapCommand(maps, tab.id, 1)
  const ask = useAsk()
  useEscape(onClose)
  const run = (action: () => void) => () => {
    onClose()
    action()
  }
  return (
    <div className="map-tab-menu" role="menu" aria-label={`${tab.name} menu`}>
      <button role="menuitem" onClick={run(onRename)}>
        Rename
      </button>
      {MAP_SETUP_TOOLS.map(({ tool, name, hint }) => (
        <button key={tool} role="menuitem" title={hint} onClick={run(() => onSetUp(tool))}>
          {name}…
        </button>
      ))}
      <button role="menuitem" disabled={!left} onClick={run(() => left && void dispatch(left))}>
        Move left
      </button>
      <button role="menuitem" disabled={!right} onClick={run(() => right && void dispatch(right))}>
        Move right
      </button>
      <button
        role="menuitem"
        className="danger"
        disabled={maps.length < 2}
        title={maps.length < 2 ? 'A Project keeps at least one Map' : 'Delete this Map with its Tokens and Areas (Undo with Ctrl+Z)'}
        onClick={run(() => {
          void ask(deleteMapQuestion(tab), 'Delete').then((ok) => {
            if (ok) void dispatch({ type: 'removeMap', mapId: tab.id })
          })
        })}
      >
        Delete…
      </button>
    </div>
  )
}
