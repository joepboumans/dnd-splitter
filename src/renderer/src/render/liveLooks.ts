// The looks of the built-in Marker Textures that are drawn live (#449), as chosen in the mockup of #447: GLSL only, for
// `liveTextures.ts` to run. A look is a function of u, along the outline, and v, from 0 inside the boundary to 1 at the
// outer edge, in units of the band's width in the mockup; it gives a premultiplied colour. Every look repeats after
// `PERIOD` along and as uTime goes from 0 to 1, so each noise lattice has a whole number of cells in both.

import type { BuiltInTexture } from '../../../core/markerTexture'

/** After how many units along the outline every look repeats. */
export const PERIOD = 8

const common = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uSize;
uniform float uTime;
uniform float uStart;
// The DM's colour, or below 0 for the original ones; and the lightness that becomes just that colour.
uniform vec3 uColour;
uniform float uMid;
uniform float uWhite;
const float PERIOD = ${PERIOD}.0;
const float TAU = 6.2831853;

// Integer hash, so neighbouring cells agree on the corner they share.
uint hash(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v.x;
}
float random(vec3 p) { return float(hash(uvec3(ivec3(p) + 4096)) >> 8u) / 16777216.0; }
float random(float i, float seed) { return random(vec3(i, seed, 7.0)); }

// Value noise that repeats after "period" cells.
float noise(vec3 p, vec3 period) {
  vec3 i = floor(p), f = p - i;
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  vec3 a = mod(i, period), b = mod(i + 1.0, period);
  return mix(
    mix(mix(random(a), random(vec3(b.x, a.yz)), f.x), mix(random(vec3(a.x, b.y, a.z)), random(vec3(b.xy, a.z)), f.x), f.y),
    mix(mix(random(vec3(a.xy, b.z)), random(vec3(b.x, a.y, b.z)), f.x), mix(random(vec3(a.x, b.yz)), random(b), f.x), f.y),
    f.z);
}
float fbm(vec3 p, vec3 period) {
  float sum = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) {
    sum += a * noise(p, period);
    p = p * 2.0 + vec3(0.0, 3.0, 5.0);
    period *= 2.0;
    a *= 0.5;
  }
  return sum / 0.97;
}

// 0 up to a, 1 from b to c, 0 again from d.
float band(float v, float a, float b, float c, float d) { return smoothstep(a, b, v) * (1.0 - smoothstep(c, d, v)); }

// Specks drifting outward, "n" of them to a unit along.
float motes(float u, float v, float n, float seed, float speed, float size) {
  float sum = 0.0;
  for (int k = 0; k < 3; k++) {
    float fk = float(k), x = u * n + fk * 0.37, i = floor(x);
    for (int j = -1; j <= 1; j++) {
      float cell = mod(i + float(j), PERIOD * n);
      float r = random(cell, seed + fk), r2 = random(cell, seed + 9.0 + fk), phase = fract(uTime * speed + r);
      vec2 d = vec2((x - i - float(j) - 0.2 - 0.6 * r2 - 0.15 * sin(phase * TAU + r * 20.0)) / n, v - (0.25 + phase * 0.75));
      float s = size * (0.4 + r2);
      sum += exp(-dot(d, d) / (s * s)) * sin(phase * 3.1416);
    }
  }
  return sum;
}

// How much of this spot stays black in a colour of the DM's too, 0 to 1: a look may set it.
float black = 0.0;

