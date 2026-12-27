import type { ReactNode } from 'react'
import { XIcon } from '@phosphor-icons/react'
import type { CombatantView } from '../../../core/types'
import type { CombatTab } from './combatTabs'
import { WHO_ICONS } from './TurnBox'

/** The turn's tab and the Details' under the Combat Tracker, during Combat while something with Details is selected (#391). */
export function CombatTabBar({ open, active, selected, onPick, onDeselect }: { open: CombatTab; active: CombatantView; selected: string; onPick: (tab: CombatTab) => void; onDeselect: () => void }) {
  const Icon = WHO_ICONS[active.kind]
  const tab = (which: CombatTab, title: string, name: string, icon?: ReactNode, close?: ReactNode) => (
    <span className={`combat-tab${open === which ? ' open' : ''}`} role="presentation">
      <button type="button" role="tab" aria-selected={open === which} title={title} onClick={() => onPick(which)}>
        {icon}
        <span className="combat-tab-name">{name}</span>
      </button>
      {close}
    </span>
  )
  return (
    <div className="combat-tabs" role="tablist" aria-label="Turn and Details">
      {tab('turn', `Whose turn it is: ${active.name}`, active.name, <Icon size={13} />)}
      {tab(
        'details',
        `Selected: ${selected}`,
        selected,
        null,
        <button type="button" className="combat-tab-close" onClick={onDeselect} title="Clear the selection (Esc)" aria-label="Clear selection">
          <XIcon size={12} />
        </button>,
      )}
    </div>
  )
}
