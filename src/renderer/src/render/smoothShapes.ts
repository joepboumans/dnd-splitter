// The shapes of Tokens and their marks, with edges worked out for each pixel (#502): a pixel gets as much of a colour as the
// shape covers of it. The graphics card smooths other edges with a few samples in each pixel, so those go in steps, and some
// cards do not smooth them at all.
import { Buffer, BufferUsage, Color, Geometry, Mesh, Shader, type ColorSource } from 'pixi.js'
import type { Point } from '../../../core/types'
import type { RingAt } from './concentrationRing'

export interface Paint {
  color: ColorSource
  alpha?: number
}
/** A colour between two distances, in Map pixels: from the Token's middle, from a line, or from the outline of a square, negative inside it. */
type Band = Paint & { from: number; to: number }
/** A colour over another one. */
export interface Layers {
  over: Band
  under?: Band
}

/**
 * One shape, of one or more `layers` beside each other. They are drawn as one, each with its share of a pixel, so nothing under
 * the shape shows between two that meet, and no edge of a lower colour shows round the upper one.
 */
export interface SmoothShape {
  kind: number
  /** Where what is in `shape` is measured from. */
  centre: Point
  /** What the kind needs besides: see the shader. */
  shape: [number, number, number, number]
  layers: Layers[]
  /** Triangles that cover all of it, from nothing but the above. */
  cover: () => Cover
}
interface Cover {
  /** Which way each moves `out`, to cover the pixels the edge is on too. */
  corners: { at: Point; out: Point }[]
  triangles: number[]
}

const [ROUND, SQUARE, LINE, POINTS] = [0, 1, 2, 3]
/** Further in than any shape reaches. */
const DEEP = -1e6
const MIDDLE: Point = { x: 0, y: 0 }
/** The corners round a ring; its edge is round all the same. */
const SIDES = 32
/** The most layers beside each other. */
const MOST = 4

/** All up to a distance: a disc, or a square up to `to` past its outline. */
export const upTo = (to: number, paint: Paint): Band => ({ ...paint, from: DEEP, to })
/** A line this wide with its middle at a distance. */
export const lineAt = ({ at, width }: RingAt, paint: Paint): Band => ({ ...paint, from: at - width / 2, to: at + width / 2 })

/** Rings and discs round the Token's middle, from the inside out. Of the layers `arc.of` only `arc.share` has the upper colour, clockwise from the top. */
export function rings(layers: Layers[], arc?: { of: Layers; share: number }): SmoothShape {
  const bands = layers.flatMap(({ over, under }) => (under ? [over, under] : [over]))
  const [inner, outer] = [Math.max(0, Math.min(...bands.map((b) => b.from))), Math.max(...bands.map((b) => b.to))]
  const share = arc?.share ?? 1
  const end = -Math.PI / 2 + share * 2 * Math.PI
  // Past the top and before the end: for up to half a ring both have to hold, for more one of them.
  const sides = share >= 1 ? 0 : share <= 0.5 ? 1 : 2
  const shape: SmoothShape['shape'] = [Math.cos(end), Math.sin(end), sides, arc ? layers.indexOf(arc.of) : 0]
  return { kind: ROUND, centre: MIDDLE, shape, layers, cover: () => coverRound(inner, outer) }
}

function coverRound(inner: number, outer: number): Cover {
  const wider = 1 / Math.cos(Math.PI / SIDES)
  const round = (radius: number, out: number) =>
    Array.from({ length: SIDES }, (_, i) => {
      const angle = ((i + 0.5) * 2 * Math.PI) / SIDES
      const [x, y] = [Math.cos(angle), Math.sin(angle)]
      return { at: { x: x * radius, y: y * radius }, out: { x: x * out, y: y * out } }
    })
  const corners = round(outer * wider, wider)
  // Each triangle beside the one before it. A disc of triangles that all meet in its middle showed a faint line between the first and the last.
  let strip = corners.map((_, i) => (i % 2 ? (i + 1) / 2 : (SIDES - i / 2) % SIDES))
  if (inner > 0) {
    corners.push(...round(inner, -1))
    strip = Array.from({ length: 2 * SIDES + 2 }, (_, i) => (Math.floor(i / 2) % SIDES) + (i % 2) * SIDES)
  }
  return { corners, triangles: strip.slice(2).flatMap((third, i) => [strip[i], strip[i + 1], third]) }
}

