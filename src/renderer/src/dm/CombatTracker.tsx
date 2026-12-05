// The Combat Tracker (ADR-0015): on the left of the DM Screen, between the tool rail and the Map. One row per Token
// and PC, in and out of Combat; during Combat the rows are the turn order. The rules (rows, selection, when it opens)
// are in combatTracker.ts; this only draws them. Every change here is live and undoable.
import { ArrowLeftRight, Castle, ChevronLeft, ChevronRight, Ellipsis, Flag, Group, Swords, Ungroup, User, UserPlus, X } from 'lucide-react'
import type { HeaderVariant } from './prototypeTrackerHeader'
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import type { CombatantView, DmScreenModel, GroupView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { FriendlyToggle, HpBox, HpReadout, InitiativeField, LairActionList, lairCanBeAdded, LegendaryCounter, PcColourMark, SavesLine, UsedTick } from './combatControls'
import { dropCommand, isRowSelected, selectRow, trackerRows, turnOrderDragRows, type TrackerRow } from './combatTrackerRules'
import { clickModifiers } from './multiSelect'
import { ConcentrationNotices, ConditionChips, EndedNotice } from './ConditionsEditor'
import { useAsk } from './dialogs'
import { DragGrip } from './DragGrip'
import { useRowDrag, type LineProps } from './rowDrag'
import { mapToOpen, type Selection } from './selectTool'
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
  /** The Group button (G): joins the selected monster rows into a Group (ADR-0015). */
  onGroup: () => void
  /** Whether two or more monster rows in Combat are selected for the Group button. */
  canGroup: boolean
  /** The close button; T does the same. */
  onClose: () => void
  /** How wide the DM dragged it. */
  width: number
}

