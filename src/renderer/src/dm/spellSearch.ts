// The Spell search in the Effect Marker tools' panel (ADR-0022): who casts the Spell picked, what placing it does and
// what Esc does meanwhile. Pure; the panel itself is SpellSearch in panels.tsx.
import { areaEffectOfSpell } from '../../../core/areaEffects'
import { capitalise, type Spell } from '../../../core/library'
import type { Command, CombatView, EffectKind } from '../../../core/types'
import type { PlacingEffect } from './placeEffect'
import { emptySelection, type Selection } from './selectTool'
import { isMarkerTool, type Tool } from './tools/rail'

/**
 * The Token a Spell picked in the Spell search is cast from: the selected Token if exactly one is selected, else in
 * Combat the Token whose turn it is, else none (everything follows the mouse).
 */
export function spellCaster(selection: Selection, combat: CombatView | null): string | null {
  const severalTokens = (selection.tokenIds?.length ?? 0) > 1
  if (selection.tokenId && !severalTokens) return selection.tokenId
  return combat?.combatants.find((c) => c.active)?.tokenId ?? null
}

/** What the Place Area tool places for a Spell picked in the Spell search while the Effect Marker tool `from` is active. */
export function pickSpell(spell: Spell, casterTokenId: string | null, from: EffectKind): PlacingEffect {
  return { effect: areaEffectOfSpell(spell), casterTokenId, spell: { name: spell.name, returnTo: from } }
}

/** The command that records a placed Spell in the Project's Recent Spells; null for an area from a Stat Block. */
export function recentSpellCommand(placing: PlacingEffect): Command | null {
  return placing.spell ? { type: 'addRecentSpell', name: placing.spell.name } : null
}

/**
 * A Spell's shape, size and damage type, as the Spell search and the Library list show it: such as "Cone · 15 ft · fire",
 * "Sphere · 20 ft radius" or "Line · 100 × 5 ft".
 */
export function spellSummary(spell: Spell): string {
  const shape = capitalise(spell.shape)
  const radius = spell.shape === 'sphere' || spell.shape === 'cylinder' ? ' radius' : ''
  const size = spell.shape === 'line' ? `${spell.size} × ${spell.width ?? 5} ft` : `${spell.size} ft${radius}`
  return [shape, size, spell.damageType].filter(Boolean).join(' · ')
}

/**
 * What Esc leaves: back to the Effect Marker tool a Spell was picked in, keeping the selection (the caster); else Select
 * from an Effect Marker tool, Place Token or Place Area, any other tool staying, with nothing selected.
 */
export function afterEscape(tool: Tool, placing: PlacingEffect | null, selection: Selection): { tool: Tool; selection: Selection } {
  if (tool === 'area' && placing?.spell) return { tool: placing.spell.returnTo, selection }
  return { tool: isMarkerTool(tool) || tool === 'token' || tool === 'area' ? 'select' : tool, selection: emptySelection }
}
