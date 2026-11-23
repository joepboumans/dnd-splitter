import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { turnBanner, type TurnBanner as Banner, type TurnBannerRow } from '../../../core/turnBanner'
import type { DmScreenModel } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { Brain } from 'lucide-react'
import { chipText, concentrationText, concentrationTitle, endsText } from './ConditionsEditor'
import { HpBox, HpReadout, LegendaryCounter, UsedTick } from './combatControls'
import { PlaceEffectContext } from './placeEffect'
import { PlaceButtons } from './StatBlockView'

/** One row's height, sub-headings included; a section's heading takes one too. Matches styles.css. */
const ROW_PX = 22
/** A section's padding, top and bottom together. Matches styles.css. */
const SECTION_PADDING_PX = 12
/** The Who column's min-height in styles.css, before it is first measured. */
const MIN_HEIGHT_PX = 88

/**
 * The Turn banner above the Map during Combat (ADR-0024): the active Combatant in the Who column, then its Actions and
 * Traits and every Legendary and Lair action. Each section fills as many rows as fit in the Who column's height, then
 * flows into a new column to the right; the banner scrolls sideways, never growing taller. Live, like the Combat
 * Tracker: it is drawn from every model as it arrives.
 */
export function TurnBanner({ model, dispatch }: { model: DmScreenModel; dispatch: Dispatch }) {
  const banner = turnBanner(model)
  if (!banner) return null
  // Keyed by the turn, so an open pop-over closes when the turn changes.
  return <TurnBannerOf key={`${banner.round}:${banner.active.id}`} banner={banner} dispatch={dispatch} />
}

/** An open pop-over: which line, and where on the page it shows. */
interface Popover {
  key: string
  top: number
  left: number
}

function TurnBannerOf({ banner, dispatch }: { banner: Banner; dispatch: Dispatch }) {
  const whoRef = useRef<HTMLElement>(null)
  const [height, setHeight] = useState(MIN_HEIGHT_PX)
  const [popover, setPopover] = useState<Popover | null>(null)
  useLayoutEffect(() => {
    const who = whoRef.current
    if (!who) return
    const observer = new ResizeObserver(() => setHeight(who.offsetHeight))
    observer.observe(who)
    return () => observer.disconnect()
  }, [])
  const rowsPerColumn = Math.max(1, Math.floor((height - SECTION_PADDING_PX) / ROW_PX) - 1)
  const toggle = (key: string, line: HTMLElement) => {
    if (popover?.key === key) return setPopover(null)
    const rect = line.getBoundingClientRect()
    setPopover({ key, top: rect.bottom + 2, left: rect.left })
  }
  return (
    <div className="turn-banner" role="region" aria-label="Turn banner" onScroll={() => setPopover(null)}>
      <section className="turn-who" ref={whoRef} aria-label="Whose turn">
        <Who banner={banner} dispatch={dispatch} />
      </section>
      {banner.sections.map((section) => (
        <section key={section.title} className="turn-section" aria-label={section.title}>
          <h4>
            {section.title}
            {section.title === 'Lair' && banner.lair?.lair && (
              <UsedTick label="Used this round" name={banner.lair.name} used={banner.lair.lair.used} onChange={(used) => dispatch({ type: 'setLairUsed', used })} />
            )}
          </h4>
          <div className="turn-flow" style={{ gridTemplateRows: `repeat(${rowsPerColumn}, ${ROW_PX}px)` }}>
            {section.rows.map((row, i) => (
              <Row key={i} row={row} rowKey={`${section.title}-${i}`} popover={popover} onToggle={toggle} dispatch={dispatch} />
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}

function Who({ banner, dispatch }: { banner: Banner; dispatch: Dispatch }) {
  const { active: c, statBlock } = banner
  return (
    <>
      <div className="muted small">Round {banner.round}</div>
      <div className="turn-name">{c.name}</div>
      {c.kind === 'monster' && (
        <>
          <div className="turn-stats">
            {statBlock && <span>AC {statBlock.ac}</span>}
            {c.hp && <HpReadout hp={c.hp} />}
            {c.tokenId && <HpBox tokenId={c.tokenId} name={c.name} dispatch={dispatch} />}
          </div>
        </>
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
      {(banner.conditions.length > 0 || c.concentrating) && (
        <ul className="condition-chips turn-conditions" aria-label="Conditions this turn">
          {c.concentrating && (
            <li className="condition-chip concentrating" title={concentrationTitle(c.concentrating)}>
              <Brain size={10} aria-hidden />
              {concentrationText(c.concentrating)}
            </li>
          )}
          {banner.conditions.map(({ condition: k, bearer, endsThisTurn }) => (
            <li
              key={k.id}
              className={`condition-chip ${k.kind === 'tag' ? 'tag' : 'five-e'}${endsThisTurn ? ' ends-this-turn' : ''}`}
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
  row: TurnBannerRow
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
