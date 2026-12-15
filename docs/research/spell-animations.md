# How cheap are animated spell effects along Effect Marker outlines?

Research for #257. The DM wants small animations on the Player Screen, such as fire running along a fireball's circle, with an off switch, but only if they are light.

**Answer:** they are cheap, if they are built the way the Fog Edge already is. The Player Screen redraws every frame already, because of the Fog's mist. An effect drawn as a thin band along the outline by a small shader adds only that band's pixels to each frame. When the switch is off, nothing is added. **Recommended: an outline-band Pixi `Mesh` with a noise shader and a time uniform. Size: M.**

## What the Player Screen draws with today

- **One WebGL canvas, PixiJS v8** (`pixi.js ^8.22.0`). It is set up in `src/renderer/src/player/main.ts` with `preference: 'webgl'`, `antialias: true` and `resolution: devicePixelRatio`, so it renders at full 4K pixels. There is no DOM, SVG or 2D canvas on the Map. `player.html` holds a single `#stage` div.
- **Draw order** (ADR-0010): backdrop, Map Pieces, grid, Tokens, Fog, Effect Markers, Pings. The `markers` container already has an inverse **Sprite mask**, `fog.clearOf(tokens.discs)`, so that visible Tokens sit above markers. Anything added inside `markers` inherits that mask and needs no mask of its own.
- **Effect Markers** (`src/renderer/src/render/markers.ts`): each marker is one `Graphics` with a translucent fill, a stroke, an Origin dot and a label. A sphere is `g.circle`. A cone, line or cube is `g.poly(marker.outline)`. `drawFadingMarkers` throws the Graphics away and rebuilds them each time a model arrives. Within one model only the alpha is tweened, by `MarkerFades`.
- **Animations already running every frame** (`app.ticker`):
  - **Fog mist** (`render/mistFilter.ts`): a full-screen GLSL filter with domain-warped fbm, 3 × 5 octaves of noise per pixel at `highp`, over the Fog view at the screen's resolution. It runs whenever a Map is shown. This is by far the biggest per-frame GPU cost on the Player Screen.
  - **Fog Edge** (`render/fogEdge.ts`): a `Mesh` with a custom `Shader` and a `uTime` uniform scaled by the Map's speed setting. This is the pattern to copy.
  - Pings (`render/ping.ts`) redraw one `Graphics` per frame, but only while one is running. Viewport easing, Token glides and marker fades also run only while active.
- **Ticker behaviour:** Pixi's `TickerPlugin` "calls `.render()` once per animation frame by default" ([Pixi ticker guide][pixi-ticker]). Rendering happens anyway, since the Fog is animated, so a marker effect does not start a render loop. It only adds draw work to frames that are already being drawn.

## The options

### 1. CSS or SVG animation in the DOM

- `transform` and `opacity` changes are handled "in composition" without a repaint. Anything else triggers a repaint or a layout ([MDN, animation performance][mdn-anim]). A flame shape along a path, such as an animated `stroke-dashoffset` or an SVG filter, is a repaint every frame.
- **It does not fit the scene.** The Map lives in a rotated, scaled and panned Pixi `world` container, and markers sit under the Fog's Token mask and above the Fog. An SVG overlay would have to copy the world transform every frame and could not take part in the Pixi masks or draw order. A visible Token would end up under the flames.
- **Verdict:** no. It looks cheap, but it is two renderers that have to be kept in step.

### 2. Canvas 2D particles

- This means a second `<canvas>` with a 2D context, or drawing particles on the CPU into a texture that is re-uploaded each frame. At 4K, a full-screen 2D canvas is about 8.3 Mpx to clear and composite each frame, and particle drawing is single-threaded on the CPU. It has the same scene-integration problem as option 1. Uploading to a Pixi texture each frame avoids that, but pays for the upload instead.
- **Verdict:** no. It is worse than both WebGL options on every count.

### 3. WebGL inside the Pixi scene (already present, no new dependency)

**3a. A shader band along the outline (recommended).** Build a `Mesh` whose geometry is a strip of triangles straddling the outline: a circle sampled at about 64 to 128 points for a sphere, and the `outline` polygon for the other shapes. Its fragment shader runs a few octaves of the existing `noiseGlsl` against `uTime` and colours the band like flame, frost or sparks. `Mesh` takes custom geometry and a `Shader.from({ gl: { vertex, fragment }, resources })` ([Pixi Mesh guide][pixi-mesh]), which is exactly what `fogEdge.ts` does already.
  - The cost is the number of band pixels times the noise octaves. Here is a rough estimate; nothing has been measured yet. A 20 ft-radius sphere at about 140 screen px per Square has a circumference of 2π × 4 × 140 ≈ 3,500 px. A band 0.4 Square wide is about 56 px, so the band is about 0.2 Mpx. That is about 2.5% of the 8.3 Mpx the mist filter shades on a 4K Player Display, and with fewer octaves. Five such markers come to roughly 10–15% of the mist's cost.
  - Per frame, the CPU only writes one uniform per effect, and the geometry is rebuilt only when the marker changes. This follows Pixi's advice that objects are "fastest when they are not modified constantly", unlike redrawing a `Graphics` every frame ([Pixi performance tips][pixi-perf]).
  - It uses no art assets. Changing the effect (fire, frost, acid) is a uniform for colour and style, like the Fog Edge styles.

