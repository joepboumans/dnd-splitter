/**
 * Library references (#327): `[[@Name]]` in a Note names a Stat Block, Spell, Lair Actions or Condition in the Library.
 * Resolved by name without case, the first by kind order; `[[@Name (Kind)]]` picks one when names clash.
 */
import { spellCatalogue, type CatalogueSpell } from './areaEffects'
import { FIVE_E_CONDITIONS, fiveELabel, type CustomCondition } from './conditions'
import type { Spell, StatBlock } from './library'
import type { LairActions } from './libraryLairActions'

export const LIBRARY_KINDS = ['Stat Block', 'Spell', 'Lair Actions', 'Condition'] as const
export type LibraryKind = (typeof LIBRARY_KINDS)[number]

/** One item a Library reference can name; a Condition is a 5e condition or a Custom Condition. */
export type LibraryEntry =
  | { kind: 'Stat Block'; id: string; name: string; statBlock: StatBlock }
  | { kind: 'Spell'; id: string; name: string; spell: CatalogueSpell }
  | { kind: 'Lair Actions'; id: string; name: string; lairActions: LairActions }
  | { kind: 'Condition'; id: string; name: string; custom: boolean; description?: string }

/** Every item a Library reference can name, in kind order; Spells as the Library drawer lists them, the built-in SRD 5.1 ones included. */
export function libraryEntries(library: { statBlocks: readonly StatBlock[]; spells: readonly Spell[]; lairActions: readonly LairActions[]; customConditions: readonly CustomCondition[] }): LibraryEntry[] {
  return [
    ...library.statBlocks.map((statBlock): LibraryEntry => ({ kind: 'Stat Block', id: statBlock.id, name: statBlock.name, statBlock })),
    ...spellCatalogue(library.spells).map((spell): LibraryEntry => ({ kind: 'Spell', id: spell.id, name: spell.name, spell })),
    ...library.lairActions.map((lairActions): LibraryEntry => ({ kind: 'Lair Actions', id: lairActions.id, name: lairActions.name, lairActions })),
    ...FIVE_E_CONDITIONS.map((c): LibraryEntry => ({ kind: 'Condition', id: c, name: fiveELabel(c), custom: false })),
    ...library.customConditions.map((c): LibraryEntry => ({ kind: 'Condition', id: c.name, name: c.name, custom: true, ...(c.description ? { description: c.description } : {}) })),
  ]
}

const KIND_SUFFIX = new RegExp(`^(.*) \\((${LIBRARY_KINDS.join('|')})\\)$`, 'i')

/** The item `target` (the text after `[[@`) names, or null when it is not in the Library. */
export function resolveLibraryRef(target: string, entries: readonly LibraryEntry[]): LibraryEntry | null {
  const name = target.trim().toLowerCase()
  const byName = entries.find((e) => e.name.toLowerCase() === name)
  if (byName) return byName
  const m = KIND_SUFFIX.exec(target.trim())
  return (m && entries.find((e) => e.name.toLowerCase() === m[1].toLowerCase() && e.kind.toLowerCase() === m[2].toLowerCase())) || null
}

/** What goes after `[[@` for `entry`: its name, or "Name (Kind)" when an item of another kind shares the name. */
export function libraryRefName(entry: LibraryEntry, entries: readonly LibraryEntry[]): string {
  const clash = entries.some((e) => e.kind !== entry.kind && e.name.toLowerCase() === entry.name.toLowerCase())
  return clash ? `${entry.name} (${entry.kind})` : entry.name
}
