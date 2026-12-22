// Placing an Effect Marker straight from a Stat Block (ADR-0013). The DM Screen provides what a "place" button does,
// so every Stat Block view of a Token (the Token panel, the turn order) offers it without passing it down by hand.
import { createContext } from 'react'
import type { AreaEffect } from '../../../core/areaEffects'
import type { Spell } from '../../../core/library'
import type { LibraryEntry } from '../../../core/libraryRefs'
import type { Tool } from './tools/rail'

/**
 * Starts placing `effect` from the Token `casterTokenId`: cones and lines start at that Token. With null (a lair action
 * of the place itself) everything follows the mouse.
 */
export type PlaceEffect = (effect: AreaEffect, casterTokenId: string | null) => void

export const PlaceEffectContext = createContext<PlaceEffect | null>(null)

/** The Library's own Spells (ADR-0022), so a Spellcasting feature naming one gets a "place" button for it. */
export const LibrarySpellsContext = createContext<readonly Spell[]>([])

/** What Library references in Notes (#327) name, and opening one in a Note window (#337), or in the Library drawer when `inDrawer`. */
export interface LibraryRefs {
  entries: readonly LibraryEntry[]
  open: (entry: LibraryEntry, inDrawer?: boolean) => void
}
export const LibraryRefsContext = createContext<LibraryRefs>({ entries: [], open: () => {} })

/** What the Place Area tool places, and from which Token. */
export interface PlacingEffect {
  effect: AreaEffect
  casterTokenId: string | null
  /**
   * Set when picked in the Spell search: the Spell's name, recorded in the Recent Spells once placed, and the tool Esc
   * goes back to.
   */
  spell?: { name: string; returnTo: Tool }
}
