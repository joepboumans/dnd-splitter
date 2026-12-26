// Writes the PR pipeline's e2e summary as Markdown from Playwright's merged JSON report: how many tests passed, and
// which failed, were skipped, and passed only on the second try. Usage: node scripts/e2e-summary.mjs <report.json>
import { readFileSync } from 'node:fs'

const report = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const specsIn = (suite) => [...(suite.specs ?? []), ...(suite.suites ?? []).flatMap(specsIn)]
const specs = report.suites.flatMap(specsIn)
const withStatus = (status) => specs.filter((spec) => spec.tests.some((test) => test.status === status)).map((spec) => `- \`${spec.file}\`: ${spec.title}`)
const list = (title, lines) => (lines.length ? `### ${title}\n\n${lines.join('\n')}\n` : '')

const failed = withStatus('unexpected')
const flaky = withStatus('flaky')
const skipped = withStatus('skipped')
const passed = withStatus('expected').length + flaky.length
console.log([`## E2E: ${passed} passed, ${failed.length} failed\n`, list('Failed twice', failed), list('Flaky: passed on the second try', flaky), list('Skipped on this system', skipped)].filter(Boolean).join('\n'))
