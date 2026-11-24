// The detail window (ADR-0015): docked right of the Combat Tracker, it shows the selected Token, PC or Lair in full.
// Which one, and whether it floats over the Map, is decided in combatTracker.ts; this only draws it.
import { Tag, X } from 'lucide-react'
import { useState } from 'react'
import { sixSaves } from '../../../core/combat'
import type { CombatantView, CombatView, DmScreenModel, PcView, TokenChanges, TokenView } from '../../../core/types'
import type { Dispatch } from '../../../shared/api'
import { FriendlyToggle, HealthToggle, HpBox, HpField, InitiativeField, LairList, LegendaryCounter, PcColourMark, PcName, SavesLine, UsedTick } from './combatControls'
import type { DetailView } from './combatTrackerRules'
import { ConditionChips, ConditionEditor } from './ConditionsEditor'
import { ColourField } from './fields'
import { MoveToMapButton } from './MoveToMap'
import { Panel } from './Panel'
import { StatBlockView } from './StatBlockView'
import { useTokenImageUrl } from './useTokenImageUrl'

export interface DetailWindowProps {
  model: DmScreenModel
  view: DetailView
  dispatch: Dispatch
  onClose: () => void
}

/** The selected Token, PC or Lair: the controls a Combat Tracker row has no room for, then a monster's Stat Block. */
export function DetailWindow({ model, view, dispatch, onClose }: DetailWindowProps) {
  const combatant = view.combatant
  const name = view.kind === 'token' ? view.token.name : view.kind === 'pc' ? view.pc.name : view.combatant.name
  const kind = { token: '', pc: 'PC', lair: 'Lair' }[view.kind]
  return (
    <Panel
      title={
        <>
          {name} {kind && <span className="muted small">{kind}</span>} {combatant?.active && <span className="active-tag">Active</span>}
          {view.kind === 'token' && model.unsent.tokenIds.includes(view.token.id) && (
            <span className="unsent-tag" title="Players see this after your next Send">
              unsent
            </span>
          )}
        </>
      }
      label="Detail window"
      onClose={onClose}
    >
      {combatant && model.combat && <CombatantControls combat={model.combat} combatant={combatant} dispatch={dispatch} />}
      {view.kind === 'token' && <TokenDetails model={model} token={view.token} inCombat={!!combatant} dispatch={dispatch} />}
      {view.kind === 'pc' && <PcDetails model={model} pc={view.pc} inCombat={!!combatant} dispatch={dispatch} />}
      {view.kind === 'lair' && view.combatant.lair && <LairList lair={view.combatant.lair} />}
    </Panel>
  )
}

/** During Combat: initiative, health toggle, counters, Conditions with durations and "take out of combat". */
function CombatantControls({ combat, combatant: c, dispatch }: { combat: CombatView; combatant: CombatantView; dispatch: Dispatch }) {
  const [editingConditions, setEditingConditions] = useState(false)
  return (
    <div className="combatant-controls">
      <div className="row wrap">
        <label className="field-inline" title="Initiative">
          <span className="muted small">Init</span>
          <InitiativeField combatant={c} dispatch={dispatch} />
        </label>
        {c.health && <HealthToggle combatant={c} dispatch={dispatch} />}
        {c.kind === 'monster' && <FriendlyToggle name={c.name} friendly={c.friendly} onChange={(friendly) => dispatch({ type: 'setFriendly', combatantId: c.id, friendly })} />}
      </div>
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
        {c.groupId && (
          <button className="small" aria-label={`Take ${c.name} out of its Group`} title="Leave the Group: it keeps its initiative and goes right after the Group" onClick={() => dispatch({ type: 'leaveGroup', combatantId: c.id })}>
            Leave Group
          </button>
        )}
        <button className="small" aria-label={`Take ${c.name} out of combat`} title="Take out of combat" onClick={() => dispatch({ type: 'removeCombatant', combatantId: c.id })}>
          <X size={12} /> Out of combat
        </button>
      </div>
      <ConditionChips combatant={c} dispatch={dispatch} />
      {editingConditions && <ConditionEditor combatant={c} combat={combat} dispatch={dispatch} />}
    </div>
  )
}

