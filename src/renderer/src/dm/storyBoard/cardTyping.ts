import { readBoard, typeCard, type BoardCard } from '../../../../core/storyBoard'
import type { Rect } from '../../../../core/types'
import { changedElsewhere, shownName } from '../noteFiles'
import type { BoardChanges } from './boardChanges'
import type { BoardFiles } from './boardFiles'

/** A card to type in: a Note's or a text. */
export type TypedCard = Extract<BoardCard, { type: 'file' | 'text' }>

/** The card the DM types in. */
export interface Typing {
  /** As its board has it, or last had it: a new card, and one another app takes off the board, is drawn for as long as the DM types in it. */
  card: TypedCard
  /** What is typed is not saved yet. */
  unsaved: boolean
  /** Counts the texts that came from elsewhere, each for a new editor. */
  loads: number
  /** The keys that were pressed before its editor was there, which takes them out. */
  early: KeyboardEvent[]
}

/**
 * What the DM types on a Story Board (#526), in one card at a time. It is held here, by the board's window, and not by the card: that can go out
 * of view, be taken off the board by another app or lose its Note, and nothing typed may get lost. It ends with `stop`, once it is saved: a text
 * as one change of the board, a Note in its own file. What can't be saved stays in its card.
 */
export class CardTyping {
  now: Typing | null = null
  /** The text, with what is typed in it so far. */
  text = ''
  /** The text as it is saved, or was when the DM began. */
  private saved = ''
  private saving?: Promise<boolean>
  /** The keys pressed since `start`, until it can begin. */
  private held: KeyboardEvent[] | null = null
  private listeners = new Set<() => void>()

  constructor(
    private files: Pick<BoardFiles, 'get' | 'text' | 'write' | 'make' | 'isGone'>,
    private changes: BoardChanges,
    private ask: (question: string, confirm: string) => Promise<unknown>,
    private tell: (message: string) => void,
    /** Told at the very key that makes it so when something typed is not saved yet, and when it is (`holdApp`). */
    private unsaved: (unsaved: boolean) => void,
  ) {}

  /** Calls `listener` when `now` changes; returns what stops that. */
  onChange = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** Begins in `making`, a card which need not be on the board yet, or one that is still being made (null: it could not be), once what is typed in another is saved. */
  async start(making: TypedCard | Promise<TypedCard | null>) {
    if ('id' in making && this.now?.card.id === making.id) return
    const early = (this.held = [])
    try {
      if (!(await this.stop())) return
      const card = await making
      if (!card) return
      const text = card.type === 'text' ? card.text : await this.files.text(card.path)
      // Gone, as its card says, or the DM went for another card meanwhile.
      if (text === null || this.held !== early) return
      this.text = this.saved = text
      this.put({ card, unsaved: false, loads: 0, early })
    } finally {
      // Whatever happened, or no key would ever reach the board again.
      if (this.held === early) this.held = null
    }
  }

  /** Takes a key pressed while `start` waits, for the editor to come; false when it doesn't, and the key is the board's. */
  hold(key: KeyboardEvent): boolean {
    this.held?.push(key)
    return !!this.held
  }

  edit = (text: string) => {
    this.text = text
    if (this.now) this.put({ ...this.now, unsaved: text !== this.saved })
  }

  /** Card `id` got another place. True when that is only here: the card isn't on the board yet, or no longer. */
  place(id: string, place: Partial<Rect>): boolean {
    const { now } = this
    if (now?.card.id !== id || this.onBoard()) return false
    this.put({ ...now, card: { ...now.card, ...place } })
    return true
  }

  /** Saves what is typed; false when that can't be, or the DM doesn't want it over what another app wrote. */
  save = (): Promise<boolean> => (this.saving ??= this.saveAll().finally(() => (this.saving = undefined)))

  /** Ends it, once all is saved; false when it isn't, and the DM can go on typing. */
  stop = async (): Promise<boolean> => {
    if (!(await this.save())) return false
    this.put(null)
    return true
  }

  /** The board or a file on it changed: the card may be elsewhere and its Note have another name, and a text in which nothing is typed yet is followed. */
  follow = () => {
    const { now } = this
    if (!now) return
    const card = this.onBoard() ?? now.card
    const text = card.type === 'text' ? card.text : this.files.get(card.path)
    const other = !now.unsaved && typeof text === 'string' && text !== this.saved
    if (other) this.text = this.saved = text
    this.put({ ...now, card, loads: now.loads + (other ? 1 : 0) })
  }

  private async saveAll(): Promise<boolean> {
    while (this.now?.unsaved) {
      const { card } = this.now
      const { text } = this
      if (!(card.type === 'text' ? this.saveText(card.id, text) : await this.saveNote(card.path, text))) return false
      this.saved = text
      this.edit(this.text)
    }
    return true
  }

  private saveText(id: string, text: string): boolean {
    const { now, path } = this.changes
    if (now.file === 'gone') return this.failed(`${shownName(path)} is not in the Notes folder any more`)
    const { card } = this.now!
    // A new one with nothing in it is none.
    if (text.trim() || this.onBoard()) this.changes.change((board) => typeCard(board, { ...card, id, type: 'text', text }))
    return true
  }

  private async saveNote(path: string, text: string): Promise<boolean> {
    for (let over = this.saved; ; ) {
      const wrote = await this.files.write(path, text, over)
      // Deleted meanwhile it is made again, as by the Note's own window.
      const r = wrote.ok || !(await this.files.isGone(path)) ? wrote : await this.files.make(path, text)
      if (!r.ok) return this.failed(r.error)
      if (r.value === null || r.value === text) return true
      if (!(await this.ask(changedElsewhere(path), 'Save over them'))) return false
      over = r.value
    }
  }

  private failed(why: string) {
    this.tell(`What you typed could not be saved: ${why}. It stays in its card.`)
    return false
  }

  /** The card as the board has it now. */
  private onBoard(): TypedCard | undefined {
    const { card } = this.now!
    const found = readBoard(this.changes.now.text!)!.cards.find(({ id }) => id === card.id)
    return found?.type === card.type ? (found as TypedCard) : undefined
  }

  private put(next: Typing | null) {
    this.unsaved(!!next?.unsaved)
    const { now } = this
    if (now === next || (now && next && now.unsaved === next.unsaved && now.loads === next.loads && JSON.stringify(now.card) === JSON.stringify(next.card))) return
    this.now = next
    this.listeners.forEach((listener) => listener())
  }
}
