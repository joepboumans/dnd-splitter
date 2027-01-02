// A made-up Story Board of 200 cards with real Notes of a page or so, to measure or look at how a large one moves (#524).
// From the repo's folder, `node scripts/bigBoard.mjs <empty folder>` writes it; choose that folder as the Notes folder and open "Big board".
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const PLACES = ['Saltmere', 'The old forest', 'The reef', 'Lamp Hill', 'The mill', 'Crow market', 'The dry well', 'Gull rock']
const WHO = ['Ilse', 'Bram', 'The Reef Witch', 'Old Tam', 'Captain Dree', 'Sister Maud', 'The ferryman', 'Pell the thief']
const DID = ['left at dusk and was not seen again', 'knows more than the party was told', 'paid for a bronze bell in old coins', 'lights a false lamp when the tide is low', 'asks for help, but not why', 'sold the chart twice']

const pick = (list, n) => list[n % list.length]
const noteName = (i) => `${pick(PLACES, i)} ${i + 1}`
const sentence = (n) => `${pick(WHO, n)} ${pick(DID, n * 5 + 1)}, and ${pick(WHO, n + 3)} ${pick(DID, n * 3 + 2)}.`

/** About a page, 300 words: text, a list, a table, links and an Embed now and then, as a DM's own. */
const note = (i) => `---
Place: ${pick(PLACES, i)}
---
# ${noteName(i)}

${sentence(i)} ${sentence(i + 1)} ${sentence(i + 2)} See [[${noteName((i * 7 + 3) % 160)}]].

## What they find

- ${sentence(i + 4)}
- **${sentence(i + 5)}**
- ${sentence(i + 6)}
- A door with a *silver* lock, DC ${10 + (i % 9)}

${sentence(i + 7)} ${sentence(i + 8)} ${sentence(i + 9)} ${sentence(i + 10)}

| Roll | They hear |
|---|---|
| 1 | ${sentence(i + 11)} |
| 2 | ${sentence(i + 12)} |
| 3 | Nothing |

> ${sentence(i + 13)}

## If they wait

1. ${sentence(i + 14)}
2. ${sentence(i + 15)}
${i % 10 ? '' : `\n![[${noteName((i + 1) % 160)}#If they wait]]\n`}
${sentence(i + 16)} ${sentence(i + 17)} ${sentence(i + 18)}
`

/** The files of a Notes folder with the board in it: 160 Notes, 16 images, 16 texts and 8 web pages, in 8 Frames, with 230 lines. */
export function bigBoard() {
  const image = readFileSync('prototypes/demo-map.png')
  const files = {}
  const nodes = []
  const edges = []
  for (let f = 0; f < 8; f++) nodes.push({ id: `frame${f}`, type: 'group', x: (f % 4) * 1900, y: Math.floor(f / 4) * 1660, width: 1780, height: 1500, label: PLACES[f], color: String((f % 6) + 1) })
  for (let i = 0; i < 200; i++) {
    const inFrame = Math.floor(i / 8)
    const [x, y] = [(i % 4) * 1900 + 30 + (inFrame % 5) * 350, Math.floor((i % 8) / 4) * 1660 + 40 + Math.floor(inFrame / 5) * 290]
    const base = { id: `card${i}`, x, y, width: 260, height: 220, ...(i % 7 === 0 && { color: String((i % 6) + 1) }) }
    if (i % 25 < 20) {
      const n = Math.floor(i / 25) * 20 + (i % 25)
      files[`Story/${noteName(n)}.md`] = note(n)
      nodes.push({ ...base, type: 'file', file: `Story/${noteName(n)}.md`, ...(i % 6 === 5 && { width: 200, height: 48 }) })
    } else if (i % 25 < 22) {
      files[`Story/Picture ${i % 8}.png`] = image
      nodes.push({ ...base, type: 'file', file: `Story/Picture ${i % 8}.png`, height: 180 })
    } else if (i % 25 < 24) nodes.push({ ...base, type: 'text', text: `${sentence(i)} [[${noteName(i % 160)}]]`, height: 110 })
    else nodes.push({ ...base, type: 'link', url: `https://www.example.com/tides/${i}`, width: 220, height: 64 })
  }
  for (let e = 0; e < 230; e++) edges.push({ id: `line${e}`, fromNode: `card${e % 200}`, toNode: `card${(e % 200) + (e < 200 ? 8 : 1) < 200 ? (e % 200) + (e < 200 ? 8 : 1) : e % 7}`, ...(e % 3 === 0 && { label: pick(['leads to', 'knows', 'hides from'], e) }), ...(e % 9 === 0 && { color: String((e % 6) + 1) }) })
  files['Big board.canvas'] = JSON.stringify({ nodes, edges })
  return files
}

// Not when a spec imports it; Playwright can't read `import.meta`.
if (process.argv[1]?.endsWith('bigBoard.mjs')) {
  const folder = process.argv[2]
  if (!folder) throw new Error('Name an empty folder to write the Notes and the board in')
  for (const [path, content] of Object.entries(bigBoard())) {
    mkdirSync(dirname(join(folder, path)), { recursive: true })
    // Never over a Note that is there.
    writeFileSync(join(folder, path), content, { flag: 'wx' })
  }
}
