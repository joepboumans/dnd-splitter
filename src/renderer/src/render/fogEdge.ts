import { Matrix, Mesh, Shader, Texture, UniformGroup, type MeshGeometry, type TextureSource } from 'pixi.js'
import { FOG_EDGE_STYLES } from '../../../core/fogEdge'
import type { FogEdge, Rect } from '../../../core/types'
import { FIELD_CHANNELS, unitSquare, type DistanceField } from './distanceField'
import { noiseGlsl } from './noise'

const vertex = /* glsl */ `
in vec2 aPosition;
out vec2 vMap;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
uniform vec4 uRect;
uniform float uPastEdge;
void main() {
  // So much larger on every side, or the pixels just past the Map edge would not be drawn at all.
  vec2 wider = (aPosition * 2.0 - 1.0) * uPastEdge;
  vMap = uRect.xy + aPosition * uRect.zw + wider;
  vColor = uColor;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition + wider / uRect.zw, 1.0)).xy, 0.0, 1.0);
}
`

// Plain, the default, has a program of its own without the noise, so a machine drawing in software has less to compile.
const fragment = (plain: boolean) => /* glsl */ `#version 300 es
${plain ? '#define PLAIN' : ''}
in vec2 vMap;
in vec4 vColor;
out vec4 finalColor;

uniform sampler2D uField;
uniform sampler2D uOutside;
uniform sampler2D uReached;
uniform sampler2D uClip0;
uniform sampler2D uClip1;
uniform sampler2D uClip2;
uniform sampler2D uClip3;
uniform mat3 uClipMatrix;
uniform float uPastEdge;
uniform float uInside;
uniform vec4 uMapRect;
uniform vec4 uFieldRect;
uniform vec2 uFieldSquares;
uniform vec4 uOutsideRect;
uniform vec2 uOutsideSquares;
uniform float uSquare;
uniform vec4 uWeights;
uniform vec4 uRevealsOutside;
uniform float uStyle;
uniform float uSoftness;
uniform float uReach;
uniform float uDensity;
uniform float uTime;

#ifndef PLAIN
${noiseGlsl}
float fbm3(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 3; i++) {
    v += a * noise(p);
    p = p * 2.03 + vec2(17.0, 9.0);
    a *= 0.5;
  }
  return v / 0.875;
}

// A style is its place in FOG_EDGE_STYLES: 1 Ragged, 2 Curling mist, 3 Tendrils; Plain (0) has no shape.
// The style's shape at m Squares on the Map, whatever the distance: per layer its noise, warped by more noise, and for
// Tendrils how far that wisp reaches now. Worked out once for all distances: noise is what costs.
void shapeAt(int style, vec2 m, out vec3 shape, out vec3 breathe) {
  float t = uTime;
  shape = vec3(0.0);
  breathe = vec3(1.0);
  int layers = style == 3 ? 3 : 1;
  for (int k = 0; k < layers; k++) {
    vec2 p = m * 1.4;
    if (style > 1) {
      vec2 at1 = m + vec2(t * 0.16, -t * 0.10);
      vec2 at2 = m + vec2(-t * 0.12, t * 0.14) + 5.2;
      if (style == 3) {
        p = m * (1.1 + 0.8 * float(k)) + 31.7 * float(k);
        at1 = p * 0.6 + t * 0.10;
        at2 = p * 0.6 - t * 0.08 + 7.7;
        breathe[k] = 0.7 + 0.3 * sin(t * 0.5 + 6.28 * noise(p * 0.5));
      }
      vec2 w = vec2(fbm3(at1), fbm3(at2));
      p = style == 3 ? p + 2.6 * (w - 0.5) : m * 1.3 + 2.2 * w + vec2(t * 0.06, t * 0.04);
    }
    shape[k] = fbm3(p);
  }
}

#endif

// How much Fog covers a point d Squares inside what is revealed. Every style thins out over its softness; a style
// pushes the edge up to its reach further in before that.
float cover(int style, float d, vec3 shape, vec3 breathe) {
#ifdef PLAIN
  return uSoftness <= 0.0 ? 0.0 : 1.0 - smoothstep(0.0, uSoftness, d);
#else
  if (d <= 0.0) return 1.0;
  if (d >= uReach + uSoftness) return 0.0;
  if (style < 3) {
    float a = smoothstep(0.2, 0.8, shape.x) * uReach;
    return 1.0 - smoothstep(a, a + uSoftness, d);
  }
  // Tendrils: three layers of wisps over that, each thinner than the last.
  float x = d / (uReach + uSoftness);
  float open = 1.0;
  for (int k = 0; k < 3; k++) {
    float ridge = 1.0 - abs(2.0 * shape[k] - 1.0);
    float from = mix(0.95, 0.35, uDensity) + 0.35 * x / breathe[k];
    open *= 1.0 - smoothstep(from, from + 0.06 + 0.6 * uSoftness, ridge) * (1.0 - smoothstep(0.4, 1.0, x)) * 0.92;
  }
  return 1.0 - open * smoothstep(0.0, uSoftness, d);
#endif
}

// Whether each channel reveals the very pixel a point of the Map is in, whatever the distances say: those are coarser on a large Map.
vec4 revealedAt(vec2 map) {
  ivec2 pixel = clamp(ivec2((uClipMatrix * vec3(map, 1.0)).xy), ivec2(0), textureSize(uClip0, 0) - 1);
  return vec4(texelFetch(uClip0, pixel, 0).a, texelFetch(uClip1, pixel, 0).a, texelFetch(uClip2, pixel, 0).a, texelFetch(uClip3, pixel, 0).a);
}

void main() {
  vec2 past = max(max(uMapRect.xy - vMap, vMap - uMapRect.xy - uMapRect.zw), 0.0);
  bool onMap = past == vec2(0.0);
  // Past the Map edge there is Fog only where an Inverse Area reaches.
  bool reached = !onMap && uOutsideRect.z > 0.0 && texture(uReached, (vMap - uOutsideRect.xy) / uOutsideRect.zw).a > 0.0;
  // And on a pixel that has its middle past the edge and yet some of the Map or its Grid on it: there it is as on the last pixel
  // that is all on the Map.
  bool partly = !onMap && max(past.x, past.y) < uPastEdge;
  if (!onMap && !reached && !partly) {
    finalColor = vec4(0.0);
    return;
  }
  vec2 at = partly ? clamp(vMap, uMapRect.xy + uInside, uMapRect.xy + uMapRect.zw - uInside) : vMap;
  vec4 d = texture(uField, (at - uFieldRect.xy) / uFieldRect.zw) * uFieldSquares.x - uFieldSquares.y;
  if (!onMap && !partly) {
    // The Map's finer distances go on a Square past its edge, so the two join up there without a seam.
    vec4 o = texture(uOutside, (vMap - uOutsideRect.xy) / uOutsideRect.zw) * uOutsideSquares.x - uOutsideSquares.y;
    d = mix(d, o, min(1.0, length(past) / uSquare));
  }
  int style = int(uStyle);
  vec3 shape = vec3(0.0);
  vec3 breathe = vec3(1.0);
#ifndef PLAIN
  bool onEdge = false;
  for (int k = 0; k < 4; k++) {
    if (uWeights[k] > 0.0 && d[k] > 0.0 && d[k] < uReach + uSoftness) onEdge = true;
  }
  if (onEdge) shapeAt(style, at / uSquare, shape, breathe);
#endif
  vec4 revealed = revealedAt(at);
  // Where an Inverse Area reaches, only such Areas reveal anything.
  if (reached) revealed = min(revealed, min(revealedAt(vMap), uRevealsOutside));
  float c = 0.0;
  for (int k = 0; k < 4; k++) {
    if (uWeights[k] > 0.0) c += uWeights[k] * (revealed[k] > 0.5 ? cover(style, d[k], shape, breathe) : 1.0);
  }
  finalColor = vColor * c;
}
`

