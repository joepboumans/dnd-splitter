// Builds the app and runs the e2e tests on a hidden screen. Arguments go to `playwright test` (e.g. spec files).
import { build, playwrightHidden, sayWaiting } from './hidden-screen.mjs'

await build()
process.exit(await playwrightHidden(['test', ...process.argv.slice(2)], { onWait: sayWaiting }))
