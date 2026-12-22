// The Spell search in the Library drawer's Spells tab (ADR-0022, ADR-0031): who casts the Spell picked, what placing it
// does and what Esc does meanwhile. Pure; the tab itself is LibrarySpellsTab.
import { areaEffectOfSpell } from '../../../core/areaEffects'
import { capitalise, type Spell } from '../../../core/library'
import type { Command, CombatView } from '../../../core/types'
import type { PlacingEffect } from './placeEffect'
import { emptySelection, selectedTokenIds, type Selection } from './selectTool'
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

/** What the Place Area tool places for a Spell picked in the Spell search while the tool `from` is active. */
export function pickSpell(spell: Spell, casterTokenId: string | null, from: Tool): PlacingEffect {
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
 * What Esc leaves: back to the tool a Spell was picked in, keeping the selection (the caster); else Select
 * from an Effect Marker tool, Place Token, Place Area, Map Pieces, Calibrate, the Ping or the
 * Ruler tool, any other tool staying, with nothing selected.
 */
export function afterEscape(tool: Tool, placing: PlacingEffect | null, selection: Selection): { tool: Tool; selection: Selection } {
  if (tool === 'area' && placing?.spell) return { tool: placing.spell.returnTo, selection }
  return { tool: isMarkerTool(tool) || tool === 'token' || tool === 'area' || tool === 'pieces' || tool === 'calibrate' || tool === 'ping' || tool === 'ruler' ? 'select' : tool, selection: emptySelection }
}

/**
 * Whether Esc, going from tool `from` to `to` with nothing in progress, takes the Ruler off: only when it leaves no tool
 * and clears no other selection. A Map Piece does not count: outside its own tools its selection does not show.
 */
export function escapeClearsRuler(from: Tool, to: Tool, selection: Selection): boolean {
  const { areaIds, markerId, pcId, combatantId } = selection
  return from === to && !(areaIds.length || markerId || selectedTokenIds(selection).length || pcId || combatantId)
}
