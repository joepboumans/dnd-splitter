// The Spell search in the Effect Marker tools' panel (ADR-0022): who casts the Spell picked, what placing it does and
// what Esc does meanwhile. Pure; the panel itself is SpellSearchPanel in panels.tsx.
import { areaEffectOfSpell } from '../../../core/areaEffects'
import type { Spell } from '../../../core/library'
import type { Command, CombatView, EffectKind } from '../../../core/types'
import type { PlacingEffect } from './placeEffect'
import type { Selection } from './selectTool'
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
  return { effect: areaEffectOfSpell(spell), casterTokenId, spellName: spell.name, returnTo: from }
}

/** The command that records a placed Spell in the Project's Recent Spells; null for an area from a Stat Block. */
export function recentSpellCommand(placing: PlacingEffect): Command | null {
  return placing.spellName ? { type: 'addRecentSpell', name: placing.spellName } : null
}

/** A Spell search result's shape and size, such as "Cone · 15 ft", "Sphere · 20 ft radius" or "Line · 100 × 5 ft". */
export function spellShapeText(spell: Spell): string {
  const shape = spell.shape[0].toUpperCase() + spell.shape.slice(1)
  if (spell.shape === 'line') return `${shape} · ${spell.size} × ${spell.width ?? 5} ft`
  const radius = spell.shape === 'sphere' || spell.shape === 'cylinder' ? ' radius' : ''
  return `${shape} · ${spell.size} ft${radius}`
}

/**
 * The tool Esc switches to: back to the Effect Marker tool a Spell was picked in, else Select from an Effect Marker
 * tool, Place Token or Place Area; any other tool stays.
 */
export function toolAfterEscape(tool: Tool, placing: PlacingEffect | null): Tool {
  if (tool === 'area' && placing?.returnTo) return placing.returnTo
  return isMarkerTool(tool) || tool === 'token' || tool === 'area' ? 'select' : tool
}
