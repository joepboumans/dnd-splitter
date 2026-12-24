/**
 * How much to shrink the Player Display's pixels to fit the Table View window's CSS pixels. Fullscreen this undoes the
 * OS display scaling (e.g. 1/1.5 at 150%), since the Session holds real panel pixels; Windowed it also letterboxes.
 */
export function playerFit(screen: { width: number; height: number }, display: { widthPx: number; heightPx: number }): number {
  return Math.min(screen.width / display.widthPx, screen.height / display.heightPx)
}
