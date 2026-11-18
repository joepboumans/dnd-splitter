import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
export const archRoot = path.join(repoRoot, 'docs', 'architecture')
export const renderedRoot = path.join(archRoot, '.rendered')
export const toolsRoot = path.join(archRoot, '.tools')

export async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true })
}

export async function listFilesRecursive(dir, exts) {
  const out = []
  let entries
  try {
    entries = await fs.readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  for (const e of entries) {
    const full = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...(await listFilesRecursive(full, exts)))
    else if (!exts || exts.includes(path.extname(e.name).toLowerCase())) out.push(full)
  }
  return out
}

export function toPosix(p) {
  return p.split(path.sep).join('/')
}

export function rel(p) {
  return toPosix(path.relative(repoRoot, p))
}