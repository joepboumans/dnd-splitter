import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { ensureDir, repoRoot, toPosix } from './common.mjs'
import { scopes } from './scopes.mjs'

function run(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], shell: false, ...opts })
    let out = '', err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve({ out, err }) : reject(new Error(`${[cmd, ...args].join(' ')} exited ${code}\n${err || out}`))))
  })
}

const bins = {
  depcruise: [process.execPath, path.join(repoRoot, 'node_modules', 'dependency-cruiser', 'bin', 'dependency-cruise.mjs')],
  tplant: [process.execPath, path.join(repoRoot, 'node_modules', 'tplant', 'dist', 'index.js')],
}

async function runDepcruise(target) {
  const [cmd, script] = bins.depcruise
  const { out } = await run(cmd, [script, ...target.args])
  await ensureDir(path.dirname(path.join(repoRoot, target.out)))
  let text = out.trim()
  if (!text) text = 'flowchart LR\n  %% no dependencies found\n'
  if (!/^flowchart|^graph/m.test(text)) text = `flowchart LR\n  %% dependency-cruiser output\n${text}`
  await fs.writeFile(path.join(repoRoot, target.out), text + (text.endsWith('\n') ? '' : '\n'), 'utf8')
  console.log(`depcruise -> ${target.out}`)
}

async function runMadge(target) {
  const madge = (await import('madge')).default
  const res = await madge(path.join(repoRoot, target.entry), {
    fileExtensions: ['ts', 'tsx', 'js', 'jsx', 'mjs', 'cjs'],
    tsConfig: path.join(repoRoot, 'tsconfig.json'),
    excludeRegExp: [/node_modules/, /(^|[\\/])out([\\/]|$)/, /(^|[\\/])release([\\/]|$)/, /\.(test|spec)\./, /(^|[\\/])e2e([\\/]|$)/, /(^|[\\/])testing\.ts$/, /Fixtures\.ts$/],
  })
  const obj = res.obj()
  const focus = target.focus ? new RegExp(target.focus) : null
  const base = entryBase(target.entry)
  const edges = []
  for (const [from, tos] of Object.entries(obj)) {
    const fromId = normalizeId(from, base)
    if (focus && !focus.test(fromId)) continue
    for (const to of tos) {
      const toId = normalizeId(to, base)
      if (focus && !focus.test(toId) && !focus.test(fromId)) continue
      edges.push([fromId, toId])
    }
  }
  const text = madgeMermaid(target.entry, edges)
  await ensureDir(path.dirname(path.join(repoRoot, target.out)))
  await fs.writeFile(path.join(repoRoot, target.out), text, 'utf8')
  const circ = res.circular()
  console.log(`madge -> ${target.out}${circ.length ? ` (cycles: ${circ.length})` : ''}`)
}

function normalizeId(p, entry) {
  let s = p.replace(/\\/g, '/')
  // madge reports paths relative to the entry directory; resolve them against it.
  if (path.isAbsolute(p) || /^[A-Za-z]:\//.test(s)) s = path.relative(repoRoot, p).replace(/\\/g, '/')
  else if (!s.startsWith('src/')) s = path.posix.normalize(path.posix.join(entry.replace(/\\/g, '/'), s))
  return s.replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/i, '')
}

/** The directory madge reports paths relative to: the entry itself, or the entry file's directory. */
function entryBase(entry) {
  const s = toPosix(entry).replace(/\/+$/, '')
  return /\.[A-Za-z0-9]+$/.test(s) ? s.replace(/\/[^/]+$/, '') : s
}

function madgeMermaid(entry, edges) {
  const uniqEdges = [...new Set(edges.map(([a, b]) => `${a}-->${b}`))].map((s) => s.split('-->'))
  const nodes = [...new Set(uniqEdges.flat())]
  const ids = new Map(nodes.map((n, i) => [n, `n${i}`]))
  const label = (n) => n.replace(/^src\//, '').replace(/[^\w./-]/g, '_')
  const lines = ['flowchart LR', `  %% madge dependency overview for ${entry}`]
  for (const [a, b] of uniqEdges) lines.push(`  ${ids.get(a)}["${label(a)}"] --> ${ids.get(b)}["${label(b)}"]`)
  if (!uniqEdges.length) lines.push(`  empty["${entry}: no internal dependencies found"]`)
  return lines.join('\n') + '\n'
}

/**
 * Runs tplant on a staged copy of the inputs with their imports removed. tplant compiles every file in the
 * TypeScript program, so imported modules would otherwise be drawn too; without imports the diagram stays scoped
 * to the chosen files.
 */
async function runTplant(target) {
  const [cmd, script] = bins.tplant
  const stage = await fs.mkdtemp(path.join(os.tmpdir(), 'dnd-arch-tplant-'))
  try {
    const names = new Set()
    for (const i of target.inputs) {
      let text = await fs.readFile(path.join(repoRoot, i), 'utf8')
      text = text.replace(/^import[\s\S]*?\bfrom\s+['"][^'"\r\n]+['"][ \t]*;?[ \t]*\r?$/gm, '')
      text = text.replace(/^import\s+['"][^'"\r\n]+['"][ \t]*;?[ \t]*\r?$/gm, '')
      let name = path.basename(i)
      if (names.has(name)) name = `${names.size}-${name}`
      names.add(name)
      await fs.writeFile(path.join(stage, name), text)
    }
    const { out } = await run(cmd, [script, '-i', path.join(stage, '*.ts')])
    let text = sanitizeTplant(out.trim())
    if (!text.includes('@startuml')) text = '@startuml\n\' tplant produced no output\n@enduml'
    await ensureDir(path.dirname(path.join(repoRoot, target.out)))
    await fs.writeFile(path.join(repoRoot, target.out), text + (text.endsWith('\n') ? '' : '\n'), 'utf8')
    console.log(`tplant -> ${target.out}`)
  } finally {
    await fs.rm(stage, { recursive: true, force: true })
  }
}

/** Keeps the PlantUML that compiles: tplant emits free functions at the top level and an empty `extends`. */
function sanitizeTplant(text) {
  const kept = []
  for (const line of text.split('\n')) {
    if (/^[+-]\s*[\w$]+\s*\(/.test(line)) continue
    kept.push(line.replace(/extends\s+\{/g, '{'))
  }
  return kept.join('\n')
}

async function main() {
  const only = new Set(process.argv.slice(2))
  let failed = 0
  for (const scope of scopes) {
    if (only.size && !only.has(scope.id)) continue
    for (const t of scope.depcruise ?? []) try { await runDepcruise(t) } catch (e) { failed++; console.error(e.message) }
    for (const t of scope.madge ?? []) try { await runMadge(t) } catch (e) { failed++; console.error(e.message) }
    for (const t of scope.tplant ?? []) try { await runTplant(t) } catch (e) { failed++; console.error(e.message) }
  }
  if (failed) process.exit(1)
}
main().catch((e) => { console.error(e); process.exit(1) })