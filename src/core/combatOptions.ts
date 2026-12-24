// A PC's Combat options (#413): what it can do in a fight, worked out from its Character Sheet. Pure: the DM Screen
// draws it.
import { attackLine, type CharacterSheet, type SheetAction, type SheetLimitedFeature, type SheetSpellSlots } from './characterSheet'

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

export interface CombatOptionsPart {
  title: 'Actions' | 'Bonus actions' | 'Reactions' | 'Other features'
  rows: CombatOption[]
}

export interface CombatOptions {
  slots: SheetSpellSlots[]
  /** In order; one with nothing in it is left out. */
  parts: CombatOptionsPart[]
  /** The sheet was imported before the app read its action lines: a Re-import fills in the rest. */
  needsReimport: boolean
}

/** What the sheet gives its PC to do in a fight, or null when that is nothing. */
export function combatOptions({ data }: Pick<CharacterSheet, 'data'>): CombatOptions | null {
  const { attacks, limitedFeatures, spells } = data
  const { actions, bonusActions, reactions } = data.actionLines ?? { actions: [], bonusActions: [], reactions: [] }
  // An attack has no source, so only its name can match.
  const attackLines = attacks.map(({ name }): SheetAction => ({ text: name, sources: [] }))
  const placed = limitedFeatures.map((feature) => ({ feature, ...linesOf(feature, [...attackLines, ...actions, ...bonusActions, ...reactions]) }))
  const options = (lines: SheetAction[]): CombatOption[] =>
    lines.map((line) => ({
      name: line.text,
      detail: null,
      charges: placed.filter(({ lines }) => lines.includes(line)).map(({ feature, sameName }) => chargesOf(feature, sameName)),
    }))
  const all: CombatOptionsPart[] = [
    { title: 'Actions', rows: [...options(attackLines).map((option, i) => ({ ...option, detail: attackLine(attacks[i]) || null })), ...options(actions)] },
    { title: 'Bonus actions', rows: options(bonusActions) },
    { title: 'Reactions', rows: options(reactions) },
    { title: 'Other features', rows: placed.filter(({ lines }) => !lines.length).map(({ feature }) => ({ name: feature.name, detail: null, charges: [chargesOf(feature, true)] })) },
  ]
  const parts = all.filter((part) => part.rows.length)
  const needsReimport = data.actionLines === null
  return spells.slots.length || parts.length || needsReimport ? { slots: spells.slots, parts, needsReimport } : null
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
