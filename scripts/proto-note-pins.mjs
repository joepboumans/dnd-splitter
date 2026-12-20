// PROTOTYPE (#315): starts the app on the sample Project with prototypes/note-pins/notes as its Notes folder, in a
// throwaway user-data folder, so nothing of the DM's own Projects or settings is opened or saved over.
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const userData = mkdtempSync(join(tmpdir(), 'dnd-splitter-note-pins-'))
writeFileSync(join(userData, 'settings.json'), JSON.stringify({ tourSeen: true }))
const env = { ...process.env, DND_SPLITTER_USER_DATA: userData, DND_SPLITTER_PROTO_NOTES: resolve('prototypes/note-pins/notes') }
const child = spawn(process.execPath, ['scripts/run-electron-vite.mjs', 'preview'], { stdio: 'inherit', env })
child.on('exit', (code) => process.exit(code ?? 0))
