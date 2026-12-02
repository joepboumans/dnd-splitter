// The Conditions box: one floating box, opened from the Detail window's + Condition… or a Combat Tracker row's +, that
// puts Conditions and Concentrating on a Combatant. Step 1 picks from one searchable list (see conditionsBoxList.ts);
// step 2 asks how long, and for Concentrating the spell. What a Condition does is unchanged; only the controls moved.
import { Brain } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CustomCondition } from '../../../core/conditions'
import type { CombatantView, CombatView, DmScreenModel, TurnDuration } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { api } from '../api'
import { IconPreview } from './ConditionIconPreview'
import { ConditionChips } from './ConditionsEditor'
import { conditionsBoxEntries, entryLabel, moveHighlight, putOnCommand, type BoxEntry } from './conditionsBoxList'
import { useEscape } from './dialogs'
import { roundsUntil, TurnDurationFields, wholeRounds } from './TurnDurationFields'

interface BoxProps {
  combatant: CombatantView
  combat: CombatView
  fiveEIcons: DmScreenModel['fiveEIcons']
  dispatch: Dispatch
}

/**
 * A button that opens the Conditions box beside itself; focus comes back to it when the box closes. Its tooltip names
 * the Combatant, and is its label too when `iconOnly`.
 */
export function ConditionsBoxButton({ className, iconOnly, children, ...box }: BoxProps & { className: string; iconOnly?: boolean; children: ReactNode }) {
  const title = `Add a Condition to ${box.combatant.name}`
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  return (
    <>
      <button ref={button} className={className} aria-label={iconOnly ? title : undefined} title={title} aria-expanded={open} onClick={() => setOpen(!open)}>
        {children}
      </button>
      {open && button.current && createPortal(<ConditionsBox {...box} anchor={button.current} onClose={close} />, document.body)}
    </>
  )
}

/** Step 2 is open for this entry, or for the duration of the Combatant's Concentrating mark. */
type Step = { entry: BoxEntry } | { concentrationDuration: true }

