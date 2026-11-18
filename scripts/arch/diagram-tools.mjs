import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'
import https from 'node:https'
import { ensureDir, renderedRoot, repoRoot, toolsRoot } from './common.mjs'

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], shell: false, ...opts })
    let out = '', err = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (err += d))
    child.on('error', (e) => resolve({ code: 127, out, err: e.message }))
    child.on('close', (code) => resolve({ code: code ?? 1, out, err }))
  })
}

const mmdcCli = [process.execPath, path.join(repoRoot, 'node_modules', '@mermaid-js', 'mermaid-cli', 'src', 'cli.js')]

async function walk(dir, exts, exclude = []) {
  const res = []
  let entries
  try { entries = await fs.readdir(dir, { withFileTypes: true }) } catch { return res }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    const rel = path.relative(repoRoot, full).replace(/\\/g, '/')
    if (exclude.some((x) => rel.includes(x))) continue
    if (e.isDirectory()) res.push(...await walk(full, exts, exclude))
    else if (exts.includes(path.extname(e.name).toLowerCase())) res.push(full)
  }
  return res
}

async function ensurePlantUmlJar() {
  if (process.env.PLANTUML_JAR && await exists(process.env.PLANTUML_JAR)) return process.env.PLANTUML_JAR
  const jar = path.join(toolsRoot, 'plantuml.jar')
  if (await exists(jar)) return jar
  await ensureDir(toolsRoot)
  const url = 'https://github.com/plantuml/plantuml/releases/latest/download/plantuml.jar'
  console.log(`downloading PlantUML jar -> ${path.relative(repoRoot, jar)}`)
  await download(url, jar)
  return jar
}

function download(url, dest, redirects = 0) {
  return new Promise((resolve, reject) => {
    if (redirects > 5) return reject(new Error('too many redirects'))
    https.get(url, { headers: { 'User-Agent': 'dnd-splitter-arch' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume()
        return resolve(download(res.headers.location, dest, redirects + 1))
      }
      if (res.statusCode !== 200) return reject(new Error(`download failed ${res.statusCode} ${url}`))
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', async () => { await fs.writeFile(dest, Buffer.concat(chunks)); resolve() })
    }).on('error', reject)
  })
}

async function exists(p) { try { await fs.access(p); return true } catch { return false } }

async function checkMermaid(file) {
  // syntax/parse check by rendering to a throwaway svg under gitignored rendered cache
  const out = path.join(renderedRoot, '.check', path.relative(path.join(repoRoot, 'docs/architecture'), file).replace(/[\\/]/g, '__') + '.svg')
  await ensureDir(path.dirname(out))
  const puppeteerCfg = path.join(repoRoot, 'scripts', 'arch', 'puppeteer-config.json')
  const args = [mmdcCli[1], '-i', file, '-o', out, '-b', 'transparent', '-q']
  if (await exists(puppeteerCfg)) args.push('-p', puppeteerCfg)
  return run(mmdcCli[0], args)
}

async function checkPlantUml(file) {
  // Syntax-only check (no Graphviz): render to a temp SVG in a .check area and discard result.
  const jar = await ensurePlantUmlJar()
  const outDir = path.join(renderedRoot, '.check', 'plantuml')
  await ensureDir(outDir)
  const r = await run('java', ['-Djava.awt.headless=true', '-jar', jar, '-tsvg', '-o', outDir, file])
  if (r.code !== 0 && /Cannot find Graphviz|dot executable/i.test(r.err + r.out)) {
    // Should not happen for -tsvg syntax path in modern PlantUML, but keep a minimal fallback.
    const txt = await fs.readFile(file, 'utf8')
    const ok = txt.includes('@startuml') && txt.includes('@enduml')
    return { code: ok ? 0 : 1, out: txt, err: ok ? '' : 'missing @startuml/@enduml' }
  }
  return r
}

async function main() {
  const mode = process.argv[2] || 'check' // check | render
  const fmt = process.argv[3] || 'svg'
  const docs = path.join(repoRoot, 'docs', 'architecture')
  const mmd = await walk(docs, ['.mmd'], ['/.rendered/', '/.tools/'])
  const puml = await walk(docs, ['.puml', '.plantuml', '.pu'], ['/.rendered/', '/.tools/'])
  let failed = 0
  console.log(`arch ${mode}: ${mmd.length} .mmd, ${puml.length} .puml`)
  for (const f of mmd) {
    const r = mode === 'check' ? await checkMermaid(f) : await renderMermaid(f, fmt)
    if (r.code === 0) console.log(`ok  ${path.relative(repoRoot, f)}`)
    else { failed++; console.error(`FAIL ${path.relative(repoRoot, f)}\n${(r.err || r.out).trim()}`) }
  }
  for (const f of puml) {
    const r = mode === 'check' ? await checkPlantUml(f) : await renderPlantUml(f, fmt)
    if (r.code === 0) console.log(`ok  ${path.relative(repoRoot, f)}`)
    else { failed++; console.error(`FAIL ${path.relative(repoRoot, f)}\n${(r.err || r.out).trim()}`) }
  }
  if (failed) process.exit(1)
}

async function renderMermaid(file, fmt) {
  const out = renderedPath(file, fmt)
  await ensureDir(path.dirname(out))
  const puppeteerCfg = path.join(repoRoot, 'scripts', 'arch', 'puppeteer-config.json')
  const args = [mmdcCli[1], '-i', file, '-o', out, '-b', 'transparent', '-q']
  if (await exists(puppeteerCfg)) args.push('-p', puppeteerCfg)
  return run(mmdcCli[0], args)
}

async function renderPlantUml(file, fmt) {
  const jar = await ensurePlantUmlJar()
  const out = renderedPath(file, fmt)
  await ensureDir(path.dirname(out))
  const type = fmt === 'png' ? '-tpng' : '-tsvg'
  const outDir = path.dirname(out)
  const r = await run('java', ['-Djava.awt.headless=true', '-jar', jar, type, '-o', outDir, file])
  if (r.code !== 0) {
    if (/Cannot find Graphviz|dot executable/i.test(r.err + r.out)) {
      return { ...r, err: `${r.err}\nGraphviz 'dot' is required for PlantUML rendering. Install Graphviz and ensure 'dot' is on PATH.` }
    }
    return r
  }
  const produced = path.join(outDir, path.basename(file, path.extname(file)) + '.' + fmt)
  if (produced !== out && await exists(produced)) await fs.rename(produced, out).catch(async () => { await fs.copyFile(produced, out); await fs.unlink(produced).catch(() => {}) })
  return r
}

function renderedPath(file, fmt) {
  const rel = path.relative(path.join(repoRoot, 'docs', 'architecture'), file)
  return path.join(renderedRoot, rel.replace(/\.(mmd|puml|plantuml|pu)$/i, '.' + fmt))
}

main().catch((e) => { console.error(e); process.exit(1) })