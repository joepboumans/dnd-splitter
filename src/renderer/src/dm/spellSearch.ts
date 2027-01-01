// The Spell search in the Vault's Spells section (ADR-0022, ADR-0031): who casts the Spell picked and what placing
// it does. Pure; the section itself is in Vault.tsx.
import { areaEffectOfSpell, hasArea, type WithArea } from '../../../core/areaEffects'
import { capitalise, type Spell } from '../../../core/library'
import type { SpellFields } from '../../../core/spellDraft'
import type { SpellDetails } from '../../../core/spellWording'
import type { Command, CombatView } from '../../../core/types'
import { levelName } from './characterSheetParts'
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
 * What the Place Area tool places for a spell on the Character Sheet of the PC `casterPcId` (#441), as that PC casts it. Never from a Token,
 * whichever is selected or has its turn, and never one of the Recent Spells, which are the Spell search's.
 */
export function pickSheetSpell(spell: WithArea<Spell>, casterPcId: string, from: Tool): PlacingEffect {
  return { effect: areaEffectOfSpell(spell), casterTokenId: null, casterPcId, returnTo: from }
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

/** A Spell's shape and size, such as "Cone · 15 ft", "Sphere · 20 ft radius" or "Line · 100 × 5 ft". */
function areaSummary({ shape, size, width }: WithArea<SpellFields>): string {
  const radius = shape === 'sphere' || shape === 'cylinder' ? ' radius' : ''
  return `${capitalise(shape)} · ${shape === 'line' ? `${size} × ${width ?? 5} ft` : `${size} ft${radius}`}`
}

/**
 * What a Spell is in short, as its card and Search all show it: its level, area and damage type, such as
 * "3rd level · Sphere · 20 ft radius · fire" or "Cantrip · No area". `level` words the level: its row in the Vault has less room.
 */
export const spellSummary = (spell: Spell, level?: (level: number) => string): string => summaryWith('No area', spell, level)

/** The same for players, in a Handout. That a Spell has no area says only that the DM can't place it, so it is left out; empty when nothing else is known. */
export const spellSummaryForPlayers = (spell: Spell): string => summaryWith('', spell)

const summaryWith = (noArea: string, spell: Spell, level: (level: number) => string = levelName): string =>
  [spell.level === undefined ? '' : level(spell.level), hasArea(spell) ? areaSummary(spell) : noArea, spell.damageType].filter(Boolean).join(' · ')

/** What a Spell is before it is in the Library: its level, casting time, range and area, such as "3rd level · 1 action · 150 ft · Sphere · 20 ft radius · fire". */
export const spellInShort = (spell: SpellFields): string =>
  [spell.level === undefined ? '' : levelName(spell.level), spell.castingTime, spell.range, hasArea(spell) && areaSummary(spell), spell.damageType].filter(Boolean).join(' · ')

/** The details of a spell that have a line each, in order, with what it is called. */
export const SPELL_LINES = [['Casting time', 'castingTime'], ['Range', 'range'], ['Save', 'save'], ['Duration', 'duration']] as const

/** What one of those lines says, the duration with its concentration; nothing for what is not known. */
export const spellLine = (details: SpellDetails, detail: (typeof SPELL_LINES)[number][1]): string | undefined =>
  detail === 'duration' ? [details.duration, details.concentration && 'Concentration'].filter(Boolean).join(' · ') : details[detail]

/** The lines of a Spell; those not known are left out. */
export function spellLines(spell: Spell): [label: string, value: string][] {
  return SPELL_LINES.flatMap(([label, detail]) => {
    const value = spellLine(spell, detail)
    return value ? [[label, value]] : []
  })
}
