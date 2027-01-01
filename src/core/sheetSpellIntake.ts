// What importing a Character Sheet asks the DM about its spells (ADR-0041): which to add to the Library, which of the Library's to fill in, and
// which say something else. `sheetSpellQuestions` compares, `answerSheetSpells` does what the DM chose, and `settleSheetSpells` does so only
// where the Library still says what the DM saw. Pure.
import { damageTypeIn, spellCatalogue, type CatalogueSpell } from './areaEffects'
import { characterName, fullSpellName, lettersOf, type CharacterSheet, type KnownSheetSpell, type SheetSpell, type SpellTexts } from './characterSheet'
import { changeSpells, parseLibrary, type ClashChoice, type Spell, type SpellChange } from './library'
import { areaInSheetWords } from './sheetSpellArea'
import { baseVersions, differsInLibrary, mostAgreeing, spellMatcher } from './sheetSpellMatch'
import { answerAbout, asked, sameAsked, withSpellAnswers, type Asked, type SpellAnswer, type SpellChoice } from './spellAnswers'
import type { SpellFields } from './spellDraft'
import { fillsIn, type Fillable } from './spellFill'
import { inAppWords, type SpellDetail, type WrittenDetails } from './spellWording'

interface Question {
  /** What its choice is given under. */
  id: string
  /** The sheet spells it is about: one PC may have a spell from several sources. */
  asks: Asked[]
}

/** A Spell to add to the Library or to fill in, for a yes or a no. */
export interface SpellOffer extends Question {
  kind: 'new' | 'fillIn'
  /** As the Library has it after a yes. */
  spell: SpellFields
  /** The Library's Spell or the built-in one that it fills in; null for a new one. */
  library: CatalogueSpell | null
  /** What a fill-in brings. Empty for a new one, which is all new. */
  filled: (keyof Fillable)[]
}

/** A spell of which the sheet's base version and the Library say something else, for Resolve duplicates. */
export interface SpellClash extends Question {
  library: CatalogueSpell
  /** The sheet's, for the window to show; without an area, as the Library's stays. */
  sheet: SpellFields
  differs: SpellDetail[]
  /** The PC's other rows of the spell that follow the Library's, with the details they have of their own: Replace leaves each as the PC has it now. */
  others: Pick<SpellAnswer, 'source' | 'key' | 'said' | 'own'>[]
}

/** All there is to ask after one import. */
export interface SheetSpellQuestions {
  /** By name. */
  offers: SpellOffer[]
  /** By name. */
  clashes: SpellClash[]
  /** The names of the spells new to the Library that the sheet only names, so that there is nothing to offer; in order. Nothing is asked about these. */
  nameOnly: string[]
}

/** A sheet just imported, with what the import has beside it and what the DM answered about that PC's spells until now. */
export interface SheetToAsk {
  sheet: CharacterSheet
  texts: SpellTexts
  answered?: readonly SpellAnswer[]
}

interface Row {
  spell: SheetSpell
  base: WrittenDetails
  asks: Asked
  library: CatalogueSpell | null
}

/**
 * Compares the spells of a sheet just imported with the Library's, each by its base version. `texts` is what the import has beside the
 * sheet, and `answered` what the DM answered before about this PC's spells: about those nothing is asked again.
 */