// A colour that only adds light.
vec4 glow(vec3 c) { return vec4(c, clamp(max(c.r, max(c.g, c.b)), 0.0, 1.0)); }
`

const fire = /* glsl */ `
vec4 look(float u, float v) {
  float up = max((v - 0.2) / 0.8, 0.0);
  float sway = fbm(vec3(u, v - uTime * 4.0, uTime * 4.0), vec3(8, 4, 4)) - 0.5;
  float x = u + sway * 0.9 * up;
  float tall = 0.3 + 0.6 * noise(vec3(x * 2.0, uTime * 6.0, 3.0), vec3(16, 6, 8));
  float n = fbm(vec3(x * 3.0, v * 1.6 - uTime * 8.0, uTime * 4.0), vec3(24, 8, 4));
  float heat = (n - 0.5) * 2.5 + 0.95 - up / tall * 1.15 - smoothstep(0.72, 1.0, v) * 1.2;
  heat = clamp(heat * smoothstep(0.02, 0.24, v), 0.0, 1.3);
  vec3 c = vec3(1.0, 0.13, 0.01) * smoothstep(0.02, 0.4, heat) * 0.85
    + vec3(0.25, 0.42, 0.03) * smoothstep(0.25, 0.7, heat)
    + vec3(0.0, 0.35, 0.4) * smoothstep(0.7, 1.25, heat);
  // Embers, and a warm base.
  c += vec3(1.0, 0.5, 0.12) * motes(u, v, 2.0, 3.0, 3.0, 0.016) * 1.3 + vec3(0.35, 0.07, 0.0) * exp(-pow((v - 0.3) * 3.2, 2.0)) * 0.5;
  return glow(c);
}
`

const jagged = /* glsl */ `// A jagged line around 0.
float jagged(float u, float shape, float seed) {
  float sum = 0.0, a = 0.5, f = 1.0;
  for (int i = 0; i < 5; i++) {
    float x = u * f, cell = floor(x), s = shape * 31.0 + seed + float(i);
    sum += a * (mix(random(mod(cell, PERIOD * f), s), random(mod(cell + 1.0, PERIOD * f), s), x - cell) - 0.5);
    a *= 0.55;
    f *= 2.0;
  }
  return sum;
}
`

// Cold's crystals, with their rime, stand still, so they are drawn once: each as a quad, the small shards in front, under
// the dimmest light, under the brightest, and where it glints. `cold` moves the light between those two and adds the
// glints, the mist and the snow, and what lies behind the crystals and at their foot. A quad each rather than a loop over
// all of them for every pixel, which took a second or more to compile, with the whole app waiting.
const crystal = /* glsl */ `
const int SIDES = 5;
// Its tapering sides, and the slanted breaks at both ends: r2 to r6 are its random numbers.
void sides(vec2 size, float r2, float r3, float r4, float r5, float r6, out vec2 normals[SIDES], out float distances[SIDES]) {
  normals = vec2[SIDES](normalize(vec2(1.0, 0.12 + 0.4 * r3)), normalize(vec2(-1.0, 0.1 + 0.45 * r6)),
    normalize(vec2(0.9 * (r2 - 0.2), 1.0)), normalize(vec2(-1.3 * r5, 1.0)), normalize(vec2(r4 - 0.5, -1.0)));
  distances = float[SIDES](size.x, size.x, size.y, size.y * 0.86, size.y * 0.44);
}
`

/** How many crystals each layer has to a unit along: the two at the back first, the small shards last. */
const CRYSTAL_DENSITIES = [3, 3, 2, 2, 1.5, 2, 4]
/** How many more each layer has, half of them at each end, for those that reach over the end of the tile. */
const EXTRA_CRYSTALS = 4

const crystalVertex = /* glsl */ `
flat out vec3 vRandom, vRandom2;
flat out vec4 vCrystal; // half its width, its height, its layer, its number
out vec2 vAt; // from its middle, along its own axes

const int LAYERS = ${CRYSTAL_DENSITIES.length};
const float DENSITY[LAYERS] = float[LAYERS](${CRYSTAL_DENSITIES.map((n) => n.toFixed(1)).join(', ')});
const int EXTRA = ${EXTRA_CRYSTALS};
const float TOP = 0.97;

// How far a shape with these sides reaches in a direction.
float reach(vec2 normals[SIDES], float distances[SIDES], vec2 to) {
  float least = 9.0;
  for (int i = 0; i < SIDES; i++) {
    for (int j = i + 1; j < SIDES; j++) {
      vec2 a = normals[i], b = normals[j];
      float d = a.x * b.y - a.y * b.x;
      if (abs(d) < 1e-5) continue;
      vec2 share = vec2(to.x * b.y - to.y * b.x, a.x * to.y - a.y * to.x) / d;
      if (min(share.x, share.y) >= -1e-5) least = min(least, share.x * distances[i] + share.y * distances[j]);
    }
  }
  return least;
}

