import { BlurFilter } from 'pixi.js'

/** A blur that gives the holes it is put on a Soft Edge; its last pass erases them from the Fog drawn before them. */
export function softEdgeBlur(): BlurFilter {
  const blur = new BlurFilter({ strength: 0, quality: 2 })
  blur.blendMode = 'erase'
  return blur
}

/** Sets how wide the Soft Edge is, in texels. Under half a texel the blur is turned off. */
export function setSoftEdgeWidth(blur: BlurFilter, texels: number) {
  blur.strength = texels
  blur.enabled = texels >= 0.5
}

/** How holes under a Soft Edge blur draw: normally while the blur erases them, else they erase themselves. */
export function holeBlend(blur: BlurFilter): 'normal' | 'erase' {
  return blur.enabled ? 'normal' : 'erase'
}