export function sheetSpellQuestions(sheet: CharacterSheet, texts: SpellTexts, librarySpells: readonly Spell[], answered: readonly SpellAnswer[] = []): SheetSpellQuestions {
  const { known, canPrepare } = sheet.data.spells
  const baseOf = baseVersions(sheet.data.spells)
  const match = spellMatcher(spellCatalogue(librarySpells))
  const source = `Character Sheet \u00B7 ${characterName(sheet)}`
  // A magic item cuts a spell down, so the others tell first.
  const fromItem = (spell: SheetSpell) => Number((spell as Partial<KnownSheetSpell>).group === 'item')
  const all = [...known, ...canPrepare]
    .sort((a, b) => fromItem(a) - fromItem(b))
    .map((spell): Row => {
      const base = baseOf(spell)
      return { spell, base, asks: asked(spell, base), library: match(spell, base) }
    })
    .filter(({ asks }, i, all) => all.findIndex((row) => sameAsked(row.asks, asks)) === i)
  const answerOf = ({ spell, base }: Row) => answerAbout(spell, base, answered)
  const rows = all.filter((row) => !answerOf(row))
  /** The full rules text where the import has it, else the sheet's line, which has the PC's own numbers. */
  const textOf = (of: Row[]) => of.map(({ spell }) => texts.get(spell.key ?? '')).find(Boolean) ?? of.map(({ spell }) => spell.description?.trim()).find(Boolean)

  const groups = new Map<string, Row[]>()
  for (const row of rows) {
    const id = row.library ? `library:${row.library.id}` : `new:${lettersOf(fullSpellName(row.spell))}`
    groups.set(id, [...(groups.get(id) ?? []), row])
  }
  const offers: SpellOffer[] = []
  const clashes: SpellClash[] = []
  const nameOnly: string[] = []
  for (const [id, group] of groups) {
    const { library } = group[0]
    if (!library) {
      const spell = newSpell(group, textOf(group), source)
      if (spell) offers.push({ id, kind: 'new', library, spell, filled: [], asks: group.map(({ asks }) => asks) })
      else nameOnly.push(fullSpellName(group[0].spell))
      continue
    }
    const same = group.filter(({ base }) => !differsInLibrary(library, base).length)
    const filling = fillingOf(library, same, textOf(same))
    const filled = Object.keys(filling) as (keyof Fillable)[]
    if (filled.length) offers.push({ id, kind: 'fillIn', library, spell: { ...fieldsOf(library, source), ...filling }, filled, asks: same.map(({ asks }) => asks) })
    for (const { spell, base, asks } of group.filter((row) => !same.includes(row))) {
      const clash = clashes.find((c) => c.library === library && sameAsked({ ...c.asks[0], source: asks.source, key: asks.key }, asks))
      if (clash) clash.asks.push(asks)
      else {
        const text = textOf([{ spell, base, asks, library }])
        clashes.push({
          id: `${id}:${clashes.length}`,
          library,
          sheet: { name: library.name, ...inAppWords(base), ...(text && { text }), source },
          differs: differsInLibrary(library, base),
          asks: [asks],
          others: all.filter((row) => row.library === library).flatMap((row) => {
            const before = answerOf(row)
            const follows = before ? before.answer !== 'skip' : !differsInLibrary(library, row.base).length
            return follows ? [{ ...row.asks, ...(before?.own && { own: before.own }) }] : []
          }),
        })
      }
    }
  }
  const byName = (a: string, b: string) => a.localeCompare(b)
  return { offers: offers.sort((a, b) => byName(a.spell.name, b.spell.name)), clashes: clashes.sort((a, b) => byName(a.library.name, b.library.name)), nameOnly: nameOnly.sort(byName) }
}

/** What rows that say the same as `spell` have that it leaves blank; of rows that differ among themselves, the first counts. */
function fillingOf(spell: WrittenDetails & Pick<Spell, 'text'>, rows: Row[], text: string | undefined): Fillable {
  return rows.reduce<Fillable>((filling, { base }) => {
    const filled = { ...spell, ...filling }
    return differsInLibrary(filled, base).length ? filling : { ...filling, ...fillsIn(filled, { ...base, text }) }
  }, {})
}

/** The Spell that rows of one name make, or null when the sheet has no more than that name. */
function newSpell(rows: Row[], text: string | undefined, source: string): SpellFields | null {
  const told = ({ base }: Row) => Object.entries(inAppWords(base)).filter(([, value]) => value !== false)
  const first = rows.find((row) => told(row).some(([detail]) => detail !== 'level')) ?? rows[0]
  const details = Object.fromEntries(told(first))
  const all: Fillable = { ...details, ...fillingOf(details, rows, text) }
  if (!Object.keys(all).some((part) => part !== 'level')) return null
  const area = rows.map(({ spell, base }) => areaInSheetWords(base.range, spell.description)).find(Boolean)
  const damageType = damageTypeIn((text ?? '').replace(/\bdmg\b/gi, 'damage'))
  return { name: fullSpellName(first.spell), ...area, ...(damageType && { damageType }), ...all, source }
}

/** A Spell's own fields; those of a built-in one as the Library gets it, with the sheet as its Source. */
function fieldsOf({ id: _id, kind, ...fields }: CatalogueSpell, source: string): SpellFields {
  return kind === 'srd' ? { ...fields, source } : fields
}

const RESOLVED: readonly unknown[] = ['keepBoth', 'skip', 'replace'] satisfies ClashChoice[]

/**
 * Does what the DM chose, by question id, in the Library text: the new text, or the same one when nothing changes, and the answers to
 * remember (`rememberSpellAnswers`). A question without a choice decides nothing, so the next import asks it again. Throws, with
 * nothing to write, when the Library no longer has a Spell the questions are about.
 */
