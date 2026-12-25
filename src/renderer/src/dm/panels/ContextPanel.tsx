import type { DmViewModel } from '../../../../core/types'
import type { Dispatch } from '../../../../shared/api'
import { panelView } from '../contextPanel'
import { emptySelection, type Selection } from '../selectTool'
import { AreaPanel, AreasSelectionPanel } from './AreaPanels'
import { AreasListPanel, EffectMarkersListPanel } from './ListPanels'

/**
 * The DM View's right panel: the selected Areas, else the Areas and Effect Markers lists. The tool's options and a
 * selected Effect Marker's Map box are above the Hotbar; Tokens and PCs are in the Combat Tracker and its detail window
 * (ADR-0015).
 */
export function ContextPanel({ model, dispatch, selection, setSelection }: { model: DmViewModel; dispatch: Dispatch; selection: Selection; setSelection: (selection: Selection) => void }) {
  const view = panelView(model, selection)
  const clear = () => setSelection(emptySelection)
  switch (view.kind) {
    case 'area':
      return <AreaPanel key={view.area.id} model={model} area={view.area} dispatch={dispatch} onClose={clear} />
    case 'areas':
      return <AreasSelectionPanel areas={view.areas} dispatch={dispatch} onClose={clear} />
    case 'lists':
      return (
        <>
          <AreasListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
          <EffectMarkersListPanel model={model} dispatch={dispatch} setSelection={setSelection} />
        </>
      )
  }
}
