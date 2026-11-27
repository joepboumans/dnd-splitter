import type { ReactNode } from 'react'

/** A Map column narrower than this (px) has no room for a floating Map box, so it docks under the Map. */
const DOCK_BELOW_WIDTH = 620

/**
 * A Map box (GLOSSARY): the controls of the thing selected on the Map, in a frame floating centred at the bottom of
 * the Map column, or docked as a strip under the Map when that column is too narrow. Pop-ups in it open above it. It
 * lives in the DM Screen's `.map-area`, so it never reaches the Player Screen; the caller shows one at a time.
 */
export function MapBox({ label, mapWidth, children }: { label: string; mapWidth: number; children: ReactNode }) {
  // Measured rather than a container query: containment on `.map-area` would re-anchor its `position: fixed` popovers.
  return (
    <div className={`map-box-dock${mapWidth < DOCK_BELOW_WIDTH ? ' docked' : ''}`}>
      <section className="map-box" aria-label={label}>
        {children}
      </section>
    </div>
  )
}