**3b. Particles with `ParticleContainer`.** Pixi v8's `Particle` is "more efficient than `Sprite`, lacking children, events, or filters", and the API is marked experimental ([Pixi ParticleContainer guide][pixi-particles]). Sparks emitted along the outline could easily number a few hundred per marker. However, particles need per-frame CPU updates of position and alpha (dynamic properties are uploaded every frame), a spark texture, and an emitter to write. That is more code than 3a for a look that 3a's noise band mostly covers. It is a good later addition for "sparks", not the base.

### 4. Sprite sheets (flipbook) or `MeshRope`

- A looped flame strip can be drawn by `MeshRope`, which "bends a texture along a series of control points" with `textureScale` repeat ([Pixi Mesh guide][pixi-mesh]), with its UVs scrolled or its frames stepped from a spritesheet. Pixi recommends spritesheets to keep the texture count down ([Pixi performance tips][pixi-perf]).
- The GPU cost is similar to 3a: textured pixels instead of noise maths. But it needs drawn art per effect, in this repo's look and with a licence, and frames scaled up on a 4K table show their resolution. It is the best route if the DM wants hand-painted looks later, and it can share 3a's band geometry.

## Frame time and GPU on a 4K Player Display

- The budget is 16.7 ms per frame at 60 Hz ([MDN][mdn-anim]). `requestAnimationFrame` "will generally match the display refresh rate", which on a 120 or 144 Hz table monitor gives 8.3 or 6.9 ms ([MDN rAF][mdn-raf]).
- The full-screen mist filter is already the main fill cost. A band shader adds a small share of it per marker (see 3a). The real risk is not markers but **filters**: "Filters are expensive" ([Pixi performance tips][pixi-perf]). Do not put a glow or blur `Filter` on the effect. Do the soft edge inside the band shader instead.
- Keep all effects in one shader per style, or one `Mesh` per marker sharing one `Shader`, so they batch and swap state cheaply. Do not alternate Graphics and meshes per marker more than the existing one-container-per-marker layout already does ([Pixi performance tips][pixi-perf] on batching and blend modes).
- If a weak GPU struggles, `Ticker.maxFPS` can cap updates ([Pixi Ticker API][pixi-ticker-api]). That throttles the mist too, so it is a global fallback, not part of this feature.
- **Nothing here has been measured.** Before shipping, open a 4K Player Screen with five 20 ft spheres and the mist, and compare GPU frame time with the effects on and off in the Chromium performance panel.

## Pausing when off or idle

- **Off switch:** when off, do not create the meshes at all (or set `visible = false`) and skip their time update. Cost: zero. This is the same pattern as `grid.visible = model.gridOverlay`.
- **Hidden from players, fading out, or no markers:** no mesh, so no cost.
- **Window not visible:** "`requestAnimationFrame()` calls are paused in most browsers when running in background tabs" ([MDN rAF][mdn-raf]). Electron's `backgroundThrottling` defaults to `true` and throttles "animations and timers when the page becomes background" ([Electron WebPreferences][electron-wp]). The Pixi ticker stops requesting frames when it has no listeners, and `app.stop()` / `app.start()` pause it explicitly ([Pixi Ticker API][pixi-ticker-api], [Pixi ticker guide][pixi-ticker]). On a visible fullscreen Player Display the loop runs anyway because of the mist, so an "idle" pause of the whole loop is a separate question from this feature.

## Recommendation

Build **option 3a**: a `MarkerEffectLayer` in `src/renderer/src/render/`, modelled on `fogEdge.ts`. It makes one band `Mesh` per shown, visible Effect Marker, uses a shared noise shader with `uTime`, `uColour` and `uStyle`, is added inside the existing `markers` container (so it inherits fades and the Token mask), and is ticked from the existing `app.ticker` callback. It needs no new dependency and no art.

**Size: M.** The shader and band geometry for circle and polygon are S. On top of that come the on/off setting threaded into the Player Screen model, the help or settings UI (an `aria-pressed` toggle, no checkbox), tests for the band geometry, and the on/off frame-time check above.

Open questions for the DM, not settled here:
- Where the switch lives. Effect Markers are live (ADR-0008), so a per-Map setting that waits for Send, like the Fog Edge, may feel wrong. A live Player Screen setting fits better.
- Whether the effect is picked per marker (fire, frost) or follows the marker's colour.
- Whether the DM Screen shows the animation too or stays static.

## Sources

- [pixi-ticker]: https://pixijs.com/8.x/guides/components/application/ticker-plugin
- [pixi-ticker-api]: https://pixijs.download/release/docs/ticker.Ticker.html
- [pixi-mesh]: https://pixijs.com/8.x/guides/components/scene-objects/mesh
- [pixi-particles]: https://pixijs.com/8.x/guides/components/scene-objects/particle-container
- [pixi-perf]: https://pixijs.com/8.x/guides/concepts/performance-tips
- [mdn-anim]: https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Animation_performance_and_frame_rate
- [mdn-raf]: https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame
- [electron-wp]: https://www.electronjs.org/docs/latest/api/structures/web-preferences

[pixi-ticker]: https://pixijs.com/8.x/guides/components/application/ticker-plugin
[pixi-ticker-api]: https://pixijs.download/release/docs/ticker.Ticker.html
[pixi-mesh]: https://pixijs.com/8.x/guides/components/scene-objects/mesh
[pixi-particles]: https://pixijs.com/8.x/guides/components/scene-objects/particle-container
[pixi-perf]: https://pixijs.com/8.x/guides/concepts/performance-tips
[mdn-anim]: https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Animation_performance_and_frame_rate
[mdn-raf]: https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame
[electron-wp]: https://www.electronjs.org/docs/latest/api/structures/web-preferences
