# Space: the plan

A page of its own, `space.html`, beside Bermuda, which it leaves untouched. You float inside a room whose
faces are glued to each other, so looking out you see the same room again and again without end. It's the idea
behind Jeff Weeks' Curved Spaces (geometrygames.org/CurvedSpaces). It starts with the rhombic dodecahedral space.

Bermuda stays as it is. Space may become a second renderer inside Bermuda one day (step 5), but not before
Bermuda's own improvements are done.

## Where it stands (2026-12-11)

- Branch `space`, committed as `be3d829`. Run `pnpm dev`, then open `/space.html`.
- Every space Curved Spaces ships, and which are fun, is in `docs/spaces.md`.
- 2026-12-12: the first curved spaces are in. Keys 2, 3 and 4 pick the Poincaré dodecahedral space, the mirrored
  dodecahedron and the Seifert–Weber space. Key 1 is the flat rhombic dodecahedral space (twist 1); the half- and
  quarter-turn variants were dropped from the menu on 2026-12-12 (the twist code and its tests remain in
  `lattice.ts`). The page opens on Poincaré.
  - `src/space/curved.ts`: the geometry (4-vectors, the sphere's and the hyperboloid's form), the dodecahedral
    room, each face's glue, and the camera as a frame that slides along geodesics. The matrices are built from the
    dihedral angle and the twist, not copied.
  - `src/space/curved.test.ts`: 23 tests.
    - Every glue keeps the form.
    - Each face's five corners land on its partner's corners.
    - The Poincaré glues make a group of exactly 120.
    - No copy comes nearer than the 12 neighbours. A wrong twist would fail this one.
    - The camera comes home without the view changing.
  - `src/space/curvedShader.ts`: the march. It moves along great circles or hyperbolic lines, applies a face's
    glue when the ray leaves through it, and colours the edges by how many walls the ray crossed. Edges too thin
    for a pixel are drawn a pixel wide and faint, so far hyperbolic rooms fade into haze instead of sparkling.
  - Speed (GPU time at 1440×810 on an RTX 5070): Poincaré 4.1 ms, the mirrored dodecahedron 3.8 ms, Seifert–Weber
    3.4 ms, the flat space 2.1 ms. These were 11.4, 8.5 and 8.4 ms before these changes:
    - each step measures the faces once
    - the exit from the room is worked out exactly
    - the nearest edge comes from the three nearest faces
    - one inverse-trig call per step
    - on the sphere, rays stop at π
    - automatic sharpness (`src/space/sharpness.ts`) aims each frame at 9 ms of GPU time, measured with timer
      queries (`src/space/gpuTimer.ts`). It starts big screens on about 2 million pixels and jumps straight to
      the right size. On a 4K TV at 200% scaling, Poincaré was taking 16 ms at 2880×1620; it now settles near
      2200×1240. P shows the frame rate, the GPU time and the pixels drawn (`?stats` in the address does too).
  - `?space=1` (to 9) in the address opens a space; `&drift` and `&edges` start with drift and edges on (both off
    otherwise).
