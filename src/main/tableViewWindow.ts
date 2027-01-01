import { setTimeout as wait } from 'node:timers/promises'
import { BrowserWindow, screen, type Display, type WebContents } from 'electron'
import type { TableViewWindowModel } from '../core/types'
import { IPC } from '../shared/api'
import { windowIcon } from './appIcon'
import { decideTableDisplay } from './displays'
import { loadPage, webPreferences } from './page'

/** The window appears within 5 seconds, also when its Map can't be drawn: what the page has after this long is handed over in the time left. */
const LIMIT_MS = 4500
const LIMIT_HAND_OVER_MS = 400
/** How long the page gets to hand over what it has drawn. Some 50 ms is enough with a graphics card; on Wayland an invisible window may never do so. */
const HAND_OVER_MS = 1500
/** The same while players still have the window of before a switch: no hurry. Without a graphics card it can take 2 seconds. */
const SWITCH_HAND_OVER_MS = 3000
/** How long a window that is shown gets to have its first frames on the screen, and the moment more that they take to get there. */
const ON_SCREEN_MS = 3000
const ON_SCREEN_MORE_MS = 100

/** What the Table View window asks of the rest of main, and tells it. */
interface TableViewWindowHost {
  /** The app is closing, so its windows may go. */
  quitting: () => boolean
  /** The Table Display the DM picked last, as saved. */
  pickedDisplayId: () => number | null
  /** Told after it was shown, hidden or moved, by the DM or by itself. */
  changed: () => void
  /** Told once players see it, each time it is opened. */
  appeared: () => void
}

/** A window of its page. It is made invisible, and `visible` once it is on the screen: with its Map, or under the one players still have. */
interface Opened {
  win: BrowserWindow
  display: Display | null
  visible: boolean
  limit: NodeJS.Timeout
}

/**
 * The life of the Table View window: whether the DM has it shown, on which display, and the opening and closing of it. Main says what
 * the DM wants and hands it what players see; what is in that is not its business. Shown is what the DM chose: the window itself
 * appears only once its page has drawn the Map, or has nothing to draw (#514). Until then players keep the window they had (#515).
 */
export class TableViewWindow {
  /** The window as the DM chose it last. */
  private opened: Opened | null = null
  /** The one players still see while `opened` loads, after the DM switched between Windowed, Fullscreen or Table Displays. */
  private leaving: Opened | null = null
  /** Counts the models sent to the page, but for those of a drag. */
  private models = 0
  /** False while it is Hidden: at startup, so prep happens out of the players' sight, and after the DM hides it. */
  shown = false
  /** The display it is Fullscreen on, or will be once shown; null for Windowed. */
  displayId: number | null = null
  /** The DM has to pick a Table Display first. */
  needsDisplayPick = false

  constructor(private readonly host: TableViewWindowHost) {}

  /** Sends its page a message, if there is a page. */
  send(channel: string, ...values: unknown[]) {
    for (const opened of [this.leaving, this.opened]) if (opened && !opened.win.isDestroyed()) opened.win.webContents.send(channel, ...values)
  }

  /** Sends its page what players see now. The window waits with appearing until the last one is drawn, but not for each step of a drag: `dragging`. */
  sendModel(model: TableViewWindowModel | null, animations: boolean, { dragging = false } = {}) {
    if (!dragging) this.models++
    this.send(IPC.playerModel, model, animations, this.models)
  }

  /** Its page has drawn the model with this number (see `playerModelDrawn` in shared/api.ts). */
  async drawn(page: WebContents, modelNumber: number): Promise<boolean> {
    const { opened } = this
    // A page that is going: nothing more to tell.
    if (opened?.win.webContents !== page) return true
    if (!opened.visible && modelNumber === this.models) await handOver(opened.win, this.leaving ? SWITCH_HAND_OVER_MS : HAND_OVER_MS)
    // Sent meanwhile, it is not in that picture.
    if (!opened.visible && modelNumber !== this.models) return false
    void this.appear(opened)
    return true
  }

  /** Opens it on the display the DM picked (see `moveTo`). */
  show() {
    if (this.shown) return
    this.shown = true
    this.open(screen.getAllDisplays().find((d) => d.id === this.displayId) ?? null)
    this.host.changed()
  }