export function answerSheetSpells(json: string, { offers, clashes }: SheetSpellQuestions, choices: Record<string, SpellChoice>): { json: string; answers: SpellAnswer[] } {
  const chosen = <Q extends Question>(questions: Q[], valid: (choice: unknown) => boolean) => questions.flatMap((question) => (Object.hasOwn(choices, question.id) && valid(choices[question.id]) ? [{ question, choice: choices[question.id] }] : []))
  const offered = chosen(offers, (choice) => choice === 'yes' || choice === 'no')
  const resolved = chosen(clashes, (choice) => RESOLVED.includes(choice))

  const changes = [
    ...offered.flatMap(({ question, choice }): { of: string; change: SpellChange }[] => {
      const { id, library, spell } = question
      if (choice === 'no') return []
      return [{ of: library?.id ?? id, change: library ? { kind: 'fillIn', id: library.id, told: spell } : { kind: 'add', spell } }]
    }),
    ...resolved.flatMap(({ question, choice }) => {
      const { library, sheet } = question
      return choice === 'replace' ? [{ of: library.id, change: { kind: 'replace' as const, id: library.id, told: sheet } }] : []
    }),
  ]
  const { json: after, ids } = changeSpells(json, changes.map(({ change }) => change))
  const parsed = parseLibrary(after)
  if (!parsed.ok) throw new Error(parsed.error)
  const catalogue = spellCatalogue(parsed.spells)
  /** By a question's Library Spell, or by its id for a new one: the Library Spell it is now, also one in a built-in's place. */
  const now = new Map(changes.map(({ of }, i) => [of, ids[i]]))
  const answeredHere = (about: Asked) => offered.some(({ question }) => question.asks.some((asks) => sameAsked(asks, about)))
  /** Of which details the Library, as it is now, says something else: the Spell of that name that `said` agrees with most, as `spellMatcher` has it. */
  const differsNow = (said: WrittenDetails, of: string) => {
    const spell = catalogue.find(({ id }) => id === (now.get(of) ?? of))
    return spell ? differsInLibrary(mostAgreeing(catalogue.filter(({ name }) => lettersOf(name) === lettersOf(spell.name)), said), said) : []
  }
  /** Those are the PC's own. After a no there are some when another source's version replaced the Library's. */
  const answer = (asks: Asked[], choice: SpellChoice, of: string): SpellAnswer[] =>
    asks.map((about) => {
      const own = choice === 'skip' ? [] : differsNow(about.said, of)
      return { ...about, answer: choice, ...(own.length && { own }) }
    })
  /** What a Replace takes away from the PC's other rows becomes their own; where the PC followed what the DM wrote in the Library, it still does. */
  const leftAsIs = ({ library, others }: SpellClash): SpellAnswer[] =>
    others.filter((about) => !answeredHere(about)).flatMap(({ own: before = [], ...about }) => {
      const followed = differsInLibrary(library, about.said).filter((detail) => !before.includes(detail))
      const own = differsNow(about.said, library.id).filter((detail) => !followed.includes(detail))
      return own.length ? [{ ...about, answer: 'keepBoth', own }] : []
    })
  return {
    json: after,
    answers: [
      ...offered.flatMap(({ question, choice }) => answer(question.asks, choice, question.library?.id ?? question.id)),
      ...resolved.flatMap(({ question, choice }) => [
        ...answer(question.asks, choice, question.library.id),
        ...(choice === 'replace' ? leftAsIs(question) : []),
      ]),
    ],
  }
}

/**
 * {@link answerSheetSpells} for a Library that may have changed since the questions were put, by another import or by the DM. An answer counts only
 * when its question would still be the same: any other writes and remembers nothing, and `again` is what there is to ask now about those spells.
 */
export function settleSheetSpells(json: string, { sheet, texts, answered = [] }: SheetToAsk, questions: SheetSpellQuestions, choices: Record<string, SpellChoice>): { json: string; answers: SpellAnswer[]; again: SheetSpellQuestions } {
  const askedOf = (text: string, before: readonly SpellAnswer[]) => {
    const parsed = parseLibrary(text)
    if (!parsed.ok) throw new Error(parsed.error)
    return sheetSpellQuestions(sheet, texts, parsed.spells, before)
  }
  const content = ({ id: _id, ...question }: Question) => JSON.stringify(question)
  const now = askedOf(json, answered)
  const same = new Set([...now.offers, ...now.clashes].map(content))
  const stands = (question: Question) => same.has(content(question))
  const { json: after, answers } = answerSheetSpells(json, { ...questions, offers: questions.offers.filter(stands), clashes: questions.clashes.filter(stands) }, choices)
  const missed = [...questions.offers, ...questions.clashes].filter((question) => !stands(question) && Object.hasOwn(choices, question.id)).flatMap(({ asks }) => asks)
  const { offers, clashes } = missed.length ? askedOf(after, withSpellAnswers(sheet.data, answered, answers)) : { offers: [], clashes: [] }
  const aboutMissed = ({ asks }: Question) => asks.some((ask) => missed.some((of) => sameAsked(of, ask)))
  // What the sheet only names was said the first time.
  return { json: after, answers, again: { offers: offers.filter(aboutMissed), clashes: clashes.filter(aboutMissed), nameOnly: [] } }
}
