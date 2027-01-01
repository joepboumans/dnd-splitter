// PROTOTYPE (#297): `npm run proto` runs the app on user data of its own (.proto-story-board, wiped at each start), with a demo Notes folder.
import { resolve } from 'node:path'
import { prepare } from './protoData.mjs'

const dir = resolve('.proto-story-board')
prepare(dir)
process.env.DND_SPLITTER_USER_DATA = dir
process.argv.splice(2, Infinity, 'dev')
await import('./run-electron-vite.mjs')
