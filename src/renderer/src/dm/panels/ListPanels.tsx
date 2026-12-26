import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react'
import type { DmViewModel, EffectMarkerView } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import { markerColour } from '../mapColoursContext'
import { Panel } from '../Panel'
import { selectAreas, type Selection, selectMarker } from '../selectTool'
import { MARKER_NAMES } from '../tools/rail'
import { UnsentTag } from '../UnsentTag'
import { RevealToggle } from './AreaPanels'

/** Marks an Inverse Area in lists. */
function InverseTag() {
  return (
    <span className="inverse-tag" title="Inverse Area: covers everything outside its Shapes">
      inverse
    </span>
  )
}

/** "On this Map" (GLOSSARY), under the Dock: the Areas and Effect Markers lists. */
export function OnThisMap({ width, ...lists }: { width: number; model: DmViewModel; dispatch: Dispatch; setSelection: (selection: Selection) => void }) {
  return (
    <section className="dock-card on-this-map" aria-label="On this Map" style={{ width }}>
      <AreasListPanel {...lists} />
      <EffectMarkersListPanel {...lists} />
    </section>
  )
}

function AreasListPanel({ model, dispatch, setSelection }: { model: DmViewModel; dispatch: Dispatch; setSelection: (selection: Selection) => void }) {
  return (
    <Panel title={`Areas (${model.areas.filter((a) => a.revealed).length}/${model.areas.length} revealed)`} label="Areas">
      {model.areas.length === 0 && <p className="muted small">Draw an Area with the Polygon or Rectangle tool. New Areas start hidden.</p>}
      <ul className="list">
        {model.areas.map((area) => (
          <li key={area.id}>
            <RevealToggle area={area} dispatch={dispatch} />
            <span className="name" onClick={() => setSelection(selectAreas([area.id]))} title="Click to select">
              {area.name}
            </span>
            {area.inverse && <InverseTag />}
            {model.unsent.areaIds.includes(area.id) && <UnsentTag />}
            <span className="muted small">
              {area.shapes.length} shape{area.shapes.length === 1 ? '' : 's'}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/**
 * Eye / eye-off toggle for an Effect Marker's "hidden from players". Eye glyphs, not the Areas' reveal glyphs,
 * so it does not read as Reveal State. Stops the click so toggling from the list leaves the selection alone.
 */
function HiddenFromPlayersToggle({ marker, dispatch }: { marker: EffectMarkerView; dispatch: Dispatch }) {
  const name = marker.label || MARKER_NAMES[marker.kind]
  const hidden = marker.hiddenFromPlayers
  return (
    <button
      className={`player-visibility ${hidden ? 'hidden' : ''}`}
      title={hidden ? 'Hidden from players: click to show' : 'Shown to players: click to hide'}
      aria-label={hidden ? `Show ${name} to players` : `Hide ${name} from players`}
      onClick={(e) => {
        e.stopPropagation()
        dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes: { hiddenFromPlayers: !hidden } })
      }}
    >
      {hidden ? <EyeSlashIcon size={16} /> : <EyeIcon size={16} />}
    </button>
  )
}

function EffectMarkersListPanel({ model, dispatch, setSelection }: { model: DmViewModel; dispatch: Dispatch; setSelection: (selection: Selection) => void }) {
  return (
    <Panel title={`Effect Markers (${model.effectMarkers.length})`} label="Effect Markers">
      {model.effectMarkers.length === 0 && <p className="muted small">Use the Sphere, Cone, Line or Cube tool (M) to place an Effect Marker.</p>}
      <ul className="list">
        {model.effectMarkers.map((m) => (
          <li key={m.id} onClick={() => setSelection(selectMarker(m.id))}>
            <HiddenFromPlayersToggle marker={m} dispatch={dispatch} />
            <span className="swatch" style={{ background: markerColour(m.colour) }} />
            <span className="name">
              {m.label || MARKER_NAMES[m.kind]} · {m.sizeFt} ft
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
