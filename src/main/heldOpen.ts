/**
 * Keeps the DM View open while its page has something that is not saved (#525), until that says it may close. The page alone can't: Chromium
 * waits for its `beforeunload` no longer than half a second or so, so what a busy page had not saved would be lost unasked.
 */
export class HeldOpen {
  private unsaved = false
  private waiting = false

  /** `ask` tells the page to ask the DM. */
  constructor(private ask: () => void) {}

  /** The page has something that is not saved, or no longer has. It says so when it is asked too, which shows that it answers. */
  told(unsaved: boolean) {
    this.unsaved = unsaved
    this.waiting = false
  }

  /** As the DM View is to close: whether it stays for now, its page asked. Not when that still hasn't answered the last time, or the DM could never leave. */
  holds(): boolean {
    if (!this.unsaved || this.waiting) return false
    this.waiting = true
    this.ask()
    return true
  }
}
