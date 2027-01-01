// What the DM is asked about the spells of each Character Sheet just imported (#488, ADR-0041): for one import at a time, what the sheet
// has that the Library lacks or words otherwise. Main holds the questions, so a window sends only choices, by their ids.
import { isDeepStrictEqual } from 'node:util'
import type { SpellTexts } from '../core/characterSheet'
import type { Session } from '../core/session'
import type { SheetSpellQuestions, SheetToAsk } from '../core/sheetSpellIntake'
import type { SpellChoice } from '../core/spellAnswers'
import type { SheetSpellAsk } from '../shared/api'
import type { LibraryStore } from './libraryStore'

/** An import whose spells the DM was not asked about yet. */
interface Waiting extends Pick<SheetToAsk, 'sheet' | 'texts'> {
  /** The Project it was for: PC ids repeat between Projects. */
  session: Session
  pcId: string
}

interface Parts {
  session: () => Session
  library: () => LibraryStore
  /** Shows the DM View what to ask; null when there is nothing (more) to ask. */
  show: (ask: SheetSpellAsk | null) => void
}

const anyOf = ({ offers, clashes }: SheetSpellQuestions) => offers.length + clashes.length > 0

export class SheetSpellAsking {
  private waiting: Waiting[] = []
  private open: { of: Waiting; questions: SheetSpellQuestions; ask: SheetSpellAsk } | null = null
  /** Numbers what is asked, so an answer never lands on a later question. */
  private asked = 0

  constructor(private readonly parts: Parts) {}

  /** Asks about the sheet `pcId` just got, in place of what was still to ask about the one it had; after the imports before it. */
  imported(pcId: string, texts: SpellTexts) {
    const sheet = this.pc(pcId)?.sheet
    if (!sheet) return
    this.waiting = [...this.waiting.filter((of) => of.pcId !== pcId), { session: this.parts.session(), pcId, sheet, texts }]
    if (!this.open || this.open.of.pcId === pcId) this.next()
    else this.follow()
  }

  /** After any change of the Project: closes the question when its sheet is gone (the PC deleted, the import undone, another Project opened) and asks the next. */
  follow() {
    if (this.open && !this.stands(this.open.of)) this.next()
  }

  /** Tells the DM View what is open now, if anything. */
  tell() {
    this.parts.show(this.open?.ask ?? null)
  }

  /**
   * Does what the DM chose, by question id, and remembers it with the PC; what has no choice is asked at the next import. What the Library says
   * otherwise by now is left alone and asked about again. Throws, with nothing written and the question still open, when the Library can't be read or written.
   */
  answer(askId: number, choices: Record<string, SpellChoice>) {
    if (this.open?.ask.id !== askId || !this.stands(this.open.of)) throw new Error('This question is no longer open; nothing was changed')
    if (isDeepStrictEqual(choices, {})) return this.next()
    const { of, questions } = this.open
    const { answers, again } = this.parts.library().settleSheetSpells(this.toAsk(of), questions, choices)
    if (answers.length) of.session.dispatch({ type: 'rememberSpellAnswers', pcId: of.pcId, answers })
    if (!anyOf(again)) return this.next()
    this.put(of, again, true)
    this.tell()
  }

  /** Done with what is open: asks about the first import that has something to ask. */
  private next() {
    const had = this.open !== null
    this.open = null
    while (!this.open && this.waiting.length) this.ask(this.waiting.shift()!)
    if (had || this.open) this.tell()
  }

  private ask(of: Waiting) {
    if (!this.stands(of)) return
    try {
      const questions = this.parts.library().sheetSpellQuestions(this.toAsk(of))
      if (anyOf(questions)) this.put(of, questions, false)
    } catch {
      // An unusable Library: the Vault says what is wrong with it, and the next import asks.
    }
  }

  private put(of: Waiting, questions: SheetSpellQuestions, again: boolean) {
    this.open = { of, questions, ask: { id: ++this.asked, pcName: this.pc(of.pcId)!.name, again, ...questions } }
  }

  private pc(pcId: string) {
    return this.parts.session().dmModel().pcs.find((pc) => pc.id === pcId)
  }

  private stands({ session, pcId, sheet }: Waiting): boolean {
    return session === this.parts.session() && isDeepStrictEqual(this.pc(pcId)?.sheet, sheet)
  }

  private toAsk({ pcId, sheet, texts }: Waiting): SheetToAsk {
    return { sheet, texts, answered: this.pc(pcId)?.tracking?.spellAnswers }
  }
}
