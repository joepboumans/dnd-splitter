import { execSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'

// Windows and macOS file systems ignore case, so `CombatTracker.tsx` and `combatTracker.ts` are one file there and
// `import './CombatTracker'` can resolve to the wrong module. Keep every module name unique ignoring case.
describe('file names', () => {
  it('no two modules in a folder differ only by case', () => {
    const files = execSync('git ls-files', { encoding: 'utf8' }).split('\n').filter(Boolean)
    const seen = new Map<string, string>()
    const clashes: string[] = []
    for (const file of files) {
      const key = file.replace(/\.(tsx?|jsx?|mjs|cjs)$/, '').toLowerCase()
      const other = seen.get(key)
      if (other) clashes.push(`${other} <> ${file}`)
      else seen.set(key, file)
    }
    expect(clashes).toEqual([])
  })
})
