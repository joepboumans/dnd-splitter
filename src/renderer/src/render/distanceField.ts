import { Container, Mesh, MeshGeometry, RenderTexture, Shader, State, Texture, UniformGroup, type Renderer, type TextureSource } from 'pixi.js'

// Every pass covers its whole target and reads texels at the same place, so nothing is projected or filtered.
const vertex = /* glsl */ `
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition * 2.0 - 1.0, 0.0, 1.0);
}
`

// A seed is the texel coordinates of the nearest hidden texel found so far, in bytes rather than floats, so it needs no
// float render targets. All ones: none found.
const seedGlsl = /* glsl */ `
precision highp int;
vec4 encodeSeed(ivec2 p) {
  return vec4(p.x & 255, p.x >> 8, p.y & 255, p.y >> 8) / 255.0;
}
const int NONE = 65535;
ivec2 decodeSeed(vec4 v) {
  ivec4 b = ivec4(v * 255.0 + 0.5);
  return ivec2(b.x + b.y * 256, b.z + b.w * 256);
}
`

const seedFragment = /* glsl */ `#version 300 es
out vec4 finalColor;
uniform sampler2D uMask;
uniform vec4 uEdge;
${seedGlsl}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  // Past the Map edge, what an Area or Clearing (green) reveals at the edge goes on: the edge has no Fog Edge.
  ivec2 onMap = clamp(p, ivec2(uEdge.xy), ivec2(uEdge.zw));
  bool revealed = texelFetch(uMask, p, 0).a > 0.99 || (onMap != p && texelFetch(uMask, onMap, 0).g > 0.99);
  finalColor = revealed ? vec4(1.0) : encodeSeed(p);
}
`

const floodFragment = /* glsl */ `#version 300 es
out vec4 finalColor;
uniform sampler2D uSeeds;
uniform float uStep;
${seedGlsl}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 size = textureSize(uSeeds, 0);
  vec4 best = texelFetch(uSeeds, p, 0);
  ivec2 own = decodeSeed(best);
  if (own == p) {
    finalColor = best;
    return;
  }
  ivec2 toOwn = own - p;
  int bestDistance = own.x == NONE ? 0x7fffffff : toOwn.x * toOwn.x + toOwn.y * toOwn.y;
  int leap = int(uStep);
  for (int dy = -1; dy <= 1; dy++) {
    for (int dx = -1; dx <= 1; dx++) {
      ivec2 q = p + leap * ivec2(dx, dy);
      if (q == p || any(lessThan(q, ivec2(0))) || any(greaterThanEqual(q, size))) continue;
      vec4 seed = texelFetch(uSeeds, q, 0);
      ivec2 at = decodeSeed(seed);
      if (at.x == NONE) continue;
      ivec2 to = at - p;
      int distance2 = to.x * to.x + to.y * to.y;
      if (distance2 < bestDistance) {
        bestDistance = distance2;
        best = seed;
      }
    }
  }
  finalColor = best;
}
`

const distanceFragment = /* glsl */ `#version 300 es
out vec4 finalColor;
uniform sampler2D uSeeds;
uniform sampler2D uMask;
uniform float uFarthest;
uniform vec4 uChannel;
${seedGlsl}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  ivec2 seed = decodeSeed(texelFetch(uSeeds, p, 0));
  // Half a texel (the bias) more than the distance to the outline: the revealed part of the seed lies on this side of it.
  float part = seed.x == NONE ? 1.0 : min(1.0, (length(vec2(seed - p)) + texelFetch(uMask, seed, 0).a) / uFarthest);
  // Rounded down to what a byte holds, so a distance is never too large.
  finalColor = uChannel * floor(part * 255.0) / 255.0;
}
`

/** How many masks one field keeps the distances of: one per channel. */
export const FIELD_CHANNELS = 4

/** From a hidden texel's centre to its side. */
const BIAS = 0.5

/** A mesh's geometry from 0 to 1 both ways. */
export const unitSquare = () => new MeshGeometry({ positions: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), indices: new Uint32Array([0, 1, 2, 0, 2, 3]) })

/** A scene that runs a fragment shader over the whole of the target it is drawn to. */
export function fullTargetPass(fragment: string, name: string, resources: Record<string, unknown>): { scene: Container; shader: Shader } {
  const shader = Shader.from({ gl: { vertex, fragment, name, preferredFragmentPrecision: 'highp' }, resources })
  const state = State.for2d()
  state.blend = false
  const scene = new Container()
  scene.addChild(new Mesh({ geometry: unitSquare(), shader, state }))
  return { scene, shader }
}

