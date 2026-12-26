// The Fog Edge and Backdrop menu, opened from the Table View settings dialog. It opens under
// the Dock and dims nothing, so the DM sees the Fog Edge change.
import { XIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { FOG_EDGE_RANGES, FOG_EDGE_STYLES, fogEdgeNumbersOf, type FogEdgeNumber } from '../../../core/fogEdge'
import type { DmViewModel, FogEdge, FogEdgeStyle } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { ColourField, RangeField } from './fields'
import { Panel } from './Panel'
import { UnsentTag } from './UnsentTag'

/** Its width (px), which the DM cannot change. */
export const FOG_EDGE_MENU_WIDTH = 300

const STYLE_NAMES: Record<FogEdgeStyle, string> = { plain: 'Plain', ragged: 'Ragged', curling: 'Curling mist', tendrils: 'Tendrils' }

const SLIDERS: Record<FogEdgeNumber, { label: string; step: number; text: (value: number) => string; title: string }> = {
  softness: { label: 'Softness', step: 0.01, text: (v) => v.toFixed(2), title: 'How gradually the Fog thins out, in Squares; 0 is the sharpest' },
  reach: { label: 'Reach', step: 0.01, text: (v) => v.toFixed(2), title: 'How much further in the Fog reaches, in Squares' },
  speed: { label: 'Speed', step: 0.1, text: (v) => `${v.toFixed(1)}×`, title: 'How fast it moves in the Table View window; 0 stands still' },
  density: { label: 'Density', step: 0.1, text: (v) => v.toFixed(1), title: 'How many wisps there are' },
}

export function FogEdgeMenu({
  model,
  dispatch,
  onPreview,
  onClose,
}: {
  model: DmViewModel
  dispatch: Dispatch
  /** The Fog Edge while a slider is dragged, for the DM View; null: the Map's own. */
  onPreview: (edge: FogEdge | null) => void
  onClose: () => void
}) {
  return (
    <div className="fog-edge-menu" style={{ width: FOG_EDGE_MENU_WIDTH }} role="dialog" aria-label="Fog Edge and Backdrop">
      <header>
        <h2>Fog Edge and Backdrop</h2>
        <button className="icon small" onClick={onClose} title="Close (Esc)" aria-label="Close">
          <XIcon size={14} />
        </button>
      </header>
      <FogEdgePanel key={model.map?.id} model={model} dispatch={dispatch} onPreview={onPreview} />
      <BackdropPanel model={model} dispatch={dispatch} />
    </div>
  )
}

function FogEdgePanel({ model, dispatch, onPreview }: { model: DmViewModel; dispatch: Dispatch; onPreview: (edge: FogEdge | null) => void }) {
  const [dragged, setDragged] = useState<Partial<FogEdge>>({})
  const edge = { ...model.fogEdge, ...dragged }
  /** Counts slider inputs, so a commit coming back late does not drop a newer one. */
  const inputs = useRef(0)
  const preview = (changes: Partial<FogEdge>) => {
    inputs.current++
    setDragged(changes)
    onPreview({ ...model.fogEdge, ...changes })
  }
  const drop = () => {
    setDragged({})
    onPreview(null)
  }
  const commit = async (changes: Partial<FogEdge>) => {
    const committed = inputs.current
    await dispatch({ type: 'setFogEdge', changes })
    if (inputs.current !== committed) return
    drop()
  }
  // Closing the menu mid-drag, or opening another Map, drops what was being dragged.
  useEffect(() => () => onPreview(null), [onPreview])
  return (
    <Panel title={<>Fog Edge {model.unsent.fogEdge && <UnsentTag />}</>} label="Fog Edge">
      <div className="segmented wrap" role="group" aria-label="Fog Edge style">
        {FOG_EDGE_STYLES.map((style) => (
          <button key={style} className={edge.style === style ? 'active' : ''} aria-pressed={edge.style === style} onClick={() => edge.style !== style && dispatch({ type: 'setFogEdge', changes: { style } })}>
            {STYLE_NAMES[style]}
          </button>
        ))}
      </div>
      {fogEdgeNumbersOf(edge.style).map((key) => {
        const { label, step, text, title } = SLIDERS[key]
        return (
          <RangeField
            key={key}
            label={label}
            title={title}
            value={edge[key]}
            text={text(edge[key])}
            {...FOG_EDGE_RANGES[key]}
            step={step}
            onInput={(value) => (value === model.fogEdge[key] ? drop() : preview({ [key]: value }))}
            onCommit={(value) => void commit({ [key]: value })}
          />
        )
      })}
    </Panel>
  )
}

/** The Backdrop colour past the Map edge, where a revealed Inverse Area reaches; sampled from the Map edge by default. */
function BackdropPanel({ model, dispatch }: { model: DmViewModel; dispatch: Dispatch }) {
  const { colour, custom } = model.backdrop
  return (
    <Panel title={<>Backdrop {model.unsent.backdrop && <UnsentTag />}</>} label="Backdrop">
      <p className="muted small">Shown past the Map edge where a revealed Inverse Area reaches, and in gaps between Map Pieces.</p>
      <div className="row">
        <label className="field" title="Pick the Backdrop colour">
          <span>Colour</span>
          {/* Not a Theme role: the Backdrop is part of the Map, black until the DM picks one, as on the Table View window. */}
          <ColourField value={colour ?? '#000000'} onCommit={(next) => dispatch({ type: 'setBackdropColour', colour: next })} />
        </label>
        <button
          onClick={() => dispatch({ type: 'resetBackdropColour' })}
          disabled={!colour || !custom}
          title="Sample the average colour of the Map Pieces' outermost Squares again"
        >
          Reset
        </button>
      </div>
      {!colour && <p className="muted small">Sampling the Map edge…</p>}
    </Panel>
  )
}
