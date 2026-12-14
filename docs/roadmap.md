# The wall: roadmap for Bermuda + Space as one endless, seamless, sexy piece

## Context

The end goal is an art wall in the user's house:

- 1080p, 30 fps, on an RTX 5070.
- It plays forever and rarely repeats.
- It responds to music and to MIDI controllers (X-Touch Mini, DJ2GO2).
- Everything should morph seamlessly. The user is willing to direct the transition graph to avoid noise.

Two codebases live in one repo (C:\Users\johnj\OneDrive\Documents\bermuda, branch main):

- **Bermuda** (index.html, src/_.ts, src/ui/_.tsx): a 2D shader pattern engine, which the user calls the "sweet spot". It already has:
  - an A/B fader morph (morph.ts)
  - modulators, macros and presets (motion.ts)
  - an autopilot walk (walk.ts) and seamless loops (loop.ts)
  - MIDI learn and controller surfaces (midi.ts, play.ts, deck.ts)
  - audio reaction (listen.ts, audio.ts)
  - a React UI (App.tsx, src/ui/)
- **Space** (space.html, src/space/): a WebGL2 raymarcher through flat, spherical and hyperbolic 3-manifolds. Scenes: neon (pillars and centre shapes, met whole), fractal (fold fractal, plus the Menger "building"), and the new sponge (the whole space a Menger sponge, walked down its tunnels). It has a plain-DOM knob panel (knobs.ts) and a bench. It is live at iterati.github.io/bermuda/space.html.

This is the **long-term plan only**: the user is moving the project to a new agentic workflow. It covers the user's five goals plus the visual upgrade they asked for just before:

1. space interpolation;
2. morphing between shader-based Bermuda and 3D Space, and between spaces, with graph direction where needed to avoid noise;
3. a cubic "constantly shifting endless void" with variable turns, if interpolation works;
4. making the renders less flat ("sexy") within the rendering targets;
5. merging the UIs, starting with mocks.

### State to carry over

- **Uncommitted on main:**
  - the sponge scene, with the walk (src/space/walk.ts) and cells per space;
  - one GL program per scene, built lazily. Direct3D compile went from ~40 s to 2–5 s;
  - 4-tap normals;
  - a ray cut-off when it's too faint to show, with the fractal's "how far it shows" knob;
  - `?clean`, and the fix for H hiding the knob panel.

  62 Space tests pass. Commit and push when the user asks; by the standing rule, a push also deploys the live site (memory: deploy-on-push).

- **Standing constraints:**
  - Bermuda must keep working as it is.
  - Changing Bermuda's code (beyond importing from it) needs the user's OK when the time comes; phases 5–6 need it.
  - Commit and push only when asked.
- **Speed lessons:**
  - Chrome on Windows uses Direct3D by default, and its compiler chokes on big shaders. Keep one program per scene, keep shape functions small, and check compile time through Direct3D.
  - The wall machine should run Chrome with `chrome://flags/#use-angle` set to Vulkan.
  - The bench is `?bench=<port>`; its recorder script was in a scratch folder and is gone, so rebuild a small node recorder.
- **Budget at 1080p:** 33 ms a frame. Aim for the scene ≤ ~20 ms, post ≤ 1.5 ms, and transitions at reduced resolution (src/space/sharpness.ts already adapts the drawn size).

---

## Phase 1: the post layer (quick win for every scene)

1. Render the scene in high dynamic range: an RGBA16F picture (`EXT_color_buffer_float`), with a fall-back to RGBA8 and today's roll-off.
   - Scene shaders stop tone mapping (shader.ts and curvedShader.ts, end of `main`).
   - Alpha carries the ray distance.
2. New src/space/post.ts:
   - **Bloom:** a soft threshold, then a 5-level chain of half-size copies (13-tap down, tent-filter up).
   - **Composite pass,** replacing upscale.ts but keeping its Catmull-Rom code. In order:
     1. upscale, then add the bloom
     2. exposure
     3. AgX tone map
     4. grade: contrast, saturation, and tints for shadows and highlights
     5. radial chromatic aberration
     6. vignette
     7. animated grain with dithering
3. Post knobs (scene 'all' in knobs.ts), plus grade presets: clean, film, neon club. Exposure has wander 0.
4. Lower neon's analytic glow (`K_GLOW`) default so it doesn't double up with the bloom.
5. Later options: depth of field from the distance in alpha; feedback trails (VJ echo).

## Phase 2: less flat, more beautiful contents

