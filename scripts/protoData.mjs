// PROTOTYPE (#297): user data with a demo Notes folder, for `npm run proto` and the pictures. Written afresh at each start.
import { copyFileSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'

const NOTES = {
  'Story/Ilse, harbour master.md': '# Ilse, harbour master\n\nRuns the docks of Saltmere and hears everything that lands there. Her brother Joren was on [[The missing ferry]].\n\n## What she wants\n\n- Joren back, or the truth\n- No panic before the market\n\n## What she knows\n\n- The ferry left at dusk with nine aboard\n- A lamp burned in [[The old watch]] that night, and nobody lives there\n\n> "Bring me his ring and the docks are yours."\n',
  'Story/The missing ferry.md': '# The missing ferry\n\nLeft at dusk with nine aboard. The lamp was found floating, still lit.\n\n## Clues\n\n- Salt-white rope, cut from **below**\n- A crate stamped with a bell\n- Wet footprints that start in the middle of the deck\n\n## If they search the wreck\n\nDC 14 Investigation finds the cargo list: one bronze bell, paid for by the [[Lamp Keepers]].\n\n| Roll | They find |\n|---|---|\n| 10 | Joren\'s glove |\n| 14 | The cargo list |\n| 18 | A scale as big as a hand |\n',
  'Story/Bram the guide.md': '# Bram the guide\n\nKnows every path in the forest and is afraid of one of them.\n\n- Asks 2 gp a day, half before they leave\n- Never goes near the old watch after dark\n- Lost a friend to the [[Lamp Keepers]]\n',
  'Story/Lamp Keepers.md': '# Lamp Keepers\n\nSmugglers who light false lamps on the cliff, so ships run onto the reef.\n\n## In the tower\n\nSix [[@Goblin]]s and their boss. They flee once the lamp is out.\n\n## What they hide\n\nThey no longer do it for gold. [[The Reef Witch]] holds their children.\n',
  'Story/The Reef Witch.md': '# The Reef Witch\n\nTrades drowned sailors for calm seas. Wants [[The drowned bell]] back before the spring tide.\n\n## Her offer\n\n1. The bell for the nine from the ferry\n2. Or one of the party, for a year and a day\n\n## If they refuse\n\nThe sea goes still. Then it rises.\n',
  'Story/The drowned bell.md': '# The drowned bell\n\nA bronze bell without a clapper. It rings by itself at spring tide, and what sleeps under the reef listens.\n\n**In the hold of the ferry**, in a crate stamped with a bell.\n',
  'Places/Old well.md': '# Old well\n\n30 ft deep. A safe place for a short rest.\n',
  'Places/Saltmere market.md': '# Saltmere market\n\nEvery third day. Half of what is sold here came off a wreck.\n',
  'People/Old Marrow.md': '# Old Marrow\n\nA retired gravedigger. Speaks slowly, lies badly.\n',
  'Session 12.md': '# Session 12\n\n1. Recap: [[Ilse, harbour master]] hired the party\n2. Into the forest with [[Bram the guide]]\n',
  // Only its name counts: what is on the board is in demo.ts.
  'Story/The Salt Road.canvas': '{"nodes":[],"edges":[]}\n',
}

export function prepare(dir) {
  rmSync(dir, { recursive: true, force: true })
  const notes = join(dir, 'notes')
  for (const [path, text] of Object.entries(NOTES)) {
    mkdirSync(dirname(join(notes, path)), { recursive: true })
    writeFileSync(join(notes, path), text)
  }
  copyFileSync(resolve('prototypes/demo-map.png'), join(notes, 'Story/The old watch.png'))
  writeFileSync(join(dir, 'settings.json'), JSON.stringify({ tourSeen: true, lastNotesFolder: notes }))
}
