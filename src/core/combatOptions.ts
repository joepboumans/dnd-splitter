// A PC's Combat options (#413): what it can do in a fight, worked out from its Character Sheet. Pure: the DM View
// draws it.
import { attackLine, bareName, byLevel, type CharacterSheet, type CharacterSheetData, type KnownSheetSpell, type SheetAction, type SheetLimitedFeature, type SheetSpell, type SheetSpellSlots } from './characterSheet'
import { chargesOf, isCounted, type ChargeCount, type SheetTracking } from './sheetTracking'

/** The Charges of a limited-use feature, as shown with an option. */
export interface OptionCharges {
  /** The feature's name on the sheet. */
  feature: string
  /** Whether the option is named after the feature, so its name need not be shown again. */
  sameName: boolean
  /** How many are spent, when the sheet gives a plain number of them to count; else null. */
  count: ChargeCount | null
  /** How many, in the sheet's words; null when it does not say. */
  max: string | null
  /** When they come back, in the sheet's words; null when it does not say. */
  recovery: string | null
}

export interface CombatOption {
  /** In the sheet's words. */
  name: string
  /** An attack's to hit, damage and range. */
  detail: string | null
  /** Those of each limited-use feature it belongs to; several options of one feature show the same Charges. */
  charges: OptionCharges[]
}

/** A spell the PC can cast in a fight, with the sheet's details of it. */
export interface SpellOption extends KnownSheetSpell {
  /** Those of each limited-use feature with its name, unless that belongs to an action. */
  charges: OptionCharges[]
}

export interface CombatOptionsPart {
  title: 'Actions' | 'Bonus actions' | 'Reactions' | 'Other features'
  rows: CombatOption[]
  /** Those of this casting time, by level. */
  spells: { level: number | null; spells: SpellOption[] }[]
}

export interface CombatOptions {
  slots: (SheetSpellSlots & Pick<OptionCharges, 'count'>)[]
  /** In order; one with nothing in it is left out. */
  parts: CombatOptionsPart[]
  /** The sheet was imported before the app read its action lines or spell details: a Re-import fills in the rest. */
  needsReimport: boolean
  /** How many of the PC's spells are in no part because the sheet gives no casting time for them, or one not known here. */
  untimedSpells: number
}

/**
 * What the sheet gives its PC to do in a fight, with the spells the DM ticked as prepared and the Charges spent in `tracking`, or
 * null when that is nothing.
 */
export function combatOptions({ data }: Pick<CharacterSheet, 'data'>, tracking?: SheetTracking): CombatOptions | null {
  const { attacks, limitedFeatures, spells } = data
  const { actions, bonusActions, reactions } = data.actionLines ?? { actions: [], bonusActions: [], reactions: [] }
  const optionCharges = (feature: SheetLimitedFeature, sameName: boolean) => featureCharges(data, tracking, feature, sameName)
  // An attack has no source, so only its name can match.
  const attackLines = attacks.map(({ name }): SheetAction => ({ text: name, sources: [] }))
  // In the group of a class's spells, which are cast with spell slots.
  const ticked = spells.canPrepare.filter(({ key }) => key !== null && tracking?.prepared?.includes(key)).map((spell): KnownSheetSpell => ({ ...spell, group: 'known' }))
  const { timed, untimed } = timedSpells([...spells.known, ...ticked])
  const placed = limitedFeatures.map((feature) => {
    const place = linesOf(feature, [...attackLines, ...actions, ...bonusActions, ...reactions])
    return { feature, ...place, spells: place.lines.length ? [] : ownFirst(timed.filter(({ spell, times }) => times.length && isNamedAfter(spell, feature)).map(({ spell }) => spell)) }
  })
  const options = (lines: SheetAction[]): CombatOption[] =>
    lines.map((line) => ({
      name: line.text,
      detail: null,
      charges: placed.filter(({ lines }) => lines.includes(line)).map(({ feature, sameName }) => optionCharges(feature, sameName)),
    }))
  const spellsAt = (time: CastingTime) =>
    byLevel(
      timed
        .filter(({ times }) => times.includes(time))
        .map(({ spell }): SpellOption => ({ ...spell, charges: placed.filter(({ spells }) => spells.includes(spell)).map(({ feature }) => optionCharges(feature, true)) })),
    )
  const all: CombatOptionsPart[] = [
    { title: 'Actions', rows: [...options(attackLines).map((option, i) => ({ ...option, detail: attackLine(attacks[i]) || null })), ...options(actions)], spells: spellsAt('action') },
    { title: 'Bonus actions', rows: options(bonusActions), spells: spellsAt('bonus action') },
    { title: 'Reactions', rows: options(reactions), spells: spellsAt('reaction') },
    {
      title: 'Other features',
      rows: placed.filter(({ lines, spells }) => !lines.length && !spells.length).map(({ feature }) => ({ name: feature.name, detail: null, charges: [optionCharges(feature, true)] })),
      spells: [],
    },
  ]
  const parts = all.filter((part) => part.rows.length || part.spells.length)
  const needsReimport = data.actionLines === null || [...spells.known, ...spells.canPrepare].some((spell) => spell.key === null)
  return spells.slots.length || parts.length || needsReimport || untimed ? { slots: spells.slots.map((slot) => ({ ...slot, count: chargesOf(data, tracking, slot) })), parts, needsReimport, untimedSpells: untimed } : null
}

