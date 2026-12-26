// Runs the e2e suite in E2E_SHARDS shards (default 12), each on its own hidden screen, so the apps cannot take each
// other's focus. E2E_APPS of them (default 4) run at once, over all worktrees; the rest wait. Short shards give their
// place back soon, so a second run gets its turn. Extra arguments go to every shard (e.g. spec files). Prints one
// merged report; each shard's own output is in test-results/shard-<n>.log.
import { closeSync, mkdirSync, openSync, rmSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { build, leftOut, playwright, playwrightHidden, sayWaiting } from './hidden-screen.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const extra = process.argv.slice(2)
const shards = Number(process.env.E2E_SHARDS || 12)
const blobs = 'test-results/blobs'
rmSync(blobs, { recursive: true, force: true })
await build()
mkdirSync('test-results', { recursive: true })

const running = []
for (let i = 1; i <= shards; i++) {
  const log = openSync(`test-results/shard-${i}.log`, 'w')
  const args = ['test', `--shard=${i}/${shards}`, '--reporter=blob', `--output=test-results/shard-${i}`, ...leftOut(extra), ...extra]
  const options = {
    env: { PLAYWRIGHT_BLOB_OUTPUT_FILE: `${blobs}/shard-${i}.zip` },
    stdio: ['ignore', log, log],
    // Later shards always wait, for this run's own.
    onWait: i === 1 ? sayWaiting : undefined,
  }
  // The log stays open until the shard ends: it may start much later, once there is a place.
  running.push(playwrightHidden(args, options).finally(() => closeSync(log)))
  // xvfb-run -a picks a free display; starting them all at once can race for the same one.
  await wait(1000)
}
const codes = await Promise.all(running)
codes.forEach((code, i) => {
  if (code !== 0) console.log(`Shard ${i + 1} failed (exit code ${code}): test-results/shard-${i + 1}.log`)
})
const merged = await playwright(['merge-reports', '--reporter=line', blobs])
process.exit(codes.some((code) => code !== 0) || merged !== 0 ? 1 : 0)