void main() {
  int layer = 0, index = gl_InstanceID;
  while (index >= int(PERIOD * DENSITY[layer]) + EXTRA) index -= int(PERIOD * DENSITY[layer++]) + EXTRA;
  bool back = layer < 2, shard = layer > 4;
  float i = float(index - EXTRA / 2), l = float(layer), n = DENSITY[layer], k = mod(i, PERIOD * n);
  float r1 = random(k, 520.0 + l), r2 = random(k, 310.0 + l), r3 = random(k, 320.0 + l);
  float r4 = random(k, 330.0 + l), r5 = random(k, 340.0 + l), r6 = random(k, 350.0 + l);
  vec2 size = vec2(0.12 + 0.09 * r4, 0.33 + 0.15 * r5) * (back ? 0.85 : layer < 5 ? 1.0 : layer < 6 ? 0.55 : 0.34);
  float angle = (r1 - 0.5) * (back ? 2.6 : shard ? 3.4 : 1.5), c = cos(angle), s = sin(angle);
  vec2 normals[SIDES];
  float distances[SIDES];
  sides(size, r2, r3, r4, r5, r6, normals, distances);
  float left = reach(normals, distances, vec2(-c, -s)), right = reach(normals, distances, vec2(c, s));
  float below = reach(normals, distances, vec2(s, -c)), above = reach(normals, distances, vec2(-s, c));
  // It stands whole between the boundary and the outer edge: neither cuts it off.
  float fit = min(1.0, (TOP - uStart) / (below + above));
  float middle = clamp(shard ? 0.3 + 0.2 * r3 : 0.41 + 0.08 * (r3 - 0.5), uStart + below * fit, TOP - above * fit);

  vec2 p = vec2((gl_VertexID & 1) == 0 ? -left : right, (gl_VertexID & 2) == 0 ? -below : above) * fit;
  p += sign(p) * 0.005;
  // Some shards are left out.
  if (shard && r6 < 0.3) p = vec2(0.0);
  vRandom = vec3(r1, r2, r3);
  vRandom2 = vec3(r4, r5, r6);
  vCrystal = vec4(size * fit, l, k);
  vAt = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
  vec2 at = vec2((i + 0.5 + (r2 - 0.5) * 0.6) / n + p.x, middle + p.y);
  gl_Position = vec4(at.x / PERIOD * 2.0 - 1.0, (at.y - uStart) / (1.0 - uStart) * 2.0 - 1.0, 0.0, 1.0);
}
`

const crystalFragment = /* glsl */ `
flat in vec3 vRandom, vRandom2;
flat in vec4 vCrystal;
in vec2 vAt;
layout(location = 0) out vec4 dimmest;
layout(location = 1) out vec4 brightest;
layout(location = 2) out vec4 glints; // how strong its sheen is, when it comes, how bright its streaks are

vec3 ice(float e) {
  vec3 c = mix(vec3(0.015, 0.075, 0.18), vec3(0.06, 0.36, 0.64), smoothstep(0.0, 0.38, e));
  c = mix(c, vec3(0.3, 0.76, 0.97), smoothstep(0.3, 0.72, e));
  return mix(c, vec3(0.88, 0.98, 1.0), smoothstep(0.72, 1.2, e));
}

void main() {
  float r1 = vRandom.x, r2 = vRandom.y, r3 = vRandom.z, r4 = vRandom2.x, r5 = vRandom2.y, r6 = vRandom2.z;
  float width = vCrystal.x, high = vCrystal.y, l = vCrystal.z, k = vCrystal.w;
  bool back = l < 2.0;
  vec2 q = vAt, normals[SIDES];
  float distances[SIDES], outside = -9.0;
  sides(vCrystal.xy, r2, r3, r4, r5, r6, normals, distances);
  for (int i = 0; i < SIDES; i++) outside = max(outside, dot(q, normals[i]) - distances[i]);

  // Its planes, each catching the light its own way.
  float ridge = q.x - (r5 - 0.5) * width * 0.9 - q.y * (r2 - 0.5) * 0.5;
  float bevel = dot(q, normalize(vec2(0.9 * (r6 - 0.5), 1.0))) - high * (0.3 + 0.3 * r1);
  float bevel2 = dot(q, normalize(vec2(1.0, -0.7))) - width * (0.35 + 0.3 * r3);
  float plane = k * 8.0 + step(0.0, ridge) + 2.0 * step(0.0, bevel) + 4.0 * step(0.0, bevel2);
  float f1 = random(plane, 400.0 + l), f2 = random(plane, 410.0 + l), own = k + l * 40.0;
  float slope = dot(q, vec2(cos(f1 * TAU), sin(f1 * TAU))) / (width + high);
  // Bent light inside: hard-edged streaks along the crystal.
  float streak = noise(vec3(q.x * 20.0 + f1 * 30.0 + q.y * 7.0, q.y * 6.0 + f2 * 20.0, own), vec3(4096));
  float fine = noise(vec3(q.x * 44.0 - q.y * 16.0 + f2 * 40.0, q.y * 13.0 + 30.0, own), vec3(4096));
  float bent = smoothstep(0.42, 0.6, streak) * 0.6 + smoothstep(0.5, 0.62, fine) * 0.3;
  float inner = (r6 * 0.55 + 0.25) * (back ? 0.55 : l > 5.0 ? 0.8 : 1.0) * (0.45 + f2 * 1.1);
  vec2 e = clamp(inner * vec2(0.55, 1.45) + slope * 0.9 + bent * 0.42 - 0.21, 0.0, 1.25);
  // Rime creeping in from its edges and tip, with a fine grain.
  float grain = fbm(vec3(q * 34.0 + f2 * 9.0, own), vec3(4096)), patches = noise(vec3(q * 9.0 + 20.0, own + 7.0), vec3(4096));
  float rim = smoothstep(-0.05, 0.0, outside) * 0.75 + smoothstep(0.25, 1.0, q.y / high) * 0.5 + smoothstep(0.62, 0.85, patches) * 0.4;
  float rime = clamp(rim * smoothstep(0.28, 0.62, grain + rim * 0.16), 0.0, 1.0) * (back ? 0.35 : 0.68);
  vec3 frost = mix(vec3(0.66, 0.86, 0.97), vec3(0.97, 0.995, 1.0), grain * 1.2);
  float edge = smoothstep(-0.013, -0.002, outside) * (0.25 + 0.75 * smoothstep(0.4, 0.7, streak));
  float ridges = max(smoothstep(0.006, 0.0, abs(ridge)), max(smoothstep(0.005, 0.0, abs(bevel)), smoothstep(0.005, 0.0, abs(bevel2)) * 0.6));
  vec3 line = vec3(0.55, 0.85, 1.0) * (edge * 0.5 + ridges * 0.3);

  float shown = smoothstep(0.004, -0.004, outside);
  dimmest = vec4(min(mix(ice(e.x), frost, rime) + line * (0.35 + e.x), 1.0), 1.0) * shown * 0.96;
  brightest = vec4(min(mix(ice(e.y), frost, rime) + line * (0.35 + e.y), 1.0), 1.0) * shown * 0.96;
  // The front one's only: when a sheen comes cannot be mixed.
  glints = vec4(smoothstep(0.62, 1.0, f1), fract(f2 + slope * 5.0 / TAU), streak, 1.0) * step(0.5, shown);
}
`

const cold = /* glsl */ `
uniform sampler2D uDimmest, uBrightest, uGlints;