- 2026-12-12, later: the insides. What's in the room lives in `src/space/contents.ts`, one GLSL chunk that both
  renderers include, so a scene works in every space. The first scenes (a ring, arrow and cube; an orrery) were
  dropped the same day at the user's word: organic and fractal things show the spaces off better. C switches
  scene (`?contents=fractal` in the address):
  - **lava**: seven blobs that wander and melt together (a soft minimum), as see-through gel. Its surface stops a
    little light, more at a glancing angle, and inside it glows and dims what's behind.
  - **swarm**: motes on a grid of cells, one to a cell, wobbling, in a fat ring that swirls and heaves and
    breathes. Sparse, so rays reach far. Where a mote would be smaller than a pixel, the cloud is drawn as a
    glowing haze instead, so far swarms don't flicker. The cell's sides only bound the step (id 0, "nothing");
    painting them as surfaces made a patchwork.
  - **fractal**: an octahedral fold, turned and pushed out seven times; the turns drift, so it keeps reshaping.
  - **Time shift (T)**: every scene is a function of time, worked out in the shader at each step, at
    uTime − uLag × (room units the ray has come). Far copies show the room as it was, like light taking time to
    arrive. T cycles 0, 0.25 (the default) and 1 s a room unit.
  - **Passes round the sphere (L, 1–4)**: on the sphere a ray comes back to the eye after 2π. Passes 3 and 4 go
    back through here, and show something new only because of the time shift. The fog thins with more passes.
  - The flat renderer now works out exactly where a ray leaves the room, as the curved one does. Rays running
    along a wall used to creep beside it until their steps ran out, leaving dark streaks. The darker bands that
    remain with the edges off are the empty layer between the contents and the walls, lined up from room to room.
    Next fix: contents that flow through the walls.
  - Speed, 1440×810 before the automatic sharpness steps in (aim 9 ms): see-through gel is the dear part, as rays
    go on through blob after blob. Flat lava 3.6 ms solid, 6.6 see-through; Seifert–Weber lava 7.3; the fractal
    6.3 in the mirrored dodecahedron. Poincaré with two passes and lava, and the swarm in Seifert–Weber, settle
    near 1100×630 and 1250×700. Helped by: time-only parts worked out once a step (`atTime`), contents skipped
    beyond `REACH`, gel crossed in strides, faint surfaces shaded without their normal, and rays stopped once
    less than 6% of the light gets through.
  - Everything stays within `REACH` (1.25 room units; the room's inradius is √2), so nothing pokes through a wall.
    `contents.test.ts` checks it: the lava against its real melted shape over time, the swarm's motes from its
    cells, spread and heave, the fractal from its fold.
- 2026-12-12, evening: through the walls. The insides went live on iterati.github.io first (bermuda `f9e6b6f`).
  - Every glue here is a slide along one of the room's six axes (the lines through opposite faces' centres),
    turned about it by the space's `screw`, or mirrored. So the lava's blobs and the swarm's sparks now travel
    along those axes, placed by that same slide and turn: what leaves through one wall comes in at the other
    exactly where the glue says, turned as the glue turns it. Near a wall a traveller is drawn twice, its own copy
    and the one the glue carries in. `contents.test.ts` checks both in every space: the glue lands it on its other
    copy, and no traveller ever comes near a face it doesn't cross, so no third copy is needed.
  - Gel breathes in every corner. A corner of the room is a corner of the whole tiling, so gel measured by the
    true distance to the room's own corners matches up in every room around it. This fills the gaps, and with the
    contents filling the room, the dark bands by the walls are gone.
  - Drawing: marching past sparks takes many small steps, and in a full room every room cost 10–15 of them. Now,
    as a ray enters each room, it works out where it passes each spark (or far blob, or corner) exactly, in every
    geometry (`passOf`): the hit, a soft pixel-wide edge, and the spark's glow, in one go. What it meets waits in a
    short queue and is drawn when the march gets that far, so it sits in front of or behind the edges as it should.
    Only the lava in the eye's own room is marched, so its blobs melt together; further off they're met whole. A
    cheap look (is the ray near this axis, near this stretch of it?) rules out most travellers before any are
    placed, and rooms lost in the fog are skipped.
  - One cycle: everything repeats every 80 s (`PERIOD`). Each traveller goes a whole, even number of rooms a cycle
    and a whole number of turns (making up the turns the glues take off), and everything else beats a whole number
    of times. So T is now a share of the cycle a room (1/256 to 1/2), and the clock wraps round it unseen.
  - U: hue shift, by distance, so far copies drift round the colour wheel. By distance rather than by copy, so
    nothing splits at a wall.
  - L stops at two passes: three and four didn't show enough to be worth their cost.
  - Speed (1920×1080 screen, aim 9 ms): flat lava about 1160×650; the hyperbolic spaces 1000–1100 wide for lava and
    about 830 for the swarm; Poincaré, the dearest, 480–650. Before this the room-bound insides drew at 1100–1440.
  - Five spaces now (keys 1–5): rhombic dodecahedral and truncated octahedral (flat), Poincaré (which is the
    Poincaré homology sphere), the mirrored dodecahedron and Seifert–Weber.
    - The flat renderer works from a list of faces now (`flat.ts`): the ray's point stays in the room and comes back
      in through the opposite face, as the curved one does. So any flat room glued straight across is a list of
      faces and corners. The truncated octahedron sits on the body-centred cubic lattice, with its hexagons √2 out
      and its squares further. Its square axes have less room around them, so their travellers keep closer in
      (`widths`, worked out exactly from the faces).
    - Real projective space: half the 3-sphere, one wall glued to itself point to opposite point. For the
      travellers that's a slide of π with a half turn (screw π). It has no edges and no corners, and only two
      rooms, so it's sparse. Off the menu: cool but weird, with too little happening. Kept in `curved.ts` (and
      its tests) for a page of its own, maybe built around being inside the fractal, which was the trippy part.
  - Sparks smaller than a pixel aren't drawn, and sparks have no glow.
  - The page opens on the rhombic dodecahedral space, with edges and drift off.
