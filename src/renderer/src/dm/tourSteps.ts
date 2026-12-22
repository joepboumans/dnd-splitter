/** One step of the guided tour (#282): the control it spotlights (a CSS selector) and its bubble. */
export interface TourStep {
  at: string
  title: string
  text: string
}

export const TOUR: TourStep[] = [
  { at: '.rail [aria-label="File"]', title: 'Start with a Map', text: 'Import a Map image or a .dd2vtt here, or open a saved Project. File → Open sample brings this tour’s Map back.' },
  { at: '.map-host', title: 'This is your DM Screen', text: 'You see the whole Map, hidden Areas too. Players never see this window.' },
  { at: '.rail', title: 'Tools', text: 'Draw Areas, reveal them, place Effect Markers and move the Player Viewport. Each tool has a key; hover to see it. Map Pieces… and Calibrate… are in the ▾ menu on a Map’s tab.' },
  { at: '.rail [aria-label="Player Screen"]', title: 'The table screen', text: 'Show the Player Screen on the monitor lying on the table.' },
  { at: '.send-box', title: 'Nothing shows until you Send', text: 'Change as much as you like; players only see it when you Send. Revert throws your changes away.' },
  { at: '.rail [aria-label="Library"]', title: 'Monsters', text: 'Search the Library and place monsters as Tokens.' },
  { at: '.rail [aria-label="Combat Tracker"]', title: 'Combat', text: 'Start combat from the Combat Tracker: initiative, HP, Conditions and turns.' },
  { at: '.rail [aria-label="Help"]', title: 'Lost?', text: 'Every shortcut is listed under Help (?). You can take this tour again from there.' },
]

/** The step `by` places from step `from` (−1 back, +1 next), passing over steps whose control is not on screen; null past either end. */
export function stepFrom(from: number, by: 1 | -1, onScreen: (step: TourStep) => boolean): number | null {
  for (let i = from + by; i >= 0 && i < TOUR.length; i += by) if (onScreen(TOUR[i])) return i
  return null
}
