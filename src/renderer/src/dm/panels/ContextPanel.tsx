import type { DmScreenModel, Point } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import { drawsNewArea, drawTarget, panelView } from '../contextPanel'
import { emptySelection, type Selection } from '../selectTool'
import type { Placing } from '../tools'
import { drawsShape, type Tool } from '../tools/rail'
import { AreaPanel, AreasSelectionPanel } from './AreaPanels'
import { ToolPanel } from './ToolPanel'
import { AreasListPanel, EffectMarkersListPanel } from './ListPanels'

export interface ContextPanelProps {
  model: DmScreenModel
  dispatch: Dispatch
  tool: Tool
  selection: Selection
  setSelection: (selection: Selection) => void
  calibrationPoints: Point[]
  onCalibrated: () => void
  /** The Stat Block the Place Token tool places. */
  placing: Placing | null
  /** Whether the next Shape drawn creates an Inverse Area rather than a normal one. */
  newAreaInverse: boolean
  setNewAreaInverse: (inverse: boolean) => void
  /** Add Map Piece (ADR-0017): picks an image or `.dd2vtt` and adds it to the Map. */
  onAddMapPiece: () => void
  setTool: (tool: Tool) => void
  /** The Fog brush's radius in feet (ADR-0030). */
  fogBrushFt: number
  setFogBrushFt: (ft: number) => void
}

/** Where a Shape drawn now goes, plus whether a new Area it creates is an Inverse Area. */
export interface DrawTargetInfo {
  text: string
  newArea: boolean
  inverse: boolean
  setInverse: (inverse: boolean) => void
}

/**
 * The DM Screen's right panel: the selected Areas, else the active tool's options, else the Areas and
 * Effect Markers lists. A selected Effect Marker is edited in its Map box; Tokens and PCs are in the Combat Tracker
 * and its detail window (ADR-0015).
 */
export function ContextPanel(props: ContextPanelProps) {
  const { model, dispatch, tool, selection, setSelection } = props
  const view = panelView(model, selection, tool)
  const clear = () => setSelection(emptySelection)
  const target: DrawTargetInfo | null = drawsShape(tool)
    ? {
        text: drawTarget(model.areas, selection.areaIds),
        newArea: drawsNewArea(model.areas, selection.areaIds),
        inverse: props.newAreaInverse,
        setInverse: props.setNewAreaInverse,
      }
    : null
  switch (view.kind) {
    case 'area':
      return <AreaPanel key={view.area.id} model={model} area={view.area} dispatch={dispatch} drawTarget={target} onClose={clear} />
    case 'areas':
      return <AreasSelectionPanel areas={view.areas} dispatch={dispatch} drawTarget={target} onClose={clear} />
    case 'tool':
      return <ToolPanel {...props} drawTarget={target} />
    case 'lists':
      return (
        <>
          <AreasListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
          <EffectMarkersListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
        </>
      )
  }
}
