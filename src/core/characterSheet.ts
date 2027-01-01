// The Character Sheet: what a player's More Purple More Better (MPMB) sheet holds, copied for the DM to read (#277).
// Plain JSON only, since the Project keeps it. `null` means the sheet leaves that field blank or it could not be read.
import { isRecord } from './library'
import type { SpellDetail } from './spellWording'

/** In the order the sheet and the DM's view have them. */
export const ABILITY_KEYS = ['Str', 'Dex', 'Con', 'Int', 'Wis', 'Cha'] as const
export type AbilityKey = (typeof ABILITY_KEYS)[number]

export interface SheetHeader {
  name: string | null
  /** As the sheet words it, for example "Fighter 3, Wizard 2". */
  classAndLevels: string | null
  level: number | null
  race: string | null
  ac: number | null
  hpMax: number | null
  /** Text: a sheet may list several speeds. */
  speed: string | null
  initiative: number | null
  proficiencyBonus: number | null
  passivePerception: number | null
}

export interface SheetAbility {
  ability: AbilityKey
  score: number | null
  modifier: number | null
  save: number | null
  saveProficient: boolean
}

export interface SheetSkill {
  name: string
  ability: AbilityKey
  modifier: number | null
  proficient: boolean
  expertise: boolean
}

export interface SheetAttack {
  name: string
  /** Text: "+5" or "DC 13". */
  toHit: string | null
  damage: string | null
  damageType: string | null
  range: string | null
  description: string | null
}

export interface SheetFeat {
  name: string
  note: string | null
  description: string | null
}

export interface SheetLimitedFeature {
  name: string
  /** How many uses; text, since a sheet may hold a die or a formula. */
  uses: string | null
  /** When the uses come back, for example "long rest". */
  recovery: string | null
  /** Where it came from, as its tooltip says: "Fighter: Second Wind". Empty when it does not say. */
  sources: string[]
}

/** One of the sheet's own action lines. */
export interface SheetAction {
  /** In the sheet's words, for example "Second Wind (1d10+2)". */
  text: string
  /** As {@link SheetLimitedFeature.sources}; may be several. */
  sources: string[]
}

export interface SheetActions {
  actions: SheetAction[]
  bonusActions: SheetAction[]
  reactions: SheetAction[]
}

export interface SheetSpellSlots {
  level: number
  total: number
}

/** Why a spell is among the known ones. Race, feat and item win over the others. */
export type SheetSpellGroup = 'cantrip' | 'always-prepared' | 'race' | 'feat' | 'item' | 'known'

/** The details the sheet also has of the spell before any feature changed it. Not the save, which no feature changes. */
export interface SheetSpellBase {
  level?: number
  time?: string
  range?: string
  duration?: string
}

/** The cell of a spell's row that says each detail of the spell; its concentration stands with the duration. */
export const CELL_OF = { level: 'level', castingTime: 'time', range: 'range', save: 'save', duration: 'duration', concentration: 'duration' } as const satisfies Record<SpellDetail, keyof SheetSpell>

/** A feature that changed a spell's row. */
export interface SheetSpellChange {
  /** In the sheet's words: "Warlock: Agonizing Blast". */
  feature: string
  /** The details in `base` that its own words speak of. None for one that changed only the description, or whose words do not say. */
  details: (keyof SheetSpellBase)[]
}

