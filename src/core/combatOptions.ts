// A PC's Combat options (#413): what it can do in a fight, worked out from its Character Sheet. Pure: the DM Screen
// draws it.
import type { CharacterSheet, SheetAction, SheetAttack, SheetLimitedFeature, SheetSpellSlots } from './characterSheet'

/** A limited-use feature as shown with an option. */
export interface OptionUses {
  /** The feature's name on the sheet. */
  feature: string
  /** Whether the option is named after the feature, so its name need not be shown again. */
  sameName: boolean
  uses: string | null
  recovery: string | null
}

export interface CombatOption {
  /** In the sheet's words. */
  name: string
  /** An attack's to hit, damage and range. */
  detail: string | null
  /** The limited-use features it uses; several options of one feature show the same uses. */
  uses: OptionUses[]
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
  importedBefore: boolean
}

/** What the sheet gives its PC to do in a fight, or null when that is nothing. */
export function combatOptions({ data }: Pick<CharacterSheet, 'data'>): CombatOptions | null {
  const { attacks, limitedFeatures, spells } = data
  const { actions, bonusActions, reactions } = data.actions ?? { actions: [], bonusActions: [], reactions: [] }
  const placed = limitedFeatures.map((feature) => ({ feature, ...linesOf(feature, [...actions, ...bonusActions, ...reactions]) }))
  const options = (lines: SheetAction[]): CombatOption[] =>
    lines.map((line) => ({
      name: line.text,
      detail: null,
      uses: placed.filter(({ lines }) => lines.includes(line)).map(({ feature, sameName }) => usesOf(feature, sameName)),
    }))
  const all: CombatOptionsPart[] = [
    { title: 'Actions', rows: [...attacks.map((attack) => ({ name: attack.name, detail: attackLine(attack) || null, uses: [] })), ...options(actions)] },
    { title: 'Bonus actions', rows: options(bonusActions) },
    { title: 'Reactions', rows: options(reactions) },
    { title: 'Other features', rows: placed.filter(({ lines }) => !lines.length).map(({ feature }) => ({ name: feature.name, detail: null, uses: [usesOf(feature, true)] })) },
  ]
  const parts = all.filter((part) => part.rows.length)
  const importedBefore = data.actions === null
  return spells.slots.length || parts.length || importedBefore ? { slots: spells.slots, parts, importedBefore } : null
}

/** "+5 to hit · 1d6+2 Bludgeoning · Melee"; a save stays as the sheet has it, "DC 15". */
export function attackLine({ toHit, damage, damageType, range }: SheetAttack): string {
  const hit = toHit && /^[+\-−]?\d/.test(toHit) ? `${toHit} to hit` : toHit
  return [hit, [damage, damageType].filter(Boolean).join(' '), range].filter(Boolean).join(' · ')
}

const usesOf = ({ name, uses, recovery }: SheetLimitedFeature, sameName: boolean): OptionUses => ({ feature: name, sameName, uses, recovery })

/**
 * The action lines a limited-use feature belongs to; matched, never guessed. First those with its name or named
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
