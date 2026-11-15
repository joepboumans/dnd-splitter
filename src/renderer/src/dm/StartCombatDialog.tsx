// The Start combat screen (ADR-0015): who takes part, initiatives (monsters pre-rolled, PCs typed), Groups and the
// Lair. The rules are in core/combatSetup.ts; this only draws them and dispatches `startCombat` on Begin.
import { Dices, EyeOff, Group, Swords, Ungroup, User } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import {
  groupSetupRows,
  newCombatSetup,
  renameSetupGroup,
  rerollSetup,
  setSetupInitiative,
  setSetupLair,
  setTakesPart,
  setupLairShown,
  setupLines,
  startCombatCommand,
  ungroupSetup,
  type CombatSetup,
  type SetupGroupView,
  type SetupRow,
} from '../../../core/combatSetup'
import type { DmScreenModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { Dialog } from './dialogs'
import { clickModifiers, clickToSelect, type MultiSelection } from './multiSelect'

const rollD20 = () => 1 + Math.floor(Math.random() * 20)

/**
 * The dialog Start combat opens. Begin starts Round 1, calls `onBegun` and closes it; Esc or Cancel leaves Combat
 * unstarted.
 */
export function StartCombatDialog({ model, dispatch, onBegun, onClose }: { model: DmScreenModel; dispatch: Dispatch; onBegun: () => void; onClose: () => void }) {
  const [setup, setSetup] = useState<CombatSetup>(() =>
    newCombatSetup({ tokens: model.tokens, pcs: model.pcs, projectLairActions: model.lairActions.length }, rollD20),
  )
  const [picked, setPicked] = useState<MultiSelection>({ keys: [], anchor: null })
  const [error, setError] = useState<string | null>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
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
    // G groups the picked rows, unless typing in a box. Capture phase, so the DM Screen's own G does not also run.
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'g' || e.ctrlKey || e.metaKey || e.altKey) return
      const target = e.target as HTMLElement
      if (target.closest('input:not([type="checkbox"]), textarea, select')) return
      e.stopPropagation()
      e.preventDefault()
      groupRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])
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
          Untick who sits this fight out; they wait under Not in combat. Ctrl- or Shift-click monster names, then Group (G), to give them one initiative roll.
        </p>
        <ul className="setup-rows" aria-label="Combatants">
          {lines.map((l) =>
            l.kind === 'group' ? (
              <SetupGroupHeader
                key={`group:${l.group.id}`}
                group={l.group}
                onInitiative={(n) => change((s) => setSetupInitiative(s, l.group.memberIds[0], n))}
                onReroll={() => change((s) => rerollSetup(s, l.group.memberIds[0], rollD20))}
                onRename={(name) => change((s) => renameSetupGroup(s, l.group.id, name))}
                onUngroup={() => change((s) => ungroupSetup(s, l.group.id))}
                onTab={tabBetweenBoxes}
              />
            ) : (
              <SetupRowItem
                key={l.row.id}
                row={l.row}
                inGroup={l.inGroup}
                colour={tokenOf(l.row.id)?.colour ?? null}
                unseen={tokenOf(l.row.id)?.visibleToPlayers === false}
                picked={pickedIds.includes(l.row.id)}
                onPick={(e) => l.row.kind === 'monster' && l.row.takesPart && setPicked(clickToSelect(picked, l.row.id, pickable, clickModifiers(e)))}
                onTakesPart={(on) => change((s) => setTakesPart(s, l.row.id, on))}
                onInitiative={(n) => change((s) => setSetupInitiative(s, l.row.id, n))}
                onReroll={() => change((s) => rerollSetup(s, l.row.id, rollD20))}
                onTab={tabBetweenBoxes}
              />
            ),
          )}
        </ul>
        {lines.length === 0 && <p className="muted small">No Tokens or PCs yet: place Tokens from the Library (L) or add a PC.</p>}
        {setupLairShown(setup) && (
          <label className="check">
            <input type="checkbox" checked={setup.lair} onChange={(e) => change((s) => setSetupLair(s, e.target.checked))} /> Lair (initiative 20)
          </label>
        )}
        {error && (
          <p className="error small" role="alert">
            {error}
          </p>
        )}
        <div className="row wrap start-combat-actions">
          <button onClick={group} disabled={pickedIds.length < 2} title={`Group (G)\nJoin the picked monsters into a Group that rolls initiative once`}>
            <Group size={14} /> Group (G)
          </button>
          <span className="spacer" />
          <button onClick={onClose}>Cancel</button>
          <button className="primary" onClick={begin} title="Start Round 1 with everyone ticked">
            <Swords size={14} /> Begin
          </button>
        </div>
      </div>
    </Dialog>
  )
}

