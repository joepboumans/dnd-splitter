import { BrowserWindow, type Rectangle } from 'electron'

const IDENTIFY_MS = 3000
const SIZE = 320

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
body{display:flex;flex-direction:column;align-items:center;justify-content:center;border:4px solid #4f8cff;box-sizing:border-box}
.n{font-size:200px;font-weight:700;line-height:1}.name{font-size:28px;opacity:.8}
</style></head><body><div class="n">${number}</div><div class="name">${escapeHtml(name)}</div></body></html>`
}

/** Identify: shows each monitor's number in the middle of it for a few seconds. Pressing it again restarts. */
export function identifyDisplays(displays: { number: number; name: string; bounds: Rectangle }[]) {
  closeAll()
  windows = displays.map(({ number, name, bounds }) => {
    const win = new BrowserWindow({
      x: Math.round(bounds.x + (bounds.width - SIZE) / 2),
      y: Math.round(bounds.y + (bounds.height - SIZE) / 2),
      width: SIZE,
      height: SIZE,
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
    // Above a fullscreen Player Screen too.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.once('ready-to-show', () => win.showInactive())
    win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page(number, name))}`)
    return win
  })
  timer = setTimeout(closeAll, IDENTIFY_MS)
}
