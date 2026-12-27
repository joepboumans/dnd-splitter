// The Combat Tracker (ADR-0015): at the top of the Combat column, on the left of the DM View (ADR-0038). One row per Token
// and PC, in and out of Combat; during Combat the rows are the turn order. The rules (rows, selection, when it opens)
// are in combatTracker.ts; this only draws them. Every change here is live and undoable.
import { CaretLeftIcon, CaretRightIcon, CastleTurretIcon, FileArrowUpIcon, FlagIcon, LinkSimpleBreakIcon, LinkSimpleIcon, PlusIcon, SwordIcon, TentIcon, UserIcon, UserPlusIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'
import type { CombatantView, CombatView, DmViewModel, GroupView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { FriendlyMark, FriendlyToggle, HpBox, HpReadout, initiativeClass, InitiativeField, LairActionList, lairCanBeAdded, PcColourMark, SavesLine, useAddPcToCombat, UsedTick } from './combatControls'
import { dropCommand, isRowSelected, selectRow, trackerRows, turnOrderDragRows, type TrackerRow } from './combatTrackerRules'
import { tokenColour } from './mapColoursContext'
import { clickModifiers } from './multiSelect'
import { ConcentrationNotices, ConditionChips, EndedNotice } from './ConditionsEditor'
import { ConditionsBoxButton } from './ConditionsBox'
import { useAsk, useEscape } from './dialogs'
import { DragGrip } from './DragGrip'
import { RestButtons } from './RestButtons'
import { useRowDrag, type LineProps } from './rowDrag'
import { mapToOpen, type Selection } from './selectTool'
import { useBusy } from './useBusy'
import { useTokenImageUrl } from './useTokenImageUrl'

export interface CombatTrackerProps {
  model: DmViewModel
  dispatch: Dispatch
  selection: Selection
  setSelection: (selection: Selection) => void
  /** Brings the Token of a clicked row into sight on the Map. */
  onShowToken: (tokenId: string) => void
  /** Next (1) or Previous (-1) turn, which also selects the new active Combatant (ADR-0014). */
  onTurn: (step: 1 | -1) => void
  /** Start combat, outside Combat. */
  onStartCombat: () => void
  /** PC from sheet… beside Add PC (#277): asks for the PDF, and settles once the PC is made, or not. */
  onPcFromSheet: () => Promise<void>
  /** The Group button (G): joins the selected monster rows into a Group (ADR-0015). */
  onGroup: () => void
  /** Whether two or more monster rows in Combat are selected for the Group button. */
  canGroup: boolean
  /** Whether the Details, not the Turn box, are under the tracker. */
  detailsShow: boolean
  /** The close button; T does the same. */
  onClose: () => void
}

/** The Combat Tracker: its header, the rows, during Combat who is not in it, and its foot with the turn buttons. */
export function CombatTracker({ model, dispatch, selection, setSelection, onShowToken, onTurn, onStartCombat, onPcFromSheet, onGroup, canGroup, detailsShow, onClose }: CombatTrackerProps) {
  const { combat } = model
  const { rows, notInCombat } = trackerRows(model)
  // Dragging a row or a whole Group by its Grip (ADR-0018); the players' strip changes only on the drop.
  const listRef = useRef<HTMLOListElement>(null)
  const drag = useRowDrag(listRef, combat ? turnOrderDragRows(rows) : [], (dragged, drop) => void dispatch(dropCommand(dragged, drop)))
  const draggedGroup = drag.dragged && 'groupId' in drag.dragged ? drag.dragged.groupId : null
  const activeKey = rows.find((r) => r.active)?.key ?? null
  const trackerRef = useRef<HTMLElement>(null)
  const [clicked, setClicked] = useState<{ row: HTMLElement; selection: Selection; activeKey: string | null } | null>(null)
  // The Details are the clicked row's until something else is selected; a turn change shows the new turn's row instead.
  const clickedRow = clicked && detailsShow && clicked.selection === selection && clicked.activeKey === activeKey ? clicked.row : null
  useRowInView(trackerRef, activeKey, rows.length, clickedRow)
  const row = (r: TrackerRow, inTurnOrder: boolean, list: TrackerRow[]) => {
    const c = r.combatant
    const key = c && inTurnOrder ? `row:${c.id}` : null
    const lifted = !!key && drag.isLifted(key)
    return (
      <TrackerRowItem
        key={r.key}
        row={r}
        combat={combat}
        fiveEIcons={model.fiveEIcons}
        selected={isRowSelected(selection, r)}
        lifted={lifted}
        // While lifted, a row is shown in a Group only while its gap is inside one.
        inGroup={lifted ? !!drag.gapGroup : !!r.group}
        hidden={!!draggedGroup && r.group?.id === draggedGroup}
        inGapGroup={!!drag.gapGroup && (lifted || r.group?.id === drag.gapGroup)}
        lineProps={key ? drag.lineProps(key) : undefined}
        dispatch={dispatch}
        onSelect={(e) => {
          const modifiers = clickModifiers(e)
          const next = selectRow(r, selection, list, modifiers)
          setSelection(next)
          setClicked({ row: e.currentTarget, selection: next, activeKey })
          if (r.tokenId && !modifiers.toggle && !modifiers.range) onShowToken(r.tokenId)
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
    <aside className="combat-tracker" aria-label="Combat Tracker" ref={trackerRef}>
      <TrackerHeader model={model} dispatch={dispatch} onStartCombat={onStartCombat} onPcFromSheet={onPcFromSheet} onGroup={onGroup} canGroup={canGroup} onClose={onClose} />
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
      {combat && <TrackerFoot onTurn={onTurn} />}
    </aside>
  )
}

/**
 * Keeps one row in view where the rows overflow and the tracker scrolls: the active one, at a turn change and when what is under
 * the tracker takes room from it, as a section of the Turn box that opens does; or `clickedRow` while its Details do. Not once
 * the DM scrolled away from it.
 */
function useRowInView(trackerRef: RefObject<HTMLElement>, activeKey: string | null, rowCount: number, clickedRow: HTMLElement | null) {
  /** Whether each was whole in view when the DM last scrolled, or shown since. */
  const inView = useRef({ active: true, clicked: true })
  const clicked = useRef<HTMLElement | null>(null)
  /** Where `show` last scrolled to: that is not the DM scrolling away. */
  const shownAt = useRef<number | null>(null)
  const rowOf = (which: 'active' | 'clicked') => (which === 'clicked' ? clicked.current : trackerRef.current?.querySelector('[aria-current="step"]'))
  const show = (which: 'active' | 'clicked') => {
    rowOf(which)?.scrollIntoView?.({ block: 'nearest' })
    inView.current[which] = true
    shownAt.current = trackerRef.current?.scrollTop ?? null
  }
  useLayoutEffect(() => {
    if (activeKey) show('active')
  }, [activeKey, rowCount])
  // In the same frame as the Details: the row never jumps. Once they go, the active row is back where the click took it from.
  useLayoutEffect(() => {
    const before = clicked.current
    clicked.current = clickedRow
    if (clickedRow) show('clicked')
    else if (before && inView.current.active) show('active')
  }, [clickedRow])
  useEffect(() => {
    const tracker = trackerRef.current
    if (!tracker) return
    let height = tracker.clientHeight
    const scrolled = () => {
      // The browser can scroll as the height changes; the observer below then decides.
      if (tracker.clientHeight !== height || tracker.scrollTop === shownAt.current) return
      const [head, foot] = ['.tracker-header', '.tracker-foot'].map((at) => tracker.querySelector(at)?.getBoundingClientRect())
      const [top, bottom] = [head?.bottom ?? 0, foot?.top ?? tracker.getBoundingClientRect().bottom]
      const whole = (row?: Element | null) => {
        const box = row?.getBoundingClientRect()
        return !!box && box.top >= top - 1 && box.bottom <= bottom + 1
      }
      inView.current = { active: whole(rowOf('active')), clicked: whole(rowOf('clicked')) }
    }
    const observer = new ResizeObserver(() => {
      if (tracker.clientHeight === height) return
      height = tracker.clientHeight
      const kept = clicked.current ? 'clicked' : 'active'
      if (inView.current[kept]) show(kept)
    })
    observer.observe(tracker)
    tracker.addEventListener('scroll', scrolled)
    return () => {
      observer.disconnect()
      tracker.removeEventListener('scroll', scrolled)
    }
  }, [])
}

/**
 * One row (ADR-0033): the Round during Combat, or Start combat outside it; then icons for Add PC, Lair actions, and
 * during Combat Group and End combat, or outside it rests for all PCs; the close button. Previous and Next turn are at the tracker's foot.
 */
function TrackerHeader({
  model,
  dispatch,
  onStartCombat,
  onPcFromSheet,
  onGroup,
  canGroup,
  onClose,
}: Pick<CombatTrackerProps, 'model' | 'dispatch' | 'onStartCombat' | 'onPcFromSheet' | 'onGroup' | 'canGroup' | 'onClose'>) {
  const { combat, pcs } = model
  const ask = useAsk()
  return (
    <header className="tracker-header" role="toolbar" aria-label="Combat Tracker controls">
      {combat ? (
        <span className="tracker-round">Round {combat.round}</span>
      ) : (
        <button className="primary" onClick={onStartCombat} title="Start combat: pick who takes part, set initiatives and Groups, then Begin">
          <SwordIcon size={14} /> Start combat
        </button>
      )}
      <span className="tracker-header-gap" />
      <TrackerMenu summary={<UserPlusIcon size={16} />} label="Add PC" title="Add a PC to the Project; during Combat they join it">
        <AddPc dispatch={dispatch} inCombat={!!combat} />
        <PcFromSheet onPcFromSheet={onPcFromSheet} />
      </TrackerMenu>
      <TrackerMenu summary={<CastleTurretIcon size={16} />} label="Lair actions" title="Lair actions of this place">
        <LairActionList lairActions={model.lairActions} dispatch={dispatch} canAddLair={!!combat && lairCanBeAdded(model, combat)} open />
      </TrackerMenu>
      {!combat && pcs.some((pc) => pc.sheet) && (
        <TrackerMenu summary={<TentIcon size={16} />} label="Rest all PCs" title="A short or long rest for every PC with a Character Sheet">
          {(close) => (
            <RestButtons
              pcs={pcs}
              onRest={(rest) => {
                close()
                void dispatch({ type: 'restAllPcs', rest })
              }}
            />
          )}
        </TrackerMenu>
      )}
      {combat && (
        <button
          className="icon"
          onClick={onGroup}
          disabled={!canGroup}
          aria-label="Group"
          title={`Group (G)\nJoin the selected monsters into a Group: one initiative roll, each still takes its own turn. Ctrl- or Shift-click rows to select several`}
        >
          <LinkSimpleIcon size={16} />
        </button>
      )}
      {combat && (
        <button
          className="icon danger"
          aria-label="End combat"
          title={`End combat\nHP stays on the Tokens. (Undo with Ctrl+Z)`}
          onClick={async () => (await ask('End combat? HP stays on the Tokens. (Undo with Ctrl+Z)', 'End combat')) && dispatch({ type: 'endCombat' })}
        >
          <FlagIcon size={16} />
        </button>
      )}
      <button className="icon" aria-label="Close the Combat Tracker" title="Close the Combat Tracker (T)" onClick={onClose}>
        <XIcon size={16} />
      </button>
    </header>
  )
}

/** Pinned to the tracker's foot during Combat (ADR-0033): Previous turn and a wide Next turn button. */
function TrackerFoot({ onTurn }: Pick<CombatTrackerProps, 'onTurn'>) {
  return (
    <footer className="tracker-foot">
      <button className="icon" onClick={() => onTurn(-1)} title="Previous turn (Shift+N)" aria-label="Previous turn">
        <CaretLeftIcon size={18} />
      </button>
      <button className="primary" onClick={() => onTurn(1)} title="Next turn (N)" aria-label="Next turn">
        Next turn <CaretRightIcon size={16} />
      </button>
    </footer>
  )
}

/** A header icon that drops a menu over the rows, across the tracker's width; a click anywhere else or Esc closes it, and so can what is in it. */
function TrackerMenu({ summary, label, title, children }: { summary: ReactNode; label: string; title: string; children: ReactNode | ((close: () => void) => ReactNode) }) {
  const ref = useRef<HTMLDetailsElement>(null)
  const [open, setOpen] = useState(false)
  useEscape(() => setOpen(false), open)
  useEffect(() => {
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])
  return (
    <details className="tracker-menu" ref={ref} open={open}>
      <summary
        className="button"
        aria-label={label}
        title={title}
        // React holds whether it is open, so the browser does not toggle it too.
        onClick={(e) => {
          e.preventDefault()
          setOpen(!open)
        }}
      >
        {summary}
      </summary>
      <div className="tracker-menu-body">{typeof children === 'function' ? children(() => setOpen(false)) : children}</div>
    </details>
  )
}

/** Under Add PC: makes a PC from a player's sheet instead (#277). */
function PcFromSheet({ onPcFromSheet }: Pick<CombatTrackerProps, 'onPcFromSheet'>) {
  const [busy, run] = useBusy()
  return (
    <button className="pc-from-sheet" disabled={busy} onClick={() => run(onPcFromSheet)} title="Make a PC from a More Purple More Better character sheet (PDF), named after its character">
      <FileArrowUpIcon size={14} /> {busy ? 'Reading the sheet…' : 'PC from sheet…'}
    </button>
  )
}

/** A box to add a PC by name; during Combat also its initiative, optional (blank joins last, marked missing). */
function AddPc({ dispatch, inCombat }: { dispatch: Dispatch; inCombat: boolean }) {
  const [name, setName] = useState('')
  const [initiative, setInitiative] = useState('')
  const initiativeRef = useRef<HTMLInputElement>(null)
  const value = initiative.trim() === '' ? null : Number(initiative)
  const valid = !!name.trim() && (value === null || Number.isInteger(value))
  const add = () => {
    if (!valid) return
    void dispatch({ type: 'addPc', name, ...(inCombat ? { initiative: value } : {}) }).then((r) => {
      if (!r.ok) return
      setName('')
      setInitiative('')
    })
  }
  return (
    <div className="row">
      <input
        value={name}
        placeholder="PC name"
        aria-label="New PC name"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && (inCombat ? initiativeRef.current?.focus() : add())}
      />
      {inCombat && (
        <input
          ref={initiativeRef}
          className="initiative"
          type="number"
          value={initiative}
          placeholder="Init"
          aria-label="New PC initiative"
          title="Its initiative; leave blank if not rolled yet"
          onChange={(e) => setInitiative(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
      )}
      <button onClick={add} disabled={!valid}>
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
      <LinkSimpleIcon size={14} />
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
      <FriendlyToggle iconOnly name={group.name} friendly={group.friendly} onChange={(friendly) => dispatch({ type: 'setGroupFriendly', groupId: group.id, friendly })} />
      <button className="small" aria-label={`Ungroup ${group.name}`} title="Ungroup: each member keeps its initiative and place" onClick={() => dispatch({ type: 'ungroup', groupId: group.id })}>
        <LinkSimpleBreakIcon size={12} /> Ungroup
      </button>
      {collapsed && <span className="group-collapsed muted small">+{group.memberIds.length} members</span>}
    </li>
  )
}

interface TrackerRowItemProps {
  row: TrackerRow
  combat: CombatView | null
  fiveEIcons: DmViewModel['fiveEIcons']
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
  onSelect: (e: MouseEvent<HTMLElement>) => void
  /** Set for rows in the turn order: pressing its Grip drags it. */
  onGrip?: (e: ReactPointerEvent) => void
}

/**
 * One row; a click anywhere on it, its controls included, selects it. One line with the initiative (Combat only), image or
 * colour and name, AC, and HP with its ±HP box; under it a monster's six saves, its reaction, its Friendly mark and, on
 * hover, a + for a Condition. A PC and the Lair have no saves, so theirs go on their one line. Condition chips go beside those where there is room, else below (#389). A row not in the
 * turn order offers Add to combat, in the reaction's place.
 */
function TrackerRowItem({ row: r, combat, fiveEIcons, selected, lifted, inGroup, hidden, inGapGroup, lineProps, dispatch, onSelect, onGrip }: TrackerRowItemProps) {
  const addPcToCombat = useAddPcToCombat(dispatch)
  const imageUrl = useTokenImageUrl(r.token?.imageId ?? null)
  const c = r.combatant
  const canJoin = !!combat && !c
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
        {combat && (
          <span className={initiativeClass('row-init', r)} title="Initiative">
            {r.initiative ?? '–'}
          </span>
        )}
        {r.pc ? (
          <PcColourMark pc={r.pc} dispatch={dispatch} />
        ) : (
          <span className="chip-face" style={r.token && !imageUrl ? { background: tokenColour(r.token.colour) } : undefined}>
            {imageUrl ? <img src={imageUrl} alt="" /> : r.kind === 'pc' ? <UserIcon size={14} /> : r.kind === 'lair' ? <CastleTurretIcon size={14} /> : null}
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
      </div>
      {(r.saves || canJoin || c) && (
        <div className="tracker-row-foot">
          {r.saves && <SavesLine saves={r.saves} />}
          {/* Its room is always there, so nothing moves under the pointer when it shows. */}
          {c && combat && (
            <ConditionsBoxButton className="small icon row-add-condition" iconOnly combatant={c} combat={combat} fiveEIcons={fiveEIcons} dispatch={dispatch}>
              <PlusIcon size={12} />
            </ConditionsBoxButton>
          )}
          {c && c.reactionUsed !== null && (
            <UsedTick label="Reaction used" name={c.name} used={c.reactionUsed} onChange={(used) => dispatch({ type: 'setReactionUsed', combatantId: c.id, used })} />
          )}
          {c?.kind === 'monster' && !inGroup && c.friendly && <FriendlyMark />}
          {canJoin && (
            <button
              className="small"
              title={r.tokenId ? 'Roll its initiative and put it in the turn order' : 'Put it in the turn order; type its initiative'}
              onClick={() => (r.tokenId ? dispatch({ type: 'addToCombat', tokenIds: [r.tokenId] }) : addPcToCombat(r.pcId!))}
            >
              Add to combat
            </button>
          )}
        </div>
      )}
      {c && (c.conditions.length > 0 || c.concentrating) && (
        <ConditionChips combatant={c} dispatch={dispatch} />
      )}
    </li>
  )
}
