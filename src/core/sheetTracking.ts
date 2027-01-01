// What the DM tracks on a PC's Character Sheet (#413). Kept beside the sheet, not in it, so a Re-import can replace the
// sheet and keep this.
import { bareName, type CharacterSheetData } from './characterSheet'
import { isRecord } from './library'
import { storedSpellAnswers, type SpellAnswer } from './spellAnswers'

/** What the DM tracks on a PC's Character Sheet; each part is left out when there is nothing in it. */
export interface SheetTracking {
  /** Spent spell slots by level. */
  spentSlots?: Record<number, number>
  /** Spent Charges by the feature's name, in lower case and without brackets at the end. */
  spentCharges?: Record<string, number>
  /** The keys of the spells under "Can prepare" that the DM ticked as prepared (#440), in the order ticked. */
  prepared?: string[]
  /** What the DM answered about its spells on an import (#488); also of spells that are not on the sheet now, which may come back. */
  spellAnswers?: SpellAnswer[]
}

/** Which Charges: the spell slots of a level, or those of a limited-use feature, by its name on the sheet. */
export type ChargesFor = { level: number } | { feature: string }

export type Rest = 'short' | 'long'

export interface ChargeCount {
  spent: number
  max: number
}

/** More than any PC has; a sheet that says so is damaged or means something else. */
const MOST_CHARGES = 999

const plainCount = (n: number): number[] => (Number.isInteger(n) && n >= 1 && n <= MOST_CHARGES ? [n] : [])
const plainUses = (uses: string | null): number[] => (/^\s*\d+\s*$/.test(uses ?? '') ? plainCount(Number(uses)) : [])

/** Whether a feature's uses are a plain number the DM can count down. */
export const isCounted = (uses: string | null) => plainUses(uses).length > 0

/**
 * The most Charges there are to spend, or null when the sheet does not have these or gives no plain number. Features whose
 * names are the same without the brackets at the end share their Charges, as Channel Divinity from two classes does:
 * there are as many as the one with the most has, not both together.
 */
function mostCharges({ spells, limitedFeatures }: CharacterSheetData, of: ChargesFor): number | null {
  const counts =
    'level' in of
      ? spells.slots.filter(({ level }) => level === of.level).flatMap(({ total }) => plainCount(total))
      : limitedFeatures.filter(({ name }) => bareName(name) === bareName(of.feature)).flatMap(({ uses }) => plainUses(uses))
  return counts.length ? Math.max(...counts) : null
}

/** How many Charges are spent, of how many; null when there are none to count. */
export function chargesOf(data: CharacterSheetData, tracking: SheetTracking | undefined, of: ChargesFor): ChargeCount | null {
  const max = mostCharges(data, of)
  if (max === null) return null
  const [part, key] = 'level' in of ? [tracking?.spentSlots, of.level] : [tracking?.spentCharges, bareName(of.feature)]
  // A feature may be called what every object has, such as "constructor".
  const spent = Object.entries(part ?? {}).find(([name]) => name === String(key))?.[1] ?? 0
  return { spent, max }
}

/** `tracking` with the Charges spent of one slot level or feature set; throws when there are no such Charges. */
export function withChargesSpent(data: CharacterSheetData, tracking: SheetTracking | undefined, of: ChargesFor, spent: number): SheetTracking {
  const max = mostCharges(data, of)
  if (max === null) throw new Error('The Character Sheet has no such Charges to count')
  if (!Number.isInteger(spent) || spent < 0 || spent > max) throw new Error(`Charges spent must be 0 to ${max}`)
  return 'level' in of
    ? { ...tracking, spentSlots: { ...tracking?.spentSlots, [of.level]: spent } }
    : { ...tracking, spentCharges: { ...tracking?.spentCharges, [bareName(of.feature)]: spent } }
}

/** The sheet's words for what comes back after a short rest, and after a long one; any other, such as "dawn", is for the DM. */
const SHORT_REST = /\b(?:short\s+rest|SR)\b/i
const LONG_REST = /\b(?:long\s+rest|LR)\b/i

function comesBackOn(rest: Rest, recovery: string | null): boolean {
  return SHORT_REST.test(recovery ?? '') || (rest === 'long' && LONG_REST.test(recovery ?? ''))
}

/**
 * `tracking` after a rest (#439). Of Charges that several features share, at least as many are left as those that come back
 * then have: one feature's rest does not bring back what another gets back at dawn.
 */