- 2026-12-12, night: speed, HD, and neon.
  - The goal is HD (1920×1080) at 60 fps on this machine's modest GPU, which none of the scenes reach yet drawn
    whole. So the scene is drawn into a texture at whatever size the automatic sharpness allows, then stretched to
    the screen's own pixels through a Catmull-Rom filter (`upscale.ts`). The canvas is always the screen's size;
    `[ ]` caps the drawn size at 1. Stats say what's drawn and what it's shown at.
  - Lava, faster: as the ray comes into the eye's own room, the blob copies and corners it passes near are
    gathered once (`gatherLava`), so each march step is a few distances instead of every traveller. The march
    jumps straight between their bounding balls (`lavaGap`), the gel is crossed in longer strides, and curved
    distances use the chord. Flat lava went from about 1050 to 1360 wide; curved from 680–1050 to 1050–1190.
  - Sparks are drawn down to half a screen pixel (faint in proportion below a drawn pixel), so the swarm runs
    on further. It costs some speed: about 1280 wide flat, 920–975 curved.
  - The fractal's colours are a narrow band round a slowly drifting hue, with no wrap round the wheel: the full
    wheel flickered from pixel to pixel.
  - Neon (C, fourth scene): a pillar down every axis, through the centre and out through the middle of a face.
    The glue takes the middle of a face to the middle of its partner, axis onto axis, so pillars run on from room
    to room: a hallway without end in every direction an axis points. Pulses of light stream down them, a whole
    number a room. The edges are lit too (always, in this scene). At the centre, two wireframe shapes nest and
    turn opposite ways; every 16 s each shrinks away and comes back as the next of octahedron, rhombic
    dodecahedron, icosahedron, dodecahedron, cube. Each edge's distance is exact: from the two faces x is
    furthest past, and the angle between them. Neon fades sooner than the rest, and rays stop once it has.
    - Twisting helical rails round each axis were tried first (a turn and the screw a room, so they too ran on):
      a tangle, and costly. Dropped for the pillars.
    - Speed: 1030 wide flat, 710 Poincaré, 1100 Seifert–Weber.
  - O empties the room you're in, so only its copies show: no near occlusion. Tried on real projective space: the
    one other room is the antipodal copy, seen whole and magnified (the neon's centre shape fills the view, the
    pillars fanning out from it; the fractal becomes one huge folded mass). Projective space is still off the menu.
- 2026-12-12, late: the knobs (`src/space/knobs.ts`). Everything about the scenes that can be turned while they
  play is a knob from 0 to 1 (a slider now, a MIDI controller later), mapped to the shader's real value along a
  curve where small values need fine control. All of them go to the shader as one `uKnob` array, each with a
  `K_` name. The panel on the right shows the knobs every scene has (speed, time shift, hue shift) and the
  current scene's own: the fractal's folds, pushes, growth, puff, size and colour; the swarm's count, size,
  spread, twirl and colour; the neon's pulses, sharpness, thickness, glow, shapes, edges, colour and reach.
  Lava has none of its own yet.
  - Nothing jumps: a knob glides to where it's set, most of the way in a second. V lets every knob wander round
    its setting, each at its own slow, unrelated pace. R resets this scene's knobs.
  - Speed and twirl advance clocks, so turning them changes the pace, never the place.
  - T and U still step through their presets; they now set the time-shift and hue-shift knobs.
  - `&wander` in the address starts with wandering on.
- 2026-12-12, late: the turn spaces (keys 6–9). Flat, with a cube (half turn, quarter turn) or a hexagonal prism
  (third turn, sixth turn) for a room: the sides glued straight across, the floor to the ceiling with a turn about
  the up axis, so every storey of rooms is turned from the one below. Each face in `flat.ts` now has a `screw`;
  what crosses it is slid back and turned by −screw about the face's normal, and the flat shader turns the ray's
  heading with it. Screws are only ever about the up axis, so the camera follows by its yaw.
  - The contents needed one change: a screw per axis (`uScrew` is an array), since only the up axis turns.
    Travellers on it pick up the turn as they pass, exactly as in Poincaré and Seifert–Weber.
  - `flat.test.ts` checks that each room is the same once turned by any glue (faces onto faces, corners onto
    corners), that the two glues of a pair undo each other, and that the camera's yaw turns by the screw. The
    traveller tests in `contents.test.ts` now run over all ten rooms.
  - Hantzsche–Wendt doesn't fit this model. Its three screw axes don't meet: with half-turn screws about axes all
    through the centre, two glues in a row make a plain half turn about an edge, which fixes a line. So it needs
    travellers that aren't on the room's centre axes. Left for later.
