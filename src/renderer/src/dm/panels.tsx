import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { Command, DmScreenModel, EffectMarkerChanges, Point, Rotation } from '../../../core/types'
import type { AppStatus, DispatchResponse } from '../../../shared/api'
import { displayLabel } from '../../../shared/displayNames'
import { api } from '../api'

type Dispatch = (command: Command) => Promise<DispatchResponse>

function Panel({ title, children, defaultOpen = true }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details className="panel" open={defaultOpen}>
      <summary>{title}</summary>
      <div className="panel-body">{children}</div>
    </details>
  )
}

/** A number field that only commits on Enter or blur, so typing never fires half-finished values. */
function NumberField(props: { label: string; value: number; onCommit: (value: number) => void; step?: number; min?: number; suffix?: string }) {
  const [text, setText] = useState(String(round(props.value)))
  useEffect(() => setText(String(round(props.value))), [props.value])
  const commit = () => {
    const v = Number(text)
    if (Number.isFinite(v) && v !== props.value) props.onCommit(v)
    else setText(String(round(props.value)))
  }
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="number"
        value={text}
        step={props.step ?? 1}
        min={props.min}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      {props.suffix && <span className="suffix">{props.suffix}</span>}
    </label>
  )
}

/** A colour input that commits once the picker closes, so picking a colour is one undo step. */
function ColourField({ value, onCommit }: { value: string; onCommit: (colour: string) => void }) {
  const ref = useRef<HTMLInputElement>(null)
  const commit = useRef(onCommit)
  commit.current = onCommit
  useEffect(() => {
    const input = ref.current!
    input.value = value
    // React's onChange fires on every 'input' event; the native 'change' event fires once on close.
    const onChange = () => input.value !== value && commit.current(input.value)
    input.addEventListener('change', onChange)
    return () => input.removeEventListener('change', onChange)
  }, [value])
  return <input ref={ref} type="color" defaultValue={value} />
}

/** Marks a sidebar item whose changes players will only see after the next Send. */
function UnsentTag() {
  return (
    <span className="unsent-tag" title="Players see this after your next Send">
      unsent
    </span>
  )
}

function round(v: number) {
  return Math.round(v * 100) / 100
}

export function ProjectPanel({ model, status, report }: { model: DmScreenModel | null; status: AppStatus | null; report: (r: DispatchResponse) => DispatchResponse }) {
  const saved = status?.lastError ? status.lastError : status?.dirty ? 'Saving…' : 'All changes saved'
  return (
    <Panel title={model?.map ? `Project: ${model.projectName}` : 'Project'}>
      <div className="row wrap">
        <button onClick={() => api.importMap().then(report)}>Import Map…</button>
        <button onClick={() => api.openProject().then(report)}>Open…</button>
        <button onClick={() => api.saveProjectAs().then(report)}>Save as…</button>
      </div>
      <p className={`muted small ${status?.lastError ? 'error' : ''}`}>
        {status?.filePath ? <span title={status.filePath}>{status.filePath}</span> : 'Not saved to a file yet: autosaving to the app’s unsaved-Projects folder. Use Save as… to pick a place.'}
        <br />
        {saved}
      </p>
    </Panel>
  )
}

export function PlayerScreenPanel({
  model,
  status,
  dispatch,
  onRotate,
  onShow,
}: {
  model: DmScreenModel
  status: AppStatus | null
  dispatch: Dispatch
  onRotate: (r: Rotation) => void
  /** Starts showing the Player Screen, which first asks where it should go. */
  onShow: () => void
}) {
  const { display, viewport, gridOverlay } = model
  return (
    <Panel title="Player Screen">
      {status?.playerScreenShown ? (
        <button onClick={() => api.hidePlayerScreen()} title="Close the Player Screen. Showing it again asks where it should go.">
          Hide Player Screen
        </button>
      ) : (
        <button disabled={!model.map} onClick={onShow} title="Open the Player Screen. It shows the last Send, or black until your first Send.">
          Show Player Screen
        </button>
      )}
      <label className="field">
        <span>Player Display</span>
        <select value={status?.playerDisplayId ?? ''} onChange={(e) => api.choosePlayerDisplay(e.target.value === '' ? null : Number(e.target.value))}>
          <option value="">Normal window</option>
          {status?.displays.map((d) => (
            <option key={d.id} value={d.id}>
              {displayLabel(d)}
            </option>
          ))}
        </select>
        <button onClick={() => api.identifyDisplays()} title="Briefly show each monitor's number on it, matching the numbers here.">
          Identify
        </button>
      </label>
      <NumberField label="Diagonal" suffix="cm" value={display.diagonalCm} step={0.1} min={1} onCommit={(diagonalCm) => dispatch({ type: 'setDisplay', diagonalCm })} />
      {status && status.playerDisplayId === null && (
        <p className="muted small">The Player Screen is a normal window, so Table Scale is only a preview. Pick the table monitor above for true one-inch Squares.</p>
      )}
      <p className="muted small">
        {display.widthPx}×{display.heightPx} px · {round(viewport.squaresAcross)} × {round(viewport.squaresDown)} Squares at one Square per inch
      </p>
      <div className="field">
        <span>Rotation</span>
        <div className="segmented">
          {([0, 90, 180, 270] as Rotation[]).map((r) => (
            <button key={r} className={viewport.rotation === r ? 'active' : ''} onClick={() => onRotate(r)}>
              {r}°
            </button>
          ))}
        </div>
      </div>
      <label className="check">
        <input type="checkbox" checked={gridOverlay.dm} onChange={(e) => dispatch({ type: 'setGridOverlay', screen: 'dm', visible: e.target.checked })} />
        Grid on DM Screen
      </label>
      <label className="check">
        <input type="checkbox" checked={gridOverlay.player} onChange={(e) => dispatch({ type: 'setGridOverlay', screen: 'player', visible: e.target.checked })} />
        Grid on Player Screen
      </label>
    </Panel>
  )
}