export function withRest(data: CharacterSheetData, tracking: SheetTracking | undefined, rest: Rest): SheetTracking {
  if (rest !== 'short' && rest !== 'long') throw new Error('A rest is short or long')
  const back = data.limitedFeatures.filter(({ recovery }) => comesBackOn(rest, recovery))
  const spentAfter = ([key, spent]: [string, number]): [string, number] => {
    const max = mostCharges(data, { feature: key }) ?? spent
    const restored = Math.max(0, ...back.filter(({ name }) => bareName(name) === key).flatMap(({ uses }) => plainUses(uses)))
    return [key, Math.min(spent, max - restored)]
  }
  return {
    ...tracking,
    spentSlots: rest === 'long' || data.spells.slotsBackOnShortRest ? {} : tracking?.spentSlots,
    spentCharges: Object.fromEntries(Object.entries(tracking?.spentCharges ?? {}).map(spentAfter)),
  }
}

/** Whether a rest would bring back anything that is spent. */
export function restRestores(data: CharacterSheetData, tracking: SheetTracking | undefined, rest: Rest): boolean {
  const spent = ({ spentSlots, spentCharges }: SheetTracking) => [spentSlots, spentCharges].flatMap((part) => Object.values(part ?? {})).reduce((sum, n) => sum + n, 0)
  return spent(withRest(data, tracking, rest)) < spent(tracking ?? {})
}

const canPrepare = ({ spells }: CharacterSheetData, key: string) => spells.canPrepare.some((spell) => spell.key === key)

/** `tracking` with a spell ticked or unticked as prepared; throws for one that is not under "Can prepare". */
export function withPrepared(data: CharacterSheetData, tracking: SheetTracking | undefined, key: string, prepared: boolean): SheetTracking {
  if (!canPrepare(data, key)) throw new Error(`No spell ${key} under Can prepare`)
  const others = (tracking?.prepared ?? []).filter((ticked) => ticked !== key)
  return { ...tracking, prepared: prepared ? [...others, key] : others }
}

/** What a Re-import keeps: what the new sheet still has, Charges up to its new maximum. */
export function trackingAfterImport(tracking: SheetTracking, data: CharacterSheetData): SheetTracking {
  const kept = <T extends object>(part: T | undefined, charges: (key: string) => ChargesFor): T =>
    Object.fromEntries(
      Object.entries<number>({ ...part }).flatMap(([key, spent]) => {
        const max = mostCharges(data, charges(key))
        return max === null ? [] : [[key, Math.min(spent, max)]]
      }),
    ) as T
  return {
    ...tracking,
    spentSlots: kept(tracking.spentSlots, (level) => ({ level: Number(level) })),
    spentCharges: kept(tracking.spentCharges, (feature) => ({ feature })),
    prepared: tracking.prepared?.filter((key) => canPrepare(data, key)),
  }
}

/** As a Project file holds it: a hand-edited or damaged one may hold anything here, and what is unsound is left out. */
export function storedSheetTracking(stored: unknown): SheetTracking {
  const { spentSlots, spentCharges, prepared, spellAnswers } = isRecord(stored) ? stored : {}
  return {
    spentSlots: storedCounts(spentSlots),
    spentCharges: storedCounts(spentCharges),
    prepared: Array.isArray(prepared) ? [...new Set(prepared.filter((key) => typeof key === 'string'))] : [],
    spellAnswers: storedSpellAnswers(spellAnswers),
  }
}

const storedCounts = (part: unknown): Record<string, number> =>
  Object.fromEntries(Object.entries(isRecord(part) ? part : {}).filter((entry): entry is [string, number] => Number.isInteger(entry[1]) && (entry[1] as number) > 0))

/** Puts it on a PC without what is empty: no Charges at 0, no part with nothing in it, and no `tracking` without a part. */
export function setTracking(pc: { tracking?: SheetTracking }, tracking: SheetTracking): void {
  const spent = <T extends object>(part: T | undefined): T => Object.fromEntries(Object.entries(part ?? {}).filter(([, n]) => n !== 0)) as T
  const parts = { ...tracking, spentSlots: spent(tracking.spentSlots), spentCharges: spent(tracking.spentCharges) }
  const filled = Object.entries(parts).filter(([, part]) => part && Object.keys(part).length)
  if (filled.length) pc.tracking = Object.fromEntries(filled)
  else delete pc.tracking
}
