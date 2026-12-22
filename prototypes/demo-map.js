// Demo Map for prototypes: a busy forest clearing with ruins, a road, rocks and trees on a 30×20 Square Grid.
// First drawn for the Fog clearing prototype (branch prototype/fog-clearing). Deterministic: the same picture every time.
// Use from a prototype page: <script src="../../prototypes/demo-map.js"></script>, then drawDemoMap(ctx).
// demo-map.png is the same picture without the Grid (1200×800, 40 px per Square), for opening as a Map in the real app.

const DEMO_MAP = { SQ: 40, COLS: 30, ROWS: 20, W: 1200, H: 800, TOKENS: [[260, 300, 'G1'], [620, 260, 'G2'], [940, 680, 'OG'], [1100, 140, 'W1']] }

/** Draws the demo Map into a 2D context of at least DEMO_MAP.W × DEMO_MAP.H. Pass grid: false to leave the Grid out. */
function drawDemoMap(g, { grid = true } = {}) {
  const { SQ, COLS, ROWS, W, H } = DEMO_MAP
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  g.fillStyle = '#5b6b3a'; g.fillRect(0, 0, W, H)
  for (let i = 0; i < 1400; i++) { g.fillStyle = `rgba(${40 + rnd() * 50},${60 + rnd() * 40},${20 + rnd() * 20},0.35)`; g.beginPath(); g.arc(rnd() * W, rnd() * H, 4 + rnd() * 14, 0, 7); g.fill() }
  g.strokeStyle = '#8a7a5a'; g.lineWidth = 60; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 520); g.bezierCurveTo(300, 420, 700, 640, W, 360); g.stroke()
  // ruined walls
  g.fillStyle = '#9a958a'
  for (const [x, y, w, h] of [[480, 160, 240, 20], [480, 160, 20, 200], [700, 160, 20, 90], [480, 340, 110, 20], [860, 600, 20, 160], [860, 600, 160, 20]]) g.fillRect(x, y, w, h)
  // pillars and rocks
  for (let i = 0; i < 26; i++) { const x = rnd() * W, y = rnd() * H, r = 8 + rnd() * 22; g.fillStyle = '#7d7a74'; g.beginPath(); for (let k = 0; k < 7; k++) { const a = (k / 7) * 6.28, rr = r * (0.7 + rnd() * 0.4); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) } g.fill() }
  // trees
  for (let i = 0; i < 70; i++) { const x = rnd() * W, y = rnd() * H, r = 18 + rnd() * 30; g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.arc(x + 6, y + 6, r, 0, 7); g.fill(); g.fillStyle = `rgb(${30 + rnd() * 30},${80 + rnd() * 40},${30 + rnd() * 20})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill() }
  if (!grid) return
  g.strokeStyle = 'rgba(0,0,0,0.18)'; g.lineWidth = 1
  for (let c = 0; c <= COLS; c++) { g.beginPath(); g.moveTo(c * SQ, 0); g.lineTo(c * SQ, H); g.stroke() }
  for (let r = 0; r <= ROWS; r++) { g.beginPath(); g.moveTo(0, r * SQ); g.lineTo(W, r * SQ); g.stroke() }
}