/** The Combat Tracker: its header, the rows, and during Combat who is not in it. */
export function CombatTracker({ model, dispatch, selection, setSelection, onTurn, onStartCombat, onGroup, canGroup, onClose, width }: CombatTrackerProps) {
  const { combat } = model
  const { rows, notInCombat } = trackerRows(model)
  // The header is decided: icons on top, Next turn at the bottom (D).
  const headerVariant = 'D' as HeaderVariant
  // Dragging a row or a whole Group by its Grip (ADR-0018); the players' strip changes only on the drop.
  const listRef = useRef<HTMLOListElement>(null)
  const drag = useRowDrag(listRef, combat ? turnOrderDragRows(rows) : [], (dragged, drop) => void dispatch(dropCommand(dragged, drop)))
  const draggedGroup = drag.dragged && 'groupId' in drag.dragged ? drag.dragged.groupId : null
  const activeKey = rows.find((r) => r.active)?.key ?? null
  // Keep the active row in view when the rows overflow and the tracker scrolls.
  useEffect(() => {
    if (!activeKey) return
    listRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [activeKey, rows.length])
  const row = (r: TrackerRow, inTurnOrder: boolean, list: TrackerRow[]) => {
    const c = r.combatant
    const key = c && inTurnOrder ? `row:${c.id}` : null
    const lifted = !!key && drag.isLifted(key)
    return (
      <TrackerRowItem
        key={r.key}
        row={r}
        inCombat={!!combat}
        selected={isRowSelected(selection, r)}
        lifted={lifted}
        // While lifted, a row is shown in a Group only while its gap is inside one.
        inGroup={lifted ? !!drag.gapGroup : !!r.group}
        hidden={!!draggedGroup && r.group?.id === draggedGroup}
        inGapGroup={!!drag.gapGroup && (lifted || r.group?.id === drag.gapGroup)}
        lineProps={key ? drag.lineProps(key) : undefined}
        dispatch={dispatch}
        onSelect={(e) => {
          setSelection(selectRow(r, selection, list, clickModifiers(e)))
          // A monster whose Token is on another Map: its Map opens, so the Token shows selected there.
          const open = c && mapToOpen(c, model.openMapId)
          if (open) void dispatch(open)
        }}
        onGrip={c && key ? (e) => drag.start(e, { rowId: c.id }) : undefined}
      />
    )
  }
  // During Combat a Group's header row goes above its first member (ADR-0015).
  const turnOrder = rows.flatMap((r) => [
    ...(r.group && r.firstInGroup
      ? [
          <GroupHeader
            key={`group:${r.group.id}`}
            group={r.group}
            first={r.combatant!}
            dispatch={dispatch}
            gapInside={drag.gapGroup === r.group.id && !drag.isLifted(`group:${r.group.id}`)}
            collapsed={draggedGroup === r.group.id}
            lineProps={drag.lineProps(`group:${r.group.id}`)}
            onGrip={(e) => drag.start(e, { groupId: r.group!.id })}
          />,
        ]
      : []),
    row(r, !!combat, rows),
  ])
  return (
    <aside className="combat-tracker" aria-label="Combat Tracker" style={{ width }}>
      {/* PROTOTYPE (prototype/tracker-header): the header's variants. */}
      {headerVariant === 'A' && <HeaderMenu model={model} dispatch={dispatch} onTurn={onTurn} onStartCombat={onStartCombat} onGroup={onGroup} canGroup={canGroup} onClose={onClose} />}
      {headerVariant === 'B' && <HeaderIcons model={model} dispatch={dispatch} onTurn={onTurn} onStartCombat={onStartCombat} onGroup={onGroup} canGroup={canGroup} onClose={onClose} />}
      {headerVariant === 'D' && <HeaderIcons model={model} dispatch={dispatch} onTurn={onTurn} onStartCombat={onStartCombat} onGroup={onGroup} canGroup={canGroup} onClose={onClose} noTurns />}
      {headerVariant === 'C' && <HeaderFooter model={model} dispatch={dispatch} onTurn={onTurn} onStartCombat={onStartCombat} onGroup={onGroup} canGroup={canGroup} onClose={onClose} />}
      {combat && <EndedNotice combat={combat} />}
      {combat && <ConcentrationNotices combat={combat} dispatch={dispatch} />}
      <ol className={`tracker-rows ${drag.listClass}`} aria-label={combat ? 'Turn order' : 'Tokens and PCs'} ref={listRef}>
        {turnOrder}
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
            {notInCombat.map((r) => row(r, false, notInCombat))}
          </ul>
        </details>
      )}
      {(headerVariant === 'C' || headerVariant === 'D') && combat && (
        <footer className="proto-tracker-footer">
          <button className="icon" onClick={() => onTurn(-1)} title="Previous turn (Shift+N)" aria-label="Previous turn">
            <ChevronLeft size={18} />
          </button>
          <button className="primary" onClick={() => onTurn(1)} title="Next turn (N)" aria-label="Next turn">
            Next turn <ChevronRight size={16} />
          </button>
        </footer>
      )}
    </aside>
  )
}

/**
 * Round, Previous and Next during Combat; Add PC, Lair and the Turn Order Strip's swap-side button; End combat, or
 * Start combat outside Combat; the close button.
 */
