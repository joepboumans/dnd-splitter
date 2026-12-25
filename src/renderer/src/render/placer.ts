import { Color, Graphics, Mesh, MeshGeometry, Shader, UniformGroup, type Container } from 'pixi.js'
import type { EffectMarkerView, Point } from '../../../core/types'
import { strokeEdged } from './edgedLine'
import { mapColour } from './mapColours'
import { noiseGlsl } from './noise'

/** The lightest wisps of the mist. */
const PALE = 0xc6ceff

const vertex = /* glsl */ `
in vec2 aPosition;
out vec2 vMap;
out vec4 vColor;
uniform mat3 uProjectionMatrix;
uniform mat3 uWorldTransformMatrix;
uniform mat3 uTransformMatrix;
uniform vec4 uColor;
void main() {
  vMap = aPosition;
  vColor = uColor;
  gl_Position = vec4((uProjectionMatrix * uWorldTransformMatrix * uTransformMatrix * vec3(aPosition, 1.0)).xy, 0.0, 1.0);
}
`

// Small wisps of cloud over a faint ground of the Theme's placer colour. The noise is fixed to the Map, so moving the placer never shifts them.
const fragment = /* glsl */ `#version 300 es
in vec2 vMap;
in vec4 vColor;
out vec4 finalColor;
uniform float uSquare;
uniform float uTime;
uniform vec3 uColour;
uniform vec3 uPale;

${noiseGlsl}
float fbm3(vec2 p) {
  return (0.5 * noise(p) + 0.25 * noise(p * 2.03 + vec2(17.0, 9.0)) + 0.125 * noise(p * 4.1 + vec2(51.0, 27.0))) / 0.875;
}

void main() {
  vec2 p = vMap / uSquare;
  float t = uTime;
  vec2 warp = vec2(fbm3(p + vec2(t * 0.12, -t * 0.08)), fbm3(p + vec2(-t * 0.09, t * 0.11) + 5.2));
  float wisp = smoothstep(0.36, 0.76, fbm3(p * 1.5 + 0.9 * warp + vec2(t * 0.14, t * 0.07)));
  // Mostly more colour, not only paler, so the wisps show on a light Map too.
  finalColor = vec4(mix(uColour, uPale, 0.4 * wisp), 1.0) * (0.16 + 0.28 * wisp) * vColor;
}
`

const rgb = (colour: string | number) => new Float32Array(new Color(colour).toRgbArray())
const uniforms = new UniformGroup({ uSquare: { value: 1, type: 'f32' }, uTime: { value: 0, type: 'f32' }, uColour: { value: rgb(0), type: 'vec3<f32>' }, uPale: { value: rgb(PALE), type: 'vec3<f32>' } })
/** One for every placer: it is drawn anew on each pointer move. */
let shader: Shader | null = null
const loadedAt = Date.now()

/** The mist inside a placer's outline, drifting with the clock, or still with Animations off. */
function mist(outline: Point[], pixelsPerSquare: number, animations: boolean): Mesh<MeshGeometry, Shader> {
  shader ??= Shader.from({
    gl: { vertex, fragment, name: 'placer-mist', preferredVertexPrecision: 'highp', preferredFragmentPrecision: 'highp' },
    resources: { placerUniforms: uniforms },
  })
  // Every Effect Marker's shape is convex, so a fan from its first point fills it.
  const geometry = new MeshGeometry({
    positions: new Float32Array(outline.flatMap((p) => [p.x, p.y])),
    indices: new Uint32Array(outline.slice(2).flatMap((_, i) => [0, i + 1, i + 2])),
  })
  uniforms.uniforms.uSquare = pixelsPerSquare
  uniforms.uniforms.uTime = 0
  uniforms.uniforms.uColour = rgb(mapColour('map-placer'))
  const mesh = new Mesh({ geometry, shader })
  // Runs with each frame drawn, so it costs nothing without a placer.
  if (animations) mesh.onRender = () => (uniforms.uniforms.uTime = (Date.now() - loadedAt) / 1000)
  // Pixi leaves a mesh's own geometry behind when the mesh is destroyed.
  mesh.once('destroyed', () => geometry.destroy(true))
  return mesh
}

/**
 * Draws a placer (ADR-0008) in the Theme's colour for it: mist in the shape of the marker that will land, a soft glow,
 * and a solid line on its exact edge, with a dark edge of its own.
 */
export function drawPlacer(layer: Container, { kind, origin, outline: corners, radiusPx = 0 }: EffectMarkerView, pixelsPerSquare: number, animations: boolean) {
  const outline =
    kind === 'sphere'
      ? Array.from({ length: 128 }, (_, i) => ({ x: origin.x + Math.cos((i / 64) * Math.PI) * radiusPx, y: origin.y + Math.sin((i / 64) * Math.PI) * radiusPx }))
      : corners
  const width = Math.max(3, pixelsPerSquare * 0.05)
  const colour = mapColour('map-placer')
  const g = new Graphics()
  const line = () => g.poly(outline.flatMap((p) => [p.x, p.y]))
  // The glow: strokes on top of each other, so it is strongest at the edge.
  for (let i = 8; i > 0; i--) line().stroke({ color: colour, width: width * (1.6 + i * 0.9), alpha: 0.07, join: 'round' })
  strokeEdged(g, width * 0.4, { draw: line, color: colour, width, join: 'round' })
  g.beginPath().circle(origin.x, origin.y, pixelsPerSquare * 0.12).fill({ color: colour })
  layer.addChild(mist(outline, pixelsPerSquare, animations), g)
}
