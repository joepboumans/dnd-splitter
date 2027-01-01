// The Spell search in the Vault's Spells section (ADR-0022, ADR-0031): who casts the Spell picked and what placing
// it does. Pure; the section itself is in Vault.tsx.
import { type AreaEffect, areaEffectOfSpell, hasArea, type WithArea } from '../../../core/areaEffects'
import { capitalise, type Spell } from '../../../core/library'
import type { Command, CombatView } from '../../../core/types'
import type { PlacingEffect } from './placeEffect'
import type { Selection } from './selectTool'
import type { Tool } from './tools/rail'

/**
 * The Token a Spell picked in the Spell search is cast from: the selected Token if exactly one is selected, else in
 * Combat the Token whose turn it is, else none (everything follows the mouse).
 */
export function spellCaster(selection: Selection, combat: CombatView | null): string | null {
  const severalTokens = (selection.tokenIds?.length ?? 0) > 1
  if (selection.tokenId && !severalTokens) return selection.tokenId
  return combat?.combatants.find((c) => c.active)?.tokenId ?? null
}

/** What the Place Area tool places for a Spell picked in the Spell search while the tool `from` is active. */
export function pickSpell(spell: WithArea<Spell>, casterTokenId: string | null, from: Tool): PlacingEffect {
  return { effect: areaEffectOfSpell(spell), casterTokenId, returnTo: from, recentSpell: spell.name }
}

/**
 * What the Place Area tool places for a spell on the Character Sheet of the PC `casterPcId` (#441). Never from a Token,
 * whichever is selected or has its turn, and never one of the Recent Spells, which are the Spell search's. It needs concentration when the Spell or the sheet (`onSheet`) says so: a Library Spell may not have
 * it ticked.
 */
export function pickSheetSpell(spell: WithArea<Spell>, casterPcId: string, from: Tool, onSheet: AreaEffect['concentration'] | null = null): PlacingEffect {
  const effect = areaEffectOfSpell(spell)
  return { effect: effect.concentration || !onSheet ? effect : { ...effect, concentration: onSheet }, casterTokenId: null, casterPcId, returnTo: from }
}

/**
 * The tool Esc goes back to for a Spell picked now: the active one, or while placing already, the one before that.
 * Select while placing a Stat Block or pinning a Note, as picking the Spell ends that and leaves the tool nothing to place.
 */
export function toolBeforePlacing(tool: Tool, placing: PlacingEffect | null): Tool {
  if (tool === 'token' || tool === 'notePin') return 'select'
  return tool === 'area' ? (placing?.returnTo ?? 'select') : tool
}

/** The command that records a placed Spell in the Project's Recent Spells; null for an area from a Stat Block or a Character Sheet. */
export function recentSpellCommand(placing: PlacingEffect): Command | null {
  return placing.recentSpell ? { type: 'addRecentSpell', name: placing.recentSpell } : null
}

/**
 * A Spell's shape, size and damage type, as its row in the Vault and its card show it: such as "Cone · 15 ft · fire",
 * "Sphere · 20 ft radius", "Line · 100 × 5 ft" or "No area · fire".
 */
export function spellSummary(spell: Spell): string {
  if (!hasArea(spell)) return ['No area', spell.damageType].filter(Boolean).join(' · ')
  const shape = capitalise(spell.shape)
  const radius = spell.shape === 'sphere' || spell.shape === 'cylinder' ? ' radius' : ''
  const size = spell.shape === 'line' ? `${spell.size} × ${spell.width ?? 5} ft` : `${spell.size} ft${radius}`
  return [shape, size, spell.damageType].filter(Boolean).join(' · ')
}
