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
/** A colour over another one, all the way round. */
export interface Stroke {
  over: Band
  under?: Band
  /** Of one stroke of the rings: how much of the way round, clockwise from the top, has the upper colour. */
  share?: number
}

/**
 * One shape, of one or more strokes beside each other. They are drawn as one, each with its share of a pixel, so nothing under
 * the shape shows between two that meet, and no edge of a lower colour shows round the upper one.
 */
export type SmoothShape = Rings | RoundedSquare | Line | RingPoints
/** Rings and discs round the Token's middle, from the inside out. */
interface Rings {
  kind: 'rings'
  strokes: Stroke[]
}
/** A square or a pill with rounded corners. */
interface RoundedSquare {
  kind: 'square'
  centre: Point
  width: number
  height: number
  radius: number
  stroke: Stroke
}
/** A straight line through the Token's middle with round ends, `to` one of them and the other opposite. */
interface Line {
  kind: 'line'
  to: Point
  width: number
  paint: Paint
}
/**
 * Four points outward on the diagonals of a ring, from its middle line to `tip`, each `half` an angle to both sides of its
 * diagonal. `edge` is a line round their two sides that reaches `width` past them and starts that share of it past the ring's rim.
 */
interface RingPoints {
  kind: 'points'
  ring: RingAt
  tip: number
  half: number
  paint: Paint
  edge: Paint & { width: number; start: number }
}

/** Further in than any shape reaches. */
const DEEP = -1e6
/** All up to a distance: a disc, or a square up to `to` past its outline. */
export const upTo = (to: number, paint: Paint): Band => ({ ...paint, from: DEEP, to })
/** A line this wide with its middle at a distance. */
export const lineAt = ({ at, width }: RingAt, paint: Paint): Band => ({ ...paint, from: at - width / 2, to: at + width / 2 })

const WHITE = { color: 0xffffff, alpha: 1 }
/** All that a shape covers, in white. */
export function silhouette(shape: SmoothShape): SmoothShape {
  const whole = ({ over, under = over }: Stroke): Stroke => ({ over: { ...WHITE, from: Math.min(over.from, under.from), to: Math.max(over.to, under.to) } })
  switch (shape.kind) {
    case 'rings':
      return { ...shape, strokes: shape.strokes.map(whole) }
    case 'square':
      return { ...shape, stroke: whole(shape.stroke) }
    case 'line':
      return { ...shape, paint: WHITE }
    case 'points':
      return { ...shape, paint: WHITE, edge: { ...shape.edge, ...WHITE } }
  }
}

/** What the shader is given of a shape. */
interface ForShader {
  /** Where the rest is measured from. */
  centre: Point
  /** What each kind needs besides its strokes: see the shader. */
  sizes: [number, number, number, number]
  strokes: Stroke[]
  cover: Cover
}
/** Triangles that cover all of a shape. */
interface Cover {
  /** Which way each moves `out`, to cover the pixels the edge is on too. */
  corners: { at: Point; out: Point }[]
  triangles: number[]
}

/** The numbers the shader knows the kinds by. */
const KIND = { rings: 0, square: 1, line: 2, points: 3 }
const MIDDLE: Point = { x: 0, y: 0 }
/** The corners round a ring; its edge is round all the same. */
const SIDES = 32
/** The most strokes beside each other. */
const MOST = 4

function forShader(shape: SmoothShape): ForShader {
  switch (shape.kind) {
    case 'rings':
      return ringsForShader(shape)
    case 'square':
      return squareForShader(shape)
    case 'line':
      return lineForShader(shape)
    case 'points':
      return pointsForShader(shape)
  }
}

