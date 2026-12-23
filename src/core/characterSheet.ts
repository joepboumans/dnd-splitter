// The Character Sheet: what a player's More Purple More Better (MPMB) sheet holds, copied for the DM to read (#277).
// Plain JSON only, since the Project keeps it. `null` means the sheet leaves that field blank or it could not be read.

export type AbilityKey = 'Str' | 'Dex' | 'Con' | 'Int' | 'Wis' | 'Cha'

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
}

export interface SheetSpellSlots {
  level: number
  total: number
}

/** Why a spell is among the known ones. Race, feat and item win over the others. */
export type SheetSpellGroup = 'cantrip' | 'always-prepared' | 'race' | 'feat' | 'item' | 'known'

export interface SheetSpell {
  /** As the sheet prints it: long names are abbreviated, and a ritual ends in "(R)". */
  name: string
  /** 0 for a cantrip. */
  level: number | null
  /** The class, race or feat the spell comes from. */
  source: string | null
}

export interface KnownSheetSpell extends SheetSpell {
  group: SheetSpellGroup
}

export interface SheetSpells {
  slots: SheetSpellSlots[]
  /** What the PC always has: cantrips, always-prepared, race, feat and item spells, and all a caster who does not prepare knows. */
  known: KnownSheetSpell[]
  /** What a prepared caster picks from: the class list, or the spellbook. The sheet does not say which are prepared today. */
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

/** What a PC keeps: a reading, and where and when it was imported. */
export interface CharacterSheet extends CharacterSheetReading {
  pdfPath: string
  /** Milliseconds since 1970, to compare with the PDF's modified time. */
  importedAt: number
}
