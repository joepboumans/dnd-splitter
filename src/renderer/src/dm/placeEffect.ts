// Placing an Effect Marker straight from a Stat Block (ADR-0013). The DM Screen provides what a "place" button does,
// so every Stat Block view of a Token (the Token panel, the turn order) offers it without passing it down by hand.
import { createContext } from 'react'
import type { AreaEffect } from '../../../core/areaEffects'

/**
 * Starts placing `effect` from the Token `casterTokenId`: cones and lines start at that Token. With null (a lair action
 * of the place itself) everything follows the mouse.
 */
export type PlaceEffect = (effect: AreaEffect, casterTokenId: string | null) => void

export const PlaceEffectContext = createContext<PlaceEffect | null>(null)

/** What the Place Area tool places, and from which Token. */
export interface PlacingEffect {
  effect: AreaEffect
  casterTokenId: string | null
}