export function TrackerHeader({
  model,
  dispatch,
  onTurn,
  onStartCombat,
  onGroup,
  canGroup,
  onClose,
}: Pick<CombatTrackerProps, 'model' | 'dispatch' | 'onTurn' | 'onStartCombat' | 'onGroup' | 'canGroup' | 'onClose'>) {
  const { combat } = model
  const ask = useAsk()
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
        {combat && (
          <button
            onClick={onGroup}
            disabled={!canGroup}
            title={`Group (G)\nJoin the selected monsters into a Group: one initiative roll, each still takes its own turn. Ctrl- or Shift-click rows to select several`}
          >
            <Group size={14} /> Group (G)
          </button>
        )}
        {combat ? (
          <button className="danger" onClick={async () => (await ask('End combat? HP stays on the Tokens. (Undo with Ctrl+Z)', 'End combat')) && dispatch({ type: 'endCombat' })}>
            End combat
          </button>
        ) : (
          <button className="primary" onClick={onStartCombat} title="Start combat: pick who takes part, set initiatives and Groups, then Begin">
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

type HeaderProps = Pick<CombatTrackerProps, 'model' | 'dispatch' | 'onTurn' | 'onStartCombat' | 'onGroup' | 'canGroup' | 'onClose'>

/** PROTOTYPE: everything rarely used, in one menu. */
function MoreItems({ model, dispatch, onGroup, canGroup }: HeaderProps) {
  const { combat } = model
  const ask = useAsk()
  return (
    <div className="proto-more">
      <div className="proto-more-label"><UserPlus size={14} /> Add PC</div>
      <AddPc dispatch={dispatch} />
      <details className="proto-more-lair">
        <summary><Castle size={14} /> Lair actions</summary>
        <LairActionList lairActions={model.lairActions} dispatch={dispatch} canAddLair={!!combat && lairCanBeAdded(model, combat)} open />
      </details>
      <button onClick={() => dispatch({ type: 'swapStripSide' })}><ArrowLeftRight size={14} /> Swap the Turn Order Strip's side</button>
      {combat && (
        <button onClick={onGroup} disabled={!canGroup} title="Ctrl- or Shift-click rows to select several">
          <Group size={14} /> Group selected (G)
        </button>
      )}
      {combat && (
        <button className="danger" onClick={async () => (await ask('End combat? HP stays on the Tokens. (Undo with Ctrl+Z)', 'End combat')) && dispatch({ type: 'endCombat' })}>
          <Flag size={14} /> End combat
        </button>
      )}
    </div>
  )
}

/** PROTOTYPE A: Round, ‹, Next up front; the rest behind ⋯. */
function HeaderMenu(p: HeaderProps) {
  const { combat } = p.model
  return (
    <header className="tracker-header proto-one-row" role="toolbar" aria-label="Combat Tracker controls">
      {combat ? (
        <>
          <span className="tracker-round">Round {combat.round}</span>
          <button className="icon" onClick={() => p.onTurn(-1)} title="Previous turn (Shift+N)" aria-label="Previous turn"><ChevronLeft size={16} /></button>
          <button className="primary" onClick={() => p.onTurn(1)} title="Next turn (N)" aria-label="Next turn">Next <ChevronRight size={14} /></button>
        </>
      ) : (
        <button className="primary" onClick={p.onStartCombat}><Swords size={14} /> Start combat</button>
      )}
      <span className="spacer" />
      <TrackerMenu summary={<Ellipsis size={16} />} title="More: Add PC, Lair actions, Strip side, Group, End combat">
        <MoreItems {...p} />
      </TrackerMenu>
      <button className="icon" aria-label="Close the Combat Tracker" title="Close the Combat Tracker (T)" onClick={p.onClose}><X size={16} /></button>
    </header>
  )
}

/** PROTOTYPE B: every action stays one click away, as icons on one row. */
function HeaderIcons(p: HeaderProps & { noTurns?: boolean }) {
  const { model, dispatch } = p
  const { combat } = model
  const ask = useAsk()
  return (
    <header className="tracker-header proto-one-row" role="toolbar" aria-label="Combat Tracker controls">
      {combat && p.noTurns ? (
        <span className="tracker-round">Round {combat.round}</span>
      ) : combat ? (
        <>
          <span className="tracker-round" title={`Round ${combat.round}`}>R{combat.round}</span>
          <button className="icon" onClick={() => p.onTurn(-1)} title="Previous turn (Shift+N)" aria-label="Previous turn"><ChevronLeft size={16} /></button>
          <button className="primary" onClick={() => p.onTurn(1)} title="Next turn (N)" aria-label="Next turn">Next <ChevronRight size={14} /></button>
        </>
      ) : (
        <button className="primary" onClick={p.onStartCombat} title="Start combat"><Swords size={14} /> Start</button>
      )}
      <span className="spacer" />
      <TrackerMenu summary={<UserPlus size={16} />} title="Add PC">
        <AddPc dispatch={dispatch} />
      </TrackerMenu>
      <TrackerMenu summary={<Castle size={16} />} title="Lair actions">
        <LairActionList lairActions={model.lairActions} dispatch={dispatch} canAddLair={!!combat && lairCanBeAdded(model, combat)} open />
      </TrackerMenu>
      {/* Not in D: the strip's side is set in the Player Screen settings, during setup. */}
      {!p.noTurns && <button className="icon" aria-label="Swap the Turn Order Strip's side" title="Swap the Turn Order Strip's side" onClick={() => dispatch({ type: 'swapStripSide' })}><ArrowLeftRight size={16} /></button>}
      {combat && <button className="icon" onClick={p.onGroup} disabled={!p.canGroup} aria-label="Group (G)" title="Group (G): join the selected monsters"><Group size={16} /></button>}
      {combat && (
        <button className="icon danger" aria-label="End combat" title="End combat" onClick={async () => (await ask('End combat? HP stays on the Tokens. (Undo with Ctrl+Z)', 'End combat')) && dispatch({ type: 'endCombat' })}>
          <Flag size={16} />
        </button>
      )}
      <button className="icon" aria-label="Close the Combat Tracker" title="Close the Combat Tracker (T)" onClick={p.onClose}><X size={16} /></button>
    </header>
  )
}

/** PROTOTYPE C: the header is only Round, ⋯ and ✕; Previous and Next are a bar pinned to the tracker's bottom. */
function HeaderFooter(p: HeaderProps) {
  const { combat } = p.model
  return (
    <header className="tracker-header proto-one-row" role="toolbar" aria-label="Combat Tracker controls">
      {combat ? <span className="tracker-round">Round {combat.round}</span> : <button className="primary" onClick={p.onStartCombat}><Swords size={14} /> Start combat</button>}
      <span className="spacer" />
      <TrackerMenu summary={<Ellipsis size={16} />} title="More: Add PC, Lair actions, Strip side, Group, End combat">
        <MoreItems {...p} />
      </TrackerMenu>
      <button className="icon" aria-label="Close the Combat Tracker" title="Close the Combat Tracker (T)" onClick={p.onClose}><X size={16} /></button>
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

/**
 * A Group's header row (ADR-0015), above its members: its Grip, which drags the whole Group (ADR-0018), its name
 * (renamable), its one initiative and Ungroup. While dragged it stands for the Group, with "+N members".
 */
function GroupHeader({
  group,
  first,
  dispatch,
  gapInside,
  collapsed,
  lineProps,
  onGrip,
}: {
  group: GroupView
  first: CombatantView
  dispatch: Dispatch
  /** A dragged row's gap is inside this Group: it joins on drop. */
  gapInside: boolean
  /** The Group itself is being dragged. */
  collapsed: boolean
  lineProps: LineProps
  onGrip: (e: ReactPointerEvent) => void
}) {
  const [name, setName] = useState(group.name)
  useEffect(() => setName(group.name), [group.name])
  const rename = () => {
    if (name.trim() !== group.name) dispatch({ type: 'renameGroup', groupId: group.id, name })
  }
  return (
    <li
      className={['group-header', group.active && 'turn', gapInside && 'gap-inside', collapsed && 'lifted'].filter(Boolean).join(' ')}
      aria-label={`Group ${group.name}`}
      title={`${group.name}: one initiative roll, each member takes its own turn.\nDrag a monster in between its members to add it, or a member out to take it out; drag the Group's grip (⋮⋮) to move it whole`}
      {...lineProps}
    >
      <DragGrip name={`Group ${group.name}`} group onPointerDown={onGrip} />
      <span className="row-init">
        <InitiativeField combatant={{ ...first, name: group.name }} dispatch={dispatch} />
      </span>
      <Group size={14} />
      <input
        className="group-name"
        value={name}
        placeholder={group.defaultName}
        aria-label={`Name of the Group ${group.name}`}
        title="Players see this name; empty goes back to the name from its Stat Blocks"
        onChange={(e) => setName(e.target.value)}
        onBlur={rename}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <FriendlyToggle name={group.name} friendly={group.friendly} onChange={(friendly) => dispatch({ type: 'setGroupFriendly', groupId: group.id, friendly })} />
      <button className="small" aria-label={`Ungroup ${group.name}`} title="Ungroup: each member keeps its initiative and place" onClick={() => dispatch({ type: 'ungroup', groupId: group.id })}>
        <Ungroup size={12} /> Ungroup
      </button>
      {collapsed && <span className="group-collapsed muted small">+{group.memberIds.length} members</span>}
    </li>
  )
}

interface TrackerRowItemProps {
  row: TrackerRow
  inCombat: boolean
  selected: boolean
  /** Being dragged: it follows the pointer (ADR-0018). */
  lifted: boolean
  inGroup: boolean
  /** Its Group is being dragged and shows only as its header. */
  hidden: boolean
  /** It is in the Group a dragged row's gap is inside, or is that row: the Group's outline takes in the gap. */
  inGapGroup: boolean
  /** Its line's drag props, for rows in the turn order. */
  lineProps?: LineProps
  dispatch: Dispatch
  /** A click, with its Ctrl/Shift modifiers for selecting several rows. */
  onSelect: (e: MouseEvent) => void
  /** Set for rows in the turn order: pressing its Grip drags it. */
  onGrip?: (e: ReactPointerEvent) => void
}

/**
 * One row; a click anywhere on it, its controls included, selects it. Initiative (Combat only), image or colour and name, AC, HP with its ±HP box, the six saves, Condition
 * chips, and reaction and legendary pips. A row not in the turn order offers Add to combat.
 */
function TrackerRowItem({ row: r, inCombat, selected, lifted, inGroup, hidden, inGapGroup, lineProps, dispatch, onSelect, onGrip }: TrackerRowItemProps) {
  const imageUrl = useTokenImageUrl(r.token?.imageId ?? null)
  const c = r.combatant
  const classes = ['tracker-row', r.kind, inGroup && 'in-group', r.inActiveTurn && 'turn', r.active && 'active', r.dead && 'dead', c?.isNew && 'new', selected && 'selected', lifted && 'lifted', hidden && 'drag-hidden', inGapGroup && 'in-gap-group']
    .filter(Boolean)
    .join(' ')
  return (
    <li
      className={classes}
      aria-label={r.name}
      aria-current={r.active ? 'step' : undefined}
      title={`${r.name}${r.dead ? ' (Dead)' : ''}\nClick to open its details${r.tokenId ? '; Ctrl- or Shift-click to select several to Group' : ''}${onGrip ? '; drag its grip (⋮⋮) to reorder, in between a Group’s members to add it' : ''}`}
      onClick={onSelect}
      {...lineProps}
    >
      <div className="tracker-row-main">
        {onGrip && <DragGrip name={r.name} onPointerDown={onGrip} />}
        {inCombat && (
          <span className="row-init" title="Initiative">
            {r.initiative ?? '–'}
          </span>
        )}
        {r.pc ? (
          <PcColourMark pc={r.pc} dispatch={dispatch} />
        ) : (
          <span className="chip-face" style={r.token && !imageUrl ? { background: r.token.colour } : undefined}>
            {imageUrl ? <img src={imageUrl} alt="" /> : r.kind === 'pc' ? <User size={14} /> : r.kind === 'lair' ? <Castle size={14} /> : null}
          </span>
        )}
        <span className="row-name">{r.name}</span>
        {c?.isNew && (
          <span className="row-new" title="Placed during Combat, so it joined by itself with a rolled initiative. Goes once you change it">
            new
          </span>
        )}
        {r.ac !== null && (
          <span className="row-ac" title="Armour Class">
            AC {r.ac}
          </span>
        )}
        {r.hp && <HpReadout hp={r.hp} />}
        {r.tokenId && (
          <HpBox tokenId={r.tokenId} name={r.name} dispatch={dispatch} />
        )}
        {c?.kind === 'monster' && !inGroup && (
          <FriendlyToggle name={c.name} friendly={c.friendly} onChange={(friendly) => dispatch({ type: 'setFriendly', combatantId: c.id, friendly })} />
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
            title={r.tokenId ? 'Roll its initiative and put it in the turn order' : 'Put it in the turn order; type its initiative'}
            onClick={() => dispatch(r.tokenId ? { type: 'addToCombat', tokenIds: [r.tokenId] } : { type: 'addToCombat', pcIds: [r.pcId!] })}
          >
            Add to combat
          </button>
        )}
      </div>
      {r.saves && <SavesLine saves={r.saves} />}
      {c && (c.conditions.length > 0 || c.concentrating) && (
        <ConditionChips combatant={c} dispatch={dispatch} />
      )}
    </li>
  )
}