/** Why players cannot see a Token, or null when they can (once Sent). */
function tokenHiddenReason(token: TokenView): string | null {
  if (token.hiddenFromPlayers) return 'Hidden from players'
  if (!token.visibleToPlayers) return 'Under Fog: players see it once its Area is revealed'
  return null
}

/** A Token: HP (editable in and out of Combat), name, Token Label, colour and visibility, then its Stat Block. */
function TokenDetails({ model, token, inCombat, dispatch }: { model: DmScreenModel; token: TokenView; inCombat: boolean; dispatch: Dispatch }) {
  const update = (changes: TokenChanges) => dispatch({ type: 'updateToken', tokenId: token.id, changes })
  const imageUrl = useTokenImageUrl(token.imageId)
  const reason = tokenHiddenReason(token)
  return (
    <>
      <div className="row hp-fields">
        <HpBox tokenId={token.id} name={token.name} dispatch={dispatch} />
        {(['current', 'max', 'temp'] as const).map((field) => (
          <HpField key={field} label={{ current: 'HP', max: 'Max', temp: 'Temp' }[field]} value={token.hp[field]} onCommit={(v) => dispatch({ type: 'setHp', tokenId: token.id, hp: { [field]: v } })} />
        ))}
      </div>
      <div className="token-fields">
        <label className="field">
          <span>Name</span>
          <input
            key={`name-${token.name}`}
            defaultValue={token.name}
            aria-label="Token name"
            onBlur={(e) => e.target.value.trim() && e.target.value !== token.name && update({ name: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </label>
        <label className="field" title="The short name players see on the Token">
          <span>Token Label</span>
          <input
            key={`label-${token.label}`}
            defaultValue={token.label}
            aria-label="Token Label"
            maxLength={6}
            onBlur={(e) => {
              const label = e.target.value.trim()
              if (!label) e.target.value = token.label
              else if (label !== token.label) update({ label })
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
        </label>
        <label className="field">
          <span>Colour</span>
          <ColourField value={token.colour} onCommit={(colour) => update({ colour })} />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={token.hiddenFromPlayers} onChange={(e) => update({ hiddenFromPlayers: e.target.checked })} />
        Hidden from players
      </label>
      {reason && <p className="muted small">{reason}.</p>}
      <div className="row">
        {model.combat && !inCombat && (
          <button className="primary" onClick={() => dispatch({ type: 'addToCombat', tokenIds: [token.id] })} title="Roll its initiative and put it in the turn order">
            Add to combat
          </button>
        )}
        <button className="danger" onClick={() => dispatch({ type: 'removeToken', tokenId: token.id })}>
          Delete Token
        </button>
        {model.maps.length > 1 && <MoveToMapButton model={model} tokenId={token.id} dispatch={dispatch} />}
      </div>
      <div className="token-stat-block">
        <SavesLine saves={sixSaves(token.statBlock)} />
        <StatBlockView statBlock={token.statBlock} imageUrl={imageUrl} casterTokenId={token.id} />
      </div>
    </>
  )
}

/** A PC: a name and its Turn Order Strip colour, kept in the Project between Combats. */
function PcDetails({ model, pc, inCombat, dispatch }: { model: DmScreenModel; pc: PcView; inCombat: boolean; dispatch: Dispatch }) {
  return (
    <>
      <div className="row">
        <PcColourMark pc={pc} dispatch={dispatch} />
        <label className="field">
          <span>Name</span>
          <PcName pc={pc} dispatch={dispatch} />
        </label>
        {pc.colour && (
          <button className="small" title="Back to the default PC colour on the Turn Order Strip" onClick={() => dispatch({ type: 'setPcColour', pcId: pc.id, colour: null })}>
            Default colour
          </button>
        )}
      </div>
      <div className="row">
        {model.combat && !inCombat && (
          <button className="primary" onClick={() => dispatch({ type: 'addToCombat', pcIds: [pc.id] })}>
            Add to combat
          </button>
        )}
        <button className="danger" title="Remove this PC from the Project" onClick={() => dispatch({ type: 'removePc', pcId: pc.id })}>
          Remove PC
        </button>
      </div>
    </>
  )
}
