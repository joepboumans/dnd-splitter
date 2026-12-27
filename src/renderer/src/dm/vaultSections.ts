// The Vault (GLOSSARY, ADR-0038, #396): what each of its sections lists, and where it first opens. Pure; Vault.tsx draws
// it, and useItemWindows holds it beside the Item windows, which it is stacked with.
import type { Spell } from '../../../core/library'
import { LIBRARY_KINDS, type LibraryEntry, type LibraryKind } from '../../../core/libraryRefs'
import { spellKey, spellTitle } from '../../../core/spells'
import type { Rect } from '../../../core/types'
import type { FloatRect } from '../../../shared/notesPane'
import { MARGIN } from './hotbarPlace'
import { spellSummary } from './spellSearch'
import { SIZE_NAMES } from './StatBlockView'

export const VAULT_SECTIONS = ['All', ...LIBRARY_KINDS] as const
export type VaultSection = (typeof VAULT_SECTIONS)[number]

/** What a kind's section and its heading are called. */
export const SECTION_NAMES: Record<VaultSection, string> = { All: 'All', 'Stat Block': 'Stat Blocks', Spell: 'Spells', 'Lair Actions': 'Lair Actions', Condition: 'Conditions' }

/** The Vault's window. Closed, it keeps its section and place for the next time. */
export interface VaultWindow {
  open: boolean
  /** Only its title bar shows (#400). `box` keeps the size it unfolds to. */
  folded: boolean
  section: VaultSection
  /** Its place and size as the DM left it; null until it first opens. */
  box: FloatRect | null
  /** Its place in the stack of the Item windows (`ItemWindow.z`). */
  z: number
}

export const CLOSED_VAULT: VaultWindow = { open: false, folded: false, section: 'All', box: null, z: 0 }

/** The least it can be used at. */
export const VAULT_LEAST = { w: 280, h: 220 }
/** How high it is folded: its title bar with the borders. */
export const VAULT_BAR = 38
/** In a DM View narrower than this it folds by itself when an item opens from it, to leave the Map in sight. */
export const VAULT_FOLDS_UNDER = 1600
const FIRST = { w: 330, h: 560 }

/** Where it first opens: at the right of the `free` area, ending above the Send box, whose top is at `sendBox`. */
export function firstVaultBox(free: Rect, sendBox: number | null): FloatRect {
  const w = Math.min(FIRST.w, free.width - 2 * MARGIN)
  const y = free.y + MARGIN
  const bottom = Math.min(free.y + free.height, sendBox ?? Infinity) - MARGIN
  return { x: free.x + free.width - MARGIN - w, y, w, h: Math.min(FIRST.h, bottom - y) }
}

export interface VaultRow {
  entry: LibraryEntry
  /** Its name; a Spell's with its source when another has the same name. */
  title: string
  /** What it is, in short. */
  about: string
  /** A Spell that comes with the app. */
  builtIn: boolean
}

function aboutOf(entry: LibraryEntry): string {
  switch (entry.kind) {
    case 'Stat Block':
      return `${SIZE_NAMES[entry.statBlock.size]} · AC ${entry.statBlock.ac} · HP ${entry.statBlock.hp}`
    case 'Spell':
      return spellSummary(entry.spell)
    case 'Lair Actions': {
      const { length } = entry.lairActions.actions
      return `${length} action${length === 1 ? '' : 's'}`
    }
    case 'Condition':
      return entry.custom ? entry.description || 'Custom' : '5e'
  }
}

/** What `section` lists: every item of its kind, A to Z; All has every kind, each a group of its own. */
export function vaultGroups(entries: readonly LibraryEntry[], section: VaultSection): { kind: LibraryKind; rows: VaultRow[] }[] {
  // By name: comparing every Spell with every other takes long in a large Library.
  const namesakes = new Map<string, Spell[]>()
  for (const e of entries) if (e.kind === 'Spell') namesakes.set(spellKey(e.name), [...(namesakes.get(spellKey(e.name)) ?? []), e.spell])
  const titleOf = (entry: LibraryEntry) => (entry.kind === 'Spell' ? spellTitle(entry.spell, namesakes.get(spellKey(entry.name))!) : entry.name)
  return (section === 'All' ? LIBRARY_KINDS : [section]).map((kind) => ({
    kind,
    rows: entries
      .filter((e) => e.kind === kind)
      .map((entry) => ({ entry, title: titleOf(entry), about: aboutOf(entry), builtIn: entry.kind === 'Spell' && entry.spell.kind === 'srd' }))
      .sort((a, b) => a.title.localeCompare(b.title)),
  }))
}