  /** Closes it; showing it again opens it on the Table Display picked in Settings, Table View. */
  hide() {
    if (!this.shown) return
    this.closeAll()
    this.markHidden()
  }

  /** The DM picked this Table Display, or Windowed (null): there at once if it is shown, else when it is. */
  moveTo(displayId: number | null) {
    this.needsDisplayPick = false
    const display = screen.getAllDisplays().find((d) => d.id === displayId) ?? null
    if (this.shown) this.open(display)
    else this.displayId = display?.id ?? null
    this.host.changed()
  }

  /** Works out which display it belongs on, and moves it there once the DM has shown it. */
  place() {
    const decision = decideTableDisplay(screen.getAllDisplays(), screen.getPrimaryDisplay().id, this.host.pickedDisplayId())
    if (decision.kind === 'ask') {
      // Only ask the DM to pick a Table Display (in Settings, Table View) once they want the Table View window up.
      this.needsDisplayPick = this.shown
    } else {
      this.needsDisplayPick = false
      const target = decision.kind === 'use' ? decision.display : null
      const alreadyThere = this.opened && !this.opened.win.isDestroyed() && this.displayId === (target?.id ?? null)
      if (this.shown && !alreadyThere) this.open(target)
      else if (!this.shown) this.displayId = target?.id ?? null
    }
    this.host.changed()
  }

  /** A display came, went or changed. */
  displaysChanged() {
    this.closeUnplugged()
    const stillThere = screen.getAllDisplays().some((d) => d.id === this.displayId)
    // A Windowed Table View window stays where the DM put it; only the DM makes it Fullscreen.
    const windowed = this.shown && this.displayId === null
    if (this.needsDisplayPick || (!windowed && (this.displayId === null || !stillThere))) this.place()
    else this.host.changed()
  }

  /** Opens it Fullscreen on `display`, or as a normal window when there is none. */
  private open(display: Display | null) {
    this.displayId = display?.id ?? null
    // Switched before the last switch was over: players still have the window of before it, and the one of that switch goes at once.
    if (this.leaving) {
      this.close(this.opened)
      endSwitch(this.leaving.win)
      // And back to where that one is: nothing has to be opened.
      if ((this.leaving.display?.id ?? null) === this.displayId) {
        this.opened = this.leaving
        this.leaving = null
        return
      }
    } else if (this.opened?.visible) this.leaving = this.opened
    else this.close(this.opened)
    // One whose display is gone goes too: the system has put it elsewhere.
    this.closeUnplugged()
    const bounds = display?.bounds ?? { width: 1280, height: 720 }
    const win = new BrowserWindow({
      ...bounds,
      title: 'DnD Splitter — Table View',
      icon: windowIcon,
      backgroundColor: '#000000',
      frame: !display,
      autoHideMenuBar: true,
      show: false,
      webPreferences: webPreferences(),
    })
    const opened: Opened = { win, display, visible: false, limit: setTimeout(() => void handOver(win, LIMIT_HAND_OVER_MS).then(() => this.appear(opened)), LIMIT_MS) }
    if (display) {
      // Fullscreen on the Table Display, players never close it; the DM hides it from the DM View.
      win.on('close', (event) => {
        if (!this.host.quitting()) event.preventDefault()
      })
      this.dropToWindowedOnEscape(opened)
    }
    // A Windowed Table View window is a normal window: its X hides the Table View window.
    win.on('closed', () => {
      this.closeAll()
      if (!this.host.quitting()) this.markHidden()
    })
    this.opened = opened
    loadPage(win, 'player')
  }

  /** Lets players see the window, unless the DM hid or moved it meanwhile, and then closes the one they had. */
  private async appear(opened: Opened) {
    if (this.opened !== opened || opened.visible) return
    opened.visible = true
    clearTimeout(opened.limit)
    const { win, display } = opened
    if (this.leaving) await this.replaceLeaving(opened, this.leaving)
    else {
      // Not Fullscreen when it is made: on Linux it would be on the screen at once, black, also with `show: false` (#515).
      if (display) win.setFullScreen(true)
      // Fullscreen appears without taking the keyboard from the DM View; the DM clicks it to press Escape on it.
      if (display) win.showInactive()
      else win.show()
      this.host.appeared()
    }
  }