function ringsForShader({ strokes }: Rings): ForShader {
  const bands = strokes.flatMap(({ over, under }) => (under ? [over, under] : [over]))
  const [inner, outer] = [Math.max(0, Math.min(...bands.map((b) => b.from))), Math.max(...bands.map((b) => b.to))]
  const arc = strokes.findIndex((s) => s.share !== undefined)
  const share = strokes[arc]?.share ?? 1
  const end = -Math.PI / 2 + share * 2 * Math.PI
  // Past the top and before the end: for up to half a ring both have to hold, for more one of them.
  const sides = share >= 1 ? 0 : share <= 0.5 ? 1 : 2
  return { centre: MIDDLE, sizes: [Math.cos(end), Math.sin(end), sides, arc], strokes, cover: coverRound(inner, outer) }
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

function squareForShader({ centre, width, height, radius, stroke }: RoundedSquare): ForShader {
  const past = Math.max(stroke.over.to, stroke.under?.to ?? 0)
  const [x, y] = [width / 2 + past, height / 2 + past]
  const cover = coverSquare((i, j) => ({ at: { x: centre.x + i * x, y: centre.y + j * y }, out: { x: i, y: j } }))
  return { centre, sizes: [width / 2, height / 2, radius, 0], strokes: [stroke], cover }
}

function lineForShader({ to, width, paint }: Line): ForShader {
  const length = Math.hypot(to.x, to.y)
  const [along, aside] = [{ x: to.x / length, y: to.y / length }, { x: -to.y / length, y: to.x / length }]
  const cover = coverSquare((i, j) => {
    const by = (a: number, b: number) => ({ x: i * a * along.x + j * b * aside.x, y: i * a * along.y + j * b * aside.y })
    return { at: by(length + width / 2, width / 2), out: by(1, 1) }
  })
  return { centre: MIDDLE, sizes: [to.x, to.y, 0, 0], strokes: [{ over: lineAt({ at: 0, width }, paint) }], cover }
}

function pointsForShader({ ring: { at, width }, tip, half, paint, edge }: RingPoints): ForShader {
  const rim = at + width / 2
  const [baseX, baseY] = [rim * Math.cos(half), rim * Math.sin(half)]
  const slope = baseY / (tip - baseX)
  // Along the outside of the edge, as far in as the ring's middle line and as far out as the edge reaches.
  const [near, far] = [at * Math.cos(half), tip + edge.width]
  const aside = (x: number) => (tip - x) * slope + edge.width * Math.hypot(1, slope)
  const points = [1, 3, 5, 7].map((n) => {
    const angle = (n * Math.PI) / 4
    const turned = (x: number, y: number) => ({ x: x * Math.cos(angle) - y * Math.sin(angle), y: x * Math.sin(angle) + y * Math.cos(angle) })
    return coverSquare((i, side) => {
      const x = i < 0 ? near : far
      return { at: turned(x, side * aside(x)), out: turned(i, 2 * side) }
    })
  })
  const cover = { corners: points.flatMap((p) => p.corners), triangles: points.flatMap((p, n) => p.triangles.map((i) => i + 4 * n)) }
  // Not two distances here: how far out the edge starts, and how wide it is.
  const under = { ...edge, from: rim + edge.width * edge.start, to: edge.width }
  return { centre: MIDDLE, sizes: [at, half, rim, tip], strokes: [{ over: { ...paint, from: 0, to: 0 }, under }], cover }
}

const vertex = /* glsl */ `
in vec2 aPosition;
in vec2 aOut;
in vec3 aCentre;
in vec4 aSizes;
in vec4 aReach0;
in vec4 aReach1;
in vec4 aReach2;
in vec4 aReach3;
in uvec4 aOver;
in uvec4 aUnder;
out vec2 vAt;
flat out float vKind;
flat out vec4 vSizes;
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
  vSizes = aSizes;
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
flat in vec4 vSizes;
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
  if (kind == ${KIND.points}) {
    // All four fold onto the first: x along its diagonal, y aside.
    vec2 q = abs(vAt);
    vec2 p = vec2(q.x + q.y, q.y - q.x) * 0.70710678;
    vec2 side = vec2(cos(vSizes.y), sin(vSizes.y));
    vec2 base = vSizes.z * side;
    vec2 slant = normalize(vec2(vSizes.w, 0.0) - base);
    // Inside both of its sides: straight outward as far as the rim, then slanting to the tip.
    vec2 y = vec2(p.y, -p.y);
    vec2 inside = min(side.y * p.x - side.x * y, slant.x * (base.y - y) + slant.y * (p.x - base.x));
    float upper = both(both(before(inside.x), before(inside.y)), before(p.x - vSizes.x * side.x));
    // The edge starts at the rim, cut off straight, and turns round the tip.
    float starts = vReach[0].z;
    float wide = vReach[0].w;
    vec2 start = starts * side;
    vec2 line = vec2(vSizes.w, 0.0) - start;
    vec2 at = vec2(p.x, abs(p.y)) - start;
    float along = dot(at, normalize(line));
    float lower = both(between(-wide, wide, length(at - normalize(line) * min(along, length(line)))), before(along));
    vec4 over = paint(vOver.x);
    finalColor = over * upper + paint(vUnder.x) * (lower - over.a * min(upper, lower));
    return;
  }
  float at;
  float arc = 1.0;
  if (kind == ${KIND.rings}) {
    at = length(vAt);
    if (vSizes.z > 0.5) {
      // Past the top, clockwise, and before the end.
      float started = before(vAt.x);
      float going = before(vAt.x * vSizes.y - vAt.y * vSizes.x);
      arc = vSizes.z < 1.5 ? both(started, going) : min(1.0, started + going);
    }
  } else if (kind == ${KIND.square}) {
    vec2 past = abs(vAt) - vSizes.xy + vSizes.z;
    at = length(max(past, 0.0)) + min(max(past.x, past.y), 0.0) - vSizes.z;
  } else {
    at = length(vAt - vSizes.xy * clamp(dot(vAt, vSizes.xy) / dot(vSizes.xy, vSizes.xy), -1.0, 1.0));
  }
  for (int i = 0; i < ${MOST}; i++) {
    vec4 reach = vReach[i];
    float part = kind == ${KIND.rings} && i == int(vSizes.w + 0.5) ? arc : 1.0;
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

/** What each corner of a triangle has for the shader, one after the other. */
const PARTS = [
  ['aPosition', 'float32x2'],
  ['aOut', 'float32x2'],
  ['aCentre', 'float32x3'],
  ['aSizes', 'float32x4'],
  ...Array.from({ length: MOST }, (_, i) => [`aReach${i}`, 'float32x4'] as const),
  ['aOver', 'uint32x4'],
  ['aUnder', 'uint32x4'],
] as const
/** Where each of them starts, and how much a corner has in all, in numbers of 4 bytes. */
const START: Record<string, number> = {}
let STRIDE = 0
for (const [name, format] of PARTS) {
  START[name] = STRIDE
  STRIDE += Number(format.at(-1))
}

const packed = (paint?: Paint) => (paint ? Color.shared.setValue(paint.color).toBgrNumber() + Math.round((paint.alpha ?? 1) * 255) * 0x1000000 : 0)

function geometryOf(shapes: SmoothShape[]): Geometry {
  const drawn = shapes.map((shape) => ({ kind: KIND[shape.kind], ...forShader(shape) }))
  const numbers = new Float32Array(drawn.reduce((sum, { cover }) => sum + cover.corners.length, 0) * STRIDE)
  const colours = new Uint32Array(numbers.buffer)
  const triangles: number[] = []
  let corner = 0
  for (const { kind, centre, sizes, strokes, cover } of drawn) {
    triangles.push(...cover.triangles.map((i) => i + corner))
    const reach = strokes.flatMap(({ over, under }) => [over.from, over.to, under?.from ?? 0, under?.to ?? 0])
    const over = strokes.map((s) => packed(s.over))
    const under = strokes.map((s) => packed(s.under))
    for (const { at, out } of cover.corners) {
      const i = corner++ * STRIDE
      numbers.set([at.x, at.y, out.x, out.y, centre.x, centre.y, kind, ...sizes, ...reach], i)
      colours.set(over, i + START.aOver)
      colours.set(under, i + START.aUnder)
    }
  }
  // One buffer for all: of the bare numbers Pixi makes one for each part.
  const buffer = new Buffer({ data: numbers, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST })
  const attributes = Object.fromEntries(PARTS.map(([name, format]) => [name, { buffer, format, stride: STRIDE * 4, offset: START[name] * 4 }]))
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