vec4 look(float u, float v) {
  // Light wandering along the outline.
  float light = noise(vec3(u, uTime * 2.0, 4.0), vec3(8, 2, 8));
  // The navy of the gaps, solid from the boundary, and a cold haze past it.
  float gap = smoothstep(0.0, 0.05, 0.62 + 0.16 * jagged(u * 2.0, 3.0, 5.0) - v) * 0.94;
  float haze = exp(-pow((v - 0.45) * 3.4, 2.0)) * (1.0 - smoothstep(0.8, 1.0, v)) * (0.35 + 0.5 * light);
  vec4 o = vec4(0.012, 0.055, 0.13, 1.0) * gap + vec4(0.35, 0.68, 0.92, 0.6) * haze * (1.0 - gap);
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  vec4 crystals = mix(texelFetch(uDimmest, pixel, 0), texelFetch(uBrightest, pixel, 0), light);
  // Sheen sliding from plane to plane, and quick glints over some.
  vec4 glint = texelFetch(uGlints, pixel, 0);
  float sheen = glint.x * smoothstep(-0.2, 0.9, sin(TAU * (uTime + glint.y))) * 0.62;
  crystals.rgb = mix(crystals.rgb, vec3(0.62, 0.78, 0.9) * (0.55 + 0.6 * glint.z) * crystals.a, sheen);
  crystals.rgb += vec3(0.36, 0.48, 0.54) * pow(max(0.0, sin(TAU * (uTime * 2.0 + glint.y))), 20.0) * step(0.27, glint.x);
  o = crystals + o * (1.0 - crystals.a);
  // Rime at their foot, along the boundary.
  float grain = fbm(vec3(u * 24.0, v * 24.0, 3.0), vec3(192, 4096, 4096));
  float foot = smoothstep(0.02, -0.02, v - uStart - 0.05 - 0.07 * jagged(u * 4.0, 6.0, 21.0) + (grain - 0.5) * 0.06) * 0.85;
  o = vec4(mix(vec3(0.5, 0.76, 0.93), vec3(0.97, 0.995, 1.0), smoothstep(0.3, 0.65, grain)), 1.0) * foot + o * (1.0 - foot);
  // Sparks.
  for (int k = 0; k < 2; k++) {
    float n = 2.0 + float(k), i = floor(u * n), r = random(i, 200.0 + float(k)), r2 = random(i, 210.0 + float(k));
    vec2 d = abs(vec2((u * n - i - 0.3 - 0.4 * r) / n, v - 0.25 - 0.45 * r2));
    float star = exp(-d.x * 70.0 - d.y * 200.0) + exp(-d.y * 70.0 - d.x * 200.0) + exp(-dot(d, d) * 2500.0);
    o += vec4(0.85, 0.97, 1.0, 1.0) * star * pow(max(0.0, sin(TAU * (uTime * 2.0 + r))), 24.0);
  }
  // Mist, and falling snow.
  float mist = smoothstep(0.42, 0.8, fbm(vec3(u * 2.0, v * 3.0 - uTime * 2.0, uTime * 2.0), vec3(16, 2, 2))) * band(v, 0.02, 0.35, 0.55, 0.98) * 0.2;
  o = vec4(0.86, 0.95, 1.0, 1.0) * mist + o * (1.0 - mist);
  return o + vec4(0.88, 0.97, 1.0, 1.0) * (motes(u, v, 2.0, 50.0, 2.0, 0.011) + motes(u, v, 3.0, 57.0, 1.0, 0.008));
}
`

const lightning = /* glsl */ `
const float TICKS = 150.0;

