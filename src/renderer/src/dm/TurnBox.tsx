import { useContext, useState } from 'react'
import { Castle, Crown, Swords } from 'lucide-react'
import { useSectionsVariant } from './prototypeTurnBoxSections'
import { turnBox, type TurnBox as TurnBoxView, type TurnBoxRow } from '../../../core/turnBox'
import type { DmScreenModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { CHIP_CLASS, chipText, ConcentratingChip, endsText } from './ConditionsEditor'
import { HpBox, HpReadout, LegendaryCounter, UsedTick } from './combatControls'
import { PlaceEffectContext } from './placeEffect'
import { PlaceButtons } from './StatBlockView'

/**
 * The Turn box floating in the Map's top-right corner during Combat (ADR-0024, ADR-0033): the active Combatant at its
 * top, then its Actions and Traits and every Legendary and Lair action stacked, one line each; it scrolls inside when
 * longer than the Map leaves room for. Live, like the Combat Tracker: it is drawn from every model as it arrives.
 */
export function TurnBox({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const turn = turnBox(model)
  if (!turn) return null
  // Keyed by the turn, so an open pop-over closes when the turn changes.
  return <TurnBoxForTurn key={`${turn.round}:${turn.active.id}`} turn={turn} dispatch={dispatch} />
}

/** An open pop-over: which line, and where on the page it shows. */
interface Popover {
  key: string
  top: number
  left: number
}

/** The Turn box for one turn: the Who on top, the lines under it. */
function TurnBoxForTurn({ turn, dispatch }: { turn: TurnBoxView; dispatch: Dispatch }) {
  const [popover, setPopover] = useState<Popover | null>(null)
  const toggle = (key: string, line: HTMLElement) => {
    if (popover?.key === key) return setPopover(null)
    const rect = line.getBoundingClientRect()
    setPopover({ key, top: rect.bottom + 2, left: rect.left })
  }
  const variant = useSectionsVariant()
  // PROTOTYPE #227: the active Combatant's part, then a plain divider before the parts that apply on every turn.
  const firstShared = turn.sections.findIndex((s) => s.title === 'Legendary' || s.title === 'Lair')
  const part = (title: string) => (title === 'Legendary' ? 'legendary' : title === 'Lair' ? 'lair' : 'own')
  const icon = (title: string) => (title === 'Legendary' ? <Crown size={13} /> : title === 'Lair' ? <Castle size={13} /> : null)
  return (
    <div className={`turn-box proto-tb-${variant}`} role="region" aria-label="Turn box">
      <section className="turn-who" aria-label="Whose turn">
        <Who turn={turn} dispatch={dispatch} />
      </section>
      <div className="turn-lines" onScroll={() => setPopover(null)}>
        {turn.sections.map((section, i) => (
          <section key={section.title} className={`turn-section part-${part(section.title)}${i === firstShared && i > 0 ? ' proto-divider' : ''}`} aria-label={section.title}>
            <h4>
              {icon(section.title)}
              {section.title}
              {section.title === 'Lair' && turn.lair?.lair && (
                <UsedTick label="Used this round" name={turn.lair.name} used={turn.lair.lair.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />
              )}
            </h4>
            {section.rows.map((row, i) => (
              <Row key={i} row={row} rowKey={`${section.title}-${i}`} popover={popover} onToggle={toggle} dispatch={dispatch} />
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

function Who({ turn, dispatch }: { turn: TurnBoxView; dispatch: Dispatch }) {
  const { active: c, statBlock } = turn
  return (
    <>
      <div className="muted small">Round {turn.round}</div>
      <div className="turn-name"><Swords size={15} className="proto-who-icon" /> {c.name}</div>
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
      {open && (
        <div className="turn-popover" role="dialog" aria-label={feature.name} style={{ top: popover.top, left: popover.left }}>
          <b>{feature.name}.</b> {feature.text}
        </div>
      )}
    </div>
  )
}