/** Every style but Plain has some softness, so its shape has no jagged outline. */
const softnessOf = ({ style, softness }: FogEdge) => (style === 'plain' ? softness : Math.max(softness, 0.01))

/** How far into what is revealed a Fog Edge goes at most, in Squares. */
export function fogEdgeDepth(edge: FogEdge): number {
  return softnessOf(edge) + (edge.style === 'plain' ? 0 : edge.reach)
}

/** A rectangle's distances, and the rectangle (in Map pixels) its texture covers at `scale` texels per Map pixel. */
export interface FieldOn {
  field: DistanceField
  rect: Rect
  scale: number
}

const vec4 = (value = [0, 0, 0, 0]) => ({ value: new Float32Array(value), type: 'vec4<f32>' as const })
const rectArray = (r: Rect) => new Float32Array([r.x, r.y, r.width, r.height])

/** Draws the Fog with its Fog Edge from the distances of what is revealed, evaluated at every pixel it covers. */
export class FogEdgeShader {
  private readonly uniforms = new UniformGroup({
    uRect: vec4(),
    uMapRect: vec4(),
    uFieldRect: vec4([0, 0, 1, 1]),
    uFieldSquares: { value: new Float32Array(2), type: 'vec2<f32>' },
    uOutsideRect: vec4([0, 0, 1, 1]),
    uOutsideSquares: { value: new Float32Array(2), type: 'vec2<f32>' },
    uSquare: { value: 1, type: 'f32' },
    uWeights: vec4([1, 0, 0, 0]),
    uRevealsOutside: vec4(),
    uClipMatrix: { value: new Matrix(), type: 'mat3x3<f32>' },
    uPastEdge: { value: 0, type: 'f32' },
    uInside: { value: 0, type: 'f32' },
    uStyle: { value: 0, type: 'f32' },
    uSoftness: { value: 0, type: 'f32' },
    uReach: { value: 0, type: 'f32' },
    uDensity: { value: 0, type: 'f32' },
    uTime: { value: 0, type: 'f32' },
  })
  private readonly plain = this.shader(true)
  private readonly shaped = this.shader(false)
  private readonly meshes: Mesh<MeshGeometry, Shader>[] = []