- **Solids replace the fractal scene.** The user chose to keep folds as a detail knob. In src/space/contents.ts:
  - **The shape:** `solidOf` cuts with the 19 classic plane directions (cube 3, octahedron 4, dodecahedron 6, icosahedron 6).
    - Each family has a radius, so mixes give the truncated and Archimedean solids along a continuum.
    - A roundness exponent plus a blend to a sphere gives polyhedron ↔ sphere.
  - **Not equilateral:** a stretch per axis; a twist; n-gon prisms and bipyramids, with n gliding by blending two n's; a superellipsoid exponent.
  - **Two solids** like neon's centre: a big one and a small one orbiting.
  - **Detail:** 0–2 levels of folding (reusing `K_FOLD_A`, `K_FOLD_B` and `K_FOLD_DRIFT`) gives shapes made of shapes.
  - `fractalOf` = mix(solids, `archOf`, `K_ARCHITECTURE`). Retire `foldsOf` and its knobs (git keeps them).
  - **Textures:** `faceOf` works out, on a hit only, which plane won, the point's 2D position on that face and a per-face hash; round shapes blend into a three-way projection by facing.
    - Patterns reuse `patternsOf`, `truchetTile` and `kaliOf`; new ones: panel lines and lit windows.
  - **Material, as chosen: dark gloss with glowing pattern.**
    - near-black base, Fresnel, roughness and metal knobs
    - analytic studio reflections: softboxes plus a horizon, tinted by the scene's hue, with no second march
    - the pattern glowing with intensity above 1 so it blooms
    - 2-tap ambient occlusion
  - **Presets:** gem, pill, crystal, dice, star, orb, cluster, plus the building presets.
- **Sponge, city-style:** the same material, with lit windows per cell (hashed from the cell and level) instead of pastel, so it looks like the reference video (dark metal, neon trims, glow).
- **Neon:** the centre shapes become solid, textured `solidOf`s with glowing edges; pillars get the gloss and env lighting.
- **Everywhere:** fog tinted by nearby glow (cheap haze), and hue grading through the post layer.

## Phase 3: flat space interpolation, exact (goals 1 and 3)

Key fact: every flat space here comes from a **lattice**. Rhombic is the face-centred cubic lattice, truncated is body-centred cubic, the cube spaces are simple cubic, and the prisms are the hexagonal lattice. _Every_ lattice in between is also a valid flat space. Gliding the lattice is therefore exact: no seams, no noise.

- **TS, a new src/space/lattice morph:**
  - The room is the lattice's Voronoi cell (Dirichlet domain), recomputed each frame from a 3×3 basis.
  - Faces are the pairs of short lattice vectors whose bisecting planes touch the cell; at most 14, matching `MAX_FLAT_FACES`.
  - Glues are plain translations.
  - Faces appear and vanish as their area passes through zero.
  - It reuses the face/turn uniforms the flat shader already takes.
