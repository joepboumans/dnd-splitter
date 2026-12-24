// Which Spell a spell on a Character Sheet is (#441), so the DM can place it from the Combat options. Pure.
import type { SheetSpell } from './characterSheet'
import type { Spell } from './library'
import { spellKey } from './spells'

/**
 * The Spell in `catalogue` (`spellCatalogue`) with the sheet spell's key as its name, else with its printed name without
 * "(R)", else with its key without the ending that tells versions apart ("arcane weapon-uaa3"); null when there is none.
 * Of Library Spells that share the name, the first in the Library, as for a Stat Block's Spellcasting.
 */
export function matchingSpell<T extends Spell>({ name, key }: Pick<SheetSpell, 'name' | 'key'>, catalogue: readonly T[]): T | null {
  for (const wanted of [key, name.replace(/\(R\)\s*$/i, ''), key?.replace(/-[^\s-]+$/, '')]) {
    const found = wanted && catalogue.find((spell) => spellKey(spell.name) === spellKey(wanted))
    if (found) return found
  }
  return null
}
