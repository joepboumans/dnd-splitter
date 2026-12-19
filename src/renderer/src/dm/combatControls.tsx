// The small controls the Combat Tracker's rows and the detail window share (ADR-0013, ADR-0015): HP box, initiative,
// HP readout, health toggle, reaction and legendary pips, saves, the Lair's lists. Every change here is live and undoable.
import { Eye, EyeOff, Handshake, User, X } from 'lucide-react'
import { createContext, useContext, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { DEFAULT_PC_COLOUR, type HealthDescription, parseHpChange, type Hp, type Save } from '../../../core/combat'
import { formatBonus } from '../../../core/library'
import type { CombatantView, CombatView, DmScreenModel, LairActionView, LairView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { Features } from './StatBlockView'
import { TextField } from './fields'

const SAVE_NAMES = { str: 'Str', dex: 'Dex', con: 'Con', int: 'Int', wis: 'Wis', cha: 'Cha' } as const

/** A PC's name, edited in place. */
export function PcName({ pc, dispatch }: { pc: { id: string; name: string }; dispatch: Dispatch }) {
  return (
    <TextField
      className="pc-name"
      value={pc.name}
      aria-label={`PC name ${pc.name}`}
      onCommit={(text) => {
        const name = text.trim()
        if (!name) return false
        if (name !== pc.name) dispatch({ type: 'renamePc', pcId: pc.id, name })
      }}
    />
  )
}

/** The PC whose initiative box takes focus when it is next drawn: one just put in the Combat by Add to combat. App provides it. */
export const FocusInitiativeContext = createContext<MutableRefObject<string | null>>({ current: null })

/** Add to combat for a PC: it joins, then its initiative box (in the detail window) takes the cursor. */
export function useAddPcToCombat(dispatch: Dispatch) {
  const focusInitiativeOf = useContext(FocusInitiativeContext)
  return (pcId: string) => {
    focusInitiativeOf.current = pcId
    void dispatch({ type: 'addToCombat', pcIds: [pcId] }).then((r) => {
      if (!r.ok) focusInitiativeOf.current = null
    })
  }
}

/** The initiative box's class: a PC in Combat with no initiative yet is marked missing. */
export const initiativeClass = (base: string, c: { kind: string; initiative: number | null }) => `${base}${c.kind === 'pc' && c.initiative === null ? ' missing' : ''}`

export function InitiativeField({ combatant: c, dispatch }: { combatant: CombatantView; dispatch: Dispatch }) {
  const shown = c.initiative === null ? '' : String(c.initiative)
  const [text, setText] = useState(shown)
  useEffect(() => setText(shown), [shown])
  const ref = useRef<HTMLInputElement>(null)
  const focusInitiativeOf = useContext(FocusInitiativeContext)
  useEffect(() => {
    if (c.pcId === null || c.pcId !== focusInitiativeOf.current) return
    focusInitiativeOf.current = null
    ref.current?.focus()
  }, [c.pcId, focusInitiativeOf])
  const commit = () => {
    const value = text.trim() === '' ? null : Number(text)
    if (value === c.initiative) return
    if (value === null && c.kind !== 'pc') return setText(shown)
    if (value !== null && !Number.isInteger(value)) return setText(shown)
    void dispatch({ type: 'setInitiative', combatantId: c.id, initiative: value })
  }
  return (
    <input
      ref={ref}
      className={initiativeClass('initiative', c)}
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

/** Current / max HP, with temporary HP after it when there is any. */
export function HpReadout({ hp }: { hp: Hp }) {
  return (
    <span className="hp-readout" title="Current / max HP (+ temp)">
      {hp.current}/{hp.max}
      {hp.temp > 0 && <span className="hp-temp"> +{hp.temp}</span>}
    </span>
  )
}

/** One box for damage and healing: `5` or `-5` damages, `+5` heals. */
export function HpBox({ tokenId, name, dispatch }: { tokenId: string; name: string; dispatch: Dispatch }) {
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
      title="5 or -5 damages, +5 heals; temp HP soaks damage first. Enter applies."
      onChange={(e) => {
        setText(e.target.value)
        setBad(false)
      }}
      onKeyDown={(e) => e.key === 'Enter' && apply()}
    />
  )
}

/** A monster Token's Health Description, with an eye to hide it from players (shown by default); kept across Combats. */
export function HealthToggle({ tokenId, name, health, hidden, dispatch }: { tokenId: string; name: string; health: HealthDescription; hidden: boolean; dispatch: Dispatch }) {
  return (
    <button
      className={`health-word health-${health.toLowerCase().replace(' ', '-')}${hidden ? ' hidden' : ''}`}
      title={hidden ? 'Health Description hidden from players: click to show' : 'Players see this Health Description: click to hide'}
      aria-label={hidden ? `Show the Health Description of ${name}` : `Hide the Health Description of ${name}`}
      onClick={() => dispatch({ type: 'setHealthHidden', tokenId, hidden: !hidden })}
    >
      {hidden ? <EyeOff size={12} /> : <Eye size={12} />} {health}
    </button>
  )
}

/**
 * The Friendly switch (ADR-0027) of a monster in its detail window, or icon-only on a Group header: players see its Turn Order Strip card with the
 * friendly band. Setting a Group member's sets its Group's.
 */
export function FriendlyToggle({ name, friendly, iconOnly = false, onChange }: { name: string; friendly: boolean; iconOnly?: boolean; onChange: (friendly: boolean) => void }) {
  return (
    <button
      className={`toggle small${iconOnly ? ' icon' : ''}`}
      aria-pressed={friendly}
      aria-label={`Friendly: ${name}`}
      title={friendly ? 'Friendly: players see a green band on its Turn Order Strip card' : 'Mark Friendly, an ally of the PCs: a green band on its Turn Order Strip card'}
      onClick={() => onChange(!friendly)}
    >
      <Handshake size={12} />
      {!iconOnly && ' Friendly'}
    </button>
  )
}

/** The Friendly mark (ADR-0027) on a monster's Combat Tracker row: shown only while friendly. Its Group header has the FriendlyToggle instead. */
export function FriendlyMark() {
  return (
    <span className="friendly-mark" role="img" aria-label="Friendly" title="Friendly: players see a green band on its Turn Order Strip card">
      <Handshake size={12} />
    </span>
  )
}

/** A PC's colour (ADR-0027) on its Turn Order Strip card, shown as its mark and picked by clicking it; unset is the default PC colour. */
export function PcColourMark({ pc, dispatch }: { pc: { id: string; name: string; colour: string | null }; dispatch: Dispatch }) {
  const colour = pc.colour ?? DEFAULT_PC_COLOUR
  // Meaning colour, not a Theme role: the PC's own colour with white on it, as on the Turn Order Strip.
  return (
    <label className="chip-face pc-colour" style={{ background: colour, color: '#fff' }} title="This PC’s colour on the Turn Order Strip: click to pick another" onClick={(e) => e.stopPropagation()}>
      <User size={14} />
      <input type="color" value={colour} aria-label={`Colour of ${pc.name}`} onChange={(e) => dispatch({ type: 'setPcColour', pcId: pc.id, colour: e.target.value })} />
    </label>
  )
}

export function HpField({ label, value, onCommit }: { label: string; value: number; onCommit: (value: number) => void }) {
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
export function SavesLine({ saves }: { saves: Save[] }) {
  return (
    <p className="saves-line small" aria-label="Saving throws">
      {saves.map((s, i) => (
        <span key={s.ability}>
          {i > 0 && ' · '}
          {s.proficient ? <strong>{`${SAVE_NAMES[s.ability]} ${formatBonus(s.bonus)}`}</strong> : `${SAVE_NAMES[s.ability]} ${formatBonus(s.bonus)}`}
        </span>
      ))}
    </p>
  )
}

/** The DM took the Lair out, yet the Project or an NPC in the Combat has lair actions for it. */
export function lairCanBeAdded(model: DmScreenModel, combat: CombatView): boolean {
  if (combat.combatants.some((c) => c.kind === 'lair')) return false
  return model.lairActions.length > 0 || model.tokens.some((t) => t.combatantId && t.statBlock.lairActions?.length)
}

/** A "used" tick: a monster's reaction or the Lair's lair action, given back at the start of its turn. */
export function UsedTick({ label, name, used, onChange }: { label: string; name: string; used: boolean; onChange: (used: boolean) => void }) {
  return (
    <button className="toggle used-tick" aria-pressed={used} aria-label={`${label}: ${name}`} title={`${label}; given back at the start of its turn`} onClick={() => onChange(!used)}>
      {label === 'Reaction used' ? 'R' : 'Used'}
    </button>
  )
}

/** One pip per legendary action: filled when used. Clicking the last used pip gives it back. */
export function LegendaryCounter({ combatant: c, legendary, dispatch }: { combatant: CombatantView; legendary: { used: number; perRound: number }; dispatch: Dispatch }) {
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
export function LairList({ lair }: { lair: LairView }) {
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
export function LairActionList({ lairActions, dispatch, canAddLair, open }: { lairActions: LairActionView[]; dispatch: Dispatch; canAddLair?: boolean; open?: boolean }) {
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
              {a.heading && <span className="muted small lair-action-heading">{a.heading}</span>}
              <TextField
                className="lair-action-name"
                value={a.name}
                aria-label={`Lair action name ${a.name}`}
                onCommit={(text) => {
                  const name = text.trim()
                  if (!name) return false
                  if (name !== a.name) dispatch({ type: 'updateLairAction', lairActionId: a.id, name })
                }}
              />
              <TextField
                multiline
                rows={2}
                value={a.text}
                aria-label={`Lair action text ${a.name}`}
                onCommit={(text) => void dispatch({ type: 'updateLairAction', lairActionId: a.id, text })}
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
