// The Start combat screen (ADR-0015, ADR-0016): who takes part, initiatives (monsters pre-rolled, PCs typed) sorted
// highest first, Groups, the Lair and Add PC. The rules are in core/combatSetup.ts; this only draws them, dispatches
// `addPc` from its Add PC box and `startCombat` on Begin.
import { CastleTurretIcon, DiceFiveIcon, EyeSlashIcon, LinkSimpleBreakIcon, LinkSimpleIcon, SwordIcon, UserCheckIcon, UserIcon, UserMinusIcon, UserPlusIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import {
  addSetupPc,
  dropSetupRow,
  groupSetupRows,
  leaveSetupBox,
  newCombatSetup,
  renameSetupGroup,
  rerollSetup,
  setSetupInitiative,
  setTakesPart,
  setupLines,
  setupDragRows,
  setupPcsWithoutInitiative,
  startCombatCommand,
  ungroupSetup,
  type CombatSetup,
  type SetupGroupView,
  type SetupRow,
} from '../../../core/combatSetup'
import type { DmViewModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { Dialog } from './dialogs'
import { DragGrip } from './DragGrip'
import { tokenColour } from './mapColoursContext'
import { useRowDrag, type LineProps } from './rowDrag'
import { clickModifiers, clickToSelect, type MultiSelection } from './multiSelect'

const rollD20 = () => 1 + Math.floor(Math.random() * 20)

/**
 * The dialog Start combat opens. Begin starts Round 1, calls `onBegun` and closes it; Esc or Cancel leaves Combat
 * unstarted.
 */
export function StartCombatDialog({ model, dispatch, onBegun, onClose }: { model: DmViewModel; dispatch: Dispatch; onBegun: () => void; onClose: () => void }) {
  const [setup, setSetup] = useState<CombatSetup>(() =>
    newCombatSetup({ tokens: model.tokens, pcs: model.pcs, projectLairActions: model.lairActions.length }, rollD20),
  )
  const [picked, setPicked] = useState<MultiSelection>({ keys: [], anchor: null })
  const [error, setError] = useState<string | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  // A PC just added here, whose initiative box takes focus once its row is drawn.
  const [focusId, setFocusId] = useState<string | null>(null)
  useEffect(() => {
    if (!focusId) return
    bodyRef.current?.querySelector<HTMLInputElement>(`li[data-row-id="${CSS.escape(focusId)}"] input.setup-init`)?.focus()
    setFocusId(null)
  }, [focusId, setup])
  const change = (next: (s: CombatSetup) => CombatSetup) => {
    try {
      setSetup(next(setup))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  const lines = setupLines(setup)
  // Monster rows that can be picked to Group, in the order shown.
  const pickable = lines.flatMap((l) => (l.kind === 'row' && l.row.kind === 'monster' && l.row.takesPart ? [l.row.id] : []))
  const pickedIds = picked.keys.filter((k) => pickable.includes(k))
  const group = () => {
    if (pickedIds.length < 2) return
    change((s) => groupSetupRows(s, pickedIds, rollD20))
    setPicked({ keys: [], anchor: null })
  }
  const groupRef = useRef(group)
  groupRef.current = group
  useEffect(() => {
    // G groups the picked rows, unless typing in a box. Capture phase, so the DM View's own G does not also run.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'g' || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement
      if (target.closest('input, textarea, select')) return
      e.stopPropagation()
      e.preventDefault()
      groupRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
  const addPc = (name: string) =>
    dispatch({ type: 'addPc', name }).then((r) => {
      if (!r.ok || !r.result.createdId) {
        if (!r.ok) setError(r.error)
        return false
      }
      const id = r.result.createdId
      setSetup((s) => addSetupPc(s, { id, name: name.trim() }))
      setFocusId(id)
      setError(null)
      return true
    })
  // Dragging a row or a whole Group by its Grip (ADR-0018).
  const listRef = useRef<HTMLUListElement>(null)
  const drag = useRowDrag(listRef, setupDragRows(setup), (dragged, drop) => change((s) => dropSetupRow(s, dragged, drop)))
  const draggedGroup = drag.dragged && 'groupId' in drag.dragged ? drag.dragged.groupId : null
  const missing = setupPcsWithoutInitiative(setup)
  const begin = () =>
    void dispatch(startCombatCommand(setup)).then((r) => {
      if (r.ok) {
        onBegun()
        onClose()
      } else setError(r.error)
    })
  // Tab and Shift+Tab move between the initiative boxes, top to bottom.
  const tabBetweenBoxes = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Tab') return
    const boxes = [...(bodyRef.current?.querySelectorAll<HTMLInputElement>('input.setup-init:not(:disabled)') ?? [])]
    const next = boxes[boxes.indexOf(e.currentTarget) + (e.shiftKey ? -1 : 1)]
    if (!next) return
    e.preventDefault()
    next.focus()
    next.select()
  }
  const tokenOf = (id: string) => model.tokens.find((t) => t.id === id)
  return (
    <Dialog title="Start combat" onClose={onClose} className="start-combat">
      <div ref={bodyRef} className="start-combat-body">
        <p className="muted small">
          Switch off who sits this fight out; they wait under Not in combat. A row moves to its place by initiative when you leave its box; drag its grip (⋮⋮) to put it anywhere, and Begin keeps this order. Ctrl- or Shift-click
          monster names, then Group (G), to give them one initiative roll.
        </p>
        <ul className={`setup-rows ${drag.listClass}`} aria-label="Combatants" ref={listRef}>
          {lines.map((l) =>
            l.kind === 'group' ? (
              <SetupGroupHeader
                key={`group:${l.group.id}`}
                group={l.group}
                onInitiative={(n) => change((s) => setSetupInitiative(s, l.group.memberIds[0], n))}
                onLeave={(before) => change((s) => leaveSetupBox(s, l.group.memberIds[0], before))}
                onReroll={() => change((s) => rerollSetup(s, l.group.memberIds[0], rollD20))}
                onRename={(name) => change((s) => renameSetupGroup(s, l.group.id, name))}
                onUngroup={() => change((s) => ungroupSetup(s, l.group.id))}
                onTab={tabBetweenBoxes}
                gapInside={drag.gapGroup === l.group.id && !drag.isLifted(`group:${l.group.id}`)}
                collapsed={draggedGroup === l.group.id}
                lineProps={drag.lineProps(`group:${l.group.id}`)}
                onGrip={(e) => drag.start(e, { groupId: l.group.id })}
              />
            ) : (
              <SetupRowItem
                key={l.row.id}
                row={l.row}
                inGroup={drag.isLifted(`row:${l.row.id}`) ? !!drag.gapGroup : l.inGroup}
                colour={tokenOf(l.row.id) ? tokenColour(tokenOf(l.row.id)!.colour) : null}
                unseen={tokenOf(l.row.id)?.visibleToPlayers === false}
                picked={pickedIds.includes(l.row.id)}
                onPick={(e) => l.row.kind === 'monster' && l.row.takesPart && setPicked(clickToSelect(picked, l.row.id, pickable, clickModifiers(e)))}
                onTakesPart={(on) => change((s) => setTakesPart(s, l.row.id, on))}
                onInitiative={(n) => change((s) => setSetupInitiative(s, l.row.id, n))}
                onLeave={(before) => change((s) => leaveSetupBox(s, l.row.id, before))}
                onReroll={() => change((s) => rerollSetup(s, l.row.id, rollD20))}
                onTab={tabBetweenBoxes}
                lifted={drag.isLifted(`row:${l.row.id}`)}
                hidden={!!draggedGroup && l.row.groupId === draggedGroup}
                inGapGroup={!!drag.gapGroup && (drag.isLifted(`row:${l.row.id}`) || l.row.groupId === drag.gapGroup)}
                lineProps={drag.lineProps(`row:${l.row.id}`)}
                onGrip={(e) => drag.start(e, { rowId: l.row.id })}
              />
            ),
          )}
          <AddPcRow onAdd={addPc} />
        </ul>
        {lines.length === 0 && <p className="muted small">No Tokens or PCs yet: place Tokens from the Library (L) or add a PC.</p>}
        {error && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
        <div className="row wrap start-combat-actions">
          <button onClick={group} disabled={pickedIds.length < 2} title={`Group (G)\nJoin the picked monsters into a Group that rolls initiative once`}>
            <LinkSimpleIcon size={14} /> Group (G)
          </button>
          <span className="spacer" />
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={begin} title={missing ? 'Start Round 1 with everyone who takes part; PCs without initiative go last until you type one in the tracker' : 'Start Round 1 with everyone who takes part'}>
            <SwordIcon size={14} /> {missing ? `Begin (${missing} PC${missing === 1 ? '' : 's'} without initiative)` : 'Begin'}
          </button>
        </div>
      </div>
    </Dialog>
  )
}

/**
 * A whole-number box; empty is null when `allowEmpty` (a PC's not typed yet), and marked when `missing`. Leaving it
 * (Tab, Enter or a click elsewhere) calls `onLeave` with the value it held on getting focus, so the row moves to its
 * place only if that changed (`leaveSetupBox`, ADR-0016).
 */
function InitiativeBox({
  value,
  label,
  allowEmpty,
  missing,
  disabled,
  onSet,
  onLeave,
  onTab,
}: {
  value: number | null
  label: string
  allowEmpty: boolean
  missing?: boolean
  disabled?: boolean
  onSet: (n: number | null) => void
  onLeave: (initiativeOnEntering: number | null) => void
  onTab: (e: KeyboardEvent<HTMLInputElement>) => void
}) {
  const [text, setText] = useState(value === null ? '' : String(value))
  const onEntering = useRef(value)
  useEffect(() => setText(value === null ? '' : String(value)), [value])
  return (
    <input
      className={`setup-init${missing ? ' missing' : ''}`}
      inputMode="numeric"
      aria-label={label}
      aria-invalid={missing || undefined}
      title={missing ? 'No initiative yet: this PC goes last until you type one' : undefined}
      value={text}
      disabled={disabled}
      placeholder={allowEmpty ? '–' : undefined}
      onChange={(e) => {
        const t = e.target.value.replace('−', '-').trim()
        setText(e.target.value)
        if (/^-?\d+$/.test(t)) onSet(Number(t))
        else if (t === '' && allowEmpty) onSet(null)
      }}
      onBlur={() => {
        setText(value === null ? '' : String(value))
        onLeave(onEntering.current)
      }}
      onFocus={(e) => {
        onEntering.current = value
        e.target.select()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
        else onTab(e)
      }}
    />
  )
}

function SetupRowItem({
  row: r,
  inGroup,
  colour,
  unseen,
  picked,
  onPick,
  onTakesPart,
  onInitiative,
  onLeave,
  onReroll,
  onTab,
  lifted,
  hidden,
  inGapGroup,
  lineProps,
  onGrip,
}: {
  row: SetupRow
  inGroup: boolean
  colour: string | null
  unseen: boolean
  picked: boolean
  onPick: (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => void
  onTakesPart: (on: boolean) => void
  onInitiative: (n: number | null) => void
  onLeave: (initiativeOnEntering: number | null) => void
  onReroll: () => void
  onTab: (e: KeyboardEvent<HTMLInputElement>) => void
  /** Being dragged: it follows the pointer (ADR-0018). */
  lifted: boolean
  /** Its Group is being dragged and shows only as its header. */
  hidden: boolean
  /** It is in the Group a dragged row's gap is inside, or is that row: the Group's outline takes in the gap. */
  inGapGroup: boolean
  lineProps: LineProps
  onGrip: (e: PointerEvent) => void
}) {
  const classes = ['setup-row', r.kind, inGroup && 'in-group', !r.takesPart && 'sits-out', picked && 'selected', lifted && 'lifted', hidden && 'drag-hidden', inGapGroup && 'in-gap-group'].filter(Boolean).join(' ')
  return (
    <li className={classes} aria-label={r.name} data-row-id={r.id} {...lineProps}>
      <DragGrip name={r.name} onPointerDown={onGrip} />
      <button className="toggle icon small" aria-pressed={r.takesPart} aria-label={`${r.name} takes part`} title={r.takesPart ? 'Takes part' : 'Sits out'} onClick={() => onTakesPart(!r.takesPart)}>
        {r.takesPart ? <UserCheckIcon size={14} /> : <UserMinusIcon size={14} />}
      </button>
      {inGroup ? (
        <span className="setup-init-gap" />
      ) : r.kind === 'lair' ? (
        <span className="setup-init-gap setup-lair-init" aria-label={`Initiative of ${r.name}`} title="The Lair joins at initiative 20 and loses every tie">
          {r.initiative}
        </span>
      ) : (
        <InitiativeBox
          value={r.initiative}
          label={`Initiative of ${r.name}`}
          allowEmpty={r.kind === 'pc'}
          missing={r.kind === 'pc' && r.takesPart && r.initiative === null}
          disabled={!r.takesPart}
          onSet={onInitiative}
          onLeave={onLeave}
          onTab={onTab}
        />
      )}
      {r.kind === 'monster' && !inGroup ? (
        <button className="icon small" aria-label={`Reroll ${r.name}`} title={`Reroll: d20 ${signed(r.modifier ?? 0)}`} disabled={!r.takesPart} onClick={onReroll}>
          <DiceFiveIcon size={14} />
        </button>
      ) : (
        <span className="setup-reroll-gap" />
      )}
      <span className="chip-face" style={colour ? { background: colour } : undefined}>
        {r.kind === 'pc' ? <UserIcon size={14} /> : r.kind === 'lair' ? <CastleTurretIcon size={14} /> : null}
      </span>
      <span
        className="row-name"
        onClick={onPick}
        title={r.kind === 'monster' ? 'Ctrl- or Shift-click to pick several to Group' : undefined}
      >
        {r.name}
      </span>
      {unseen && (
        <span className="muted small" title="Players cannot see it yet; it takes part unseen">
          <EyeSlashIcon size={12} />
        </span>
      )}
    </li>
  )
}

function SetupGroupHeader({
  group,
  onInitiative,
  onLeave,
  onReroll,
  onRename,
  onUngroup,
  onTab,
  gapInside,
  collapsed,
  lineProps,
  onGrip,
}: {
  group: SetupGroupView
  onInitiative: (n: number | null) => void
  onLeave: (initiativeOnEntering: number | null) => void
  onReroll: () => void
  onRename: (name: string) => void
  onUngroup: () => void
  onTab: (e: KeyboardEvent<HTMLInputElement>) => void
  /** A dragged row's gap is inside this Group: it joins on drop. */
  gapInside: boolean
  /** The Group itself is being dragged. */
  collapsed: boolean
  lineProps: LineProps
  onGrip: (e: PointerEvent) => void
}) {
  const [name, setName] = useState(group.name === group.defaultName ? '' : group.name)
  return (
    <li
      className={['group-header', 'setup-group', gapInside && 'gap-inside', collapsed && 'lifted'].filter(Boolean).join(' ')}
      aria-label={`Group ${group.name}`}
      title="Drag a monster in between its members to add it; drag the Group's grip (⋮⋮) to move it whole"
      {...lineProps}
    >
      <DragGrip name={`Group ${group.name}`} group onPointerDown={onGrip} />
      <span className="setup-toggle-gap" />
      <InitiativeBox value={group.initiative} label={`Initiative of ${group.name}`} allowEmpty={false} onSet={onInitiative} onLeave={onLeave} onTab={onTab} />
      <button className="icon small" aria-label={`Reroll ${group.name}`} title="Reroll: d20 + the members’ average modifier, rounded up" onClick={onReroll}>
        <DiceFiveIcon size={14} />
      </button>
      <LinkSimpleIcon size={14} />
      <input
        className="group-name"
        value={name}
        placeholder={group.defaultName}
        aria-label={`Name of the Group ${group.name}`}
        title="Players see this name; empty goes back to the name from its Stat Blocks"
        onChange={(e) => setName(e.target.value)}
        onBlur={() => onRename(name)}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <button className="small" aria-label={`Ungroup ${group.name}`} title="Ungroup: each member keeps this initiative" onClick={onUngroup}>
        <LinkSimpleBreakIcon size={12} /> Ungroup
      </button>
      {collapsed && <span className="group-collapsed muted small">+{group.memberIds.length} members</span>}
    </li>
  )
}

/** The Add PC box at the bottom of the list (ADR-0016): the PC joins the Project, taking part, its initiative box focused. */
function AddPcRow({ onAdd }: { onAdd: (name: string) => Promise<boolean> }) {
  const [name, setName] = useState('')
  const add = () => {
    if (!name.trim()) return
    void onAdd(name).then((added) => added && setName(''))
  }
  return (
    <li className="setup-row setup-add-pc">
      <UserPlusIcon size={14} />
      <input
        value={name}
        placeholder="PC name"
        aria-label="New PC name"
        title="Adds a PC to the Project; it stays for the next fight"
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && add()}
      />
      <button className="small" onClick={add} disabled={!name.trim()}>
        Add PC
      </button>
    </li>
  )
}

function signed(n: number): string {
  return n < 0 ? `- ${-n}` : `+ ${n}`
}