/** Two triangles over a square, for its corners from the first one round. */
const coverSquare = (corner: (i: number, j: number) => Cover['corners'][number]): Cover => ({
  corners: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)],
  triangles: [0, 1, 2, 0, 2, 3],
})

/** A square or a pill with rounded corners. */
export function roundedSquare(centre: Point, { width, height, radius }: { width: number; height: number; radius: number }, layers: Layers): SmoothShape {
  const past = Math.max(layers.over.to, layers.under?.to ?? 0)
  const [x, y] = [width / 2 + past, height / 2 + past]
  const cover = () => coverSquare((i, j) => ({ at: { x: centre.x + i * x, y: centre.y + j * y }, out: { x: i, y: j } }))
  return { kind: SQUARE, centre, shape: [width / 2, height / 2, radius, 0], layers: [layers], cover }
}

/** A straight line through the Token's middle with round ends, `to` one of them and the other opposite. */
export function lineAcross(to: Point, width: number, paint: Paint): SmoothShape {
  const length = Math.hypot(to.x, to.y)
  const [along, aside] = [{ x: to.x / length, y: to.y / length }, { x: -to.y / length, y: to.x / length }]
  const cover = () =>
    coverSquare((i, j) => {
      const by = (a: number, b: number) => ({ x: i * a * along.x + j * b * aside.x, y: i * a * along.y + j * b * aside.y })
      return { at: by(length + width / 2, width / 2), out: by(1, 1) }
    })
  return { kind: LINE, centre: MIDDLE, shape: [to.x, to.y, 0, 0], layers: [{ over: lineAt({ at: 0, width }, paint) }], cover }
}

/**
 * Four points outward on the diagonals of a ring, from its middle line to `tip`, each `half` an angle to both sides of its
 * diagonal. `edge` is a line round their two sides that reaches `width` past them and starts that share of it past the ring's rim.
 */
export function ringPoints({ at, width }: RingAt, { tip, half }: { tip: number; half: number }, paint: Paint, edge: Paint & { width: number; start: number }): SmoothShape {
  const rim = at + width / 2
  const [baseX, baseY] = [rim * Math.cos(half), rim * Math.sin(half)]
  const slope = baseY / (tip - baseX)
  // Along the outside of that line, as far in as the ring's middle line and as far out as the line reaches.
  const [near, far] = [at * Math.cos(half), tip + edge.width]
  const aside = (x: number) => (tip - x) * slope + edge.width * Math.hypot(1, slope)
  const cover = () => {
    const points = [1, 3, 5, 7].map((n) => {
      const angle = (n * Math.PI) / 4
      const turned = (x: number, y: number) => ({ x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) })
      return coverSquare((i, side) => {
        const x = i < 0 ? near : far
        return { at: turned(x, side * aside(x)), out: turned(i, 2 * side) }
      })
    })
    return { corners: points.flatMap((p) => p.corners), triangles: points.flatMap((p, n) => p.triangles.map((i) => i + 4 * n)) }
  }
  const line = { ...edge, from: rim + edge.width * edge.start, to: edge.width }
  return { kind: POINTS, centre: MIDDLE, shape: [at, half, rim, tip], layers: [{ over: { ...paint, from: 0, to: 0 }, under: line }], cover }
}

