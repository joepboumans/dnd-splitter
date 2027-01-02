import { join } from 'node:path'
import type { BrowserWindow } from 'electron'

/** Loads the page of the DM View (`dm`) or of the Table View window (`player`). */
export function loadPage(win: BrowserWindow, page: 'dm' | 'player') {
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(`${process.env.ELECTRON_RENDERER_URL}/${page}.html`)
  else win.loadFile(join(__dirname, `../renderer/${page}.html`))
}

export const webPreferences = () => ({ preload: join(__dirname, '../preload/index.js'), sandbox: true, contextIsolation: true })