// The bolt holds a shape for 1 to 4 ticks of 1/25 s, then snaps to another. x: the tick it struck; y: how many ago.
vec2 strike(float tick, float seed) {
  for (int i = 0; i < 4; i++) {
    float t = mod(tick - float(i), TICKS);
    if (random(t, seed) > 0.45 || i == 3) return vec2(t, float(i));
  }
  return vec2(tick, 0.0);
}

${jagged}
// Bends what would pass the boundary, and be cut off there, to run along it instead.
float above(float y) {
  float low = uStart + 0.07, over = y - low;
  return low + 0.5 * (over + sqrt(over * over + 0.003));
}

vec4 look(float u, float v) {
  float tick = floor(uTime * TICKS);
  vec2 first = strike(tick, 300.0);
  // The line all of it runs along.
  float seed = first.x * 3.0 + 400.0;
  float base = 0.5 + (mix(random(mod(floor(u), PERIOD), seed), random(mod(floor(u) + 1.0, PERIOD), seed), fract(u)) - 0.5) * 0.34;
  vec3 c = vec3(0.0);
  // The bolt itself, then its branches, which snap on their own.
  for (int k = 0; k < 5; k++) {
    bool bolt = k == 0;
    float fk = float(k);
    vec2 struck = bolt ? first : strike(tick, 300.0 + fk);
    float shape = struck.x, age = struck.y;
    float amp = bolt ? 0.6 : 1.15, jitter = jagged(u * 4.0, tick, fk + 50.0) * 0.035;
    float y = base + jagged(u, shape, fk * 7.0) * amp + jitter, next = base + jagged(mod(u + 0.01, PERIOD), shape, fk * 7.0) * amp + jitter;
    if (bolt) {
      y = above(y);
      next = above(next);
    }
    float d = abs(v - y) / sqrt(1.0 + pow((next - y) / 0.01, 2.0));
    float shown = bolt ? 1.0 : smoothstep(0.52, 0.6, noise(vec3(u * 1.5, shape, fk + 20.0), vec3(12, 151, 64)));
    float hit = exp(-age * (bolt ? 0.55 : 0.9));
    float width = bolt ? 0.007 + 0.02 * hit * (0.4 + 0.9 * noise(vec3(u * 2.0, shape, 9.0), vec3(16, 151, 64))) : 0.003 + 0.004 * hit;
    // It dims between strikes, but never goes dark: that would strobe.
    float bright = bolt ? 0.72 + 0.28 * hit : 0.35 + 0.65 * hit;
    c += shown * bright * (vec3(0.95, 0.98, 1.0) * smoothstep(width + 0.009, width - 0.004, d) * (bolt ? 1.0 : 0.85)
      + vec3(0.2, 0.45, 1.0) * (bolt ? 0.9 : 0.4) * exp(-d * (bolt ? 16.0 : 30.0))
      + vec3(0.06, 0.2, 0.75) * (bolt ? 0.55 : 0.08) * exp(-abs(v - y) * 5.5));
  }
  // A thin arc along the boundary that is always there, so players see where the area ends; it crackles with the bolt.
  float past = v - uStart - 0.03 - 0.04 * jagged(u * 4.0, first.x, 90.0);
  c = max(c, vec3(0.42, 0.7, 1.0) * (0.85 + 0.15 * exp(-first.y * 0.55)) * smoothstep(0.02, 0.0, past));
  c = max(c, vec3(0.12, 0.36, 1.0) * exp(-max(past, 0.0) * 20.0));
  return glow(c * band(v, 0.0, 0.12, 0.88, 1.0));
}
`

const acid = /* glsl */ `
vec4 look(float u, float v) {
  float wobble = fbm(vec3(u * 1.5, uTime * 3.0, 1.0), vec3(12, 3, 8)) - 0.5;
  float top = 0.66 + wobble * 0.42;
  // How deep in the slime: it lies flat against the boundary.
  float depth = min(top - v, v - uStart);
  float n = fbm(vec3(u * 2.0 + wobble * 0.6, v * 3.0, uTime * 3.0), vec3(16, 8, 3));
  float a = smoothstep(0.0, 0.02, depth);
  vec3 c = mix(vec3(0.08, 0.34, 0.03), vec3(0.42, 0.86, 0.1), smoothstep(0.25, 0.75, n));
  c += vec3(0.55, 0.75, 0.2) * smoothstep(0.09, 0.0, depth) * 0.55;
  c += vec3(0.8, 1.0, 0.5) * smoothstep(0.03, 0.0, abs(n - 0.6)) * 0.3;
  vec4 o = vec4(c * a, a) * 0.94;
  float halo = exp(-max(-depth, 0.0) * 14.0) * 0.4 * (1.0 - a);
  o += vec4(vec3(0.35, 0.9, 0.1) * halo, halo * 0.7);
  // Bubbles of three sizes, swelling until they pop.
  for (int l = 0; l < 3; l++) {
    float fl = float(l), n = fl + 2.0, i = floor(u * n);
    for (int j = -1; j <= 1; j++) {
      float cell = i + float(j), k = mod(cell, PERIOD * n), r = random(k, 70.0 + fl), r2 = random(k, 80.0 + fl);
      float phase = fract(uTime * (2.0 + fl) + r);
      float radius = max((0.05 + 0.1 * r2) * (l == 0 ? 1.0 : l == 1 ? 0.7 : 0.45) * smoothstep(0.0, 0.75, phase), 0.001);
      vec2 d = vec2(u - (cell + 0.3 + 0.4 * r) / n, v - (0.32 + 0.38 * r2 + phase * 0.14)) / radius;
      float q = min(length(d), 1.0), shine = smoothstep(0.3, 0.1, length(d - vec2(-0.35, 0.38)));
      float alpha = min(smoothstep(1.0, 0.9, length(d)) * (1.0 - smoothstep(0.88, 0.97, phase)) * (0.35 + 0.6 * q * q * q + 0.6 * shine), 1.0);
      vec3 bubble = mix(vec3(0.3, 0.72, 0.08), vec3(0.85, 1.0, 0.45), q * q * q * q) + shine * 0.8;
      o = vec4(bubble * alpha, alpha) + o * (1.0 - alpha);
    }
  }
  return o * (1.0 - smoothstep(0.95, 1.0, v));
}
`

const wisps = /* glsl */ `
// Smoke from "low" to "high" with veins in "line"; "soft" (0 to 1) rounds it into billows.
vec4 wisps(float u, float v, vec3 low, vec3 high, vec3 line, float lineAlpha, float soft) {
  float w1 = fbm(vec3(u, v * 1.5 - uTime * 2.0, uTime * 2.0), vec3(8, 2, 2)) - 0.5;
  float w2 = fbm(vec3(u + 3.0, v * 1.5 + 7.0, uTime * 2.0), vec3(8, 8, 2)) - 0.5;
  vec2 p = vec2(u + w1 * 1.6, v + w2 * 0.7);
  float n = fbm(vec3(p.x * 2.0, p.y * 2.5 - uTime * 4.0, uTime * 2.0), vec3(16, 4, 2));
  float vein = pow(1.0 - abs(n * 2.0 - 1.0), mix(5.0, 2.0, soft));
  float e = band(v + w2 * 0.35, 0.02, 0.35, 0.5, 0.98);
  float a = clamp(smoothstep(0.25, 0.6 + 0.15 * soft, n + e * 0.35 - 0.12) * e * 1.25, 0.0, 0.96);
  float lit = fbm(vec3(p.x * 2.0 + 0.12, p.y * 2.5 - uTime * 4.0 - 0.16, uTime * 2.0), vec3(16, 4, 2));
  vec3 c = mix(low, high, clamp(mix(n, smoothstep(0.3, 0.7, n) + (n - lit) * 3.0, soft), 0.0, 1.0));
  float l = vein * e * lineAlpha;
  return vec4(c * a + line * l, max(a, min(l, 1.0)));
}
`

const necrotic = /* glsl */ `
vec4 look(float u, float v) {
  float specks = motes(u, v, 2.0, 90.0, 2.0, 0.018) * 0.8;
  return wisps(u, v, vec3(0.035, 0.015, 0.06), vec3(0.17, 0.06, 0.27), vec3(0.6, 0.22, 0.95), 0.75, 0.0) + vec4(vec3(0.65, 0.3, 1.0) * specks, specks);
}
`

const darkness = /* glsl */ `
vec4 look(float u, float v) {
  vec4 o = wisps(u, v, vec3(0.0), vec3(0.025, 0.025, 0.04), vec3(0.3, 0.33, 0.48), 0.42, 0.0);
  black = band(v, 0.12, 0.34, 0.5, 0.74);
  float core = black * 0.92;
  return vec4(o.rgb * (1.0 - core * 0.55), max(o.a, core));
}
`

const smoke = /* glsl */ `
vec4 look(float u, float v) { return wisps(u, v, vec3(0.2, 0.2, 0.22), vec3(0.74, 0.74, 0.76), vec3(0.8), 0.05, 1.0) * 0.95; }
`

const radiant = /* glsl */ `
vec4 look(float u, float v) {
  float w = max(v - 0.28, 0.0);
  float r = pow(noise(vec3(u * 6.0 + w * 1.2, uTime * 4.0, 1.0), vec3(48, 4, 8)), 2.5) * 1.3
    + pow(noise(vec3(u * 11.0 - w * 1.5, uTime * 5.0, 2.0), vec3(88, 5, 8)), 3.0) * 1.1
    + pow(noise(vec3(u * 2.0, uTime * 3.0, 3.0), vec3(16, 3, 8)), 2.0) * 0.8;
  float reach = 0.35 + 0.65 * noise(vec3(u * 4.0, uTime * 4.0, 5.0), vec3(32, 4, 8));
  float ray = r * exp(-w / reach * 3.2) * band(v, 0.2, 0.3, 0.8, 1.0);
  float inner = band(v, 0.0, 0.28, 0.28, 0.32) * 0.22;
  float core = exp(-pow((v - 0.28) * 20.0, 2.0)), halo = exp(-pow((v - 0.28) * 6.0, 2.0));
  float pulse = 0.85 + 0.15 * noise(vec3(u, uTime * 4.0, 8.0), vec3(8, 4, 16));
  vec3 c = vec3(1.0, 0.66, 0.2) * ray * 1.15 + vec3(1.0, 0.55, 0.12) * (inner + halo * 0.45) * pulse + vec3(1.0, 0.95, 0.75) * core * pulse;
  c += vec3(1.0, 0.85, 0.5) * (motes(u, v, 2.0, 110.0, 1.0, 0.022) + 0.7 * motes(u, v, 3.0, 130.0, 2.0, 0.012));
  return glow(c);
}
`

const poison = /* glsl */ `
vec4 look(float u, float v) {
  float w1 = fbm(vec3(u, v, uTime * 2.0), vec3(8, 8, 2)) - 0.5, w2 = fbm(vec3(u, v + 9.0, uTime * 2.0), vec3(8, 16, 2)) - 0.5;
  float n = fbm(vec3(u * 1.5 + w1 * 1.8, v * 1.8 + w2 * 1.5 - uTime * 2.0, uTime * 2.0), vec3(12, 2, 2));
  float m = fbm(vec3(u * 3.0 + w2 * 2.0, v * 3.0 - uTime * 4.0, uTime * 3.0), vec3(24, 4, 3));
  float a = min(smoothstep(0.2, 0.75, n * 0.75 + m * 0.3) * band(v + w2 * 0.5, 0.0, 0.45, 0.5, 1.0) * 1.15, 0.92);
  vec3 c = mix(vec3(0.03, 0.2, 0.04), vec3(0.35, 0.72, 0.12), smoothstep(0.3, 0.75, n)) + vec3(0.45, 0.5, 0.12) * pow(smoothstep(0.45, 0.85, m), 2.0);
  // The fog lies thick along the boundary, also where it is thin further out.
  float thick = smoothstep(0.17 + 0.2 * w2, 0.0, v - uStart);
  a = max(a, thick * 0.9);
  c = mix(c, max(c, vec3(0.14, 0.4, 0.07)), thick);
  float specks = motes(u, v, 2.0, 150.0, 1.0, 0.016) * 0.8;
  return vec4(c * a, a) + vec4(vec3(0.5, 1.0, 0.3) * specks, specks);
}
`

const psychic = /* glsl */ `
vec4 look(float u, float v) {
  float zigzag = abs(fract(u * 3.0) - 0.5) * 2.0, spokes = abs(fract(u * 6.0 + 0.5) - 0.5) * 2.0;
  float x = v * 2.6 - zigzag * 0.34 - uTime * 4.0, f = fract(x), id = mod(floor(x), 4.0);
  vec3 c = id < 1.0 ? vec3(0.36, 0.16, 0.85) : id < 2.0 ? vec3(0.72, 0.55, 1.0) : id < 3.0 ? vec3(0.16, 0.1, 0.55) : vec3(0.45, 0.4, 1.0);
  c *= mix(1.0, 0.65 + 0.35 * smoothstep(0.2, 0.8, spokes), id < 2.0 ? 1.0 : 0.3);
  c += vec3(1.0, 0.8, 0.95) * smoothstep(0.09, 0.0, min(f, 1.0 - f)) * 0.75;
  if (id == 2.0) c += vec3(0.9, 0.8, 1.0) * smoothstep(0.16, 0.05, length(vec2((fract(u * 3.0 + 0.5) - 0.5) / 3.0 * 2.6, f - 0.5)));
  // A zigzag outer edge, and a straight inner one on the boundary.
  float q = v - zigzag * 0.13, a = (1.0 - smoothstep(0.72, 0.8, q)) * 0.92;
  float edge = (exp(-pow((q - 0.76) * 13.0, 2.0)) + exp(-pow((v - uStart) * 16.0, 2.0))) * (0.7 + 0.15 * sin(uTime * TAU * 2.0));
  return (vec4(c * a, a) + vec4(vec3(0.65, 0.35, 1.0) * edge, edge * 0.7)) * band(v, 0.0, 0.05, 0.95, 1.0);
}
`

const main = /* glsl */ `
out vec4 finalColor;
// The same look in the DM's colour: dark parts stay dark, and the brightest still go to white, as far as uWhite.
vec4 repaint(vec4 c) {
  if (uColour.r < 0.0 || c.a < 0.002) return c;
  float light = dot(min(c.rgb / c.a, 1.0), vec3(0.33, 0.45, 0.22));
  float mid = mix(uMid, 0.8, black);
  return vec4(mix(uColour * min(1.0, light / mid), vec3(1.0), smoothstep(mid, 1.05, light) * uWhite) * c.a, c.a);
}

