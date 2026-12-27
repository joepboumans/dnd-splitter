// The Conditions box: one floating box, opened from the Details' + Condition… or a Combat Tracker row's +, that
// puts Conditions and Concentrating on a Combatant. Step 1 picks from one searchable list (see conditionsBoxList.ts);
// step 2 asks how long, and for Concentrating the spell. What a Condition does is unchanged; only the controls moved.
import { BrainIcon, CheckIcon, XIcon } from '@phosphor-icons/react'
import { useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { CustomCondition } from '../../../core/conditions'
import type { CombatantView, CombatView, DmViewModel, TurnDuration } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { api } from '../api'
import { LibraryChangedContext } from './placeEffect'
import { IconPreview } from './ConditionIconPreview'
import { ConditionChips } from './ConditionsEditor'
import { conditionsBoxEntries, entryLabel, moveHighlight, putOnCommand, takeOffCommand, type BoxEntry } from './conditionsBoxList'
import { useEscape } from './dialogs'
import { roundsUntil, TurnDurationFields, wholeRounds } from './TurnDurationFields'

interface BoxProps {
  combatant: CombatantView
  combat: CombatView
  fiveEIcons: DmViewModel['fiveEIcons']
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
  const close = useCallback(() => {
    setOpen(false)
    button.current?.focus()
  }, [])
  return (
    <>
      <button ref={button} className={className} aria-label={iconOnly ? title : undefined} title={title} aria-expanded={open}
        // Opening the box must not also select a Combat Tracker row and open its Details.
        onClick={(e) => {
          e.stopPropagation()
          setOpen(!open)
        }}
      >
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
  // Esc goes back from step 2, else closes; it never reaches the DM View's shortcuts or the Fog Edge menu.
  useEscape(() => (step ? setStep(null) : onClose()))
  // A click outside closes it; the button that opened it toggles it instead. It is placed once, beside that button, so
  // it closes too when whatever holds the button scrolls (the Combat Tracker, the Details) and the button moves.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!ref.current?.contains(t) && !anchor.contains(t)) onClose()
    }
    const onScroll = (e: Event) => (e.target as Node).contains(anchor) && onClose()
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('scroll', onScroll, true)
    }
  }, [anchor, onClose])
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
    // Choosing what is already on takes it off at once; Ctrl+Z puts it back. Concentrating goes to step 2 instead, to replace the mark.
    const off = takeOffCommand(e)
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
    ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [highlight])
  const list = useId()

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
        <button className="icon small" aria-label="Close" title="Close (Esc)" onClick={onClose}>
          <XIcon size={14} />
        </button>
      </header>
      <ConditionChips combatant={c} dispatch={dispatch} onSetConcentrationDuration={() => setStep({ concentrationDuration: true })} />
      {step ? (
        <HowLong
          key={'entry' in step ? entryLabel(step.entry) : 'duration'}
          step={step}
          combatant={c}
          combat={combat}
          dispatch={dispatch}
          onBack={() => setStep(null)}
          onDone={onClose}
          onNotSaved={(e) => {
            // It is on the Combatant, but not in the Library: say so in step 1 rather than close.
            setError(e)
            setStep(null)
          }}
        />
      ) : (
        <>
          <input
            autoFocus
            role="combobox"
            aria-expanded
            aria-controls={list}
            aria-activedescendant={highlight === null || !entries[highlight] ? undefined : `${list}-${highlight}`}
            aria-autocomplete="list"
            value={typed}
            placeholder="Type a Condition or a new name"
            aria-label={`Find a Condition for ${c.name}`}
            onChange={(e) => {
              setTyped(e.target.value)
              setHighlight(0)
            }}
            onKeyDown={onSearchKey}
          />
          <ul id={list} className="conditions-box-list" role="listbox" aria-label="Conditions to choose from">
            {entries.map((e, i) => {
              const on = !!e.on
              return (
                <li
                  key={`${e.kind}:${entryLabel(e)}`}
                  id={`${list}-${i}`}
                  role="option"
                  className={`conditions-box-entry${i === highlight ? ' highlighted' : ''}${on ? ' on' : ''}`}
                  aria-selected={i === highlight}
                  aria-checked={e.kind === 'new' ? undefined : on}
                  title={on ? (e.kind === 'concentrating' ? 'On it: choosing replaces it' : 'On it: choosing takes it off') : e.kind === 'custom' ? e.custom.description : undefined}
                  onClick={() => choose(e)}
                >
                  <EntryIcon entry={e} fiveEIcons={fiveEIcons} />
                  {entryLabel(e)}
                  {on && <CheckIcon size={14} />}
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
function EntryIcon({ entry: e, fiveEIcons }: { entry: BoxEntry; fiveEIcons: DmViewModel['fiveEIcons'] }) {
  if (e.kind === 'concentrating') return <BrainIcon className="condition-icon-preview" aria-hidden />
  if (e.kind === '5e') return <IconPreview target={{ kind: '5e', condition: e.condition }} icon={fiveEIcons[e.condition]} />
  if (e.kind === 'custom') return <IconPreview target={{ kind: 'custom', name: e.custom.name }} icon={e.custom.icon} />
  return <span className="condition-icon-preview blank" aria-hidden />
}

/**
 * Step 2: the spell for Concentrating, then how long. "Until I take it off" is chosen until a duration field is
 * changed or clicked; tabbing past them changes nothing. Put on (or Enter) adds it and closes the box; Back returns.
 */
function HowLong({ step, combatant: c, combat, dispatch, onBack, onDone, onNotSaved }: { step: Step; combatant: CombatantView; combat: CombatView; dispatch: Dispatch; onBack: () => void; onDone: () => void; onNotSaved: (error: string) => void }) {
  const libraryChanged = useContext(LibraryChangedContext)
  const entry = 'entry' in step ? step.entry : null
  const was = !entry ? c.concentrating?.ends : null
  const [timed, setTimed] = useState(!!was)
  const [duration, setDuration] = useState<TurnDuration>(was ? { combatantId: was.combatantId, at: was.at, rounds: roundsUntil(combat, was) } : { combatantId: c.id, at: 'end', rounds: 1 })
  // The spell for Concentrating, the description of a new Custom Condition.
  const [detail, setDetail] = useState('')
  const [error, setError] = useState<string | null>(null)
  const name = useId()
  const shown = combat.combatants.some((x) => x.id === duration.combatantId) ? duration : { ...duration, combatantId: c.id }
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const ends = timed ? wholeRounds(shown) : undefined
    const command = entry ? putOnCommand(entry, c.id, detail, ends) : ({ type: 'setConcentrationDuration', combatantId: c.id, ends: ends ?? null } as const)
    const r = await dispatch(command)
    if (!r.ok) return setError(r.error)
    // A new Custom Condition is saved to the Library on first use (ADR-0025).
    if (entry?.kind === 'new' && 'custom' in command && command.custom) {
      const saved = await api.library({ type: 'addCustomCondition', entry: command.custom })
      if (!saved.ok) return onNotSaved(`On ${c.name}, but not saved to the Library: ${saved.error}`)
      libraryChanged(saved.library)
    }
    onDone()
  }
  const focusFirst = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (entry?.kind !== 'concentrating' && entry?.kind !== 'new') focusFirst.current?.focus()
  }, [])
  return (
    <form className="conditions-box-step" onSubmit={(e) => void submit(e)}>
      <strong>{entry ? entryLabel(entry) : `Concentrating: ${c.concentrating?.spell ?? 'no spell'}`}</strong>
      {entry?.kind === 'concentrating' && c.concentrating && <p className="muted small">Replaces its Concentrating mark.</p>}
      {entry?.kind === 'concentrating' && <input autoFocus value={detail} placeholder="Spell name (optional)" aria-label="Spell" onChange={(e) => setDetail(e.target.value)} />}
      {entry?.kind === 'new' && <input autoFocus value={detail} placeholder="Description (optional)" aria-label="Description" onChange={(e) => setDetail(e.target.value)} />}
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
