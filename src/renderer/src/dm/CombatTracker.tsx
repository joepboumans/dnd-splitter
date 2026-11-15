// The Combat Tracker (ADR-0015): on the left of the DM Screen, between the tool rail and the Map. One row per Token
// and PC, in and out of Combat; during Combat the rows are the turn order. The rules (rows, selection, when it opens)
// are in combatTracker.ts; this only draws them. Every change here is live and undoable.
import { ArrowLeftRight, Castle, ChevronLeft, ChevronRight, Swords, User, UserPlus, X } from 'lucide-react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { DmScreenModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { HpBox, LairActionList, lairCanBeAdded, LegendaryCounter, SavesLine, UsedTick } from './combatControls'
import { isRowSelected, selectRow, trackerRows, type TrackerRow } from './combatTracker'
import { ConditionChips, EndedNotice } from './ConditionsEditor'
import type { Selection } from './selectTool'
import { useTokenImageUrl } from './useTokenImageUrl'

export interface CombatTrackerProps {
  model: DmScreenModel
  dispatch: Dispatch
  selection: Selection
  setSelection: (selection: Selection) => void
  /** Next (1) or Previous (-1) turn, which also selects the new active Combatant (ADR-0014). */
  onTurn: (step: 1 | -1) => void
  /** Start combat, outside Combat. */
  onStartCombat: () => void
  /** The close button; T does the same. */
  onClose: () => void
  /** How wide the DM dragged it. */
  width: number
}

