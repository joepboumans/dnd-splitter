import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// #139: after a native alert/confirm/prompt, Electron on Linux stops turning keystrokes into text in the page.
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.endsWith('.test.ts') ? [join(dir, e.name)] : [],
  )
}

describe('the renderer', () => {
  it('never opens a native alert, confirm or prompt', () => {
    const offenders = sources(__dirname).flatMap((file) =>
      readFileSync(file, 'utf8')
        .split('\n')
        .flatMap((line, i) => (/(^|[^\w.])(alert|confirm|prompt)\(|window\.(alert|confirm|prompt)\b/.test(line) ? [`${file}:${i + 1}`] : [])),
    )
    expect(offenders).toEqual([])
  })
})
