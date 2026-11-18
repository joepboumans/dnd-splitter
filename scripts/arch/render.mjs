// Usage: node scripts/arch/render.mjs <svg|png>
const fmt = process.argv[2] || 'svg'
process.argv[2] = 'render'
process.argv[3] = fmt
import('./diagram-tools.mjs')