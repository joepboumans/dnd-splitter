// The combat tracker (ADR-0013, ADR-0014): Start combat and the PCs in the right panel outside Combat; during it the
// Tracker Bar below the top bar and the selected Combatant's panel on the right. Every change here is live and undoable.
import { ArrowLeftRight, Castle, ChevronLeft, ChevronRight, Eye, EyeOff, Swords, Tag, User, UserPlus, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { parseHpChange, sixSaves } from '../../../core/combat'
import { formatBonus } from '../../../core/library'
import type { CombatantView, CombatView, DmScreenModel, LairActionView, LairView, PcView, TokenView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { ConditionChips, ConditionEditor, EndedNotice } from './ConditionsEditor'
import { Panel } from './Panel'
import { isCombatantSelected, selectCombatant, type Selection } from './selectTool'
import { Features, StatBlockView } from './StatBlockView'
import { useTokenImageUrl } from './useTokenImageUrl'

const SAVE_NAMES = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' } as const

/** Outside Combat: Start combat, and the Project's PCs, who join every Combat. */
export function CombatStartPanel({ model, dispatch, selectedTokenId }: { model: DmScreenModel; dispatch: Dispatch; selectedTokenId?: string | null }) {
  const [grouped, setGrouped] = useState(false)
  const start = () => dispatch({ type: 'startCombat', grouped, ...(selectedTokenId ? { tokenIds: [selectedTokenId] } : {}) })
  return (
    <Panel title="Combat" label="Combat">
      <div className="row wrap">
        <button
          className="primary"
          onClick={start}
          title={selectedTokenId ? 'Start combat with the selected Token and the PCs' : 'Start combat with the Tokens players can see and the PCs'}
        >
          <Swords size={14} /> Start combat
        </button>
        <label className="check" title="Tokens of one Stat Block roll once and share one turn">
          <input type="checkbox" checked={grouped} onChange={(e) => setGrouped(e.target.checked)} />
          One turn per Stat Block
        </label>
      </div>
      <PcList pcs={model.pcs} dispatch={dispatch} inCombat={false} />
      <LairActionList lairActions={model.lairActions} dispatch={dispatch} />
    </Panel>
  )
}

/** The Project's PCs: names only, kept between Combats. During Combat, ones taken out can be added back. */
function PcList({ pcs, dispatch, inCombat }: { pcs: PcView[]; dispatch: Dispatch; inCombat: boolean }) {
  const [name, setName] = useState('')
  const add = () => {
    if (!name.trim()) return
    void dispatch({ type: 'addPc', name }).then((r) => r.ok && setName(''))
  }
  const listed = inCombat ? pcs.filter((p) => !p.inCombat) : pcs
  return (
    <div className="pc-list">
      {listed.length > 0 && (
        <ul className="list compact" aria-label={inCombat ? 'PCs not in combat' : 'PCs'}>
          {listed.map((p) => (
            <li key={p.id}>
              <PcName pc={p} dispatch={dispatch} />
              {inCombat ? (
                <button className="small" onClick={() => dispatch({ type: 'addToCombat', pcIds: [p.id] })}>
                  Add to combat
                </button>
              ) : (
                <button className="small danger" aria-label={`Remove ${p.name}`} title="Remove this PC from the Project" onClick={() => dispatch({ type: 'removePc', pcId: p.id })}>
                  <X size={12} />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <input value={name} placeholder="PC name" aria-label="New PC name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        <button onClick={add} disabled={!name.trim()}>
          Add PC
        </button>
      </div>
    </div>
  )
}

function PcName({ pc, dispatch }: { pc: { id: string; name: string }; dispatch: Dispatch }) {
  return (
    <input
      key={pc.name}
      className="pc-name"
      defaultValue={pc.name}
      aria-label={`PC name ${pc.name}`}
      onBlur={(e) => {
        const name = e.target.value.trim()
        if (!name) e.target.value = pc.name
        else if (name !== pc.name) dispatch({ type: 'renamePc', pcId: pc.id, name })
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

export interface TrackerBarProps {
  model: DmScreenModel
  combat: CombatView
  dispatch: Dispatch
  selection: Selection
  setSelection: (selection: Selection) => void
  /** Next (1) or Previous (-1) turn, which also selects the new active Combatant (ADR-0014). */
  onTurn: (step: 1 | -1) => void
}

/**
 * During Combat, below the top bar (ADR-0014): Round, Previous and Next; one chip per Combatant in turn order; then
 * Add PC, Lair, the Turn Order Strip's swap-side button and End combat. Every other control is in the Combatant panel.
 */
export function TrackerBar({ model, combat, dispatch, selection, setSelection, onTurn }: TrackerBarProps) {
  const [dragged, setDragged] = useState<string | null>(null)
  const chipsRef = useRef<HTMLOListElement>(null)
  const activeId = combat.combatants.find((c) => c.active)?.id ?? null
  // Keep the active chip in view when the chips overflow and the bar scrolls sideways.
  useEffect(() => {
    if (!activeId) return
    chipsRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [activeId, combat.combatants.length])
  const isSelected = (c: CombatantView) => isCombatantSelected(selection, c)
  return (
    <section className="tracker" aria-label="Tracker Bar">
      <div className="tracker-bar">
        <div className="tracker-turns">
          <span className="tracker-round">Round {combat.round}</span>
          <button className="icon" onClick={() => onTurn(-1)} title="Previous turn (Shift+N)" aria-label="Previous turn">
            <ChevronLeft size={16} />
          </button>
          <button className="primary" onClick={() => onTurn(1)} title="Next turn (N)" aria-label="Next turn">
            Next <ChevronRight size={14} />
          </button>
        </div>
        <ol className="tracker-chips" aria-label="Turn order" ref={chipsRef}>
          {combat.combatants.length === 0 && <li className="muted small tracker-empty">Nobody is in the turn order. Select a Token and press Add to combat, or add a PC.</li>}
          {combat.combatants.map((c, index) => (
            <CombatantChip
              key={c.id}
              combatant={c}
              token={c.tokenId ? (model.tokens.find((t) => t.id === c.tokenId) ?? null) : null}
              selected={isSelected(c)}
              dragging={dragged === c.id}
              onSelect={() => setSelection(selectCombatant(c))}
              onDragStart={() => setDragged(c.id)}
              onDragEnd={() => setDragged(null)}
              onDrop={() => {
                if (dragged && dragged !== c.id) dispatch({ type: 'moveCombatant', combatantId: dragged, toIndex: index })
                setDragged(null)
              }}
            />
          ))}
        </ol>
        <div className="tracker-actions">
          <details className="tracker-menu">
            <summary className="button" title="Add a PC to the turn order">
              <UserPlus size={14} /> Add PC
            </summary>
            <div className="tracker-menu-body">
              <PcList pcs={model.pcs} dispatch={dispatch} inCombat />
            </div>
          </details>
          <details className="tracker-menu">
            <summary className="button" title="Lair actions of this place">
              <Castle size={14} /> Lair
            </summary>
            <div className="tracker-menu-body">
              <LairActionList lairActions={model.lairActions} dispatch={dispatch} canAddLair={lairCanBeAdded(model, combat)} open />
            </div>
          </details>
          <button
            className="icon"
            aria-label="Swap the Turn Order Strip's side"
            title={`Swap side\nMove the Turn Order Strip to the opposite edge of the Player Display`}
            onClick={() => dispatch({ type: 'swapStripSide' })}
          >
            <ArrowLeftRight size={16} />
          </button>
          <button className="danger" onClick={() => confirm('End combat? HP stays on the Tokens. (Undo with Ctrl+Z)') && dispatch({ type: 'endCombat' })}>
            End combat
          </button>
        </div>
      </div>
      <EndedNotice combat={combat} />
    </section>
  )
}

interface CombatantChipProps {
  combatant: CombatantView
  token: TokenView | null
  selected: boolean
  dragging: boolean
  onSelect: () => void
  onDragStart: () => void
  onDragEnd: () => void
  onDrop: () => void
}

/** One Combatant in the Tracker Bar: only its quick readouts (ADR-0014). Click selects it; drag reorders. */
function CombatantChip({ combatant: c, token, selected, dragging, onSelect, onDragStart, onDragEnd, onDrop }: CombatantChipProps) {
  const imageUrl = useTokenImageUrl(token?.imageId ?? null)
  const classes = ['chip', c.kind, c.active && 'active', c.dead && 'dead', selected && 'selected', dragging && 'dragging'].filter(Boolean).join(' ')
  return (
    <li
      className={classes}
      aria-label={c.name}
      aria-current={c.active ? 'step' : undefined}
      draggable
      title={`${c.name}${c.dead ? ' (Dead)' : ''}\nClick to select; drag to reorder`}
      onClick={onSelect}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        onDragStart()
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        onDrop()
      }}
    >
      <span className="chip-face" style={token && !imageUrl ? { background: token.colour } : undefined}>
        {imageUrl ? <img src={imageUrl} alt="" /> : c.kind === 'pc' ? <User size={14} /> : c.kind === 'lair' ? <Castle size={14} /> : null}
      </span>
      <span className="chip-name">{c.name}</span>
      {c.hp && (
        <span className="hp-readout" title="Current / max HP (+ temp)">
          {c.hp.current}/{c.hp.max}
          {c.hp.temp > 0 && <span className="hp-temp"> +{c.hp.temp}</span>}
        </span>
      )}
      {c.conditions.length > 0 && (
        <span className="condition-dots" aria-label={`Conditions: ${c.conditions.map((k) => k.label).join(', ')}`}>
          {c.conditions.map((k) => (
            <span key={k.id} className={`condition-dot ${k.kind === 'tag' ? 'tag' : 'five-e'}`} title={k.label} />
          ))}
        </span>
      )}
    </li>
  )
}

export interface CombatantPanelProps {
  combat: CombatView
  combatant: CombatantView
  /** A monster's Token; null for a PC or the Lair, which get no Stat Block. */
  token: TokenView | null
  dispatch: Dispatch
  onClose: () => void
}

/**
 * The selected Combatant during Combat (ADR-0014): HP box, initiative, Conditions, counters, health toggle and "take
 * out of combat" at the top, with the Stat Block below. Replaces the expanding turn-order row.
 */
export function CombatantPanel({ combat, combatant: c, token, dispatch, onClose }: CombatantPanelProps) {
  const [editingConditions, setEditingConditions] = useState(false)
  const imageUrl = useTokenImageUrl(token?.imageId ?? null)
  const kind = { monster: '', pc: 'PC', lair: 'Lair' }[c.kind]
  return (
    <Panel
      title={
        <>
          {c.name} {kind && <span className="muted small">{kind}</span>} {c.active && <span className="active-tag">Active</span>}
        </>
      }
      label="Combatant"
      onClose={onClose}
    >
      <div className="combatant-controls">
        <div className="row wrap">
          <label className="field-inline" title="Initiative">
            <span className="muted small">Init</span>
            <InitiativeField combatant={c} dispatch={dispatch} />
          </label>
          {c.tokenId && <HpBox tokenId={c.tokenId} name={c.name} dispatch={dispatch} />}
          {c.health && <HealthToggle combatant={c} dispatch={dispatch} />}
        </div>
        {token && (
          <div className="row hp-fields">
            {(['current', 'max', 'temp'] as const).map((field) => (
              <HpField key={field} label={{ current: 'HP', max: 'Max', temp: 'Temp' }[field]} value={token.hp[field]} onCommit={(v) => dispatch({ type: 'setHp', tokenId: token.id, hp: { [field]: v } })} />
            ))}
          </div>
        )}
        <div className="row wrap">
          {c.reactionUsed !== null && (
            <UsedTick label="Reaction used" name={c.name} used={c.reactionUsed} onChange={(used) => dispatch({ type: 'setReactionUsed', combatantId: c.id, used })} />
          )}
          {c.legendary && <LegendaryCounter combatant={c} legendary={c.legendary} dispatch={dispatch} />}
          {c.lair && <UsedTick label="Used this round" name={c.name} used={c.lair.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />}
          <button
            className={`small${editingConditions ? ' on' : ''}`}
            aria-label={`Conditions of ${c.name}`}
            aria-expanded={editingConditions}
            title="Conditions and tags"
            onClick={() => setEditingConditions(!editingConditions)}
          >
            <Tag size={12} /> Conditions
          </button>
          <button className="small" aria-label={`Take ${c.name} out of combat`} title="Take out of combat" onClick={() => dispatch({ type: 'removeCombatant', combatantId: c.id })}>
            <X size={12} /> Out of combat
          </button>
        </div>
        <ConditionChips combatant={c} dispatch={dispatch} />
        {editingConditions && <ConditionEditor combatant={c} combat={combat} dispatch={dispatch} />}
      </div>
      {token && (
        <div className="token-stat-block">
          <SavesLine token={token} />
          <StatBlockView statBlock={token.statBlock} imageUrl={imageUrl} casterTokenId={token.id} />
        </div>
      )}
      {c.lair && <LairList lair={c.lair} />}
    </Panel>
  )
}

function InitiativeField({ combatant: c, dispatch }: { combatant: CombatantView; dispatch: Dispatch }) {
  const shown = c.initiative === null ? '' : String(c.initiative)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])
  const commit = () => {
    const value = text.trim() === '' ? null : Number(text)
    if (value === c.initiative) return
    if (value === null && c.kind !== 'pc') return setText(shown)
    if (value !== null && !Number.isInteger(value)) return setText(shown)
    void dispatch({ type: 'setInitiative', combatantId: c.id, initiative: value })
  }
  return (
    <input
      className="initiative"
      type="number"
      value={text}
      placeholder="–"
      aria-label={`Initiative of ${c.name}`}
      title="Initiative"
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
    />
  )
}

/** One box for damage and healing: `-7` damages, `+5` heals. */
function HpBox({ tokenId, name, dispatch }: { tokenId: string; name: string; dispatch: Dispatch }) {
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)
  const apply = () => {
    if (!text.trim()) return
    const delta = parseHpChange(text)
    if (delta === null) return setBad(true)
    void dispatch({ type: 'changeHp', tokenId, delta }).then((r) => r.ok && setText(''))
  }
  return (
    <input
      className={`hp-box${bad ? ' invalid' : ''}`}
      value={text}
      placeholder="±HP"
      aria-label={`Damage or heal ${name}`}
      title="-7 damages, +5 heals; temp HP soaks damage first. Enter applies."
      onChange={(e) => {
        setText(e.target.value)
        setBad(false)
      }}
      onKeyDown={(e) => e.key === 'Enter' && apply()}
    />
  )
}

/** The Health Description, with an eye to hide it from players (shown by default). */
function HealthToggle({ combatant: c, dispatch }: { combatant: CombatantView; dispatch: Dispatch }) {
  const hidden = c.healthHidden
  return (
    <button
      className={`health-word health-${c.health!.toLowerCase().replace(' ', '-')}${hidden ? ' hidden' : ''}`}
      title={hidden ? 'Health Description hidden from players: click to show' : 'Players see this Health Description: click to hide'}
      aria-label={hidden ? `Show the Health Description of ${c.name}` : `Hide the Health Description of ${c.name}`}
      onClick={() => dispatch({ type: 'setHealthHidden', combatantId: c.id, hidden: !hidden })}
    >
      {hidden ? <EyeOff size={12} /> : <Eye size={12} />} {c.health}
    </button>
  )
}

function HpField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const v = Number(text)
    if (text.trim() !== '' && Number.isInteger(v) && v !== value) onCommit(v)
    else setText(String(value))
  }
  return (
    <label className="hp-field">
      <span className="muted small">{label}</span>
      <input type="number" min={0} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
    </label>
  )
}

/** All six saves: the listed save (proficient, bold), else the ability modifier. */
export function SavesLine({ token }: { token: TokenView }) {
  return (
    <p className="saves-line small" aria-label="Saving throws">
      {sixSaves(token.statBlock).map((s, i) => (
        <span key={s.ability}>
          {i > 0 && ' · '}
          {s.proficient ? <strong>{`${SAVE_NAMES[s.ability]} ${formatBonus(s.bonus)}`}</strong> : `${SAVE_NAMES[s.ability]} ${formatBonus(s.bonus)}`}
        </span>
      ))}
    </p>
  )
}

/** The DM took the Lair out, yet the Project or an NPC in the Combat has lair actions for it. */
function lairCanBeAdded(model: DmScreenModel, combat: CombatView): boolean {
  if (combat.combatants.some((c) => c.kind === 'lair')) return false
  return model.lairActions.length > 0 || model.tokens.some((t) => t.combatantId && t.statBlock.lairActions?.length)
}

/** A "used" tick: a monster's reaction or the Lair's lair action, given back at the start of its turn. */
function UsedTick({ label, name, used, onChange }: { label: string; name: string; used: boolean; onChange: (used: boolean) => void }) {
  return (
    <label className={`check used-tick${used ? ' used' : ''}`} title={`${label}; given back at the start of its turn`}>
      <input type="checkbox" checked={used} aria-label={`${label}: ${name}`} onChange={(e) => onChange(e.target.checked)} />
      {label === 'Reaction used' ? 'R' : 'Used'}
    </label>
  )
}

/** One pip per legendary action: filled when used. Clicking the last used pip gives it back. */
function LegendaryCounter({ combatant: c, legendary, dispatch }: { combatant: CombatantView; legendary: { used: number; perRound: number }; dispatch: Dispatch }) {
  return (
    <span className="legendary-counter" role="group" aria-label={`Legendary actions used by ${c.name}: ${legendary.used} of ${legendary.perRound}`} title="Legendary actions used; given back at the start of its turn">
      L
      {Array.from({ length: legendary.perRound }, (_, i) => (
        <button
          key={i}
          className={`pip${i < legendary.used ? ' used' : ''}`}
          aria-label={`Legendary action ${i + 1}`}
          aria-pressed={i < legendary.used}
          onClick={() => dispatch({ type: 'setLegendaryActionsUsed', combatantId: c.id, used: i + 1 === legendary.used ? i : i + 1 })}
        />
      ))}
    </span>
  )
}

/** The Lair's list: each NPC's lair actions under its name, then the ones typed for the place. */
function LairList({ lair }: { lair: LairView }) {
  return (
    <div className="lair-list" aria-label="Lair actions">
      {lair.groups.map((g) => (
        <section key={g.name ?? ''} className="sb-section">
          <h4>{g.name ?? 'This place'}</h4>
          <Features features={g.actions} section="lairActions" casterTokenId={g.tokenId} />
        </section>
      ))}
    </div>
  )
}

/** The Project's own lair actions, kept between Combats like PCs; they join the Lair of every Combat. */
function LairActionList({ lairActions, dispatch, canAddLair, open }: { lairActions: LairActionView[]; dispatch: Dispatch; canAddLair?: boolean; open?: boolean }) {
  const [name, setName] = useState('')
  const [text, setText] = useState('')
  const add = () => {
    if (!name.trim()) return
    void dispatch({ type: 'addLairAction', name, text }).then((r) => {
      if (!r.ok) return
      setName('')
      setText('')
    })
  }
  return (
    <details className="lair-actions" open={open}>
      <summary>Lair actions of this place ({lairActions.length})</summary>
      {lairActions.length > 0 && (
        <ul className="list compact" aria-label="Lair actions of this place">
          {lairActions.map((a) => (
            <li key={a.id}>
              <input
                key={a.name}
                className="lair-action-name"
                defaultValue={a.name}
                aria-label={`Lair action name ${a.name}`}
                onBlur={(e) => {
                  const value = e.target.value.trim()
                  if (!value) e.target.value = a.name
                  else if (value !== a.name) dispatch({ type: 'updateLairAction', lairActionId: a.id, name: value })
                }}
              />
              <textarea
                key={a.text}
                rows={2}
                defaultValue={a.text}
                aria-label={`Lair action text ${a.name}`}
                onBlur={(e) => e.target.value !== a.text && dispatch({ type: 'updateLairAction', lairActionId: a.id, text: e.target.value })}
              />
              <button className="small danger" aria-label={`Remove lair action ${a.name}`} onClick={() => dispatch({ type: 'removeLairAction', lairActionId: a.id })}>
                <X size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="lair-action-new">
        <input value={name} placeholder="Lair action name" aria-label="New lair action name" onChange={(e) => setName(e.target.value)} />
        <textarea value={text} rows={2} placeholder="What happens" aria-label="New lair action text" onChange={(e) => setText(e.target.value)} />
        <button onClick={add} disabled={!name.trim()}>
          Add lair action
        </button>
      </div>
      {canAddLair && (
        <button className="small" onClick={() => dispatch({ type: 'addToCombat', lair: true })}>
          Add the Lair to combat
        </button>
      )}
    </details>
  )
}
