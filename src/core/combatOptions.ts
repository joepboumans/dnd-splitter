// A PC's Combat options (#413): what it can do in a fight, worked out from its Character Sheet. Pure: the DM Screen
// draws it.
import { attackLine, byLevel, type CharacterSheet, type KnownSheetSpell, type SheetAction, type SheetLimitedFeature, type SheetSpell, type SheetSpellSlots } from './characterSheet'
import type { SheetTracking } from './sheetTracking'

/** The Charges of a limited-use feature, as shown with an option. */
export interface OptionCharges {
  /** The feature's name on the sheet. */
  feature: string
  /** Whether the option is named after the feature, so its name need not be shown again. */
  sameName: boolean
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
  slots: SheetSpellSlots[]
  /** In order; one with nothing in it is left out. */
  parts: CombatOptionsPart[]
  /** The sheet was imported before the app read its action lines or spell details: a Re-import fills in the rest. */
  needsReimport: boolean
  /** How many of the PC's spells are in no part because the sheet gives no casting time for them, or one not known here. */
  untimedSpells: number
}

/** What the sheet gives its PC to do in a fight, with the spells the DM ticked as prepared, or null when that is nothing. */
export function combatOptions({ data }: Pick<CharacterSheet, 'data'>, { prepared = [] }: Pick<SheetTracking, 'prepared'> = {}): CombatOptions | null {
  const { attacks, limitedFeatures, spells } = data
  const { actions, bonusActions, reactions } = data.actionLines ?? { actions: [], bonusActions: [], reactions: [] }
  // An attack has no source, so only its name can match.
  const attackLines = attacks.map(({ name }): SheetAction => ({ text: name, sources: [] }))
  // In the group of a class's spells, which are cast with spell slots.
  const ticked = spells.canPrepare.filter(({ key }) => key !== null && prepared.includes(key)).map((spell): KnownSheetSpell => ({ ...spell, group: 'known' }))
  const { timed, untimed } = timedSpells([...spells.known, ...ticked])
  const placed = limitedFeatures.map((feature) => {
    const place = linesOf(feature, [...attackLines, ...actions, ...bonusActions, ...reactions])
    return { feature, ...place, spells: place.lines.length ? [] : ownFirst(timed.filter(({ spell, times }) => times.length && isNamedAfter(spell, feature)).map(({ spell }) => spell)) }
  })
  const options = (lines: SheetAction[]): CombatOption[] =>
    lines.map((line) => ({
      name: line.text,
      detail: null,
      charges: placed.filter(({ lines }) => lines.includes(line)).map(({ feature, sameName }) => chargesOf(feature, sameName)),
    }))
  const spellsAt = (time: CastingTime) =>
    byLevel(
      timed
        .filter(({ times }) => times.includes(time))
        .map(({ spell }): SpellOption => ({ ...spell, charges: placed.filter(({ spells }) => spells.includes(spell)).map(({ feature }) => chargesOf(feature, true)) })),
    )
  const all: CombatOptionsPart[] = [
    { title: 'Actions', rows: [...options(attackLines).map((option, i) => ({ ...option, detail: attackLine(attacks[i]) || null })), ...options(actions)], spells: spellsAt('action') },
    { title: 'Bonus actions', rows: options(bonusActions), spells: spellsAt('bonus action') },
    { title: 'Reactions', rows: options(reactions), spells: spellsAt('reaction') },
    {
      title: 'Other features',
      rows: placed.filter(({ lines, spells }) => !lines.length && !spells.length).map(({ feature }) => ({ name: feature.name, detail: null, charges: [chargesOf(feature, true)] })),
      spells: [],
    },
  ]
  const parts = all.filter((part) => part.rows.length || part.spells.length)
  const needsReimport = data.actionLines === null || [...spells.known, ...spells.canPrepare].some((spell) => spell.key === null)
  return spells.slots.length || parts.length || needsReimport || untimed ? { slots: spells.slots, parts, needsReimport, untimedSpells: untimed } : null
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

/** "2 Charges · back after short rest", with the feature's name in front when the option has another. */
export function chargesLine({ feature, sameName, max, recovery }: OptionCharges): string {
  const count = !max ? 'Charges not on the sheet' : /^\d+$/.test(max) ? `${max} ${max === '1' ? 'Charge' : 'Charges'}` : `Charges: ${max}`
  return `${sameName ? '' : `${feature}: `}${count} · ${recovery ? `back after ${recovery}` : 'recovery not on the sheet'}`
}

const chargesOf = ({ name, uses, recovery }: SheetLimitedFeature, sameName: boolean): OptionCharges => ({ feature: name, sameName, max: uses, recovery })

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

/** At the end of a name, with at most one pair inside: "(1d10+2)", "[max (3)]". */
const END_BRACKETS = /(?:\((?:[^()]|\([^()]*\))*\)|\[[^[\]]*\])$/

/** A name to compare with: without what is in brackets at its end. */
function bareName(name: string): string {
  const all = name.trim().toLowerCase()
  let bare = all
  while (END_BRACKETS.test(bare)) bare = bare.replace(END_BRACKETS, '').trim()
  return bare || all
}
