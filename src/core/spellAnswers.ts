// What the DM answered about a PC's spells when its Character Sheet was imported (ADR-0041), kept with what is tracked on that
// sheet. It tells which questions an import need not ask again, and which details the PC keeps as its own. Pure.
import type { CharacterSheetData, SheetSpell } from './characterSheet'
import { isRecord, validateSpell, type ClashChoice } from './library'
import { baseVersions } from './sheetSpellMatch'
import { inAppWords, sameDetail, SPELL_DETAILS, type SpellDetail, type SpellDetails, type WrittenDetails } from './spellWording'

/** To a spell offered to add or fill in: yes or no. To one that differs from the Library's: what Resolve duplicates offers. */
export type SpellChoice = 'yes' | 'no' | ClashChoice
const CHOICES: readonly unknown[] = ['yes', 'no', 'keepBoth', 'skip', 'replace'] satisfies SpellChoice[]

/**
 * The answer about one sheet spell: that key from that source, and with `said` as its base version. A sheet may list a spell twice under one
 * source; only when the two say different things are those two answers.
 */
export interface SpellAnswer {
  /** As {@link SheetSpell.source}. */
  source?: string
  key: string
  /** What the sheet said of its base version when the DM answered, in the app's words. */
  said: SpellDetails
  answer: SpellChoice
  /** The details that are the PC's own, as the sheet has them, over the Library's. Left out when there are none. */
  own?: SpellDetail[]
}

/** A sheet spell as the DM is asked about it: what tells its answer from another's. */
export type Asked = Pick<SpellAnswer, 'source' | 'key' | 'said'>

/** `base` is what the spell's base version says ({@link baseVersions}). */
export function asked({ source, key, name }: SheetSpell, base: WrittenDetails): Asked {
  return { ...(source !== undefined && { source }), key: key ?? name.toLowerCase(), said: inAppWords(base) }
}

const ofOneSpell = (a: Asked, b: Asked) => a.source === b.source && a.key === b.key

/** Whether a sheet says nothing else than it did; a detail it did not have before is something else. */
const saysTheSame = (a: SpellDetails, b: SpellDetails) => SPELL_DETAILS.every((detail) => sameDetail(detail, a, b) ?? a[detail] === b[detail])

/** Whether two are the same question. */
export const sameAsked = (a: Asked, b: Asked) => ofOneSpell(a, b) && saysTheSame(a.said, b.said)

/** The answer the DM gave about a sheet spell; undefined when it was not asked, or the sheet says something else since. */
export function answerAbout(spell: SheetSpell, base: WrittenDetails, answers: readonly SpellAnswer[] = []): SpellAnswer | undefined {
  const now = asked(spell, base)
  return answers.find((answer) => sameAsked(answer, now))
}

/** `before` with new answers, without the older ones about the same and those about what the sheet says no longer of these spells. */
export function withSpellAnswers({ spells }: CharacterSheetData, before: readonly SpellAnswer[] = [], answers: readonly SpellAnswer[]): SpellAnswer[] {
  const baseOf = baseVersions(spells)
  const now = [...spells.known, ...spells.canPrepare].map((spell) => asked(spell, baseOf(spell)))
  const outdated = (old: SpellAnswer) => answers.some((answer) => sameAsked(old, answer)) || (answers.some((answer) => ofOneSpell(old, answer)) && !now.some((spell) => sameAsked(old, spell)))
  return [...before.filter((old) => !outdated(old)), ...structuredClone(answers)]
}

/** As a Project file holds them: what is unsound is left out. */
export function storedSpellAnswers(stored: unknown): SpellAnswer[] {
  return (Array.isArray(stored) ? stored : []).flatMap((entry): SpellAnswer[] => {
    if (!isRecord(entry) || typeof entry.key !== 'string' || !isRecord(entry.said) || !CHOICES.includes(entry.answer)) return []
    const said = validateSpell({ id: 'said', name: 'said', ...onlyDetails(entry.said) })
    if (typeof said === 'string') return []
    const own = Array.isArray(entry.own) ? SPELL_DETAILS.filter((detail) => (entry.own as unknown[]).includes(detail)) : []
    return [{ ...(typeof entry.source === 'string' && { source: entry.source }), key: entry.key, said: onlyDetails(said), answer: entry.answer as SpellChoice, ...(own.length && { own }) }]
  })
}

const onlyDetails = (from: object): SpellDetails => Object.fromEntries(Object.entries(from).filter(([detail]) => (SPELL_DETAILS as readonly string[]).includes(detail)))