export function CalibrationPanel({ model, dispatch, points, onUsePoints, onDone }: { model: DmScreenModel; dispatch: Dispatch; points: Point[]; onUsePoints: () => void; onDone: () => void }) {
  const c = model.calibration
  const [squares, setSquares] = useState(1)
  return (
    <Panel title="Grid Calibration" defaultOpen={false}>
      <NumberField label="Pixels per Square" value={c.pixelsPerSquare} step={0.1} min={1} onCommit={(pixelsPerSquare) => dispatch({ type: 'setCalibration', calibration: { ...c, pixelsPerSquare } })} />
      <NumberField label="Offset X" suffix="px" value={c.offsetX} step={0.5} onCommit={(offsetX) => dispatch({ type: 'setCalibration', calibration: { ...c, offsetX } })} />
      <NumberField label="Offset Y" suffix="px" value={c.offsetY} step={0.5} onCommit={(offsetY) => dispatch({ type: 'setCalibration', calibration: { ...c, offsetY } })} />
      <div className="row">
        <button onClick={onUsePoints}>Click two corners…</button>
      </div>
      {points.length > 0 && (
        <>
          <p className="muted small">
            {points.length === 1 ? 'Now click a second Grid corner.' : 'How many Squares apart are those corners (across or down)?'}
          </p>
          {points.length === 2 && (
            <div className="row">
              <input type="number" min={1} value={squares} onChange={(e) => setSquares(Math.max(1, Number(e.target.value)))} aria-label="Squares apart" />
              <button
                className="primary"
                onClick={() => dispatch({ type: 'calibrateFromCorners', a: points[0], b: points[1], squares }).then((r) => r.ok && onDone())}
              >
                Apply
              </button>
            </div>
          )}
        </>
      )}
    </Panel>
  )
}