  private shader(plain: boolean): Shader {
    return Shader.from({
      gl: { vertex, fragment: fragment(plain), name: 'fog-edge', preferredVertexPrecision: 'highp', preferredFragmentPrecision: 'highp' },
      resources: { uField: Texture.EMPTY.source, uOutside: Texture.EMPTY.source, uReached: Texture.EMPTY.source, uClip0: Texture.EMPTY.source, uClip1: Texture.EMPTY.source, uClip2: Texture.EMPTY.source, uClip3: Texture.EMPTY.source, fogEdgeUniforms: this.uniforms },
    })
  }

  /** Another mesh that draws this Fog; add it to a scene in Map pixels. */
  mesh(): Mesh<MeshGeometry, Shader> {
    const mesh = new Mesh({ geometry: unitSquare(), shader: this.plain })
    this.meshes.push(mesh)
    return mesh
  }

  /** The rectangle the Fog is drawn over, and the Map edge in it, in Map pixels. */
  setRects(rect: Rect, map: Rect) {
    this.uniforms.uniforms.uRect = rectArray(rect)
    this.uniforms.uniforms.uMapRect = rectArray(map)
    for (const mesh of this.meshes) {
      mesh.position.set(rect.x, rect.y)
      mesh.scale.set(rect.width, rect.height)
    }
  }

  setEdge(edge: FogEdge) {
    const u = this.uniforms.uniforms
    for (const mesh of this.meshes) mesh.shader = edge.style === 'plain' ? this.plain : this.shaped
    u.uStyle = FOG_EDGE_STYLES.indexOf(edge.style)
    u.uSoftness = softnessOf(edge)
    u.uReach = edge.reach
    // 0.6 at the default density of 1, as in the prototype, never quite 1.
    u.uDensity = 1 - 0.4 ** edge.density
  }

  /** The distances over the Map, and past its edge (with `reached`, where any Inverse Area reaches) when there are any. */
  setFields(onMap: FieldOn, outside: FieldOn | null, reached: TextureSource | null, pixelsPerSquare: number) {
    const u = this.uniforms.uniforms
    const squares = ({ field, scale }: FieldOn) => {
      const perTexel = 1 / (scale * pixelsPerSquare)
      return new Float32Array([field.scale * perTexel, field.bias * perTexel])
    }
    u.uSquare = pixelsPerSquare
    u.uFieldRect = rectArray(onMap.rect)
    u.uFieldSquares = squares(onMap)
    // Without one, no width says that nothing past the Map edge is reached, whatever the textures still hold.
    u.uOutsideRect = outside ? rectArray(outside.rect) : new Float32Array(4)
    if (outside) u.uOutsideSquares = squares(outside)
    for (const { resources } of [this.plain, this.shaped]) {
      resources.uField = onMap.field.texture.source
      resources.uOutside = outside?.field.texture.source ?? Texture.EMPTY.source
      resources.uReached = reached ?? Texture.EMPTY.source
    }
  }

  /**
   * What each channel reveals, at the pixels `matrix` takes Map pixels to. With `wholePixels` the Fog also covers the pixels past
   * the Map edge that have some of the Map on them, or of the Grid line along it, wherever the Map beside them is hidden: those
   * end smoothly within a pixel, and the Fog does not when a filter draws it.
   */
  setClips(clips: TextureSource[], matrix: Matrix, wholePixels: boolean) {
    const { a, b } = matrix
    const u = this.uniforms.uniforms
    u.uClipMatrix = matrix
    // In Map pixels: a pixel, and from its middle to its corner that is furthest across the Map edge; a little less, or rounding adds a pixel.
    const pixel = 1 / Math.hypot(a, b)
    const corner = 0.475 * (Math.abs(a) + Math.abs(b)) * pixel ** 2
    // Half of a Grid line on the Map edge lies past it: Windows draws one 1.4 pixels wide.
    u.uPastEdge = wholePixels ? corner + 0.7 * pixel : 0
    u.uInside = wholePixels ? 1.5 * corner : 0
    for (const { resources } of [this.plain, this.shaped]) clips.forEach((clip, k) => (resources[`uClip${k}`] = clip))
  }

  /** How much each of the distances' channels counts, adding up to 1. */
  set weights(weights: number[]) {
    this.uniforms.uniforms.uWeights = Float32Array.from({ length: FIELD_CHANNELS }, (_, k) => weights[k] ?? 0)
  }

  /** Whether each channel has a revealed Inverse Area, without which all past the Map edge is under Fog. */
  set revealsOutside(reveals: boolean[]) {
    this.uniforms.uniforms.uRevealsOutside = Float32Array.from({ length: FIELD_CHANNELS }, (_, k) => (reveals[k] ? 1 : 0))
  }

  set time(seconds: number) {
    this.uniforms.uniforms.uTime = seconds
  }
}
