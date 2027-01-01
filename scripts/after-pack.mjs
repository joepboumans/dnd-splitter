// electron-builder runs this when the app is packed, before it makes the package out of it.
import { chmodSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * On Linux, puts `linux-launcher.sh` in front of Electron: the launcher takes the executable's name, and Electron gets
 * `.bin` behind its own.
 *
 * @param {{ electronPlatformName: string, appOutDir: string, packager: { executableName?: string } }} packed
 */
export function afterPack({ electronPlatformName, appOutDir, packager }, launcher = readFileSync(new URL('linux-launcher.sh', import.meta.url), 'utf8')) {
  if (electronPlatformName !== 'linux') return
  const executable = join(appOutDir, packager.executableName)
  renameSync(executable, `${executable}.bin`)
  // Git may have checked the script out with CRLF, and with that Linux can't start it.
  writeFileSync(executable, launcher.replaceAll('\r\n', '\n'))
  chmodSync(executable, 0o755)
}