export interface SheetSpell {
  /** As the sheet prints it: long names are abbreviated, and a ritual ends in "(R)". */
  name: string
  /** 0 for a cantrip. */
  level: number | null
  /**
   * What names the spell for good: its full name in lower case, sometimes with an ending, such as "arcane weapon-uaa3".
   * Null only on a sheet imported before the app read these details (#436).
   */
  key: string | null
  /** Its name in full, left out when `name` or `key` gives that already: {@link fullSpellName} has it for every spell. */
  fullName?: string
  /**
   * What gives the PC the spell, by the sheet's own key for it: "cleric", "magic initiate". A PC can have a spell from two
   * of them, with different details. Left out when the sheet does not say.
   */
  source?: string
  /**
   * What the spell is before the PC's features changed it, in the longer words of the sheet's tooltip ("1 action"): only the
   * details of which the row says something else, or nothing. So `{ ...spell, ...spell.base }` is the base version.
   * Left out when there is none, also for a spell without such a tooltip. They are compared by meaning (`sameDetail`); a row in
   * words that can't be read counts as something else.
   */
  base?: SheetSpellBase
  /**
   * The features the sheet names as having changed the row, its description included. Some change a row without being named,
   * so `base` can have a detail that none of these has. Left out when it names none.
   */
  changedBy?: SheetSpellChange[]
  /** The casting time as the sheet writes it: "1 a", "1 bns", "1 rea", "1a/bns", "10 min". */
  time: string | null
  range: string | null
  /** The ability it is a save of; null also when there is none. */
  save: string | null
  duration: string | null
  /** The sheet's one-line summary. */
  description: string | null
}

export interface KnownSheetSpell extends SheetSpell {
  group: SheetSpellGroup
}

export interface SheetSpells {
  slots: SheetSpellSlots[]
  /** Set when warlock is the only class that gives slots, so they come back on a short rest (#439). Not on a sheet imported before the app read this. */
  slotsBackOnShortRest?: true
  /** What the PC always has: cantrips, always-prepared, race, feat and item spells, and all a caster who does not prepare knows. */
  known: KnownSheetSpell[]
  /** What a prepared caster picks from, up to the level they can prepare: the class list, or the spellbook. No cantrips. The sheet does not say which are prepared today. */
  canPrepare: SheetSpell[]
}

export interface CharacterSheetData {
  header: SheetHeader
  abilities: SheetAbility[]
  /** In the sheet's own order: by name or by ability. */
  skills: SheetSkill[]
  attacks: SheetAttack[]
  /** One long text; the sheet has no list of them. */
  classFeatures: string | null
  feats: SheetFeat[]
  limitedFeatures: SheetLimitedFeature[]
  /** Null on a sheet imported before the app read these (#435): only a Re-import can tell whether it has any. */
  actionLines: SheetActions | null
  spells: SheetSpells
}

/** One reading of a sheet's PDF. */
export interface CharacterSheetReading {
  data: CharacterSheetData
  /** For example "13.2.3+241220"; null when the PDF does not say. */
  sheetVersion: string | null
  /** The PDF fields that are missing or hold something unexpected. `N` stands for any row, `*` for any ending. */
  unreadFields: string[]
}

/**
 * The full rules text of a sheet's spells, by `key`, without what the PC's features change. Only the import has it: it is too
 * long to keep in the Project.
 */
export type SpellTexts = ReadonlyMap<string, string>

/** What a PC keeps: a reading, and where and when it was imported. */
export interface CharacterSheet extends CharacterSheetReading {
  pdfPath: string
  /** Milliseconds since 1970, to compare with the PDF's modified time. */
  importedAt: number
}

/**
 * Whether a sheet's PDF was modified after the import. `no-change-seen` also stands for a PDF that is gone;
 * `not-followed` for one the app does not look at by itself, such as a PDF on another computer.
 */
export type SheetChange = 'changed' | 'no-change-seen' | 'not-followed'

/** "+5 to hit · 1d6+2 Bludgeoning · Melee"; a save stays as the sheet has it, "DC 15". */
export function attackLine({ toHit, damage, damageType, range }: SheetAttack): string {
  const hit = toHit && /^[+\-−]?\d/.test(toHit) ? `${toHit} to hit` : toHit
  return [hit, [damage, damageType].filter(Boolean).join(' '), range].filter(Boolean).join(' · ')
}

/** Spells by the level the PC has them at, cantrips first and an unknown level last. */
export function byLevel<T extends { details: { level?: number } }>(spells: T[]): { level: number | null; spells: T[] }[] {
  const levelOf = ({ details }: T) => details.level ?? null
  const levels = [...new Set(spells.map(levelOf))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity))
  return levels.map((level) => ({ level, spells: spells.filter((s) => levelOf(s) === level) }))
}

