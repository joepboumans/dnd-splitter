import { Menu, Tray, type NativeImage } from 'electron'

declare global {
  /** The tray icon, its picture and its menu, for the e2e tests: Electron has no way to ask for them. */
  var __appTray: { tray: Tray; icon: NativeImage; menu: Menu } | undefined
}

/** Puts the app's icon in the tray. Null where the desktop has no tray: the app works the same without it. */
export function openTray(loadIcon: () => NativeImage, actions: { showDmView: () => void; quit: () => void }, log: (error: unknown) => void): Tray | null {
  try {
    const icon = loadIcon()
    const tray = new Tray(icon)
    const menu = Menu.buildFromTemplate([
      { label: 'Show DM View', click: actions.showDmView },
      { label: 'Quit', click: actions.quit },
    ])
    tray.setToolTip('DnD Splitter')
    tray.setContextMenu(menu)
    tray.on('click', actions.showDmView)
    globalThis.__appTray = { tray, icon, menu }
    return tray
  } catch (error) {
    log(error)
    return null
  }
}