/** The Combat Tracker: its header, the rows, and during Combat who is not in it. */
export function CombatTracker({ model, dispatch, selection, setSelection, onTurn, onStartCombat, onClose, width }: CombatTrackerProps) {
  const { combat } = model
  const { rows, notInCombat } = trackerRows(model)
  const [dragged, setDragged] = useState<string | null>(null)
  const listRef = useRef<HTMLOListElement>(null)
  const activeKey = rows.find((r) => r.active)?.key ?? null
  // Keep the active row in view when the rows overflow and the tracker scrolls.
  useEffect(() => {
    if (!activeKey) return
    listRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [activeKey, rows.length])
  const row = (r: TrackerRow, index: number | null) => (
    <TrackerRowItem
      key={r.key}
      row={r}
      inCombat={!!combat}
      selected={isRowSelected(selection, r)}
      dragging={!!r.combatant && dragged === r.combatant.id}
      dispatch={dispatch}
      onSelect={() => setSelection(selectRow(r))}
      onDragStart={index === null || !r.combatant ? undefined : () => setDragged(r.combatant!.id)}
      onDragEnd={() => setDragged(null)}
      onDrop={
        index === null
          ? undefined
          : () => {
              if (dragged && dragged !== r.combatant?.id) dispatch({ type: 'moveCombatant', combatantId: dragged, toIndex: index })
              setDragged(null)
            }
      }
    />
  )
  return (
    <aside className="combat-tracker" aria-label="Combat Tracker" style={{ width }}>
      <TrackerHeader model={model} dispatch={dispatch} onTurn={onTurn} onStartCombat={onStartCombat} onClose={onClose} />
      {combat && <EndedNotice combat={combat} />}
      <ol className="tracker-rows" aria-label={combat ? 'Turn order' : 'Tokens and PCs'} ref={listRef}>
        {rows.map((r, i) => row(r, combat ? i : null))}
      </ol>
      {rows.length === 0 && (
        <p className="muted small tracker-empty">
          {combat ? 'Nobody is in the turn order. Add a Token or PC from Not in combat below.' : 'Place Tokens from the Library (L) or add a PC; they are listed here.'}
        </p>
      )}
      {combat && notInCombat.length > 0 && (
        <details className="not-in-combat">
          <summary>Not in combat ({notInCombat.length})</summary>
          <ul className="tracker-rows" aria-label="Not in combat">
            {notInCombat.map((r) => row(r, null))}
          </ul>
        </details>
      )}
    </aside>
  )
}

/**
 * Round, Previous and Next during Combat; Add PC, Lair and the Turn Order Strip's swap-side button; End combat, or
 * Start combat outside Combat; the close button.
 */
function TrackerHeader({ model, dispatch, onTurn, onStartCombat, onClose }: Pick<CombatTrackerProps, 'model' | 'dispatch' | 'onTurn' | 'onStartCombat' | 'onClose'>) {
  const { combat } = model
  return (
    <header className="tracker-header" role="toolbar" aria-label="Combat Tracker controls">
      {combat && (
        <div className="tracker-turns">
          <span className="tracker-round">Round {combat.round}</span>
          <button className="icon" onClick={() => onTurn(-1)} title="Previous turn (Shift+N)" aria-label="Previous turn">
            <ChevronLeft size={16} />
          </button>
          <button className="primary" onClick={() => onTurn(1)} title="Next turn (N)" aria-label="Next turn">
            Next <ChevronRight size={14} />
          </button>
        </div>
      )}
      <div className="tracker-actions">
        <TrackerMenu
          summary={
            <>
              <UserPlus size={14} /> Add PC
            </>
          }
          title="Add a PC to the Project; during Combat they join it"
        >
          <AddPc dispatch={dispatch} />
        </TrackerMenu>
        <TrackerMenu
          summary={
            <>
              <Castle size={14} /> Lair
            </>
          }
          title="Lair actions of this place"
        >
          <LairActionList lairActions={model.lairActions} dispatch={dispatch} canAddLair={!!combat && lairCanBeAdded(model, combat)} open />
        </TrackerMenu>
        <button
          className="icon"
          aria-label="Swap the Turn Order Strip's side"
          title={`Swap side\nMove the Turn Order Strip to the opposite edge of the Player Display`}
          onClick={() => dispatch({ type: 'swapStripSide' })}
        >
          <ArrowLeftRight size={16} />
        </button>
        {combat ? (
          <button className="danger" onClick={() => confirm('End combat? HP stays on the Tokens. (Undo with Ctrl+Z)') && dispatch({ type: 'endCombat' })}>
            End combat
          </button>
        ) : (
          <button className="primary" onClick={onStartCombat} title="Start combat with the Tokens players can see and the PCs">
            <Swords size={14} /> Start combat
          </button>
        )}
      </div>
      <button className="icon tracker-close" aria-label="Close the Combat Tracker" title="Close the Combat Tracker (T)" onClick={onClose}>
        <X size={16} />
      </button>
    </header>
  )
}

/** A header button that drops a menu over the rows; a click anywhere else closes it. */
function TrackerMenu({ summary, title, children }: { summary: ReactNode; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  return (
    <details className="tracker-menu" ref={ref}>
      <summary className="button" title={title}>
        {summary}
      </summary>
      <div className="tracker-menu-body">{children}</div>
    </details>
  )
}

/** A box to add a PC by name. */
function AddPc({ dispatch }: { dispatch: Dispatch }) {
  const [name, setName] = useState('')
  const add = () => {
    if (!name.trim()) return
    void dispatch({ type: 'addPc', name }).then((r) => r.ok && setName(''))
  }
  return (
    <div className="row">
      <input value={name} placeholder="PC name" aria-label="New PC name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
      <button onClick={add} disabled={!name.trim()}>
        Add PC
      </button>
    </div>
  )
}

interface TrackerRowItemProps {
  row: TrackerRow
  inCombat: boolean
  selected: boolean
  dragging: boolean
  dispatch: Dispatch
  onSelect: () => void
  /** Set for rows in the turn order, which can be dragged to reorder it. */
  onDragStart?: () => void
  onDragEnd: () => void
  onDrop?: () => void
}

/**
 * One row; a click anywhere on it, its controls included, selects it. Initiative (Combat only), image or colour and name, AC, HP with its `-7`/`+5` box, the six saves, Condition
 * chips, and reaction and legendary pips. A row not in the turn order offers Add to combat.
 */
function TrackerRowItem({ row: r, inCombat, selected, dragging, dispatch, onSelect, onDragStart, onDragEnd, onDrop }: TrackerRowItemProps) {
  const imageUrl = useTokenImageUrl(r.token?.imageId ?? null)
  const c = r.combatant
  const classes = ['tracker-row', r.kind, r.active && 'active', r.dead && 'dead', selected && 'selected', dragging && 'dragging'].filter(Boolean).join(' ')
  return (
    <li
      className={classes}
      aria-label={r.name}
      aria-current={r.active ? 'step' : undefined}
      draggable={!!onDragStart}
      title={`${r.name}${r.dead ? ' (Dead)' : ''}\nClick to open its details${onDragStart ? '; drag to reorder' : ''}`}
      onClick={onSelect}
      onDragStart={
        onDragStart &&
        ((e) => {
          e.dataTransfer.effectAllowed = 'move'
          onDragStart()
        })
      }
      onDragEnd={onDragEnd}
      onDragOver={onDrop && ((e) => e.preventDefault())}
      onDrop={
        onDrop &&
        ((e) => {
          e.preventDefault()
          onDrop()
        })
      }
    >
      <div className="tracker-row-main">
        {inCombat && (
          <span className="row-init" title="Initiative">
            {r.initiative ?? '–'}
          </span>
        )}
        <span className="chip-face" style={r.token && !imageUrl ? { background: r.token.colour } : undefined}>
          {imageUrl ? <img src={imageUrl} alt="" /> : r.kind === 'pc' ? <User size={14} /> : r.kind === 'lair' ? <Castle size={14} /> : null}
        </span>
        <span className="row-name">{r.name}</span>
        {r.ac !== null && (
          <span className="row-ac" title="Armour Class">
            AC {r.ac}
          </span>
        )}
        {r.hp && (
          <span className="hp-readout" title="Current / max HP (+ temp)">
            {r.hp.current}/{r.hp.max}
            {r.hp.temp > 0 && <span className="hp-temp"> +{r.hp.temp}</span>}
          </span>
        )}
        {r.tokenId && (
          <HpBox tokenId={r.tokenId} name={r.name} dispatch={dispatch} />
        )}
        {c && (c.reactionUsed !== null || c.legendary) && (
          <span className="row-pips">
            {c.reactionUsed !== null && (
              <UsedTick label="Reaction used" name={c.name} used={c.reactionUsed} onChange={(used) => dispatch({ type: 'setReactionUsed', combatantId: c.id, used })} />
            )}
            {c.legendary && <LegendaryCounter combatant={c} legendary={c.legendary} dispatch={dispatch} />}
          </span>
        )}
        {inCombat && !c && (
          <button
            className="small"
            onClick={() => dispatch(r.tokenId ? { type: 'addToCombat', tokenIds: [r.tokenId] } : { type: 'addToCombat', pcIds: [r.pcId!] })}
          >
            Add to combat
          </button>
        )}
      </div>
      {r.saves && <SavesLine saves={r.saves} />}
      {c && c.conditions.length > 0 && (
        <ConditionChips combatant={c} dispatch={dispatch} />
      )}
    </li>
  )
}
