/**
 * The Stat Block editor's form: every field as the text the DM types, turned into a Stat Block through the same
 * checks as loading the Library, so invalid input is flagged before it is saved.
 */
import {
  ABILITIES,
  capitalise,
  DETAIL_LINES,
  FEATURE_SECTIONS,
  signedBonus,
  validateStatBlock,
  type Ability,
  type CreatureSize,
  type DetailLine,
  type FeatureSection,
  type StatBlock,
  type StatBlockFeature,
} from './library'

/** A Stat Block's own fields: everything but the id, which the Library gives it. */
export type StatBlockFields = Omit<StatBlock, 'id'>

type TextField = 'name' | 'type' | 'ac' | 'acNote' | 'hp' | 'hpFormula' | 'speed' | 'savingThrows' | 'skills' | 'legendaryActionsPerRound' | 'initiativeBonus' | 'colour' | 'image' | 'text' | 'source' | DetailLine

export type StatBlockDraft = Record<TextField, string> &
  Record<FeatureSection, StatBlockFeature[]> & {
    size: CreatureSize
    abilities: Record<Ability, string>
  }

const TEXT_FIELDS = ['type', 'acNote', 'hpFormula', 'image', 'text', 'source', ...DETAIL_LINES] as const

export function blankDraft(): StatBlockDraft {
  const draft = {
    name: '',
    size: 'medium',
    ac: '',
    hp: '',
    speed: '30 ft.',
    savingThrows: '',
    skills: '',
    legendaryActionsPerRound: '',
    initiativeBonus: '',
    colour: '',
    abilities: Object.fromEntries(ABILITIES.map((a) => [a, ''])),
  } as Partial<StatBlockDraft>
  for (const field of TEXT_FIELDS) draft[field] = ''
  for (const section of FEATURE_SECTIONS) draft[section] = []
  return draft as StatBlockDraft
}


export function draftFromStatBlock(statBlock: StatBlockFields): StatBlockDraft {
  const draft = blankDraft()
  draft.name = statBlock.name
  draft.size = statBlock.size
  draft.ac = String(statBlock.ac)
  draft.hp = String(statBlock.hp)
  draft.speed = statBlock.speed
  for (const field of TEXT_FIELDS) draft[field] = statBlock[field] ?? ''
  if (statBlock.abilities) draft.abilities = Object.fromEntries(ABILITIES.map((a) => [a, String(statBlock.abilities![a])])) as Record<Ability, string>
  draft.savingThrows = Object.entries(statBlock.savingThrows ?? {})
    .map(([ability, value]) => `${capitalise(ability)} ${signedBonus(value)}`)
    .join(', ')
  draft.skills = Object.entries(statBlock.skills ?? {})
    .map(([skill, value]) => `${skill} ${signedBonus(value)}`)
    .join(', ')
  for (const section of FEATURE_SECTIONS) draft[section] = (statBlock[section] ?? []).map((f) => ({ ...f }))
  draft.legendaryActionsPerRound = statBlock.legendaryActionsPerRound === undefined ? '' : String(statBlock.legendaryActionsPerRound)
  draft.initiativeBonus = statBlock.initiativeBonus === undefined ? '' : signedBonus(statBlock.initiativeBonus)
  draft.colour = statBlock.colour ?? ''
  return draft
}

/** "Stealth +6, Perception +3" (commas or semicolons) as name/bonus pairs, or null when it does not read so. */
function readBonuses(text: string): [string, number][] | null {
  const parts = text
    .split(/[,;]/)
    .map((p) => p.trim())
    .filter(Boolean)
  const pairs: [string, number][] = []
  for (const part of parts) {
    const match = /^(.*?)\s*([+\-−])\s*(\d+)$/.exec(part)
    if (!match || !match[1]) return null
    pairs.push([match[1], (match[2] === '+' ? 1 : -1) * Number(match[3])])
  }
  return pairs
}

/** A typed whole number, or what the DM typed when it is not one, so the loading checks name the field. */
const number = (text: string): number | string => (/^\s*-?\d+\s*$/.test(text) ? Number(text) : text.trim())

/** A typed bonus such as "+5", "5" or "-1" (a typographic minus too) as a number, else as typed, like `number`. */
const bonus = (text: string): number | string => {
  const match = /^\s*([+\-\u2212]?)\s*(\d+)\s*$/.exec(text)
  return match ? (match[1] === '-' || match[1] === '\u2212' ? -1 : 1) * Number(match[2]) : text.trim()
}

export type DraftResult = { ok: true; statBlock: StatBlockFields } | { ok: false; error: string }

/** The Stat Block the form describes, or the first thing wrong with it. Blank optional fields are left out. */
export function statBlockFromDraft(draft: StatBlockDraft): DraftResult {
  const entry: Record<string, unknown> = { id: 'draft', name: draft.name.trim(), size: draft.size, speed: draft.speed.trim() }
  if (draft.ac.trim()) entry.ac = number(draft.ac)
  if (draft.hp.trim()) entry.hp = number(draft.hp)
  for (const field of TEXT_FIELDS) {
    const value = field === 'text' ? draft.text.trim() : draft[field].trim()
    if (value) entry[field] = value
  }
  if (ABILITIES.some((a) => draft.abilities[a].trim())) entry.abilities = Object.fromEntries(ABILITIES.map((a) => [a, number(draft.abilities[a])]))

  if (draft.savingThrows.trim()) {
    const pairs = readBonuses(draft.savingThrows)
    const saves = pairs?.map(([name, value]) => [ABILITIES.find((a) => name.toLowerCase().startsWith(a)), value] as const)
    if (!saves || saves.some(([ability]) => !ability)) return { ok: false, error: 'Saving throws: write them like "Dex +4, Con +6"' }
    entry.savingThrows = Object.fromEntries(saves)
  }
  if (draft.skills.trim()) {
    const pairs = readBonuses(draft.skills)
    if (!pairs) return { ok: false, error: 'Skills: write them like "Stealth +6, Perception +3"' }
    entry.skills = Object.fromEntries(pairs)
  }
  for (const section of FEATURE_SECTIONS) {
    const features = draft[section]
      // The editor has no field for an area effect, so it is kept as it was.
      .map((f) => ({
        name: f.name.trim(),
        text: f.text.trim(),
        ...(f.effect ? { effect: f.effect } : {}),
        ...(f.template?.trim() ? { template: f.template.trim() } : {}),
      }))
      .filter((f) => f.name || f.text)
    if (features.length) entry[section] = features
  }
  if (draft.legendaryActionsPerRound.trim()) entry.legendaryActionsPerRound = number(draft.legendaryActionsPerRound)
  if (draft.initiativeBonus.trim()) entry.initiativeBonus = bonus(draft.initiativeBonus)
  if (draft.colour.trim()) entry.colour = draft.colour.trim()

  const checked = validateStatBlock(entry)
  if (typeof checked === 'string') return { ok: false, error: checked }
  const { id: _id, ...statBlock } = checked
  return { ok: true, statBlock }
}
