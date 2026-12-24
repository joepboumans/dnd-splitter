// What the DM tracks on a PC's Character Sheet (#413). Kept beside the sheet, not in it, so a Re-import can replace the
// sheet and keep this.
import type { CharacterSheetData } from './characterSheet'
import { isRecord } from './library'

/** Each part is left out when there is nothing in it. */
export interface SheetTracking {
  /** The keys of the spells under "Can prepare" that the DM ticked as prepared (#440), in the order ticked. */
  prepared?: string[]
}

/** Without its empty parts; undefined when nothing is left. */
function tidy({ prepared }: SheetTracking): SheetTracking | undefined {
  const kept: SheetTracking = { ...(prepared?.length ? { prepared } : {}) }
  return Object.keys(kept).length ? kept : undefined
}

/** Ticks or unticks a spell as prepared; throws for one that is not under "Can prepare". */
export function withPrepared(tracking: SheetTracking | undefined, data: CharacterSheetData, key: string, prepared: boolean): SheetTracking | undefined {
  if (!canPrepare(data, key)) throw new Error(`No spell ${key} under Can prepare`)
  const others = (tracking?.prepared ?? []).filter((ticked) => ticked !== key)
  return tidy({ ...tracking, prepared: prepared ? [...others, key] : others })
}

/** What a Re-import keeps: the ticks of the spells that are still under "Can prepare". */
export function trackingAfterImport(tracking: SheetTracking | undefined, data: CharacterSheetData): SheetTracking | undefined {
  return tidy({ prepared: tracking?.prepared?.filter((key) => canPrepare(data, key)) })
}

/** As a Project file holds it: a hand-edited or damaged file may hold anything here. What is not sound is dropped. */
export function storedSheetTracking(stored: unknown): SheetTracking | undefined {
  if (!isRecord(stored)) return undefined
  const { prepared } = stored
  return tidy({ prepared: Array.isArray(prepared) ? [...new Set(prepared.filter((key) => typeof key === 'string'))] : [] })
}

const canPrepare = ({ spells }: CharacterSheetData, key: string) => spells.canPrepare.some((spell) => spell.key === key)
