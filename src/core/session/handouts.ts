// Handouts (#319, ADR-0034 area file): a shown Note Pin's card, which players get through Send.
import { contentId } from '../contentId'
import { isNoteOrImage } from '../noteLinks'
import { inTrash } from '../notePins'
import type { Command, CommandResult, HandoutContent, NotePin } from '../types'
import type { MapState, SentHandout, SessionContext } from './state'

/** A Handout's width unless the DM resizes it, in Squares. */
export const HANDOUT_SQUARES = 6

/** What a Note Pin's Handout shows now, its images by id; null once its Note is gone. */
export type StoredHandoutContent = { html: string | null; images: string[] } | null

/**
 * Handout state outside PrepState: the content the DM View last read for each Note Pin, and the image bytes of that
 * content and of every Sent Handout, by content id.
 */
export interface Handouts {
  content: Map<string, StoredHandoutContent>
  images: Map<string, Uint8Array>
}

export type HandoutCommand = Extract<Command, { type: 'showHandout' | 'hideHandout' | 'moveHandout' | 'setHandoutStats' | 'setHandoutContent' }>

export function applyHandouts(ctx: SessionContext, handouts: Handouts, command: HandoutCommand): CommandResult {
  switch (command.type) {
    case 'showHandout': {
      const pin = pinById(ctx.openMap(), command.pinId)
      // A Story Board is the DM's story: refused here too, whatever the DM View offers (#531).
      if (!isNoteOrImage(pin.path)) throw new Error('Only a Note or an image can be shown to players')
      const width = command.width ?? HANDOUT_SQUARES * ctx.openMap().calibration.pixelsPerSquare
      if (!Number.isFinite(width) || width <= 0) throw new Error('A Handout needs a width')
      pin.handout = { x: pin.x, y: pin.y, ...pin.handout, width }
      return {}
    }
    case 'moveHandout': {
      const { handout } = pinById(ctx.openMap(), command.pinId)
      if (!handout) throw new Error('Only a shown Note Pin has a Handout to move')
      if (!Number.isFinite(command.x) || !Number.isFinite(command.y)) throw new Error('A Handout goes at a point of the Map')
      handout.x = command.x
      handout.y = command.y
      return {}
    }
    case 'hideHandout':
      delete pinById(ctx.openMap(), command.pinId).handout
      return {}
    case 'setHandoutStats': {
      // Checked first so a missing Handout changes none of them.
      const pins = command.pinIds.map((id) => pinById(ctx.openMap(), id))
      if (pins.some((p) => !p.handout)) throw new Error('Show HP and AC needs a shown Handout')
      for (const { handout } of pins) {
        if (command.on) handout!.stats = true
        else delete handout!.stats
      }
      return {}
    }
    case 'setHandoutContent':
      handouts.content.set(command.pinId, command.content && storeContent(handouts, command.content))
      return {}
  }
}

function storeContent(handouts: Handouts, content: HandoutContent): NonNullable<StoredHandoutContent> {
  if (content.html === null && content.images.length !== 1) throw new Error('An image Handout shows one image')
  const images = content.images.map((bytes) => {
    const id = contentId('handout', bytes)
    handouts.images.set(id, bytes)
    return id
  })
  return { html: content.html, images }
}

export function pinById(map: MapState, id: string): NotePin {
  const pin = map.pins?.find((p) => p.id === id)
  if (!pin) throw new Error(`No Note Pin with id ${id}`)
  return pin
}

/**
 * The Handouts players would get if Sent now: each shown Note Pin whose Note is still there, never a Story Board's. A pin whose content the DM
 * View has not read yet (just after opening the Project) keeps what it was last Sent with.
 */
export function liveHandouts(map: MapState, handouts: Handouts, sent: readonly SentHandout[]): SentHandout[] {
  return (map.pins ?? []).flatMap((pin) => {
    if (!pin.handout || inTrash(pin.path) || !isNoteOrImage(pin.path)) return []
    const was = sent.find((h) => h.pinId === pin.id)
    const content = handouts.content.has(pin.id) ? handouts.content.get(pin.id) : was && { html: was.html, images: was.images }
    return content ? [{ pinId: pin.id, path: pin.path, x: pin.handout.x, y: pin.handout.y, width: pin.handout.width, ...(pin.handout.stats ? { stats: true as const } : {}), html: content.html, images: [...content.images] }] : []
  })
}

/**
 * Revert: each Note Pin's Handout back where and as wide as at the last Send, a removed pin brought back at its card;
 * pins never Sent as Handouts are hidden. The pins themselves stay: they are DM-only.
 */
export function revertedPins(pins: readonly NotePin[], sent: readonly SentHandout[]): NotePin[] {
  const removed = sent.filter((h) => !pins.some((p) => p.id === h.pinId)).map((h): NotePin => ({ id: h.pinId, path: h.path, x: h.x, y: h.y }))
  return [...pins, ...removed].map(({ handout: _handout, ...pin }) => {
    const was = sent.find((h) => h.pinId === pin.id)
    return was ? { ...pin, handout: { width: was.width, x: was.x, y: was.y, ...(was.stats ? { stats: true as const } : {}) } } : pin
  })
}

/** Drops image bytes that neither a Note Pin's current content nor any Map's last Send uses. */
export function pruneHandoutImages(handouts: Handouts, sents: readonly (SentHandout[] | undefined)[]): void {
  const used = new Set([...[...handouts.content.values()].flatMap((c) => c?.images ?? []), ...sents.flatMap((s) => s ?? []).flatMap((h) => h.images)])
  for (const id of handouts.images.keys()) if (!used.has(id)) handouts.images.delete(id)
}
