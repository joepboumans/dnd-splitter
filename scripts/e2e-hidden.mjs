// Builds the app and runs the e2e tests on a hidden screen. Arguments go to `playwright test` (e.g. spec files).
import { build, leftOut, playwrightHidden, sayWaiting } from './hidden-screen.mjs'

const args = process.argv.slice(2)
await build()
process.exit(await playwrightHidden(['test', ...leftOut(args), ...args], { onWait: sayWaiting }))
