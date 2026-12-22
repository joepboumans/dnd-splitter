/**
 * GLSL value noise, shared by the mist and the Fog Edge; needs GLSL ES 3.00 (`#version 300 es`) for uint. The hash is
 * integer, so neighbouring cells get the same value for the corner they share; a float hash can round differently per
 * cell and show seams. Via ivec2, as a negative float has no defined uint value.
 */
export const noiseGlsl = /* glsl */ `
precision highp int;

float hash(vec2 corner) {
  uvec2 q = uvec2(ivec2(corner)) * uvec2(1597334677u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334677u;
  n ^= n >> 15;
  n *= 2246822519u;
  n ^= n >> 13;
  return float(n >> 8) / 16777216.0;
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
`
