import { useState } from 'react'

/** Whether a call started with `run` is still going, for a button that must not start it twice. */
export function useBusy(): [busy: boolean, run: (call: () => Promise<unknown>) => void] {
  const [busy, setBusy] = useState(false)
  const run = (call: () => Promise<unknown>) => {
    setBusy(true)
    void call().finally(() => setBusy(false))
  }
  return [busy, run]
}