function ConditionsBox({ combatant: c, combat, fiveEIcons, dispatch, anchor, onClose }: BoxProps & { anchor: HTMLElement; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [saved, setSaved] = useState<CustomCondition[]>([])
  const [typed, setTyped] = useState('')
  const [highlight, setHighlight] = useState<number | null>(0)
  const [step, setStep] = useState<Step | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    void api.loadLibrary().then((r) => current && r.ok && setSaved(r.library.customConditions))
    return () => {
      current = false
    }
  }, [])
  // Esc goes back from step 2, else closes; it never reaches the DM Screen's shortcuts or the Fog Edge menu.
  useEscape(() => (step ? setStep(null) : onClose()))
  // A click outside closes it; the button that opened it toggles it instead.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose()
    }
    document.addEventListener('pointerdown', onDown, true)
    return () => document.removeEventListener('pointerdown', onDown, true)
  })
  // Beside the button that opened it, else on its left, kept inside the window.
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const a = anchor.getBoundingClientRect()
    const { width, height } = box.getBoundingClientRect()
    const right = a.right + 6 + width <= window.innerWidth - 8
    box.style.left = `${Math.max(8, right ? a.right + 6 : a.left - 6 - width)}px`
    box.style.top = `${Math.max(8, Math.min(a.top, window.innerHeight - 8 - height))}px`
  })

  const entries = conditionsBoxEntries(typed, c, saved)
  const choose = (e: BoxEntry | undefined) => {
    if (!e) return
    // Choosing what is already on takes it off at once; Ctrl+Z puts it back.
    const off = e.kind === 'concentrating' ? e.on && ({ type: 'clearConcentration', combatantId: c.id } as const) : (e.kind === '5e' || e.kind === 'custom') && e.on && ({ type: 'removeCondition', conditionId: e.on } as const)
    if (off) return void dispatch(off).then((r) => (r.ok ? onClose() : setError(r.error)))
    setError(null)
    setStep({ entry: e })
  }
  const onSearchKey = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      // Else the same Enter would go on to press what step 2 focuses, and put the entry on at once.
      e.preventDefault()
      choose(entries[highlight ?? 0])
    }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setHighlight(moveHighlight(highlight, e.key === 'ArrowDown' ? 1 : -1, entries.length))
    }
  }
  useEffect(() => {
    ref.current?.querySelector('[aria-current="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [highlight])

  return (
    <div
      ref={ref}
      className="map-box conditions-box"
      role="dialog"
      aria-label={`Add a Condition to ${c.name}`}
      // Keys stay in the box, so Enter never Sends and letters never pick a tool; Ctrl+Z still undoes.
      onKeyDown={(e) => !(e.ctrlKey || e.metaKey) && e.stopPropagation()}
      // It is drawn in body but sits in the opener's React tree: a click in it must not select a Combat Tracker row.
      onClick={(e) => e.stopPropagation()}
    >
      <header className="row">
        <strong>Conditions on {c.name}</strong>
        <button className="small" aria-label="Close" title="Close (Esc)" onClick={onClose}>
          ×
        </button>
      </header>
      <ConditionChips combatant={c} dispatch={dispatch} onSetConcentrationDuration={() => setStep({ concentrationDuration: true })} />
      {step ? (
        <HowLong key={'entry' in step ? entryLabel(step.entry) : 'duration'} step={step} combatant={c} combat={combat} dispatch={dispatch} onBack={() => setStep(null)} onDone={onClose} />
      ) : (
        <>
          <input
            autoFocus
            value={typed}
            placeholder="Type a Condition or a new name"
            aria-label={`Find a Condition for ${c.name}`}
            onChange={(e) => {
              setTyped(e.target.value)
              setHighlight(0)
            }}
            onKeyDown={onSearchKey}
          />
          <ul className="conditions-box-list" aria-label="Conditions to choose from">
            {entries.map((e, i) => {
              const on = 'on' in e && !!e.on
              return (
                <li key={`${e.kind}:${entryLabel(e)}`}>
                  <button
                    tabIndex={-1}
                    className={`conditions-box-entry${i === highlight ? ' highlighted' : ''}${on ? ' on' : ''}`}
                    aria-current={i === highlight ? 'true' : undefined}
                    aria-pressed={'on' in e ? on : undefined}
                    title={on ? 'On it: choosing takes it off' : e.kind === 'custom' ? e.custom.description : undefined}
                    onClick={() => choose(e)}
                  >
                    <EntryIcon entry={e} fiveEIcons={fiveEIcons} />
                    {entryLabel(e)}
                    {on && <span aria-hidden> ✓</span>}
                  </button>
                </li>
              )
            })}
          </ul>
          {error && <p className="error">{error}</p>}
          <p className="muted small">↑↓ highlight · Enter chooses · Esc closes</p>
        </>
      )}
    </div>
  )
}

/** An entry's icon as on its chip: the 5e or Custom Condition's Condition Icon, or the Concentrating brain. */
function EntryIcon({ entry: e, fiveEIcons }: { entry: BoxEntry; fiveEIcons: DmScreenModel['fiveEIcons'] }) {
  if (e.kind === 'concentrating') return <Brain className="condition-icon-preview" aria-hidden />
  if (e.kind === '5e') return <IconPreview target={{ kind: '5e', condition: e.condition }} icon={fiveEIcons[e.condition]} />
  if (e.kind === 'custom') return <IconPreview target={{ kind: 'custom', name: e.custom.name }} icon={e.custom.icon} />
  return <span className="condition-icon-preview blank" aria-hidden />
}

/**
 * Step 2: the spell for Concentrating, then how long. "Until I take it off" is chosen until a duration field is
 * changed or clicked; tabbing past them changes nothing. Put on (or Enter) adds it and closes the box; Back returns.
 */
function HowLong({ step, combatant: c, combat, dispatch, onBack, onDone }: { step: Step; combatant: CombatantView; combat: CombatView; dispatch: Dispatch; onBack: () => void; onDone: () => void }) {
  const entry = 'entry' in step ? step.entry : null
  const was = !entry ? c.concentrating?.ends : null
  const [timed, setTimed] = useState(!!was)
  const [duration, setDuration] = useState<TurnDuration>(was ? { combatantId: was.combatantId, at: was.at, rounds: roundsUntil(combat, was) } : { combatantId: c.id, at: 'end', rounds: 1 })
  const [spell, setSpell] = useState('')
  const [error, setError] = useState<string | null>(null)
  const name = useId()
  const shown = combat.combatants.some((x) => x.id === duration.combatantId) ? duration : { ...duration, combatantId: c.id }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const ends = timed ? wholeRounds(shown) : undefined
    const r = await dispatch(entry ? putOnCommand(entry, c.id, spell, ends) : { type: 'setConcentrationDuration', combatantId: c.id, ends: ends ?? null })
    if (!r.ok) return setError(r.error)
    // A new Custom Condition is saved to the Library on first use (ADR-0025).
    if (entry?.kind === 'new') await api.addCustomCondition({ name: entry.name })
    onDone()
  }
  const focusFirst = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (entry?.kind !== 'concentrating') focusFirst.current?.focus()
  }, [])
  return (
    <form className="conditions-box-step" onSubmit={(e) => void submit(e)}>
      <strong>{entry ? entryLabel(entry) : `Concentrating: ${c.concentrating?.spell ?? 'no spell'}`}</strong>
      {entry?.kind === 'concentrating' && <input autoFocus value={spell} placeholder="Spell name (optional)" aria-label="Spell" onChange={(e) => setSpell(e.target.value)} />}
      <fieldset className="conditions-box-duration">
        <legend>How long?</legend>
        <label className="check">
          <input type="radio" name={name} checked={!timed} onChange={() => setTimed(false)} />
          Until I take it off
        </label>
        <div className="row wrap">
          <label className="check">
            <input type="radio" name={name} checked={timed} onChange={() => setTimed(true)} />
            Ends at the
          </label>
          <span className="row wrap" onPointerDown={() => setTimed(true)}>
            <TurnDurationFields
              value={shown}
              combat={combat}
              onChange={(d) => {
                setDuration(d)
                setTimed(true)
              }}
            />
          </span>
        </div>
      </fieldset>
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button ref={focusFirst} type="submit" className="primary">
          {entry ? `Put on ${c.name}` : 'Set duration'}
        </button>
        <button type="button" onClick={onBack}>
          Back
        </button>
      </div>
      <p className="muted small">Enter {entry ? 'puts it on' : 'sets it'} · Esc goes back</p>
    </form>
  )
}
