import type { ReactNode } from 'react'

/**
 * A Map box (GLOSSARY): the controls of the thing selected on the Map, in a frame floating centred at the bottom of
 * the room between the panels, or `docked` as a strip across its foot when that is too narrow for it beside the Map's
 * right-hand column (mapBoxDocks). Pop-ups in it open above it. It lives in the DM View's `.map-area`, so it never reaches the Table
 * View window; the caller shows one at a time.
 */
export function MapBox({ label, docked, children }: { label: string; docked: boolean; children: ReactNode }) {
  return (
    <div className={`map-box-dock${docked ? ' docked' : ''}`}>
      <section className="map-box" aria-label={label}>
        {children}
      </section>
    </div>
  )
}