const vertex = /* glsl */ `
in vec2 aPosition;
in vec2 aOut;
in vec3 aCentre;
in vec4 aShape;
in vec4 aReach0;
in vec4 aReach1;
in vec4 aReach2;
in vec4 aReach3;
in uvec4 aOver;
in uvec4 aUnder;
out vec2 vAt;
flat out float vKind;
flat out vec4 vShape;
flat out mat4 vReach;
flat out uvec4 vOver;
flat out uvec4 vUnder;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
void main() {
  mat3 place = uWorldTransformMatrix * uTransformMatrix;
  // A pixel of the page further out, as the edge is on part of those. A hole smaller than that is covered to its middle, and no further.
  vec2 at = aPosition - aCentre.xy;
  vec2 wider = at + aOut / max(length(place[0].xy), 1e-6);
  vAt = dot(at, aOut) < 0.0 && dot(at, wider) < 0.0 ? vec2(0.0) : wider;
  vKind = aCentre.z;
  vShape = aShape;
  vReach = mat4(aReach0, aReach1, aReach2, aReach3);
  vOver = aOver;
  vUnder = aUnder;
  gl_Position = vec4((uProjectionMatrix * place * vec3(aCentre.xy + vAt, 1.0)).xy, 0.0, 1.0);
}
`

const fragment = /* glsl */ `#version 300 es
precision highp int;
in vec2 vAt;
flat in float vKind;
flat in vec4 vShape;
flat in mat4 vReach;
flat in uvec4 vOver;
flat in uvec4 vUnder;
out vec4 finalColor;
uniform vec4 uWorldColorAlpha;
uniform vec4 uColor;

// How wide a pixel is in the shape's own units.
float pixel;

// How much of the pixel is before an edge that is this far past its middle.
float before(float past) {
  return clamp(past / pixel + 0.5, 0.0, 1.0);
}
// How much of it is between two distances, when its middle is at a third; also of a band narrower than a pixel.
float between(float from, float to, float at) {
  return max(0.0, before(to - at) - before(from - at));
}
// What two parts of a pixel have in common, each cut off by an edge of its own.
float both(float a, float b) {
  return max(0.0, a + b - 1.0);
}
vec4 paint(uint colour) {
  vec4 c = vec4((uvec4(colour) >> uvec4(0u, 8u, 16u, 24u)) & 255u) / 255.0;
  return vec4(c.rgb * c.a, c.a) * uColor * uWorldColorAlpha;
}

void main() {
  pixel = length(dFdx(vAt));
  int kind = int(vKind + 0.5);
  finalColor = vec4(0.0);
  if (kind == ${POINTS}) {
    // All four fold onto the first: x along its diagonal, y aside.
    vec2 q = abs(vAt);
    vec2 p = vec2(q.x + q.y, q.y - q.x) * 0.70710678;
    vec2 side = vec2(cos(vShape.y), sin(vShape.y));
    vec2 base = vShape.z * side;
    vec2 slant = normalize(vec2(vShape.w, 0.0) - base);
    // Inside both of its sides: straight outward as far as the rim, then slanting to the tip.
    vec2 y = vec2(p.y, -p.y);
    vec2 inside = min(side.y * p.x - side.x * y, slant.x * (base.y - y) + slant.y * (p.x - base.x));
    float upper = both(both(before(inside.x), before(inside.y)), before(p.x - vShape.x * side.x));
    // The line starts at the rim, cut off straight, and turns round the tip.
    vec2 start = vReach[0].z * side;
    vec2 line = vec2(vShape.w, 0.0) - start;
    vec2 at = vec2(p.x, abs(p.y)) - start;
    float along = dot(at, normalize(line));
    float lower = both(between(-vReach[0].w, vReach[0].w, length(at - normalize(line) * min(along, length(line)))), before(along));
    vec4 over = paint(vOver.x);
    finalColor = over * upper + paint(vUnder.x) * (lower - over.a * min(upper, lower));
    return;
  }
  float at;
  float arc = 1.0;
  if (kind == ${ROUND}) {
    at = length(vAt);
    if (vShape.z > 0.5) {
      // Past the top, clockwise, and before the end.
      float started = before(vAt.x);
      float going = before(vAt.x * vShape.y - vAt.y * vShape.x);
      arc = vShape.z < 1.5 ? both(started, going) : min(1.0, started + going);
    }
  } else if (kind == ${SQUARE}) {
    vec2 past = abs(vAt) - vShape.xy + vShape.z;
    at = length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - vShape.z;
  } else {
    at = length(vAt - vShape.xy * clamp(dot(vAt, vShape.xy) / dot(vShape.xy, vShape.xy), -1.0, 1.0));
  }
  for (int i = 0; i < ${MOST}; i++) {
    vec4 reach = vReach[i];
    float part = kind == ${ROUND} && i == int(vShape.w + 0.5) ? arc : 1.0;
    // How much of the pixel has the upper colour, the lower one, and both.
    float upper = between(reach.x, reach.y, at) * part;
    float lower = between(reach.z, reach.w, at);
    float shared = between(max(reach.x, reach.z), min(reach.y, reach.w), at) * part;
    vec4 over = paint(vOver[i]);
    finalColor += over * upper + paint(vUnder[i]) * (lower - over.a * shared);
  }
}
`

