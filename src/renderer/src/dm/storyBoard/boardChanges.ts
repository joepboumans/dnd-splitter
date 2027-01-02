import { readBoard, type BoardChange } from '../../../../core/storyBoard'
import type { NotesResponse } from '../../../../shared/api'
import { shownName } from '../noteFiles'

/** A version of the board's text: the one before it with one change made in it. The first is as it was read. */
interface Step {
  text: string
  change?: BoardChange
  before?: Step
}

/** What a Story Board's window shows of its file. */
export interface BoardNow {
  /** The board's text, which can always be read, with the DM's changes that are not saved yet; undefined until the file was read whole once. */
  text?: string
  /** How the file is now: a board, one that can't be read (or that another app emptied, `emptied`), or not there. */
  file: 'whole' | 'damaged' | 'gone'
  /** There are changes that could not be saved. */
  unsaved: boolean
  /** Counts the versions that came from elsewhere. */
  versions: number
}

/** Writes `text` to the file at `path` if that still holds `over`; the answer is null, or else what it holds by now (`api.writeNote`). */
type Write = (path: string, text: string, over: string) => Promise<NotesResponse<string | null>>

/**
 * The one way in which a change enters a Story Board (#525), for as long as its window is open. `change` makes it in what the window shows and
 * at once in the file; every next one, `undo` and `redo` included, waits for the last to be written. All that is known of the file comes in by
 * `file`. What another app wrote is never written over: a change that is not saved yet is made again in that, and Undo starts again.
 */
export class BoardChanges {
  now: BoardNow = { file: 'whole', unsaved: false, versions: 0 }
  private shown?: Step
  /** The step that the file held when it was last whole. */
  private saved?: Step
  /** The step that is being written: the file may hold it before the answer is here. */
  private writing?: Step
  private undone: Step[] = []
  private versions = 0
  private saving?: Promise<boolean>
  private listeners = new Set<() => void>()

  /** `path` is where the file is now: it may be renamed or moved. */
  constructor(
    public path: string,
    private write: Write,
    private tell: (message: string) => void,
    /** Told at once when something is not written yet, and when all is (`holdApp`): often the same again. */
    private unsaved: (unsaved: boolean) => void,
  ) {}

  /** Calls `listener` when `now` changes; returns what stops that. */
  onChange = (listener: () => void) => {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  change(change: BoardChange) {
    if (!this.shown) return
    const { text, gone } = change(this.shown.text)
    if (gone) this.tell(CARD_GONE)
    if (text === this.shown.text) return
    this.undone = []
    this.show({ text, change, before: this.shown })
  }

  undo() {
    if (!this.shown?.before) return
    this.undone.push(this.shown)
    this.show(this.shown.before)
  }

  redo() {
    const step = this.undone.pop()
    if (step) this.show(step)
  }

  /** Writes what is not saved yet; false when something is left that can't be. */
  save(): Promise<boolean> {
    return (this.saving ??= this.saveAll().finally(() => (this.saving = undefined)))
  }

  /** The file holds `text` now: as it was read, as another app left it, or as just written. Null when it is gone or can't be read, undefined when that is not known yet. */
  file(text: string | null | undefined) {
    if (text === undefined) return
    const file = text === null ? 'gone' : readBoard(text) && !this.emptied(text) ? 'whole' : 'damaged'
    if (file === 'whole') this.take(text!)
    this.show(this.shown, file)
  }

  /** Something is not written yet. */
  get pending() {
    return this.shown?.text !== this.saved?.text
  }

  private show(step: Step | undefined, file = this.now.file) {
    this.shown = step
    this.unsaved(this.pending)
    this.put({ text: step?.text, file, unsaved: this.pending && this.now.unsaved, versions: this.versions })
    if (this.pending) void this.save()
  }

  private put(to: Partial<BoardNow>) {
    const next = { ...this.now, ...to }
    if (Object.entries(next).every(([key, value]) => this.now[key as keyof BoardNow] === value)) return
    this.now = next
    this.listeners.forEach((listener) => listener())
  }

  private async saveAll(): Promise<boolean> {
    while (this.pending) {
      if (this.now.file !== 'whole') return this.failed(this.now.file === 'damaged' ? 'its file is damaged' : 'its file is not in the Notes folder any more')
      const step = (this.writing = this.shown!)
      const r = await this.write(this.path, step.text, this.saved!.text)
      if (!r.ok) return this.failed(r.error)
      this.file(r.value ?? step.text)
    }
    return true
  }

  private failed(why: string) {
    this.tell(`${shownName(this.path)} could not be saved: ${why}. Your changes stay here and are tried again with the next one.`)
    this.put({ unsaved: true })
    return false
  }

  /** Another app emptied the file, as some do right before they write it anew: not the DM's own Undo of a new board's first card, nor a file that had nothing in it. */
  private emptied(text: string) {
    return !text.trim() && !!this.saved?.text.trim() && text !== this.writing?.text
  }

  /** The file is a board, with `text`. */
  private take(text: string) {
    const { shown, saved } = this
    if (!shown || !saved) this.shown = this.saved = { text }
    else if (text !== saved.text) {
      const { own, from } = this.notSaved(shown, saved)
      const known = [this.writing, shown, ...own].find((step) => step?.text === text)
      if (known) this.saved = known
      else this.startFrom(text, own, from !== saved)
    }
  }

  /** The changes made since `saved`, and the step they started from: an earlier one than `saved` after an Undo. */
  private notSaved(shown: Step, saved: Step) {
    const before = new Set<Step>()
    for (let step: Step | undefined = saved; step; step = step.before) before.add(step)
    const own: Step[] = []
    let from = shown
    for (; !before.has(from); from = from.before!) own.unshift(from)
    return { own, from }
  }

  /** Another app wrote `text`: what of the DM's is not saved yet (`own`) is made again in that. */
  private startFrom(text: string, own: Step[], undoLost: boolean) {
    this.undone = []
    this.writing = undefined
    let step: Step = (this.saved = { text })
    let lost = false
    for (const { change } of own) {
      const made = change!(step.text)
      lost ||= made.gone
      if (made.text !== step.text) step = { text: made.text, change, before: step }
    }
    this.shown = step
    this.versions++
    if (lost) this.tell(CARD_GONE)
    if (undoLost) this.tell(UNDO_GONE)
  }
}

const CARD_GONE = 'Another app took a card you changed off the Story Board, so that change is gone.'
const UNDO_GONE = 'Another app changed the Story Board before your Undo was saved, so that is gone.'
