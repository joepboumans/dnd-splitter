/** A way of starting the app. */
export interface Way {
  name: string
  command: string
  args: string[]
  /** `command` is a line for the system's shell. */
  shell?: boolean
  /** Runs what is in the build folder, and builds first when that is not its own. */
  usesBuild?: boolean
  /** Leaves other files in the build folder. */
  replacesBuild?: boolean
}

export interface StartTimes {
  name: string
  /** From the start command until the Map was drawn, in ms, in the order measured. */
  times: number[]
  /** From Show until players saw the Table View window, in ms, in the order measured; none when nothing of the Project was Sent. */
  shows: number[]
  /** How many starts crashed or took too long. */
  failed: number
}

/** What the measuring command is asked; throws an error for the DM when it can't be done. */
export function readArguments(args: string[], on?: { platform?: string; folder?: string }): { ways: Way[]; starts: number; hidden: boolean }

/**
 * Starts the app in each of these ways in turn, on copies of the DM's files, until each had its number of starts. Prints each
 * time, and a table at the end. Throws an error for the DM when there is no last Project with a Map.
 */
export function measureStarts(options: {
  ways: Way[]
  /** How many starts of each way are timed. */
  starts: number
  /** The app's folder for user data, with the last Project in its settings. It and all it names are only read. */
  userData: string
  print: (line: string) => void
  /** How long a start gets until its Map is drawn. */
  limitMs?: number
  /** How long the Table View window then gets to appear. */
  showLimitMs?: number
  /** The clock that the app's times are of. */
  now?: () => number
  /** Stops the measuring: closes the app and removes the copies. */
  signal?: AbortSignal
}): Promise<StartTimes[]>