let shader: Shader | undefined

/** Where each part of a corner's numbers starts, of 4 bytes each. */
const PARTS = [
  ['aPosition', 'float32x2', 0],
  ['aOut', 'float32x2', 2],
  ['aCentre', 'float32x3', 4],
  ['aShape', 'float32x4', 7],
  ...Array.from({ length: MOST }, (_, i) => [`aReach${i}`, 'float32x4', 11 + 4 * i] as const),
  ['aOver', 'uint32x4', 11 + 4 * MOST],
  ['aUnder', 'uint32x4', 15 + 4 * MOST],
] as const
const STRIDE = 19 + 4 * MOST

const packed = (paint?: Paint) => (paint ? Color.shared.setValue(paint.color).toBgrNumber() + Math.round((paint.alpha ?? 1) * 255) * 0x1000000 : 0)

function geometryOf(shapes: SmoothShape[]): Geometry {
  const covered = shapes.map((s) => ({ ...s, ...s.cover() }))
  const numbers = new Float32Array(covered.reduce((sum, { corners }) => sum + corners.length, 0) * STRIDE)
  const colours = new Uint32Array(numbers.buffer)
  const triangles: number[] = []
  let corner = 0
  for (const { kind, centre, shape, layers, corners, triangles: own } of covered) {
    triangles.push(...own.map((i) => i + corner))
    const reach = layers.flatMap(({ over, under }) => [over.from, over.to, under?.from ?? 0, under?.to ?? 0])
    const over = layers.map((l) => packed(l.over))
    const under = layers.map((l) => packed(l.under))
    for (const { at, out } of corners) {
      const i = corner++ * STRIDE
      numbers.set([at.x, at.y, out.x, out.y, centre.x, centre.y, kind, ...shape, ...reach], i)
      colours.set(over, i + 11 + 4 * MOST)
      colours.set(under, i + 15 + 4 * MOST)
    }
  }
  // One buffer for all: of the bare numbers Pixi makes one for each part.
  const buffer = new Buffer({ data: numbers, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST })
  const attributes = Object.fromEntries(PARTS.map(([name, format, offset]) => [name, { buffer, format, stride: STRIDE * 4, offset: offset * 4 }]))
  return new Geometry({ attributes, indexBuffer: new Uint32Array(triangles) })
}

/**
 * The geometries in use, by what they show, each with how many use it. Every change draws all Tokens anew, and most of them look as
 * they did: make the new ones before the old ones are destroyed, and only what changed goes to the graphics card.
 */
const inUse = new Map<string, { geometry: Geometry; users: number }>()

/** Shapes on a Token, each over the ones before it, in Map pixels from its middle. */
export class SmoothShapes extends Mesh<Geometry, Shader> {
  private readonly key: string

  constructor(label: string, shapes: SmoothShape[]) {
    // Without `cover`, a function.
    const key = JSON.stringify(shapes)
    const shared = inUse.get(key) ?? { geometry: geometryOf(shapes), users: 0 }
    shared.users++
    inUse.set(key, shared)
    shader ??= Shader.from({ gl: { vertex, fragment, name: 'smooth-shapes', preferredFragmentPrecision: 'highp' }, resources: {} })
    super({ geometry: shared.geometry, shader, label })
    this.key = key
  }

  override destroy(options?: Parameters<Mesh['destroy']>[0]) {
    if (this.destroyed) return
    super.destroy(options)
    const shared = inUse.get(this.key)!
    if (--shared.users) return
    shared.geometry.destroy(true)
    inUse.delete(this.key)
  }
}
