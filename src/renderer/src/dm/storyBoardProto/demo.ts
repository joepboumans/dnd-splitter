/** PROTOTYPE (#297): what is on the demo Story Board, and where each version puts it. In memory only. */
export type Kind = 'note' | 'image' | 'text' | 'web'
export interface Card { kind: Kind; path?: string; text?: string; url?: string; colour?: Colour }
export type Colour = '1' | '2' | '3' | '4' | '5' | '6'
/** The format's six, in the tones of the Default Theme. */
export const COLOURS: Record<Colour, { name: string; hex: string }> = {
  1: { name: 'Red', hex: '#f38ba8' }, 2: { name: 'Orange', hex: '#fab387' }, 3: { name: 'Yellow', hex: '#f9e2af' },
  4: { name: 'Green', hex: '#a6e3a1' }, 5: { name: 'Cyan', hex: '#94e2d5' }, 6: { name: 'Purple', hex: '#cba6f7' },
}
export const LINE = '#9aa3bd'
export const hexOf = (c?: Colour) => (c ? COLOURS[c].hex : undefined)

export const BOARD_PATH = 'Story/The Salt Road.canvas'
const note = (name: string, colour?: Colour): Card => ({ kind: 'note', path: `Story/${name}.md`, colour })
export const CARDS: Record<string, Card> = {
  ilse: note('Ilse, harbour master'),
  ferry: note('The missing ferry'),
  favour: { kind: 'text', text: 'Ilse now owes the party **a favour**', colour: '4' },
  watch: { kind: 'image', path: 'Story/The old watch.png' },
  bram: note('Bram the guide'),
  keepers: note('Lamp Keepers'),
  witch: note('The Reef Witch', '1'),
  bell: note('The drowned bell'),
  tide: { kind: 'text', text: 'Spring tide in **3 days**', colour: '3' },
  tables: { kind: 'web', url: 'https://www.example.com/tides' },
}
export interface Line { id: string; from: string; to: string; text: string; arrow: boolean; colour?: Colour }
const line = (from: string, to: string, text: string, colour?: Colour, arrow = true): Line => ({ id: `${from}-${to}`, from, to, text, arrow, colour })
export const LINES: Line[] = [
  line('ilse', 'ferry', 'asks for help', '4'),
  line('ilse', 'favour', 'in return', '4'),
  line('ferry', 'watch', 'its lamp was seen at'),
  line('bram', 'watch', 'knows the way'),
  line('watch', 'keepers', 'is held by'),
  line('keepers', 'witch', 'light false lamps for', '1'),
  line('witch', 'bell', 'wants it back', '1'),
  line('ferry', 'bell', 'was carrying'),
  line('bell', 'tide', 'rings at'),
  line('tide', 'tables', '', undefined, false),
]
export const FRAMES = [
  { id: 'f1', title: 'Saltmere', colour: '5' as Colour, cards: ['ilse', 'favour', 'ferry'] },
  { id: 'f2', title: 'The old forest', colour: '4' as Colour, cards: ['bram', 'watch', 'keepers'] },
  { id: 'f3', title: 'The reef', colour: '6' as Colour, cards: ['witch', 'bell', 'tide', 'tables'] },
]

type Box = [x: number, y: number, w: number, h: number]
/** A: whole Notes. Each line names the sides it leaves and arrives at. */
export const PLACES_A: Record<string, Box> = {
  f1: [0, 0, 720, 510], ilse: [30, 40, 260, 240], ferry: [430, 40, 260, 330], favour: [30, 390, 260, 76],
  f2: [900, 0, 730, 510], watch: [930, 40, 260, 180], bram: [1340, 40, 260, 210], keepers: [930, 310, 260, 170],
  f3: [400, 640, 820, 420], bell: [430, 680, 260, 190], witch: [930, 680, 260, 240], tide: [430, 960, 260, 64], tables: [930, 960, 260, 64],
}
/** D: names, except where the DM wants to read along. */
export const PLACES_D: Record<string, Box> = {
  f1: [0, 0, 660, 400], ilse: [30, 50, 200, 48], ferry: [370, 40, 260, 330], favour: [30, 240, 200, 64],
  f2: [820, 0, 640, 400], watch: [850, 40, 260, 180], bram: [1230, 106, 200, 48], keepers: [880, 320, 200, 48],
  f3: [370, 580, 770, 410], bell: [400, 640, 200, 48], witch: [850, 620, 260, 280], tide: [400, 790, 200, 48], tables: [390, 900, 220, 64],
}
export const SIDES_A: Record<string, [string, string]> = {
  'ilse-ferry': ['r', 'l'], 'ilse-favour': ['b', 't'], 'ferry-watch': ['r', 'l'], 'bram-watch': ['l', 'r'], 'watch-keepers': ['b', 't'],
  'keepers-witch': ['b', 't'], 'witch-bell': ['l', 'r'], 'ferry-bell': ['b', 't'], 'bell-tide': ['b', 't'], 'tide-tables': ['r', 'l'],
}
/** B: names, close together. */
export const PLACES_B: Record<string, [number, number]> = {
  ilse: [30, 50], ferry: [360, 130], favour: [30, 210],
  watch: [700, 130], bram: [960, 50], keepers: [940, 230],
  witch: [820, 420], bell: [440, 400], tide: [420, 540], tables: [740, 560],
}
export const FRAMES_B: Record<string, Box> = { f1: [0, 0, 570, 280], f2: [670, 0, 500, 300], f3: [390, 360, 660, 260] }
