// Effect Markers (ADR-0008, ADR-0034): Session hands these Commands here, with its context.
import { isMarkerChange, normaliseRotation } from '../effectMarkers'
import { finitePoint } from '../geometry'
import { snapToHalfSquare } from '../grid'
import type { Command, CommandResult, EffectDuration, EffectMarkerChanges, EffectMarkerExpiry, EffectMarkerInput, InProgressEffectMarker } from '../types'
import { combatantOfPc, combatantOfToken, concentrateOn, turnBoundary } from './combat'
import { type EffectMarker, mapOfMarker, type SessionContext } from './state'

export const DEFAULT_MARKER_COLOUR = '#ff7a1a'

export type MarkerCommand = Extract<
  Command,
  {
    type:
      | 'addEffectMarker'
      | 'updateEffectMarker'
      | 'removeEffectMarker'
      | 'showInProgressEffectMarker'
  }
>

/** Applies an Effect Marker Command: placing, changing or removing one, or showing players the one being dragged. */
export function applyMarkers(ctx: SessionContext, command: MarkerCommand): CommandResult {
  switch (command.type) {
    case 'addEffectMarker': {
      const marker = newMarker(command.marker)
      applyMarkerChanges(ctx, marker, command.marker)
      // Only a marker that can be placed uses up an id.
      marker.id = ctx.drag.reservedId ?? ctx.newId('marker')
      ctx.drag.reservedId = null
      // Before it is on the Map, so a mark this replaces never offers the new marker for removal.
      concentrateOn(ctx, marker, command.marker.concentration)
      ctx.openMap().markers.push(marker)
      return { createdId: marker.id }
    }
    case 'updateEffectMarker':
      applyMarkerChanges(ctx, markerById(ctx, command.markerId), command.changes)
      return {}
    case 'removeEffectMarker': {
      // On any Map: a Concentrating caster's markers are offered for removal wherever they are (ADR-0029).
      const map = mapOfMarker(ctx.prep(), command.markerId)
      if (!map) throw new Error(`No Effect Marker with id ${command.markerId}`)
      map.markers = map.markers.filter((m) => m.id !== command.markerId)
      return {}
    }
    case 'showInProgressEffectMarker':
      ctx.drag.shown = command.inProgress && resolveInProgress(ctx, command.inProgress)
      return {}
  }
}

export function markerById(ctx: SessionContext, id: string): EffectMarker {
  const marker = ctx.openMap().markers.find((m) => m.id === id)
  if (!marker) throw new Error(`No Effect Marker with id ${id}`)
  return marker
}

/** A marker of this kind, Spell and damage type, every other field at its default and no id yet; the caller gives it one once it is valid. */
function newMarker({ kind, spellId, damageType }: EffectMarkerInput): EffectMarker {
  return { id: '', kind, origin: { x: 0, y: 0 }, sizeFt: 5, widthFt: 5, rotation: 0, colour: DEFAULT_MARKER_COLOUR, label: '', hiddenFromPlayers: false, ...(spellId ? { spellId } : {}), ...(damageType ? { damageType } : {}) }
}

function applyMarkerChanges(ctx: SessionContext, marker: EffectMarker, changes: EffectMarkerChanges) {
  const positive = (v: number, what: string) => {
    if (!(v > 0) || !Number.isFinite(v)) throw new Error(`${what} must be a positive number of feet`)
    return v
  }
  // Origins snap to half-Square points, so odd-Square-wide Lines and cubes cover whole Squares.
  if (changes.origin) marker.origin = changes.offGrid ? finitePoint(changes.origin) : snapToHalfSquare(changes.origin, ctx.openMap().calibration)
  if (changes.sizeFt !== undefined) marker.sizeFt = positive(changes.sizeFt, 'Size')
  if (changes.widthFt !== undefined) marker.widthFt = positive(changes.widthFt, 'Width')
  if (changes.rotation !== undefined) marker.rotation = normaliseRotation(changes.rotation)
  if (changes.colour !== undefined) marker.colour = changes.colour
  if (changes.label !== undefined) marker.label = changes.label
  if (changes.hiddenFromPlayers !== undefined) marker.hiddenFromPlayers = changes.hiddenFromPlayers
  if (changes.duration !== undefined) {
    // The caster stays its caster when the DM later changes how long it lasts.
    if (changes.duration && changes.duration !== 'instantaneous' && changes.duration.tokenId !== undefined) marker.casterTokenId = changes.duration.tokenId
    const expiry = markerExpiry(ctx, changes.duration)
    if (expiry) marker.expiry = expiry
    else delete marker.expiry
  }
}

/** When an Effect Marker with this duration, placed now, ends; null outside Combat or without a duration. */
function markerExpiry(ctx: SessionContext, duration: EffectDuration | null): EffectMarkerExpiry | null {
  const combat = ctx.prep().combat
  if (!combat || duration === null) return null
  if (!combat.activeId) return null
  // Instantaneous: done once the turn it was placed in ends.
  if (duration === 'instantaneous') return { combatantId: combat.activeId, at: 'end', round: combat.round, instantaneous: true }
  const { tokenId, pcId } = duration
  const caster = tokenId !== undefined ? combatantOfToken(ctx, tokenId) : pcId !== undefined ? combatantOfPc(ctx, pcId) : undefined
  return turnBoundary(ctx, { combatantId: duration.combatantId ?? caster?.id ?? combat.activeId, at: duration.at ?? 'start', rounds: duration.rounds })
}

/**
 * The full in-progress Effect Marker, checked like a committed one so players never see one that could not be
 * placed. A new one gets the reserved id `addEffectMarker` will give it (see `MarkerDrag.reservedId`).
 */
function resolveInProgress(ctx: SessionContext, inProgress: InProgressEffectMarker): EffectMarker {
  if (isMarkerChange(inProgress)) {
    const marker = structuredClone(markerById(ctx, inProgress.markerId))
    const { hiddenFromPlayers: _ignored, ...changes } = inProgress.changes as EffectMarkerChanges
    applyMarkerChanges(ctx, marker, changes)
    return marker
  }
  const marker = newMarker(inProgress.marker)
  applyMarkerChanges(ctx, marker, inProgress.marker)
  ctx.drag.reservedId ??= ctx.newId('marker')
  marker.id = ctx.drag.reservedId
  return marker
}