void main() {
  vec2 at = gl_FragCoord.xy / uSize;
  vec4 c = clamp(look(at.x * PERIOD, mix(uStart, 1.0, at.y)), 0.0, 1.0);
  c = repaint(c);
  finalColor = vec4(min(c.rgb, vec3(c.a)), c.a);
}
`

/** What stands still in a look: `count` quads, blended in order into the textures `STILLS`. */
export interface Still {
  vertex: string
  fragment: string
  count: number
}
const coldStill: Still = {
  vertex: common + crystal + crystalVertex,
  fragment: common + crystal + crystalFragment,
  count: CRYSTAL_DENSITIES.reduce((sum, density) => sum + density * PERIOD + EXTRA_CRYSTALS, 0),
}

/** The textures a look's still part is drawn into, by the uniforms it reads them from, in the order of its outputs. */
export const STILLS = ['uDimmest', 'uBrightest', 'uGlints']

/**
 * Each look's fragment shader, and `start`, the v that lies on the marker's true boundary: where the look is solid. The
 * fainter part inside it is left out, so players see where the area ends. For a colour of the DM's: `mid`, how light the
 * look is where it becomes just that colour, and `white`, how far its brightest parts still go to white. `still`, if any,
 * is drawn once, before the first frame, into the textures `STILLS` that the look then reads; in the original colours,
 * as a colour repaints the finished look.
 */
export const LIVE_LOOKS = {
  fire: { start: 0.14, mid: 0.58, white: 0.92, fragment: common + fire + main },
  cold: { start: 0.15, mid: 0.62, white: 0.92, still: coldStill, fragment: common + jagged + cold + main },
  lightning: { start: 0.28, mid: 0.6, white: 0.92, fragment: common + lightning + main },
  acid: { start: 0.24, mid: 0.62, white: 0.92, fragment: common + acid + main },
  necrotic: { start: 0.24, mid: 0.36, white: 0.92, fragment: common + wisps + necrotic + main },
  // Only its wisps take a colour, past its `black` core, and nothing in it is bright.
  darkness: { start: 0.3, mid: 0.15, white: 0, fragment: common + wisps + darkness + main },
  smoke: { start: 0.24, mid: 0.62, white: 0.92, fragment: common + wisps + smoke + main },
  radiant: { start: 0.24, mid: 0.6, white: 0.92, fragment: common + radiant + main },
  poison: { start: 0.3, mid: 0.5, white: 0.92, fragment: common + poison + main },
  psychic: { start: 0.1, mid: 0.6, white: 0.92, fragment: common + psychic + main },
} satisfies Record<BuiltInTexture, { start: number; mid: number; white: number; fragment: string; still?: Still }>
