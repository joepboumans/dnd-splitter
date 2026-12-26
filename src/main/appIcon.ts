import { nativeImage, type NativeImage } from 'electron'
import icoPath from '../../build/icon.ico?asset'
import pngPath from '../../build/icon.png?asset'

/** The logo for a window's taskbar button. Windows picks the size it needs from the .ico; elsewhere it is a PNG. */
export const windowIcon = process.platform === 'win32' ? icoPath : pngPath

/** The logo for the tray. Linux trays get the picture as it is, so it is scaled down here. */
export function trayIcon(): NativeImage {
  const icon = nativeImage.createFromPath(windowIcon)
  return process.platform === 'win32' ? icon : icon.resize({ width: 64, height: 64, quality: 'best' })
}