export function AreasPanel({ model, dispatch, selectedIds, setSelectedIds }: { model: DmScreenModel; dispatch: Dispatch; selectedIds: string[]; setSelectedIds: (ids: string[]) => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  const toggleSelected = (id: string, shift: boolean) =>
    setSelectedIds(shift ? (selectedIds.includes(id) ? selectedIds.filter((x) => x !== id) : [...selectedIds, id]) : [id])
  const selected = model.areas.filter((a) => selectedIds.includes(a.id))

  return (
    <Panel title={`Areas (${model.areas.filter((a) => a.revealed).length}/${model.areas.length} revealed)`}>
      {selected.length > 0 && (
        <div className="row wrap">
          <button className="primary" onClick={() => dispatch({ type: 'setRevealed', areaIds: selectedIds, revealed: true })}>
            Reveal {selected.length > 1 ? `${selected.length} selected` : 'selected'}
          </button>
          <button onClick={() => dispatch({ type: 'setRevealed', areaIds: selectedIds, revealed: false })}>Hide</button>
        </div>
      )}
      {model.areas.length === 0 && <p className="muted small">Draw an Area with the Polygon or Rectangle tool. New Areas start hidden.</p>}
      <ul className="list">
        {model.areas.map((area) => (
          <li key={area.id} className={selectedIds.includes(area.id) ? 'selected' : ''}>
            <button
              className={`reveal ${area.revealed ? 'on' : ''}`}
              title={area.revealed ? 'Revealed: click to hide' : 'Hidden: click to reveal'}
              onClick={() => dispatch({ type: 'setRevealed', areaIds: [area.id], revealed: !area.revealed })}
              aria-label={`${area.revealed ? 'Hide' : 'Reveal'} ${area.name}`}
            >
              {area.revealed ? '◉' : '○'}
            </button>
            {editing === area.id ? (
              <input
                autoFocus
                defaultValue={area.name}
                onBlur={(e) => {
                  setEditing(null)
                  if (e.target.value.trim() && e.target.value !== area.name) dispatch({ type: 'renameArea', areaId: area.id, name: e.target.value.trim() })
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                  if (e.key === 'Escape') setEditing(null)
                }}
              />
            ) : (
              <span className="name" onClick={(e) => toggleSelected(area.id, e.shiftKey)} onDoubleClick={() => setEditing(area.id)} title="Click to select, shift-click for several, double-click to rename">
                {area.name}
              </span>
            )}
            {model.unsent.areaIds.includes(area.id) && <UnsentTag />}
            <span className="muted small">{area.shapes.length} shape{area.shapes.length === 1 ? '' : 's'}</span>
          </li>
        ))}
      </ul>
      {selected.length === 1 && (
        <div className="subpanel">
          <div className="row wrap">
            <button onClick={() => setEditing(selected[0].id)}>Rename</button>
            <button
              className="danger"
              onClick={() => {
                if (confirm(`Delete the Area “${selected[0].name}”? (Undo with Ctrl+Z)`)) dispatch({ type: 'removeArea', areaId: selected[0].id })
              }}
            >
              Delete Area
            </button>
          </div>
          <ul className="list compact">
            {selected[0].shapes.map((shape, i) => (
              <li key={shape.id}>
                <span>
                  Shape {i + 1}: {shape.kind}, {shape.points.length} corners
                </span>
                <button className="danger small" onClick={() => dispatch({ type: 'removeShape', areaId: selected[0].id, shapeId: shape.id })}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  )
}

const KIND_LABEL = { sphere: 'Sphere', cone: 'Cone', line: 'Line', cube: 'Cube' } as const
const SIZE_LABEL = { sphere: 'Radius', cone: 'Length', line: 'Length', cube: 'Side' } as const

export function EffectMarkersPanel({ model, dispatch, selectedId, setSelectedId }: { model: DmScreenModel; dispatch: Dispatch; selectedId: string | null; setSelectedId: (id: string | null) => void }) {
  const marker = model.effectMarkers.find((m) => m.id === selectedId)
  const update = (changes: EffectMarkerChanges) => marker && dispatch({ type: 'updateEffectMarker', markerId: marker.id, changes })
  return (
    <Panel title={`Effect Markers (${model.effectMarkers.length})`}>
      {model.effectMarkers.length === 0 && <p className="muted small">Use the Effect Marker tool to place a sphere, cone, line or cube.</p>}
      <ul className="list">
        {model.effectMarkers.map((m) => (
          <li key={m.id} className={m.id === selectedId ? 'selected' : ''} onClick={() => setSelectedId(m.id)}>
            <span className="swatch" style={{ background: m.colour }} />
            <span className="name">
              {m.label || KIND_LABEL[m.kind]} · {m.sizeFt} ft
            </span>
            {model.unsent.effectMarkerIds.includes(m.id) && <UnsentTag />}
            {m.hiddenFromPlayers && <span className="muted small">hidden</span>}
          </li>
        ))}
      </ul>
      {marker && (
        <div className="subpanel">
          <p className="small">
            {KIND_LABEL[marker.kind]} · Origin at the {{ sphere: 'centre', cone: 'tip', line: 'start', cube: 'centre of one face' }[marker.kind]}
          </p>
          <NumberField label={SIZE_LABEL[marker.kind]} suffix="ft" value={marker.sizeFt} step={5} min={5} onCommit={(sizeFt) => update({ sizeFt })} />
          {marker.kind === 'line' && <NumberField label="Width" suffix="ft" value={marker.widthFt} step={5} min={5} onCommit={(widthFt) => update({ widthFt })} />}
          {marker.kind !== 'sphere' && (
            <div className="field">
              <span>Rotation</span>
              <div className="row">
                <button onClick={() => update({ rotation: marker.rotation - 45 })}>⟲ 45°</button>
                <NumberField label="" suffix="°" value={marker.rotation} step={15} onCommit={(rotation) => update({ rotation })} />
                <button onClick={() => update({ rotation: marker.rotation + 45 })}>⟳ 45°</button>
              </div>
            </div>
          )}
          <label className="field">
            <span>Colour</span>
            <ColourField key={marker.id} value={marker.colour} onCommit={(colour) => update({ colour })} />
          </label>
          <label className="field">
            <span>Label</span>
            <input key={marker.id} defaultValue={marker.label} placeholder="e.g. Fireball" onBlur={(e) => e.target.value !== marker.label && update({ label: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          </label>
          <label className="check">
            <input type="checkbox" checked={marker.hiddenFromPlayers} onChange={(e) => update({ hiddenFromPlayers: e.target.checked })} />
            Hidden from players
          </label>
          <div className="row">
            <button className="danger" onClick={() => dispatch({ type: 'removeEffectMarker', markerId: marker.id })}>
              Delete Effect Marker
            </button>
          </div>
          <p className="muted small">Drag it on the Map to move. R / Shift+R rotates 15°. Delete removes it.</p>
        </div>
      )}
    </Panel>
  )
}