/** A whole-number box; empty is null when `allowEmpty` (a PC's not typed yet). */
function InitiativeBox({
  value,
  label,
  allowEmpty,
  disabled,
  onSet,
  onTab,
}: {
  value: number | null
  label: string
  allowEmpty: boolean
  disabled?: boolean
  onSet: (n: number | null) => void
  onTab: (e: KeyboardEvent<HTMLInputElement>) => void
}) {
  const [text, setText] = useState(value === null ? '' : String(value))
  useEffect(() => setText(value === null ? '' : String(value)), [value])
  return (
    <input
      className="setup-init"
      inputMode="numeric"
      aria-label={label}
      value={text}
      disabled={disabled}
      placeholder={allowEmpty ? '–' : undefined}
      onChange={(e) => {
        const t = e.target.value.replace('−', '-').trim()
        setText(e.target.value)
        if (/^-?\d+$/.test(t)) onSet(Number(t))
        else if (t === '' && allowEmpty) onSet(null)
      }}
      onBlur={() => setText(value === null ? '' : String(value))}
      onFocus={(e) => e.target.select()}
      onKeyDown={onTab}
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
  onReroll,
  onTab,
}: {
  row: SetupRow
  inGroup: boolean
  colour: string | null
  unseen: boolean
  picked: boolean
  onPick: (e: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }) => void
  onTakesPart: (on: boolean) => void
  onInitiative: (n: number | null) => void
  onReroll: () => void
  onTab: (e: KeyboardEvent<HTMLInputElement>) => void
}) {
  const classes = ['setup-row', r.kind, inGroup && 'in-group', !r.takesPart && 'sits-out', picked && 'selected'].filter(Boolean).join(' ')
  return (
    <li className={classes} aria-label={r.name}>
      <input type="checkbox" checked={r.takesPart} aria-label={`${r.name} takes part`} title="Takes part" onChange={(e) => onTakesPart(e.target.checked)} />
      {inGroup ? (
        <span className="setup-init-gap" />
      ) : (
        <InitiativeBox value={r.initiative} label={`Initiative of ${r.name}`} allowEmpty={r.kind === 'pc'} disabled={!r.takesPart} onSet={onInitiative} onTab={onTab} />
      )}
      {r.kind === 'monster' && !inGroup ? (
        <button className="icon small" aria-label={`Reroll ${r.name}`} title={`Reroll: d20 ${signed(r.modifier ?? 0)}`} disabled={!r.takesPart} onClick={onReroll}>
          <Dices size={14} />
        </button>
      ) : (
        <span className="setup-reroll-gap" />
      )}
      <span className="chip-face" style={colour ? { background: colour } : undefined}>
        {r.kind === 'pc' && <User size={14} />}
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
          <EyeOff size={12} />
        </span>
      )}
    </li>
  )
}

function SetupGroupHeader({
  group,
  onInitiative,
  onReroll,
  onRename,
  onUngroup,
  onTab,
}: {
  group: SetupGroupView
  onInitiative: (n: number | null) => void
  onReroll: () => void
  onRename: (name: string) => void
  onUngroup: () => void
  onTab: (e: KeyboardEvent<HTMLInputElement>) => void
}) {
  const [name, setName] = useState(group.name === group.defaultName ? '' : group.name)
  return (
    <li className="group-header setup-group" aria-label={`Group ${group.name}`}>
      <span className="setup-check-gap" />
      <InitiativeBox value={group.initiative} label={`Initiative of ${group.name}`} allowEmpty={false} onSet={onInitiative} onTab={onTab} />
      <button className="icon small" aria-label={`Reroll ${group.name}`} title="Reroll: d20 + the members’ average modifier, rounded up" onClick={onReroll}>
        <Dices size={14} />
      </button>
      <Group size={14} />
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
        <Ungroup size={12} /> Ungroup
      </button>
    </li>
  )
}

function signed(n: number): string {
  return n < 0 ? `- ${-n}` : `+ ${n}`
}