/** The Charges of a limited-use feature. One without a number to count has no count, also when another of its `bareName` has. */
export function featureCharges(data: CharacterSheetData, tracking: SheetTracking | undefined, { name, uses, recovery }: SheetLimitedFeature, sameName: boolean): OptionCharges {
  return { feature: name, sameName, count: isCounted(uses) ? chargesOf(data, tracking, { feature: name }) : null, max: uses, recovery }
}

type CastingTime = 'action' | 'bonus action' | 'reaction'

/** In the sheet's short form, without spaces. */
const CASTING_TIMES = new Map<string, CastingTime>([
  ['1a', 'action'],
  ['1bns', 'bonus action'],
  ['bns', 'bonus action'],
  ['1rea', 'reaction'],
  ['rea', 'reaction'],
])

/**
 * What a turn needs for a casting time: "1a/bns" is an action or a bonus action. Nothing for one of a minute or longer,
 * unless there is a shorter one too ("1 a/8h"); null when it is not there or not known, which is not guessed at.
 */
function castingTimes(time: string | null): CastingTime[] | null {
  const written = (time ?? '').toLowerCase().replace(/\s+/g, '').split('/')
  const found = written.flatMap((part) => CASTING_TIMES.get(part) ?? [])
  return found.length || written.every((part) => /^\d+(min|h)$/.test(part)) ? found : null
}

/** Whether a spell takes a minute or longer, so the Combat options leave it out. */
export function takesLong({ time }: Pick<SheetSpell, 'time'>): boolean {
  return castingTimes(time)?.length === 0
}

/** The PC's spells it can cast in a fight, and how many others the sheet gives no known casting time for. */
function timedSpells(known: KnownSheetSpell[]): { timed: { spell: KnownSheetSpell; times: CastingTime[] }[]; untimed: number } {
  const read = distinct(known).map((spell) => ({ spell, times: castingTimes(spell.time) }))
  const timed = read.flatMap(({ spell, times }) => (times ? [{ spell, times }] : []))
  // Without a key the sheet is an old one, which asks for a Re-import instead. A spell that another source gives with a casting time is not missing.
  const missing = read.filter(({ spell, times }) => !times && spell.key !== null && !timed.some((other) => other.spell.key === spell.key))
  return { timed, untimed: missing.length }
}

/** Without a spell that another source gives too, when the sheet says the very same of it. */
function distinct(spells: KnownSheetSpell[]): KnownSheetSpell[] {
  const said = (s: SheetSpell) => JSON.stringify([s.key ?? s.name, s.level, s.time, s.range, s.save, s.duration, s.description])
  return spells.filter((spell, i) => spells.findIndex((other) => said(other) === said(spell)) === i)
}

/** Of spells with one name, those a race, feat or item gives, if any: those are cast with its Charges, a class's with spell slots. */
function ownFirst(spells: KnownSheetSpell[]): KnownSheetSpell[] {
  const own = spells.filter(({ group }) => group === 'race' || group === 'feat' || group === 'item')
  return own.length ? own : spells
}

/** The sheet may shorten a spell's name; its key is the full one, but can have an ending. */
function isNamedAfter({ name, key }: SheetSpell, feature: SheetLimitedFeature): boolean {
  return [name, key ?? name].some((known) => bareName(known) === bareName(feature.name))
}

/** When Charges come back, in the sheet's words. */
export const recoveryText = (recovery: string | null) => (recovery ? `back after ${recovery}` : 'recovery not on the sheet')

/** How many Charges are left: "2 of 3". */
export const chargesLeft = ({ spent, max }: ChargeCount) => `${max - spent} of ${max}`

/**
 * Charges as text: "Charges: 2 of 3 left · back after short rest", or in the sheet's words when they are no number to count
 * ("Charges: ∞"), with the feature's name in front when the option has another.
 */
export function chargesLine({ feature, sameName, count, max, recovery }: OptionCharges): string {
  const charges = count ? `Charges: ${chargesLeft(count)} left` : max ? `Charges: ${max}` : 'Charges not on the sheet'
  return `${sameName ? '' : `${feature}: `}${charges} · ${recoveryText(recovery)}`
}

/**
 * The attacks and action lines a limited-use feature belongs to; matched, never guessed. First those with its name or named
 * "<feature>: …" (Channel Divinity: Turn Undead), else those gained from the same source (Sorcery Points and Font of Magic).
 * A feature without any may still have the name of a spell (`isNamedAfter`).
 */
function linesOf(feature: SheetLimitedFeature, lines: SheetAction[]): { lines: SheetAction[]; sameName: boolean } {
  const name = bareName(feature.name)
  const named = lines.filter(({ text }) => bareName(text) === name || bareName(text).startsWith(`${name}:`))
  if (named.length) return { lines: named, sameName: true }
  return { lines: lines.filter(({ sources }) => sources.some((source) => feature.sources.includes(source))), sameName: false }
}
