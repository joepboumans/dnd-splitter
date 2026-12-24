// Runs the e2e suite as E2E_SHARDS shards at once (default 6), each on its own hidden screen, so the apps cannot
// take each other's focus. Extra arguments go to every shard (e.g. spec files). Prints one merged report; each shard's
// own output is in test-results/shard-<n>.log.
import { closeSync, mkdirSync, openSync, rmSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { build, playwright, playwrightHidden } from './hidden-screen.mjs'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
const shards = Number(process.env.E2E_SHARDS || 6)
const blobs = 'test-results/blobs'
rmSync(blobs, { recursive: true, force: true })
await build()
mkdirSync('test-results', { recursive: true })

const running = []
for (let i = 1; i <= shards; i++) {
  const log = openSync(`test-results/shard-${i}.log`, 'w')
  const args = ['test', `--shard=${i}/${shards}`, '--reporter=blob', `--output=test-results/shard-${i}`, ...process.argv.slice(2)]
  running.push(playwrightHidden(args, { env: { PLAYWRIGHT_BLOB_OUTPUT_FILE: `${blobs}/shard-${i}.zip` }, stdio: ['ignore', log, log] }))
  closeSync(log)
  // xvfb-run -a picks a free display; starting them all at once can race for the same one.
  await wait(1000)
}
const codes = await Promise.all(running)
codes.forEach((code, i) => {
  if (code !== 0) console.log(`Shard ${i + 1} failed (exit code ${code}): test-results/shard-${i + 1}.log`)
})
const merged = await playwright(['merge-reports', '--reporter=line', blobs])
process.exit(codes.some((code) => code !== 0) || merged !== 0 ? 1 : 0)
