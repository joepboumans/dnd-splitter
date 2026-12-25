import { setImmediate } from 'node:timers/promises'

/**
 * Call it after each piece of a long job: every 10 ms it lets the rest of the app go first, so it doesn't freeze. Throws
 * the reason once `signal` stops the job.
 */
export function takeTurns(signal?: AbortSignal): () => Promise<void> {
  let turn = performance.now()
  return async () => {
    signal?.throwIfAborted()
    if (performance.now() - turn < 10) return
    await setImmediate()
    turn = performance.now()
  }
}
