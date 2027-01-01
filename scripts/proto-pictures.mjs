// PROTOTYPE (#297): pictures of the Story Boards on hidden screens; `node scripts/proto-pictures.mjs [A|B|C|D…]` after a build.
import { playwrightHidden } from './hidden-screen.mjs'

const which = process.argv[2] ?? 'ABCD'
const codes = await Promise.all([...which].map((v) => playwrightHidden(['test', 'e2e/storyBoardProto.spec.ts', `--output=test-results/proto-${v}`], { env: { V: v } })))
process.exit(Math.max(...codes))