- 2026-12-13: speed on the wall's card, neon met whole, and the fold machine.
  - The card here is the wall's (RTX 5070), so `?bench=port` (`bench.ts`) times every space and scene at a fixed
    1920×1080 and sends the results to a recorder on localhost (`&scenes=neon` for one scene, `&label=` to name
    the file). Under Vulkan (Chrome's GPU compositing falls back to software there, but the GPU times are fair):
    the flat spaces' cost went with their face count, since every march step looped over every face; neon was the
    dearest scene everywhere (Poincaré 77 ms), its rays slipping between thin pillars to the fog in tiny steps.
  - Flat: where the ray leaves a room is worked out once as it comes in. Neon's pillars and the room's edges are
    met whole (`meetLines`, `segmentsOf` in `flat.ts`): exactly where the ray passes each line, a hit on the tube
    with a soft edge, and the glow summed in closed form over the ray's stretch inside the room (skipped where it
    can't show).
  - Curved: the same, in closed form (`linesOf` in `curved.ts`): along a ray, cos² (or cosh²) of its distance from
    a line goes as m + X·Cos 2s + Y·Sin 2s, so where it comes closest and where it meets a tube both come straight
    out. A cheap look in the room's map rules out lines the ray passes nowhere near, and far off in hyperbolic space,
    where a pixel spans many rooms, lines far thinner than a pixel are skipped.
  - The shapes at the centre are met whole too (`meetShapes`, `SHAPE_EDGES`): each is its solid's edges, and the
    ray's stretch through their small ball is taken as straight in the room's map. Nothing in neon is marched now.
  - Neon, GPU ms at 1920×1080, edges on (off): rhombic 33.5 → 12.4 (7.8), truncated 36.6 → 13.9 (8.5), Poincaré
    77 → 28 (16), mirrored 57 → 48 (28), Seifert–Weber 51 → 40 (25), cube 16.5 → 8.2 (5.6), hexagonal prism 21.5 →
    10.2 (6.5). Hyperbolic edges are still over the wall's 33 ms; drawing far edges as glow only is the next try.
  - `&k.<knob>=value` in the address starts a knob there; the bench takes `&spaces=` as well as `&scenes=`.
  - Pillars carry patterns, on their surface as (along, round), turned with the screw so they meet themselves
    through every wall: bands, a Truchet tree (cells split recursively) and a Kali fold, blended by the pattern
    knob, with detail, cells and flow (its own clock). Detail finer than a pixel fades to its average.
  - Edges are a knob in every scene (`edges`, `edgeThick`; E toggles it), 0 to start. In neon they're neon, lit by
    their distance from their middle only, which every room around an edge agrees on; balls fill the corners.
  - The fractal is a fold machine: each fold's stages (mirror x, y, z; sort; turns; box fold; ball fold) weighted
    0 to 1, built of balls, blocks or beams, so the classic fractals are points in one space. G steps through
    presets (coral, citadel, sponge, box and ball (since gone), spires); the knobs glide, so it's a morph. Stages that are off
    are skipped. Cost: flat 13–16 ms, curved 25–32 ms. Unfinished: the user sees black spots, most likely where the
    box and ball folds stretch space unevenly and the distance estimate breaks (overshooting, or a normal that comes
    out undefined). On hold at the user's word; neon and the spaces first.
  - User, 2026-12-13: neon and the fractal are the stars; lava and swarm no longer impress. Next: neon pillar
    shapes (thicker at the base or middle, beads, turning polygons) and more centre shapes; maybe Bermuda itself
    as the pillars' texture (drawn into a small offscreen canvas each frame, sampled with mipmaps).
  - Lava and the swarm are gone for now, at the user's word, with everything only they used: the travellers, the
    corner gel, the marched lava and its bounding balls, the see-through surfaces. Bermuda `bf6a067` has them all.
    Neon is the first scene, where the page starts; C swaps to the fractal.
  - Wandering was jumpy in neon. The worst of it: the time shift wandered, and every room further off is that
    much further back in time, so a small drift scrubbed far rooms through seconds of their time a second. The
    time and hue shifts now stay where they're put (a knob's `wander` share). And the patterns no longer pop: a
    Truchet cell splits over its own stretch of the detail knob, fading in; the Kali fold's last fold counts by the
    knob's fraction; the cells along a pillar, which follow its thickness, are two neighbouring counts mixed.
  - Wandering also cost frames: it nudged knobs set at off a little on. Box and ball folds a little on take the
    fractal from 11.1 to 17.3 ms (rhombic) and 17.2 to 30.0 (mirrored); edges a little on take neon from 5.7 to
    8.6 and 18.8 to 34.8. Blocks, beams, mirrors and sort cost next to nothing. So those three stay off while the
    rest wander (a knob's `offStays`).
  - Then, at the user's word, the edges went entirely (interesting, but distracting in a visualizer, and dear for
    what they give), and so did the box and ball folds (the dearest stages, and the likely black spots). The
    geometry that finds the edges (`segmentsOf`, `linesOf`) stays, tested, for another day; only the pillars go to
    the shader.
  - The building: a second form of the fractal, a Menger sponge loosened into architecture (`archOf`). A block, or
    four tiers stepped in as they rise (setbacks), has tunnels carved through it three to a cell, each cell split in
    three again a level down. Knobs: which ways the tunnels run (through the sides: windows; down: shafts), how
    wide (windows), squashed up and down (storeys), how many levels (the last opening by the knob's fraction), and
    each level shifted and turned against the last, drifting with the folds' drift. The architecture knob morphs
    the folds into it; at either end only one is worked out, and it stays at its end while wandering
    (`endsStay`). Presets: menger, tower, ziggurat, arcology, hive, beside the folds' coral, citadel, sponge and
    spires; G walks them all, so it morphs folds into buildings and back.
  - The live alpha on iterati.github.io (bermuda/space.html) is refreshed with every push.
- 2026-12-14: the sponge, and a page that compiles in seconds.
  - A third scene, the sponge (`spongeOf`): the whole space a Menger sponge, a cell every `Furnishing.cell`,
    centred on the room's centre. Exact across the glues of the rhombic (cells of 2), truncated (S) and cube rooms
    (2√2): their slides are whole cells and their turns quarter turns, which a test checks. The hexagonal prisms
    and the curved spaces show seams (the hyperbolic ones bend it into curved tunnels, and look lovely).
  - Openness (`K_OPEN`) is the corner block's share of its cell: a third is Menger's own; thinner, the beams
    between corners stretch to stay joined, so the holes open and every beam is still a sponge with long windows.
    (Pulling the blocks apart instead, scale past 3, turned it into a sea of floating dust.) Levels finer than a
    pixel are left out. Depth fog, a lamp at the eye fading with distance, and each level its own colour.
  - The walk (`walk.ts`, F in the sponge): down the lines through the cells' centres, open at every level, turning
    at some crossings, glancing about so side tunnels come into view.
  - Rays stop once fog leaves them under 3%, in every scene but neon; the fractal's "how far it shows" knob sets
    its fog (0.18, was 0.13), so the far specks cost less.
  - Direct3D (Chrome's default on Windows) took ~40 s to compile a program holding all three scenes, and pressing
    1 could reset the GPU. Now each scene is its own program (`sceneFragment`, built the first time it's drawn),
    normals take 4 measurements, not 6: 2–5 s. On the wall, set `chrome://flags/#use-angle` to Vulkan anyway.
  - `?clean` starts without the panels; H now hides the knob panel too.
  - The roadmap from here (post layer, solids, lattice and curvature interpolation, Bermuda ↔ Space, one UI, a
    director) is in docs/roadmap.md.
- 2026-12-14: an HDR scene picture (roadmap phase 1, step 1).
  - The scene is drawn into RGBA16F (`EXT_color_buffer_float`): linear light, not tone mapped, with the ray's
    distance in alpha, in room units. It's weighed by how much of the pixel each thing takes; what's left over
    counts as `FAR_DISTANCE` (30). The one tone map (`toneOf`, the same soft roll-off and gamma) is now in the post
    pass, `post.ts`, which took over from `upscale.ts` and keeps its Catmull-Rom filter.
  - Without float targets, or with `?ldr`, the picture is RGBA8 and the scene tone maps itself, as before. It has no
    distance (alpha is 1), so later passes that need one must do without.
  - Measured against the commit before, RTX 5070, Direct3D, headless Chrome, clock held still:
    - Drawn 1:1 (1600×900), neon, fractal and sponge in spaces 1, 3 and 5 match to within 1/255; `?ldr` matches
      exactly.
    - Upscaled (1920×1080 starts at 0.98 sharpness), edges differ a little: the filter's taps now blend linear light
      before the tone map. Mean under 0.7/255; 1–7% of values differ by more than 2.
    - SwiftShader differs in about 1% of neon's values: some neon channels are a little below nought, and the old
      `pow` of a negative was undefined (SwiftShader took its size, the GPU gave nought). Now they're held at nought.
    - GPU time at 1080p, scene and post: within 0.2 ms of before in every run. The post pass alone: 0.05 ms. Neon in
      Seifert–Weber takes 29–32 ms, before and after, over the 20 ms scene budget.
    - Programs build in at most 4.5 s, as before.
    - Vulkan: the 1:1 pictures match too, but its bench fails in headless Chrome ("shader failed"), before and
      after, so there are no Vulkan timings.
- 2026-12-14: bloom, AgX and a grade (roadmap phase 1, step 2).
  - `post.ts`: a soft threshold, then 5 half-size levels (13 taps down, weighed against fireflies on the first; a
    3×3 tent up, added level by level). Then one composite pass: Catmull-Rom upscale plus bloom, exposure, AgX,
    grade (contrast, saturation, shadow and highlight tints), chromatic aberration, vignette, grain and dither.
    Aberration takes the whole chain up to the grade three times over, for red, green and blue.
  - With an 8-bit picture (`?ldr`) there's no bloom, exposure or AgX: the scene's own roll-off, then the grade on.
  - Twelve new knobs on every scene; exposure doesn't wander, and bloom, tints, aberration, vignette and grain stay
    off when set to nought. M steps through the grades: clean, film, neon club. The knob panel now scrolls.
  - Neon's `glow` starts at 0.5 (was 1), so it doesn't double up with the bloom.
  - Measured, RTX 5070, Direct3D, headless Chrome, 1920×1080 drawn 1:1: the post passes alone 0.1–0.2 ms (budget
    1.5), with everything on. Neon in the rhombic space, fractal in Poincaré and the sponge in Seifert–Weber take no
    measurably longer than before, and their first frame (which builds the programs) came within 0.5 s of before.
- Files:
  - `space.html`: the page and its little bit of CSS
  - `src/space/lattice.ts`: the maths, pure and tested
  - `src/space/lattice.test.ts`: 9 tests
  - `src/space/shader.ts`: the raymarcher, in GLSL
  - `src/space/flat.ts`: the flat rooms, as lists of faces and corners, each face with its screw (tested in
    `flat.test.ts`)
  - `src/space/knobs.ts`: the knobs, their ranges and glide (tested in `knobs.test.ts`)
  - `src/space/post.ts`: bloom, tone map, grade and the stretch to the screen (tested in `post.test.ts`)
  - `src/space/main.ts`: the camera, keys, drag-to-look, drift and drawing
  - `vite.config.ts`: builds both pages. This is the only shared file it touches.
- What it does:
  - One rhombic dodecahedron holds a spinning ring, an orange arrow pointing along +x, a spinning green cube and
    glowing edges.
  - Its copies sit on the face-centred cubic lattice: even coordinates whose sum is a multiple of 4.
  - Twist 1, 2 or 4 turns each copy by v.y/2 steps of 360°/twist about y, where v is the copy's lattice point.
  - Because that rule is a homomorphism the turn leaves alone, each twist is a genuine flat space. The tests check
    that every copy is the same room, and that bringing the camera home changes nothing on screen.
- How it draws:
  - Each pixel's ray is marched through the copies. At every step the point is taken into its copy's own frame.
  - Steps stop at the walls, so a ray never leaps over one copy's things into the next copy's.
  - Lighting is in the room's frame, so every copy is lit the same.
  - The camera is brought home whenever it leaves the room around the origin.
- Keys:
  - 1–5: the space; 6–9: the turn spaces
  - C: what's inside
  - T: the time shift, as a share of the 80 s cycle a room
  - U: the hue shift, a share of a turn a room
  - L: passes round the sphere, 1 or 2 (Poincaré)
  - drag: look
  - W A S D: move
  - space / shift: up and down
  - F: drift
  - E: edges
  - O: empty the room you're in
  - V: let the knobs wander
  - R: reset this scene's knobs
  - `[ ]`: sharpness
  - Enter: full screen
  - H: hide the help

## The goal: a wall piece (2026-12-12)

A 1080p monitor on a wall, at 30 fps on an RTX 5070 (the card in the machine it's built on, so `?stats` here is the
real budget), running without end and rarely repeating, made to
feel alive by the same MIDI controllers Bermuda uses (X-Touch Mini, DJ2GO2). More concepts to come (toroidal
Hilbert pipes and the like), and every concept able to morph into the others. Where no honest mathematical morph
exists, fading to black is fair.

- Every concept has knobs and a presence (0: it shows nothing). A transition between two concepts is either a
  morph through states they share, or a dip: down to a state both share, swap, back up. Bermuda's `morph.ts` does
  the same (a star's n swaps inside a dip where every n draws a circle). Black is the dip every concept shares;
  a better one is preferred where it exists (an empty room, bare pillars).
- Morphs known so far:
  - flat 3-tori (rhombic dodecahedral, truncated octahedral, cube and hexagonal prism glued straight across):
    the lattice slides from one to another, and the room (the region nearer its own centre than any copy's) is
    rebuilt each frame. It never has more than 7 pairs of faces; a new face grows in from nothing, and its axis's
    travellers with it.
  - curvature: one room and gluing, with the curvature sliding (dodecahedron: Poincaré's gluing is right on the
    sphere, Seifert–Weber's in hyperbolic space). In between, the edges become seams where the view folds (a
    cone-manifold). Experimental.
  - warps: each fades from none (a torus of infinite radius, a spin of nothing), so any warp morphs in and out.
  - contents: presence knobs, and each scene's knobs read at the scene's own delayed time (a knob history), so a
    change ripples out through the copies with the time shift; with a timeline known ahead, it can ripple inward.
  - Hilbert pipes: order n + 1 can start laid along order n's path and fold out of it, so orders morph.
- Keyframes (the user's model, and Bermuda's): a keyframe is purely parametric, an aesthetically pleasing state
  that loops: its choices (space, scenes' presences), its knobs, and modulators on them whose periods divide the
  cycle (PERIOD), so it plays forever as a perfect loop. A nudge changes it and it stays a loop; nudged enough, it
  is a new keyframe, worth keeping. Two keyframes morph with both playing live, each on its own clock (as
  Bermuda's `morph.ts`). The director walks a graph of keyframes: nudges along the way, morphs or dips between.
  - Because a keyframe is a function of time (knob = base + modulators(T), a nudge a ramp from one base to the
    next, a morph a scheduled blend), the shader can work out every knob at any time T itself. So the time shift
    ripples every change through the copies exactly, with no history, and a scheduled change can ripple inward.
    Knobs are worked out once per room, at the time the ray enters it.
- Two pictures cross-dissolving is the fallback between programs that can't share a shader: twice the cost, only
  for the fade.
- Not repeating: a director (like Bermuda's walk) picks the next state from the graph of concepts and their
  morphs, avoiding recent ones; knobs wander at unrelated paces. Hands on a controller take over; the director
  picks up again after the hands have been still a while.
- `?wall` runs at the wall's pace: frames capped at 30, the sharpness aiming at 25 ms of GPU time (not 9).
- Running for months: kiosk full screen at boot, frames capped at 30, recovering from a lost WebGL context, clocks
  that wrap, nothing that grows without end.

## The aim: control, not fidelity

Not UON-style offline polish. The aim is Bermuda's level of control over a renderer of spaces that close back on
themselves:

- every quantity a knob, with a hard range, a play range, spread and glide
- modulators on the clock, macros, presets
- MIDI on the X-Touch Mini and the DJ2GO2
- decks, the walk, A/B with a fader, and morphing between two looks
- the music driving it (step 3)

Glass, neon, chrome and bloom should look good, but every one of them should be something you can turn.

The way there: a Space _look_ is data, like a Bermuda Scene, and the shader reads it from uniforms. Changing a
knob should never recompile the shader, just as in Bermuda. Space gets its own look model, with Bermuda's ideas
and Space's own types. Bermuda's pure helpers that don't depend on its Scene can be imported:

- `wave`
- the deck maths
- the walk's fades
- MIDI parsing
- the ear

Bermuda's Scene-bound motion engine is _not_ bent to fit. Unifying the two waits for step 6.

## The road

**The order changed on 2026-12-12: spaces first, knobs later.** Next comes the engine from `docs/spaces.md`:
generators in, room and gluings out, and a march that crosses faces. That's step 4's method, pulled forward.
Then the spaces, in this order:

1. ~~Poincaré, the mirrored dodecahedron, Seifert–Weber~~: done first, at the user's pick (2026-12-12), with a
   dodecahedral room built in `curved.ts`
2. the flat stars: quarter-turn, Hantzsche–Wendt, Klein. These need flat geometry in the curved engine: affine
   matrices and planes instead of the 4-vector form, or the flat lattice page extended.
3. the 3-sphere and projective space (step 1.5)
4. lens towers: a lens-shaped room, so the room shape has to come from the generators (the Dirichlet domain), not
   be built as a dodecahedron
5. Weeks: the same, with an irregular room
6. ~~the insides, first pass~~: scenes that move, shared by every space (2026-12-12): lava (see-through), swarm,
   fractal, with the time shift by depth. ~~Contents that flow through the walls~~ (2026-12-12: travellers on the
   axes, corner gel, one 80 s cycle, hue shift by distance). Next: more of the named spaces (quaternionic and
   octahedral spaces fit the same axes-and-screw model; lens spaces need their own room), then each copy its own
   universe (turn, phase varying with where the copy sits in the unrolled space)
7. the warps, as a second layer that works in any space: the torus (inside a donut) and spin. See "Two layers"
   in `docs/spaces.md`.

Steps 1–3 below (knobs, room, music) wait until there are spaces worth turning knobs in.

### 1. The look and its knobs (later)

- A `SpaceLook` type, with groups of knobs:
  - **space:** which space; its twist; curvature (−1 hyperbolic, 0 flat, +1 spherical); the room's size
  - **contents:** a list of things, each with shape, place, turn, size, spin rate and material
  - **material:** colour, glow, gloss, glass (refraction strength, a little prism split), chrome
  - **light and air:** key light direction and colour, fog density and colour, edge glow, wall shimmer
  - **camera:** drift speed, sway, field of view, tour on or off
  - **colour:** a palette (reuse Bermuda's palettes as data), colour by depth (how many walls the ray crossed)
- Knob addresses like Bermuda's (`contents[ring].spin`, `air.fog`), so modulators, macros, presets and MIDI all
  aim at the same thing.
- A small panel: knobs grouped as above, presets, a few starting looks.
- The motion layer: modulators with waves, glide and macros, written for SpaceLook, with tests.
- Morph: two looks of the _same space_ blend knob by knob (positions, colours, fog). Different spaces crossfade
  finished frames instead.
- MIDI: the X-Touch Mini's knobs on the current group, the fader for A/B, buttons for presets and twist.

### 1.5. The 3-sphere (first curved space)

The quickest way to feel a space that curves back into itself: no walls and no glue, just curvature.

- Points are 4-vectors on the unit 3-sphere. A ray is a great circle, `cos(t)·p + sin(t)·d`. Distance is an
  angle, `acos(dot(p, q))`. Motions (camera, things' turns) are 4×4 rotations.
- Place the room's things around the sphere: a ring of them along a great circle, a cluster at the opposite
  point, and a marker for "you".
- What should show:
  - with nothing in the way, the back of your own head
  - the opposite point blown up to fill the sky
  - things a quarter of the way round at their normal size
- Knobs: curvature from 0 (flat) up to 1. Make it a smooth slider if the maths allows, so you can bend a flat
  room into a sphere live. Also how far round the march goes (once, twice).
- Tests: rays stay on the sphere, a full lap comes back to the start, and the camera's frame stays orthonormal.

### 2. The room and its looks

- Faint walls: a tint or shimmer where a ray crosses a face, so you feel the glue (a knob).
- Things to put in the room:
  - something knotted or asymmetric, so each copy's turn reads at a glance
  - pipes along a curve (Hilbert, knots)
  - ribbons
  - folded fractals
- Materials: one or two glass bounces, chrome against a simple environment, emissive neon, bloom.
- The torus: toroidal coordinates turn the inside of a donut into a flat box that wraps two ways. Things drawn in
  the box become:
  - Hilbert pipes bent round the ring
  - ribbon tunnels that twist along the tube
  - the tube itself as a space to fly down forever
- Speed:
  - scale the resolution to keep the frame rate up
  - a light mode for phones
  - shadows and ambient occlusion as knobs, for machines that can afford them
- Camera: curves through the faces, and a tour that flies a loop and comes back where it started.

### 3. The music

- Reuse Bermuda's ear (`src/audio.ts`, `src/listen.ts`) by importing it, without changing it.
- The same reaction sliders as Bermuda (pump, flash, colour, drive, spin, breathe), aimed at Space knobs:
  - kick: things pulse, the edges flash
  - bass: the drift speeds up
  - mids and highs: colour and spin
- Breakdowns calm everything; drops change look, twist or space.
- Keep the K kick-by-hand key, and follow the tempo.

### 4. More flat spaces

The lattice trick (nearest lattice point gives the copy) works only when the copies sit on a lattice. A general
method is needed, and it's the one the curved spaces need too.

- Describe a space as a room (a convex polyhedron, given by its face planes) plus, for each face, the motion that
  carries it onto its partner.
- March the ray inside the room. When it leaves through a face, apply that face's motion to the ray's point and
  direction, and carry on.
- With that method, add:
  - the other rhombic dodecahedral gluings. First check which one Curved Spaces calls _the_ rhombic dodecahedral
    space, and get that one exactly.
  - the cube spaces: the 3-torus, the half-turn and quarter-turn spaces, and Hantzsche–Wendt
  - the hexagonal prism spaces: third turn and sixth turn
- Test every space the same way: each face's motion carries the face onto its partner, and a march through the
  faces agrees with the lattice method where both work.

### 5. Curved spaces with gluing

- Spherical:
  - the 3-sphere from step 1.5, now with rooms
  - the Poincaré dodecahedral space: 120 dodecahedra tile the 3-sphere and the universe is one of them
  - the octahedral and quaternionic (cube) spaces
- Hyperbolic:
  - Points live on the hyperboloid, rays are hyperbolic lines, and motions are Lorentz matrices.
  - Space: the Seifert–Weber dodecahedral space.
  - Things shrink fast with distance, so the fog and the march's step sizes need care.
- The march stays the same: step, cross a face, apply its motion. Only "move along the ray" and "distance"
  change with curvature. Keep the curvature in a small set of functions the shader swaps, which is also what the
  curvature knob drives.

### 6. Inside Bermuda, one day

- A common drawing interface, so Picture can run either renderer.
- The A/B fader crossfades finished frames between a Bermuda look and a Space look.
- Unify the motion engine, so Bermuda's walk, decks, MIDI and listening drive both.
- Only after Bermuda's own improvements, and without changing how Bermuda behaves.

## Open questions

- ~~Which gluing is Curved Spaces' rhombic dodecahedral space?~~ Answered: it's the plain 3-torus, our twist 1
  (`Flat/Torus Rhombic Dodecahedron.gen`). Twists 2 and 4 are our own. Still open: are there gluings that turn
  about the room's three-fold (corner) axes?
- How much should the copies differ: just turned, or mirrored too (spaces that can't be oriented)?
- Can curvature be a continuous knob that runs from hyperbolic through flat to spherical? The maths allows it, but
  room shapes that tile one curvature don't tile the others, so it may only work for the room's contents and
  plain spaces without gluing.
- Phone support: how far can the light mode go?
