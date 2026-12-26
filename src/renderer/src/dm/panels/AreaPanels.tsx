import { useState } from 'react'
import type { AreaView, DmViewModel } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import { useAsk } from '../dialogs'
import { Panel } from '../Panel'
import { UnsentTag } from '../UnsentTag'

/** Whether an Area covers inside its Shapes or, as an Inverse Area, everything outside them. */
function Covers({ inverse, onChange }: { inverse: boolean; onChange: (inverse: boolean) => void }) {
  return (
    <div className="field">
      <span>Covers</span>
      <div className="segmented" role="group" aria-label="Covers" title="Inside its Shapes, or everything outside them: an Inverse Area">
        {[false, true].map((outside) => (
          <button key={String(outside)} className={inverse === outside ? 'active' : ''} aria-pressed={inverse === outside} onClick={() => onChange(outside)}>
            {outside ? 'Outside' : 'Inside'}
          </button>
        ))}
      </div>
    </div>
  )
}

/** Where a Shape drawn now goes, plus whether a new Area it creates is an Inverse Area. */
export interface DrawTargetInfo {
  text: string
  newArea: boolean
  inverse: boolean
  setInverse: (inverse: boolean) => void
}

/** Where a Shape drawn now goes, while Polygon or Rectangle is active; a new Area can be made an Inverse Area. */
export function DrawTarget({ target }: { target: DrawTargetInfo }) {
  return (
    <>
      <p className="small draw-target">{target.text}</p>
      {target.newArea && (
        <Covers inverse={target.inverse} onChange={target.setInverse} />
      )}
    </>
  )
}

export function RevealToggle({ area, dispatch }: { area: AreaView; dispatch: Dispatch }) {
  return (
    <button
      className={`reveal ${area.revealed ? 'on' : ''}`}
      title={area.revealed ? 'Revealed: click to hide' : 'Hidden: click to reveal'}
      onClick={() => dispatch({ type: 'setRevealed', areaIds: [area.id], revealed: !area.revealed })}
      aria-label={`${area.revealed ? 'Hide' : 'Reveal'} ${area.name}`}
    >
      {area.revealed ? '◉' : '○'}
    </button>
  )
}

/** The details of the selected Areas, under the Dock (ADR-0038). */
export function SelectedAreas({ model, areas, dispatch, width, onClose }: { model: DmViewModel; areas: AreaView[]; dispatch: Dispatch; width: number; onClose: () => void }) {
  return (
    <div className="dock-card" style={{ width }}>
      {areas.length === 1 ? <AreaPanel key={areas[0].id} model={model} area={areas[0]} dispatch={dispatch} onClose={onClose} /> : <AreasSelectionPanel areas={areas} dispatch={dispatch} onClose={onClose} />}
    </div>
  )
}

function AreaPanel({ model, area, dispatch, onClose }: { model: DmViewModel; area: AreaView; dispatch: Dispatch; onClose: () => void }) {
  const [renaming, setRenaming] = useState(false)
  const ask = useAsk()
  const title = renaming ? (
    <input
      autoFocus
      aria-label="Area name"
      defaultValue={area.name}
      onBlur={(e) => {
        setRenaming(false)
        const name = e.target.value.trim()
        if (name && name !== area.name) dispatch({ type: 'renameArea', areaId: area.id, name })
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
        if (e.key === 'Escape') setRenaming(false)
      }}
    />
  ) : (
    <span onDoubleClick={() => setRenaming(true)} title="Double-click to rename">
      {area.name}
    </span>
  )
  return (
    <Panel title={title} label="Selected Area" onClose={onClose}>
      <div className="row wrap">
        <RevealToggle area={area} dispatch={dispatch} />
        <span>{area.revealed ? 'Revealed' : 'Hidden'}</span>
        {model.unsent.areaIds.includes(area.id) && <UnsentTag />}
      </div>
      <Covers inverse={area.inverse} onChange={(inverse) => dispatch({ type: 'setAreaInverse', areaId: area.id, inverse })} />
      <div className="row wrap">
        <button onClick={() => setRenaming(true)}>Rename</button>
        <button className="danger" onClick={async () => (await ask(`Delete the Area “${area.name}”? (Undo with Ctrl+Z)`, 'Delete')) && dispatch({ type: 'removeArea', areaId: area.id })}>
          Delete Area
        </button>
      </div>
      <ul className="list compact" aria-label="Shapes">
        {area.shapes.map((shape, i) => (
          <li key={shape.id}>
            <span>
              Shape {i + 1}: {shape.kind}, {shape.points.length} corners
            </span>
            <button className="danger small" onClick={() => dispatch({ type: 'removeShape', areaId: area.id, shapeId: shape.id })}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <p className="muted small">
        Double-click it on the Map to reveal/hide. Draw with Polygon or Rectangle to add a Shape.
        {area.inverse && ' Its Shapes mark what it leaves out.'}
      </p>
    </Panel>
  )
}

function AreasSelectionPanel({ areas, dispatch, onClose }: { areas: AreaView[]; dispatch: Dispatch; onClose: () => void }) {
  const areaIds = areas.map((a) => a.id)
  return (
    <Panel title={`${areas.length} Areas selected`} label="Selected Areas" onClose={onClose}>
      <p className="small">{areas.map((a) => a.name).join(', ')}</p>
      <div className="row wrap">
        <button className="primary" onClick={() => dispatch({ type: 'setRevealed', areaIds, revealed: true })}>
          Reveal {areas.length}
        </button>
        <button onClick={() => dispatch({ type: 'setRevealed', areaIds, revealed: false })}>Hide {areas.length}</button>
      </div>
    </Panel>
  )
}