- **Contents follow the lattice:**
  - A pillar's brightness follows its face's area, so pillars fade in and out with no pop.
  - The sponge and the solids are built in **lattice coordinates** (q → B⁻¹q, with the distance scaled by B's smallest stretch factor). The sponge then fits _any_ lattice exactly as a sheared sponge, which removes the hex-prism seams.
- **Turns:** a twisting glue is only consistent for 90°, 180°, 120° and 60° with a matching lattice. The directed trick, all exact:
  1. Stretch the sideways lattice out to infinity under fog. The room becomes an endless slab glued only floor to ceiling.
  2. A slab with a screw glue is a valid space for **any** angle, so turn the screw freely (an irrational angle never repeats).
  3. Bring the sideways lattice back in at a compatible angle (square lattice for 90°/180°, hexagonal for 60°/120°).
- **"Constantly shifting endless void" mode** (goal 3): the basis drifts slowly through the space of all lattices (the moduli space of flat 3-tori), with occasional slab excursions to re-screw. It never repeats and never has a seam.
- **Tests:**
  - Voronoi faces match the known rooms at the anchor lattices: rhombic 12, truncated 14, cube 6, hex prism 8.
  - Gluing consistency.
  - The sponge's lattice coordinates.

## Phase 4: curvature interpolation (flat ↔ spherical ↔ hyperbolic)

- **One renderer with continuous curvature:** use generalised sin and cos for curvature k, by series near 0, so k passes smoothly through 0. That merges shader.ts and curvedShader.ts eventually.
  - The 4-vector model already scales with `uSize`; make it k·size², continuous.
- **Families:** a room shape whose dihedral angle varies with curvature.
  - The cube is 90° flat, 120° spherical (the 8-cell) and 72° hyperbolic.
  - The dodecahedron is 116.57° flat, 120° spherical (Poincaré) and 90° or 72° hyperbolic.
  - The edge valence (rooms around an edge: 3, 4 or 5) differs between members, so:
    - **Within a fixed gluing**, the in-between states are cone-manifolds. They're exact at the anchors, and in between there's a faint crease along the room's edges (seam strength ∝ |cone angle − 2π|). Example: Poincaré drifting toward flat is only 349.7° around an edge, a small crease.
    - **Changing gluing pattern** (Poincaré ↔ Seifert–Weber, cube flat ↔ hyperbolic) needs a hidden cut: see the graph in phase 7.
- **Graph direction:** the director keeps the camera near the room's centre and raises fog in proportion to seam strength during curvature glides.

## Phase 5: Bermuda ↔ Space (goal 2)

Needs the user's OK: it touches Bermuda.

- **One GL context, a compositor:**
  - `createRenderer` (src/render.ts:94) makes its own context; give it an optional `gl`. It already "draws into whatever framebuffer is bound", so Bermuda can render into a texture.
  - Each frame the compositor renders the active sources (A and B, each a Bermuda look or a Space state) into HDR textures, then one transition pass, then post.
- **Bermuda as texture inside Space:** Bermuda's live picture can be sampled
  - on the pillars, which the user wanted earlier;
  - on the solids' faces;
  - in the sponge's windows;
  - as the void or sky.

  That is the 2D ↔ 3D bridge.

- **Transition types, the graph's edge kinds:**
  - **Face dolly:** Bermuda full screen _is_ a face texture seen head-on. The camera pulls back to reveal a solid or room wall carrying it, then into Space; reversed for 3D → 2D. Seamless: the first frame is identical.
  - **Pattern-masked wipe:** the incoming picture shows through Bermuda's own pattern (its luminance or contour as the mask), so the transition is the art rather than a crossfade.
  - **Kaleidoscope handoff:** Bermuda's folds applied to Space's picture as input, then the folds relax into the pure Bermuda look.
  - Crossfade and dip to black as the last resort.
- **Speed:** during a transition both sides render, so draw the cheaper side at reduced resolution. A Space at the face-dolly start can be just the one solid.

## Phase 6: one UI (goal 5), mocks first

1. **Mocks** (static HTML, no wiring) for the user to review:
   - **Stage:** full-screen, a minimal HUD, the A/B fader, what's next on the graph.
   - **Edit:** Bermuda's editor with Space states as a kind of look: renderer type, then its knobs.
   - **Graph:** the director's nodes and edges, with edge kinds, weights and durations; drag to direct.
   - **Controllers:** the MIDI map across both.
2. **Unified model:**
   - Space's knobs (settings 0–1, curves, glide, wander) become Bermuda `Knob`s, so Bermuda's modulators, macros, presets, MIDI learn, walk, loops and audio reaction drive Space for free.
   - A look gets `renderer: 'pattern' | 'space'`.
3. **Shell:** one page. Bermuda's App, with the Space renderer behind it via the compositor; space.html stays as a dev entry. Splitting Bermuda's MIDI layer into a shared module needs the user's OK.

## Phase 7: the director (ties it together)

- **A graph:**
  - Nodes are anchors: a space anchor (lattice or curvature family member), a contents preset, a grade, or a Bermuda look.
  - Edges are typed:
    1. **glide:** exact knob, lattice or curvature morph
    2. **cone glide:** curvature with seam-hiding fog
    3. **hidden cut:** fly down a sponge tunnel or along a pillar into darkness, or fill the view with a solid; swap while nothing shows
    4. **2D↔3D:** face dolly, masked wipe, kaleidoscope
    5. **fade**
- **Driving it:**
  - A weighted random walk with memory, so it rarely repeats.
  - Durations snap to the music's bars and phrases (audio.ts already has tempo, breakdowns and drops). Drops trigger transitions; breakdowns pick calm edges.
  - MIDI: hold, next, pick a branch, set intensity. The keyframes and looping modulators from earlier plans ride on top.
- **Noise guard:** each edge carries a cost (seam strength, both-sides render cost), and the director avoids pricey edges at the wall's resolution.

---

## Order and dependencies

- 0 commit the current work → 1 post → 2 contents. Phases 1 and 2 are independent of the rest and give the visible win now.
- 3 flat lattices → 4 curvature. Phase 4 reuses phase 3's room machinery.
- 6a mocks can start any time, in parallel, because they need the user's feedback early.
- 5 compositor → 6b unified model and shell → 7 director. Phases 5–6 need the OK to change Bermuda.

## Critical files

- **Space:** src/space/contents.ts, shader.ts, curvedShader.ts, main.ts, knobs.ts, flat.ts, curved.ts, walk.ts, sharpness.ts.
- **Space, new:** src/space/post.ts, src/space/latticeMorph.ts (or extend lattice.ts).
- **Bermuda (phase 5 on):** src/render.ts (`createRenderer` takes a context), src/morph.ts (A/B fader → compositor), src/motion.ts (knob model), src/midi.ts, src/App.tsx with src/ui/*.
- **Docs:** docs/space.md gets a dated entry per phase. Copy this roadmap into the repo (docs/roadmap.md) when implementation starts, so the new workflow has it.

## Verification, every phase

- `pnpm exec vitest run`, tsc, eslint, prettier and `pnpm build`, with new unit tests per phase: lattice Voronoi and gluing; the knob and preset tables; no NaN or `undefined` in any program's GLSL.
- Headless Chrome screenshots of every scene in flat, spherical and hyperbolic spaces:
  - with the software renderer (swiftshader) for the look;
  - through Direct3D for compile time (≤ ~5 s a program);
  - before and after, side by side.
- GPU timing at 1080p in Vulkan Chrome (P overlay, or the bench with a rebuilt recorder) against the budget above.
- The user reviews live at localhost:5173/space.html (and the mocks), then commit, push and deploy on request.