/**
 * How far each texel of a mask is from where it is hidden, worked out on the GPU by jump flooding. A texel is hidden
 * when any of it is (its alpha under 1), so nothing thinner than a texel is lost; its alpha says how much. Each of the texture's channels holds the distances of one mask: 0 at a hidden texel up to 1 at
 * `farthest`. Read it with `scale` and `bias`.
 */
export class DistanceField {
  readonly texture = RenderTexture.create({ dynamic: true })
  private readonly seeds = [RenderTexture.create({ dynamic: true }), RenderTexture.create({ dynamic: true })]
  private readonly nothing = new Container()
  private farthest = 1
  private readonly seedUniforms = new UniformGroup({ uEdge: { value: new Float32Array(4), type: 'vec4<f32>' } })
  private readonly seed = fullTargetPass(seedFragment, 'fog-seed', { uMask: Texture.EMPTY.source, seedUniforms: this.seedUniforms })
  private readonly floodUniforms = new UniformGroup({ uStep: { value: 1, type: 'f32' } })
  private readonly flood = fullTargetPass(floodFragment, 'fog-flood', { uSeeds: Texture.EMPTY.source, floodUniforms: this.floodUniforms })
  private readonly distanceUniforms = new UniformGroup({
    uFarthest: { value: 1, type: 'f32' },
    uChannel: { value: new Float32Array(4), type: 'vec4<f32>' },
  })
  private readonly distance = fullTargetPass(distanceFragment, 'fog-distance', { uSeeds: Texture.EMPTY.source, uMask: Texture.EMPTY.source, distanceUniforms: this.distanceUniforms })

  constructor(private readonly renderer: Renderer) {
    const mesh = this.distance.scene.children[0] as Mesh
    mesh.state.blend = true
    mesh.blendMode = 'add'
  }

  /** The size of the masks; changing it loses the distances drawn. */
  resize(width: number, height: number) {
    for (const texture of [this.texture, ...this.seeds]) texture.resize(width, height)
  }

  /**
   * Draws the distances of each of `count` masks, up to `reach` texels; `drawMask(i)` draws and returns the mask, or
   * null for one with nothing revealed. `edge` holds the first and last texels on the Map.
   */
  draw(count: number, reach: number, edge: Float32Array<ArrayBuffer>, drawMask: (i: number) => RenderTexture | null) {
    this.seedUniforms.uniforms.uEdge = edge
    this.farthest = reach + BIAS + 1
    this.distanceUniforms.uniforms.uFarthest = this.farthest
    // `renderer.clear` would clear whichever target is bound.
    this.renderer.render({ container: this.nothing, target: this.texture, clear: true })
    for (let i = 0; i < count; i++) {
      const mask = drawMask(i)
      if (!mask) continue
      let [from, to] = this.seeds
      this.run(this.seed.scene, this.seed.shader, 'uMask', mask.source, from)
      const flood = (step: number) => {
        this.floodUniforms.uniforms.uStep = step
        this.run(this.flood.scene, this.flood.shader, 'uSeeds', from.source, to)
        ;[from, to] = [to, from]
      }
      // Leaps of 2^k … 2, 1 and one more of 1, which mends most of the few texels jump flooding gets wrong, reach
      // 2^(k+1) texels.
      for (let step = 2 ** Math.max(0, Math.ceil(Math.log2((reach + BIAS) / 2))); step >= 1; step /= 2) flood(step)
      flood(1)
      this.distanceUniforms.uniforms.uChannel = Float32Array.from({ length: FIELD_CHANNELS }, (_, c) => (c === i ? 1 : 0))
      this.distance.shader.resources.uMask = mask.source
      this.run(this.distance.scene, this.distance.shader, 'uSeeds', from.source, this.texture, false)
    }
  }

  private run(container: Container, shader: Shader, input: string, source: TextureSource, target: RenderTexture, clear = true) {
    shader.resources[input] = source
    this.renderer.render({ container, target, clear })
  }

  /** A channel times `scale`, less `bias`, is the distance in texels; 0 or less is hidden. */
  get scale(): number {
    return this.farthest
  }
  readonly bias = BIAS
}