/** At the end of a name, with at most one pair inside: "(1d10+2)", "[max (3)]". */
const END_BRACKETS = /(?:\((?:[^()]|\([^()]*\))*\)|\[[^[\]]*\])$/

/** A name to compare with: without what is in brackets at its end. */
export function bareName(name: string): string {
  const all = name.trim().toLowerCase()
  let bare = all
  while (END_BRACKETS.test(bare)) bare = bare.replace(END_BRACKETS, '').trim()
  return bare || all
}

/** A spell's name without "(R)", the sheet's mark for a ritual, and without the ◉ that names of a 2024 sheet had before #488. */
export const withoutRitual = (name: string) => name.replace(/\s*\(R\)\s*$/i, '').replace(/\s?\u25C9$/, '')

/** What the key of a playtest version ends in, such as "-uaa3": no part of the name. Other hyphens are. */
const PLAYTEST_ENDING = /-ua[a-z0-9_]*$/i

/** A spell's name from its key, in title case: "Protection from Evil and Good". The key has no accents. */
export function nameFromKey(key: string): string {
  return key
    .replace(PLAYTEST_ENDING, '')
    .replace(/[^\s/-]+/g, (word, at: number) => (at > 0 && /^(of|the|from|and|or|to|with|in|into|without)$/.test(word) ? word : word[0].toUpperCase() + word.slice(1)))
}

/** The letters and digits of a name, to compare with: case, accents and punctuation do not count. */
export function lettersOf(name: string): string {
  return name.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase()
}

/** A sheet spell's name in full, without the sheet's marks and abbreviations. */
export function fullSpellName({ name, key, fullName }: Pick<SheetSpell, 'name' | 'key' | 'fullName'>): string {
  if (fullName) return fullName
  const printed = withoutRitual(name)
  const keyed = key && nameFromKey(key)
  return !keyed || lettersOf(printed) === lettersOf(keyed) ? printed : keyed
}

/** What a PC made from a sheet is called: the sheet's character, or the PDF's file name when the sheet has no name. */
export function characterName(sheet: CharacterSheet): string {
  return sheet.data.header.name?.trim() || pdfName(sheet).replace(/\.pdf$/i, '').trim() || 'PC'
}

/** The PDF's file name; its path may be another computer's, with either kind of slash. */
export function pdfName({ pdfPath }: Pick<CharacterSheet, 'pdfPath'>): string {
  return pdfPath.split(/[\\/]/).pop()!
}

/**
 * A Character Sheet as a Project file holds it, made safe to show: a hand-edited or damaged file may hold anything
 * here. A part of the wrong kind becomes blank, a list keeps its sound rows; null when no sheet is left to speak of.
 */
