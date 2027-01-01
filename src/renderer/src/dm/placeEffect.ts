// Placing an Effect Marker straight from a Stat Block (ADR-0013). The DM View provides what a "place" button does,
// so every Stat Block view of a Token (the Token panel, the turn order) offers it without passing it down by hand.
import { createContext } from 'react'
import type { AreaEffect, WithArea } from '../../../core/areaEffects'
import type { Spell } from '../../../core/library'
import type { LibraryEntry } from '../../../core/libraryRefs'
import type { LibraryView } from '../../../shared/api'
import type { OpenHow } from './itemWindowList'
import type { Tool } from './tools/rail'

/**
 * Starts placing `effect` from the Token `casterTokenId`: cones and lines start at that Token. With null (a lair action
 * of the place itself) everything follows the mouse.
 */
export type PlaceEffect = (effect: AreaEffect, casterTokenId: string | null) => void

export const PlaceEffectContext = createContext<PlaceEffect | null>(null)

/** What a Place button on a spell of a PC's Character Sheet does (#441). */
export interface PlaceSheetSpell {
  /** Starts placing `spell`, cast by the PC `pcId`: everything follows the mouse, as a PC has no Token. `onSheet` is the concentration the sheet gives it. */
  place: (spell: WithArea<Spell>, pcId: string, onSheet: AreaEffect['concentration'] | null) => void
  /** Whether an area is being placed: Esc then cancels that before it closes a spell's details. */
  placing: boolean
}

export const PlaceSheetSpellContext = createContext<PlaceSheetSpell | null>(null)

/** The Library's own Spells (ADR-0022), so a Spellcasting feature or a Character Sheet naming one gets a "place" button for it. */
export const LibrarySpellsContext = createContext<readonly Spell[]>([])

/** What Library references in Notes (#327) name, and opening one in an Item window (#337): from a Note in one that is kept open, from Search all with Enter in the Reading window. */
export interface LibraryRefs {
  entries: readonly LibraryEntry[]
  open: (entry: LibraryEntry, how: Pick<OpenHow, 'keep'>) => void
}
export const LibraryRefsContext = createContext<LibraryRefs>({ entries: [], open: () => {} })

/** Called with the Library after something outside the Vault and the Item windows changed it, such as a Custom Condition made in the Conditions box. */
export const LibraryChangedContext = createContext<(library: LibraryView) => void>(() => {})

/** What the Place Area tool places, and from which Token. */
export interface PlacingEffect {
  effect: AreaEffect
  casterTokenId: string | null
  /** The PC that casts it, when placed from its Character Sheet (#441); `casterTokenId` is then null. */
  casterPcId?: string
  /** The tool Esc goes back to, for a Spell; Select when left out. */
  returnTo?: Tool
  /** Set when picked in the Spell search or Search all: the Spell's name, recorded in the Recent Spells once placed. */
  recentSpell?: string
}
