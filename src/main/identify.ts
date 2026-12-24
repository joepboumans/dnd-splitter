import { BrowserWindow, type Rectangle } from 'electron'

const IDENTIFY_MS = 3000
const WIDTH = 360
const HEIGHT = 200
/** Distance from the monitor's top-left corner, so the number clears the screen edge and any bezel. */
const MARGIN = 24

let windows: BrowserWindow[] = []
let timer: ReturnType<typeof setTimeout> | null = null

function closeAll() {
  if (timer) clearTimeout(timer)
  timer = null
  for (const win of windows) if (!win.isDestroyed()) win.destroy()
  windows = []
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

function page(number: number, name: string) {
  return `<!doctype html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>
html,body{margin:0;height:100%;overflow:hidden;background:#15171c;color:#fff;font-family:system-ui,sans-serif;cursor:default;user-select:none}
body{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;padding:0 24px;border:4px solid #4f8cff;box-sizing:border-box}
.n{font-size:120px;font-weight:700;line-height:1}.name{font-size:22px;opacity:.8;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
</style></head><body><div class="n">${number}</div><div class="name">${escapeHtml(name)}</div></body></html>`
}

/** Identify: shows each monitor's number in its top-left corner for a few seconds. Pressing it again restarts. */
export function identifyDisplays(displays: { number: number; name: string; bounds: Rectangle }[]) {
  closeAll()
  windows = displays.map(({ number, name, bounds }) => {
    const win = new BrowserWindow({
      x: Math.round(bounds.x + MARGIN),
      y: Math.round(bounds.y + MARGIN),
      width: WIDTH,
      height: HEIGHT,
      frame: false,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      // Keeps the DM's keyboard focus on the DM Screen.
      focusable: false,
      alwaysOnTop: true,
      show: false,
      backgroundColor: '#15171c',
      title: `Monitor ${number}`,
      webPreferences: { sandbox: true, contextIsolation: true, javascript: false },
    })
    // Above a fullscreen Table View window too.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.once('ready-to-show', () => win.showInactive())
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page(number, name))}`)
    return win
  })
  timer = setTimeout(closeAll, IDENTIFY_MS)
}