export function storedCharacterSheet(stored: unknown): CharacterSheet | null {
  if (!isRecord(stored) || !isRecord(stored.data)) return null
  const { header, abilities, skills, attacks, classFeatures, feats, limitedFeatures, actionLines, spells } = stored.data
  const h = isRecord(header) ? header : {}
  const s = isRecord(spells) ? spells : {}
  const lines = isRecord(actionLines) ? actionLines : {}
  return {
    pdfPath: text(stored.pdfPath) ?? '',
    importedAt: number(stored.importedAt) ?? 0,
    sheetVersion: text(stored.sheetVersion),
    unreadFields: texts(stored.unreadFields),
    data: {
      header: {
        name: text(h.name),
        classAndLevels: text(h.classAndLevels),
        level: number(h.level),
        race: text(h.race),
        ac: number(h.ac),
        hpMax: number(h.hpMax),
        speed: text(h.speed),
        initiative: number(h.initiative),
        proficiencyBonus: number(h.proficiencyBonus),
        passivePerception: number(h.passivePerception),
      },
      abilities: rows(abilities, (a) =>
        isAbility(a.ability) && { ability: a.ability, score: number(a.score), modifier: number(a.modifier), save: number(a.save), saveProficient: a.saveProficient === true },
      ),
      skills: rows(skills, (k) =>
        isAbility(k.ability) && named(k, (name) => ({ name, ability: k.ability as AbilityKey, modifier: number(k.modifier), proficient: k.proficient === true, expertise: k.expertise === true })),
      ),
      attacks: rows(attacks, (a) =>
        named(a, (name) => ({ name, toHit: text(a.toHit), damage: text(a.damage), damageType: text(a.damageType), range: text(a.range), description: text(a.description) })),
      ),
      classFeatures: text(classFeatures),
      feats: rows(feats, (f) => named(f, (name) => ({ name, note: text(f.note), description: text(f.description) }))),
      limitedFeatures: rows(limitedFeatures, (f) => named(f, (name) => ({ name, uses: text(f.uses), recovery: text(f.recovery), sources: texts(f.sources) }))),
      actionLines: actionLines === undefined || actionLines === null ? null : { actions: actionRows(lines.actions), bonusActions: actionRows(lines.bonusActions), reactions: actionRows(lines.reactions) },
      spells: {
        slots: rows(s.slots, ({ level, total }) => isNumber(level) && isNumber(total) && { level, total }),
        ...(s.slotsBackOnShortRest === true && { slotsBackOnShortRest: true }),
        known: rows(s.known, (k) => named(k, (name) => ({ ...spell(name, k), group: SPELL_GROUPS.find((g) => g === k.group) ?? 'known' }))),
        canPrepare: rows(s.canPrepare, (p) => named(p, (name) => spell(name, p))),
      },
    },
  }
}

type Stored = Record<string, unknown>


/** In the order the DM reads them. */
export const SPELL_GROUPS: readonly SheetSpellGroup[] = ['cantrip', 'always-prepared', 'race', 'feat', 'item', 'known']


const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isAbility = (v: unknown): v is AbilityKey => ABILITY_KEYS.includes(v as AbilityKey)
const text = (v: unknown) => (typeof v === 'string' ? v : null)
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((t) => typeof t === 'string') : [])
const number = (v: unknown) => (isNumber(v) ? v : null)
const named = <T>(row: Stored, read: (name: string) => T): T | false => typeof row.name === 'string' && read(row.name)
const spell = (name: string, row: Stored): SheetSpell => ({
  name,
  level: number(row.level),
  key: text(row.key),
  time: text(row.time),
  range: text(row.range),
  save: text(row.save),
  duration: text(row.duration),
  description: text(row.description),
  ...sound({ fullName: text(row.fullName), source: text(row.source), base: isRecord(row.base) ? baseDetails(row.base) : null, changedBy: changes(row.changedBy) }),
})
const baseDetails = ({ level, time, range, duration }: Stored): SheetSpellBase => sound({ level: number(level), time: text(time), range: text(range), duration: text(duration) })
const BASE_DETAILS: readonly unknown[] = ['level', 'time', 'range', 'duration'] satisfies (keyof SheetSpellBase)[]
const changes = (list: unknown): SheetSpellChange[] =>
  rows(list, ({ feature, details }) => typeof feature === 'string' && { feature, details: texts(details).filter((d): d is keyof SheetSpellBase => BASE_DETAILS.includes(d)) })
/** Without the parts that hold nothing, as a sheet leaves them out. */
const sound = <T extends object>(parts: T): { [K in keyof T]?: NonNullable<T[K]> } =>
  Object.fromEntries(Object.entries(parts).filter(([, part]) => part !== null && !(typeof part === 'object' && Object.keys(part).length === 0))) as { [K in keyof T]?: NonNullable<T[K]> }

const actionRows = (list: unknown): SheetAction[] => rows(list, (a) => typeof a.text === 'string' && { text: a.text, sources: texts(a.sources) })

/** The rows `read` can make something of. */
function rows<T>(list: unknown, read: (row: Stored) => T | false): T[] {
  return (Array.isArray(list) ? list : []).flatMap((row) => (isRecord(row) && read(row)) || [])
}
