import { app, BrowserWindow, screen, type Display } from 'electron'
import { windowIcon } from './appIcon'
import { decideTableDisplay } from './displays'
import { loadPage, webPreferences } from './page'

/** What the Table View window asks of the rest of main. */
interface Main {
  /** The Table Display the DM picked last, as saved. */
  pickedDisplayId: () => number | null
  /** Told after it was shown, hidden or moved, by the DM or by itself. */
  changed: () => void
}

/**
 * The life of the Table View window: whether the DM has it shown, on which display, and the opening and closing of it. Main says what
 * the DM wants and hands it what players see; what is in that is not its business.
 */
export class TableViewWindow {
  private win: BrowserWindow | null = null
  private quitting = false
  /** False while it is Hidden: at startup, so prep happens out of the players' sight, and after the DM hides it. */
  shown = false
  /** The display it is Fullscreen on, or will be once shown; null for Windowed. */
  displayId: number | null = null
  /** The DM has to pick a Table Display first. */
  needsDisplayPick = false

  constructor(private readonly main: Main) {
    app.on('before-quit', () => (this.quitting = true))
  }

  /** Sends its page a message, if there is a page. */
  send(channel: string, ...values: unknown[]) {
    if (this.win && !this.win.isDestroyed()) this.win.webContents.send(channel, ...values)
  }

  /** Opens it on the display the DM picked (see `moveTo`). */
  show() {
    if (this.shown) return
    this.shown = true
    this.open(screen.getAllDisplays().find((d) => d.id === this.displayId) ?? null)
    this.main.changed()
  }

  /** Closes it; showing it again opens it on the Table Display picked in Settings, Table View. */
  hide() {
    if (!this.shown) return
    this.destroy()
    this.markHidden()
  }

  /** The DM picked this Table Display, or Windowed (null): there at once if it is shown, else when it is. */
  moveTo(displayId: number | null) {
    this.needsDisplayPick = false
    const display = screen.getAllDisplays().find((d) => d.id === displayId) ?? null
    if (this.shown) this.open(display)
    else this.displayId = display?.id ?? null
    this.main.changed()
  }

  /** Works out which display it belongs on, and moves it there once the DM has shown it. */
  place() {
    const decision = decideTableDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay().id, this.main.pickedDisplayId())
    if (decision.kind === 'ask') {
      // Only ask the DM to pick a Table Display (in Settings, Table View) once they want the Table View window up.
      this.needsDisplayPick = this.shown
    } else {
      this.needsDisplayPick = false
      const target = decision.kind === 'use' ? decision.display : null
      const alreadyThere = this.win && !this.win.isDestroyed() && this.displayId === (target?.id ?? null)
      if (this.shown && !alreadyThere) this.open(target)
      else if (!this.shown) this.displayId = target?.id ?? null
    }
    this.main.changed()
  }

  /** A display came, went or changed. */
  displaysChanged() {
    const stillThere = screen.getAllDisplays().some((d) => d.id === this.displayId)
    // A Windowed Table View window stays where the DM put it; only the DM makes it Fullscreen.
    const windowed = this.shown && this.displayId === null
    if (this.needsDisplayPick || (!windowed && (this.displayId === null || !stillThere))) this.place()
    else this.main.changed()
  }

  /** Opens it Fullscreen on `display`, or as a normal window when there is none. */
  private open(display: Display | null) {
    this.destroy()
    this.displayId = display?.id ?? null
    const bounds = display?.bounds ?? { width: 1280, height: 720 }
    const win = new BrowserWindow({
      ...bounds,
      title: 'DnD Splitter — Table View',
      icon: windowIcon,
      backgroundColor: '#000000',
      frame: !display,
      fullscreen: !!display,
      autoHideMenuBar: true,
      show: false,
      webPreferences: webPreferences(),
    })
    // Wayland never paints a window that is not on screen, so there `ready-to-show` never fires (#27); the page
    // having loaded is the fallback. The black background covers the moment before the first frame.
    let shown = false
    const showOnce = () => {
      if (shown || win.isDestroyed()) return
      shown = true
      // Fullscreen appears without taking the keyboard from the DM View; the DM clicks it to press Escape on it.
      if (display) win.showInactive()
      else win.show()
    }
    win.once('ready-to-show', showOnce)
    win.webContents.once('did-finish-load', showOnce)
    if (display) {
      // Fullscreen on the Table Display, players never close it; the DM hides it from the DM View.
      win.on('close', (event) => {
        if (!this.quitting) event.preventDefault()
      })
      this.dropToWindowedOnEscape(win)
    }
    // A Windowed Table View window is a normal window: its X hides the Table View window.
    win.on('closed', () => {
      if (this.win !== win) return
      this.win = null
      if (!this.quitting) this.markHidden()
    })
    this.win = win
    loadPage(win, 'player')
  }

  /** Escape on a Fullscreen Table View window drops it to Windowed; the Table Display dropdown puts it back. */
  private dropToWindowedOnEscape(win: BrowserWindow) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.key !== 'Escape') return
      event.preventDefault()
      // Reopening destroys this window, so wait until its input event has finished.
      setImmediate(() => {
        if (this.win === win) this.open(null)
        this.main.changed()
      })
    })
  }

  /** Closes the window without treating it as the DM hiding it. */
  private destroy() {
    const { win } = this
    this.win = null
    if (win && !win.isDestroyed()) {
      win.removeAllListeners('close')
      win.removeAllListeners('closed')
      win.destroy()
    }
  }

  private markHidden() {
    this.shown = false
    this.needsDisplayPick = false
    this.main.changed()
  }
}
