/** One step of the guided tour (#282): the control it spotlights (a CSS selector) and its bubble. */
export interface TourStep {
  at: string
  title: string
  text: string
}

export const TOUR: TourStep[] = [
  { at: '.dock [aria-label="File"]', title: 'Start with a Map', text: 'Import a Map image or a .dd2vtt here, or open a saved Project. File → Open sample brings this tour’s Map back.' },
  { at: '.map-gap', title: 'This is your DM View', text: 'You see the whole Map, hidden Areas too. Players never see this window.' },
  { at: '.hotbar', title: 'The Hotbar: your tools', text: 'Undo and Redo, then the tools: draw Areas, reveal them, place Effect Markers and move the Table View rectangle. Hover one to see its key. Its options show right above it. Map Pieces… and Calibrate… are in the ▾ menu on a Map’s tab.' },
  { at: '.dock', title: 'The Dock', text: 'These buttons open and close the rest. What they open lies over the Map and never moves it. On this Map, the first one, lists its Areas and Effect Markers.' },
  { at: '.dock [aria-label="Settings"]', title: 'The Table View window', text: 'Show it on the monitor lying on the table, from the first page of Settings.' },
  { at: '.send-box', title: 'The Send box', text: 'Change as much as you like; players only see it when you Send. The first time, Show and Send opens the Table View window with your Map. Point at the count to read what is unsent. Revert throws your changes away. The Table Zoom is here too, amber when it is not 1×.' },
  { at: '.dock [aria-label="Vault"]', title: 'Monsters', text: 'Open the Vault, search its monsters and place them as Tokens.' },
  // The Combat Tracker itself once it is open, as it is with the sample.
  { at: '.combat-tracker, .dock [aria-label="Combat Tracker"]', title: 'Combat', text: 'The Combat Tracker opens on the left: initiative, HP, Conditions and turns. Start combat from its header. Under it are the Details of what you select, and in Combat whose turn it is. Drag its right edge to make it wider.' },
  { at: '.dock [aria-label="Help"]', title: 'Lost?', text: 'Every shortcut is listed under Help (?). You can take this tour again from there.' },
]

/** The step `by` places from step `from` (−1 back, +1 next), passing over steps whose control is not on screen; null past either end. */
export function stepFrom(from: number, by: 1 | -1, onScreen: (step: TourStep) => boolean): number | null {
  for (let i = from + by; i >= 0 && i < TOUR.length; i += by) if (onScreen(TOUR[i])) return i
  return null
}
