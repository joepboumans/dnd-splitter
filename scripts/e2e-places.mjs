// The places for hidden e2e runs, shared by every checkout and worktree on this computer: each run (one app at a time)
// holds one, so runs started side by side wait for each other instead of overloading the computer (#455).
import { createServer } from 'node:net'
import { setTimeout as wait } from 'node:timers/promises'

/**
 * Where place `n` is held. Listening there holds it, and the system frees it when the process ends, also when it is
 * killed, so no place is ever lost. Windows can reserve any port for itself, so there it is a named pipe.
 */
const address = (n) => (process.platform === 'win32' ? { path: `\\\\.\\pipe\\dnd-splitter-e2e-${n}` } : { host: '127.0.0.1', port: 47455 + n })

/** Holds place `n` and resolves to its server, or to null while another run holds it. */
function hold(n) {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => socket.destroy())
    server.once('error', (error) => (error.code === 'EADDRINUSE' ? resolve(null) : reject(error)))
    server.listen(address(n), () => resolve(server))
  })
}

/**
 * Waits for one of the first `places` places and resolves to a function that gives it back. `onWait` is called once,
 * when all are taken.
 */
export async function takePlace(places, onWait = () => {}) {
  for (let waited = false; ; waited = true) {
    for (let n = 1; n <= places; n++) {
      const server = await hold(n)
      if (server) return () => new Promise((resolve) => server.close(resolve))
    }
    if (!waited) onWait()
    await wait(500 + Math.random() * 500)
  }
}
