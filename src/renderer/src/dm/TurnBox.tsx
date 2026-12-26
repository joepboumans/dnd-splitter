import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { CastleTurretIcon, CrownIcon, SwordIcon, UserIcon } from '@phosphor-icons/react'
import { turnBox, type TurnBox as TurnBoxView, type TurnBoxRow, type TurnBoxSection } from '../../../core/turnBox'
import type { CombatantView, DmViewModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { CombatOptionsView } from './CombatOptionsView'
import { CHIP_CLASS, chipText, ConcentratingChip, endsText } from './ConditionsEditor'
import { HpBox, HpReadout, LegendaryCounter, UsedTick } from './combatControls'
import { usePopoverEscape } from './dialogs'
import type { InterfaceIcon } from './keptLucideIcons'
import { PlaceEffectContext } from './placeEffect'
import { PlaceButtons } from './StatBlockView'

/**
 * The Turn box under the Combat Tracker during Combat, while nothing with Details is selected (ADR-0024, ADR-0038): the active Combatant at its
 * top, then its Actions and Traits (a PC's Combat options, when it has a Character Sheet) and every Legendary and Lair action stacked, one line each; it scrolls inside when
 * longer than the Combat column leaves room for. The active Combatant's part (Who, Actions, Traits, Combat options) reads as one accent card;
 * Legendary and Lair, which apply on every turn, follow a divider under heading bars in their own colour (#227). Live,
 * like the Combat Tracker: it is drawn from every model as it arrives.
 */
export function TurnBox({ model, dispatch }: { model: DmViewModel; dispatch: Dispatch }) {
  const turn = turnBox(model)
  if (!turn) return null
  // Keyed by the turn, so an open pop-over closes when the turn changes.
  return <TurnBoxForTurn key={`${turn.round}:${turn.active.id}`} turn={turn} dispatch={dispatch} />
}

/** Each section's class, which styles it, and its heading's icon. */
const SECTIONS: Record<TurnBoxSection['title'], { className: string; Icon?: InterfaceIcon }> = {
  Actions: { className: 'actions' },
  Traits: { className: 'traits' },
  Legendary: { className: 'legendary', Icon: CrownIcon },
  Lair: { className: 'lair', Icon: CastleTurretIcon },
}

/** The Who's icon, as in the Combat Tracker's rows. */
const WHO_ICONS: Record<CombatantView['kind'], InterfaceIcon> = { monster: SwordIcon, pc: UserIcon, lair: CastleTurretIcon }

/** An open pop-over: which line, and where on the page that is. */
interface Popover {
  key: string
  line: DOMRect
}

/** The Turn box for one turn: the Who on top, the lines under it. */
function TurnBoxForTurn({ turn, dispatch }: { turn: TurnBoxView; dispatch: Dispatch }) {
  const [popover, setPopover] = useState<Popover | null>(null)
  usePopoverEscape(() => setPopover(null), popover !== null)
  const toggle = (key: string, line: HTMLElement) => {
    if (popover?.key === key) return setPopover(null)
    setPopover({ key, line: line.getBoundingClientRect() })
  }
  return (
    <div className="turn-box" role="region" aria-label="Turn box">
      <section className={`turn-who ${turn.active.kind}`} aria-label="Whose turn">
        <Who turn={turn} dispatch={dispatch} />
      </section>
      <div className="turn-lines" onScroll={() => setPopover(null)}>
        {turn.pc?.sheet && (
          // A spell opening here moves the lines below, so a line's full text closes first.
          <div className="turn-options" onClick={() => setPopover(null)}>
            <CombatOptionsView pc={turn.pc} combatant={turn.active} dispatch={dispatch} label={`Combat options on ${turn.pc.name}’s turn`} />
          </div>
        )}
        {turn.sections.map((section) => {
          const { className, Icon } = SECTIONS[section.title]
          return (
            <section key={section.title} className={`turn-section ${className}`} aria-label={section.title}>
              <h4>
                {Icon && <Icon size={13} />}
                {section.title}
                {section.title === 'Lair' && turn.lair?.lair && (
                  <UsedTick label="Used this round" name={turn.lair.name} used={turn.lair.lair.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />
                )}
              </h4>
              {section.rows.map((row, i) => (
                <Row key={i} row={row} rowKey={`${section.title}-${i}`} popover={popover} onToggle={toggle} dispatch={dispatch} />
              ))}
            </section>
          )
        })}
      </div>
    </div>
  )
}

function Who({ turn, dispatch }: { turn: TurnBoxView; dispatch: Dispatch }) {
  const { active: c, statBlock } = turn
  const Icon = WHO_ICONS[c.kind]
  return (
    <>
      <div className="muted small">Round {turn.round}</div>
      <div className="turn-name">
        <Icon size={15} />
        {c.name}
      </div>
      {c.kind === 'monster' && (
        <div className="turn-stats">
          {statBlock && <span>AC {statBlock.ac}</span>}
          {c.hp && <HpReadout hp={c.hp} />}
          {c.tokenId && <HpBox tokenId={c.tokenId} name={c.name} dispatch={dispatch} />}
        </div>
      )}
      {c.kind === 'pc' && <div className="muted small">PC's turn</div>}
      {c.kind === 'lair' && <div className="muted small">Lair's turn</div>}
      {/* Every monster and PC has a reaction to tick; the Lair none. */}
      {(statBlock || c.reactionUsed !== null) && (
        <div className="turn-stats">
          {statBlock && <span className="muted small">{statBlock.speed}</span>}
          {c.reactionUsed !== null && <UsedTick label="Reaction used" name={c.name} used={c.reactionUsed} onChange={(used) => dispatch({ type: 'setReactionUsed', combatantId: c.id, used })} />}
        </div>
      )}
      {(turn.conditions.length > 0 || c.concentrating) && (
        <ul className="condition-chips turn-conditions" aria-label="Conditions this turn">
          {c.concentrating && <ConcentratingChip mark={c.concentrating} name={c.name} />}
          {turn.conditions.map(({ condition: k, bearer, endsThisTurn }) => (
            <li
              key={k.id}
              className={`condition-chip ${CHIP_CLASS[k.kind]}${endsThisTurn ? ' ends-this-turn' : ''}`}
              title={endsThisTurn ? `Ends at the ${k.ends!.at} of this turn` : k.ends ? `${k.label}, ${endsText(k.ends)}` : undefined}
            >
              {chipText(k)}
              {bearer.id !== c.id && ` on ${bearer.name}`}
              {endsThisTurn && <span className="condition-ends"> · ends at {k.ends!.at} of turn</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

function Row({
  row,
  rowKey,
  popover,
  onToggle,
  dispatch,
}: {
  row: TurnBoxRow
  rowKey: string
  popover: Popover | null
  onToggle: (key: string, line: HTMLElement) => void
  dispatch: Dispatch
}) {
  const place = useContext(PlaceEffectContext)
  if (row.kind === 'heading') return <div className="turn-sub">{row.label}</div>
  if (row.kind === 'legendary') {
    const c = row.combatant
    return (
      <div className={`turn-sub${row.dimmed ? ' own-turn' : ''}`} title={row.dimmed ? "Its own turn: legendary actions are taken at the end of other Combatants' turns" : undefined}>
        {c.name} {c.legendary && <LegendaryCounter combatant={c} legendary={c.legendary} dispatch={dispatch} />}
      </div>
    )
  }
  const { feature, summary, casterTokenId } = row
  const open = popover?.key === rowKey
  return (
    <div className={`turn-line${row.dimmed ? ' own-turn' : ''}`} onClick={(e) => onToggle(rowKey, e.currentTarget)}>
      {place && <PlaceButtons feature={feature} onPlace={(effect) => place(effect, casterTokenId)} />}
      <button type="button" className="turn-line-text" aria-expanded={open} title={`${feature.name}: click for its full text`}>
        <b>{feature.name}</b> <span className="muted">{summary}</span>
      </button>
      {open && <FullText line={popover.line} name={feature.name} text={feature.text} />}
    </div>
  )
}

/** A line's full text: under the line, or above it where there is more room, and scrolling where it is longer than that. */
function FullText({ line, name, text }: { line: DOMRect; name: string; text: string }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const { style, offsetHeight } = ref.current!
    const [above, below] = [line.top - 10, window.innerHeight - line.bottom - 10]
    if (offsetHeight <= below || below >= above) style.top = `${line.bottom + 2}px`
    else style.bottom = `${window.innerHeight - line.top + 2}px`
    style.maxHeight = `${Math.max(above, below)}px`
  }, [line])
  return (
    <div ref={ref} className="turn-popover" role="dialog" aria-label={name} style={{ left: line.left }}>
      <b>{name}.</b> {text}
    </div>
  )
}
