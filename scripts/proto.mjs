// PROTOTYPE (#366): `npm run proto` runs the app on user data of its own (.proto-notes), with a demo Notes folder.
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { prepare } from './protoData.mjs'

const dir = resolve('.proto-notes')
prepare(dir)
process.env.DND_SPLITTER_USER_DATA = dir
// npm may have skipped Electron's download in this checkout; the main checkout beside it has the same version.
const exe = process.platform === 'win32' ? 'electron.exe' : 'electron'
const beside = resolve('../dnd-splitter/node_modules/electron/dist', exe)
if (!existsSync(resolve('node_modules/electron/dist', exe)) && existsSync(beside)) process.env.ELECTRON_EXEC_PATH = beside
process.argv.splice(2, Infinity, 'dev')
await import('./run-electron-vite.mjs')