  /**
   * Shows the window under the one players still have, as it is black until its first frame is on the screen, and closes that one after it.
   * Until then it is not Fullscreen but only as large as its display: openbox puts a Fullscreen window over all others.
   */
  private async replaceLeaving({ win, display }: Opened, leaving: Opened) {
    // Off first: on Windows the window with the keyboard ignores it otherwise.
    leaving.win.setAlwaysOnTop(false)
    leaving.win.setAlwaysOnTop(true)
    // Covered, its page would get no frames to draw in.
    win.webContents.setBackgroundThrottling(false)
    win.showInactive()
    this.host.appeared()
    await firstFramesOnScreen(win)
    // Switched again meanwhile, `open` has seen to it.
    if (this.opened?.win !== win) return
    if (display) {
      win.setFullScreen(true)
      // It can get another size by that, where a panel of the system took a part of the display.
      await firstFramesOnScreen(win)
      if (this.opened?.win !== win) return
    } else win.focus()
    this.closeLeaving()
    endSwitch(win)
  }

  /**
   * Escape on a Fullscreen Table View window drops it to Windowed; the Table Display dropdown puts it back. Players keep the window until
   * the Windowed one appears, and with it the key: while that one loads Escape changes nothing more, also when it is held down.
   */
  private dropToWindowedOnEscape(opened: Opened) {
    opened.win.webContents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || input.key !== 'Escape') return
      event.preventDefault()
      // Reopening can close this window, so wait until its input event has finished.
      setImmediate(() => {
        const still = opened === this.opened || opened === this.leaving
        if (!still || this.displayId === null) return
        this.open(null)
        this.host.changed()
      })
    })
  }

  /** Players lose the window they still have when its display is gone. */
  private closeUnplugged() {
    const display = this.leaving?.display
    if (display && !screen.getAllDisplays().some((d) => d.id === display.id)) this.closeLeaving()
  }

  private closeLeaving() {
    this.close(this.leaving)
    this.leaving = null
  }

  private closeAll() {
    this.closeLeaving()
    this.close(this.opened)
    this.opened = null
  }

  /** Closes a window without treating it as the DM hiding the Table View. */
  private close(opened: Opened | null) {
    if (!opened) return
    clearTimeout(opened.limit)
    if (opened.win.isDestroyed()) return
    opened.win.removeAllListeners('close')
    opened.win.removeAllListeners('closed')
    opened.win.destroy()
  }

  private markHidden() {
    this.shown = false
    this.needsDisplayPick = false
    this.host.changed()
  }
}

/** Takes back what `replaceLeaving` changed about a window, old or new. */
function endSwitch(win: BrowserWindow) {
  win.setAlwaysOnTop(false)
  win.webContents.setBackgroundThrottling(true)
}

/** Waits until what the page of a shown window has drawn is on the screen. */
async function firstFramesOnScreen(win: BrowserWindow) {
  await thirdFrame(win, ON_SCREEN_MS)
  await wait(ON_SCREEN_MORE_MS)
}

/** Waits until the page of a window begins its third frame from now: by then the first is handed over. `limitMs` is how long at most. */
function thirdFrame(win: BrowserWindow, limitMs: number): Promise<unknown> {
  const third = 'new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))))'
  return Promise.race([wait(limitMs), win.webContents.executeJavaScript(third).catch(() => undefined)])
}

/**
 * Has the page of an invisible window hand over what it has drawn, as that is what the window appears with. By itself it begins a frame once
 * a second, after its first few. Taking a picture, of one pixel, has it begin one at once, but is still of the one before. So this takes
 * pictures until the page begins its third frame: the last picture was of the first.
 */
async function handOver(win: BrowserWindow, limitMs: number) {
  if (win.isDestroyed()) return
  let over = false
  const end = () => void (over = true)
  const handedOver = thirdFrame(win, limitMs).then(end)
  // The DM can hide it meanwhile.
  while (!over && !win.isDestroyed()) await Promise.race([handedOver, win.webContents.capturePage({ x: 0, y: 0, width: 1, height: 1 }).catch(end)])
}
