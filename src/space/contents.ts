import { KNOB_GLSL } from './knobs'
import { ICOSAHEDRON, type Space } from './curved'
import { RHOMBIC, type FlatRoom } from './flat'
import { TONE_GLSL } from './post'

// What's in the room: the same in every space and in every copy of the room. Both renderers (shader.ts, flat;
// curvedShader.ts, curved) include CONTENTS_GLSL and ask contentsOf(q) for the distance to the nearest thing.
//
// Everything is measured in room units, where the room's inradius is √2 (the flat rhombic dodecahedron's; the
// curved shader scales its rooms to match).
//
// The room's axes: every room's faces come in opposite pairs, and the line through a pair's centres runs on into
// the next room, and the next. Every glue in these spaces is a slide along such an axis, turned about it (by that
// axis's \`screw\`) or mirrored across the wall, so a pillar down an axis runs on unbroken from room to room.
//
// Every scene is a function of time, worked out in the shader. The renderer calls atTime with the scene's time
// at the point it's asking about, before calling contentsOf: uTime less uLag seconds for every room unit
// the ray has come. So far copies show the scene as it was a moment ago, like light taking time to arrive, and a
// ray that goes round the sphere and back through here sees the room as it was, not as it is.
export type Vec3 = [number, number, number]

// the first is where the page starts (lava and the swarm were here until 2026-12-13: bermuda bf6a067 has them)
export const SCENES = [
  {
    id: 'neon',
    name: 'neon: pillars from room to room with light streaming down them, shapes turning and changing at the centre',
  },
  { id: 'fractal', name: 'fractal: folds of itself, or a building carved like a Menger sponge, slowly changing' },
  { id: 'sponge', name: 'sponge: the whole space a Menger sponge, opened up, flown through down its tunnels' },
] as const
export type SceneId = (typeof SCENES)[number]['id']

// the fractal stays this close to the room's centre, so the renderers skip it further out
export const REACH = 1.25
// the room's inradius, and the distance from its centre to the next room's along an axis. A room's axes can be
// longer: the truncated octahedron's squares are further out than its hexagons. Every axis carries its own half.
export const HALF = Math.SQRT2
export const LAP = 2 * HALF

// Everything repeats every PERIOD seconds: the pulses, the patterns' flow and the shapes all beat a whole number of
// times in it. So the time shift can be a fraction of the cycle.
export const PERIOD = 80

// the most axes a room has (the truncated octahedron's seven)
export const MAX_AXES = 7

// the fractal: shrunk by FRACTAL_SCALE, it stays inside FRACTAL_EDGE. Unshrunk, each fold pushes out by
// (1, .55, .3) and doubles, so it never gets further out than that push's length.
export const FRACTAL_SCALE = 1.7
export const FRACTAL_PUSH: Vec3 = [1, 0.55, 0.3]
export const FRACTAL_EDGE = 0.8

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v)
  return v.map((x) => x / l) as Vec3
}

// What the shader needs to know about the room: its axes, and how its glues turn.
export type Furnishing = {
  axes: Vec3[] // unit directions in the room's frame, one per pair of opposite faces
  halves: number[] // how far out each axis's faces are, in room units
  screws: number[] // how far each axis's glue turns what goes one room along it
  mirrored: boolean
  // the sponge's cell: it repeats every this many room units along x, y and z, centred on the room's centre.
  // exact: every glue slides by whole cells and turns by quarter turns, so the sponge runs on across the faces
  // unbroken. Otherwise (the hexagonal prisms' third and sixth turns, and the curved spaces, where nothing
  // scales) it shows seams at the faces
  cell: number
  exact: boolean
}
// The sponge's cell in a flat room: its glues' slides must be whole cells. The cube's are 2√2 straight along x,
// y and z, so one cell a room. The rhombic dodecahedron's are (2, 2, 0) and its turns, so cells of 2. The
// truncated octahedron's are S·(1, 1, 1) and S·(2, 0, 0) and their turns, so cells of S. The hexagonal prism's
// sides slide 2√2 out at 60°, which no cubic cell fits.
const CELLS: Record<FlatRoom['id'], { cell: number; exact: boolean }> = {
  rhombic: { cell: 2, exact: true },
  truncated: { cell: (2 * Math.SQRT2) / Math.sqrt(3), exact: true },
  'half-turn': { cell: 2 * Math.SQRT2, exact: true },
  'quarter-turn': { cell: 2 * Math.SQRT2, exact: true },
  'third-turn': { cell: 2 * Math.SQRT2, exact: false },
  'sixth-turn': { cell: 2 * Math.SQRT2, exact: false },
}
// A flat room: its axes are its pairs of faces, and its glues slide straight across, some with a turn.
export function flatFurnish(room: FlatRoom): Furnishing {
  const axes = room.faces.filter((_, i) => i % 2 === 0)
  return {
    axes: axes.map((f) => f.normal),
    halves: axes.map((f) => f.dist),
    screws: axes.map((f) => f.screw),
    mirrored: false,
    ...CELLS[room.id],
  }
}
export const FLAT_ROOM = flatFurnish(RHOMBIC)
export function furnish(space: Space): Furnishing {
  return {
    // one from each opposite pair of faces (in projective space, whose one wall faces every way, the same six)
    axes: ICOSAHEDRON.filter(
      (u, i) => ICOSAHEDRON.findIndex((v) => u[0] + v[0] === 0 && u[1] + v[1] === 0 && u[2] + v[2] === 0) > i,
    ),
    halves: [0, 1, 2, 3, 4, 5].map(() => HALF),
    screws: [0, 1, 2, 3, 4, 5].map(() => space.screw),
    mirrored: space.mirrored,
    cell: LAP,
    exact: false,
  }
}

// The neon's shapes at the centre, as their edges: octahedron, rhombic dodecahedron, icosahedron, dodecahedron,
// cube (the order they come in). Each is scaled so its faces are 1 from its centre; its edges are the pairs of
// vertices nearest each other. The shader turns and sizes them, and meets each edge whole.
const PHI = (1 + Math.sqrt(5)) / 2
const perms = (v: Vec3): Vec3[] => [v, [v[1], v[2], v[0]], [v[2], v[0], v[1]]]
const signed = (vs: Vec3[]): Vec3[] => {
  const out: Vec3[] = []
  for (const v of vs)
    for (const sx of [1, -1])
      for (const sy of [1, -1])
        for (const sz of [1, -1]) {
          const w: Vec3 = [v[0] * sx, v[1] * sy, v[2] * sz]
          if (!out.some((o) => o.every((x, i) => Math.abs(x - w[i]) < 1e-9))) out.push(w)
        }
  return out
}
const SOLIDS: { vertices: Vec3[]; normal: Vec3 }[] = [
  { vertices: signed(perms([1, 0, 0])), normal: [1, 1, 1] },
  { vertices: [...signed([[1, 1, 1]]), ...signed(perms([2, 0, 0]))], normal: [1, 1, 0] },
  { vertices: signed(perms([0, 1, PHI])), normal: [1, 1, 1] },
  { vertices: [...signed([[1, 1, 1]]), ...signed(perms([0, 1 / PHI, PHI]))], normal: [0, 1, PHI] },
  { vertices: signed([[1, 1, 1]]), normal: [1, 0, 0] },
]
export const SHAPE_EDGES: [Vec3, Vec3][][] = SOLIDS.map(({ vertices, normal }) => {
  const n = unit(normal)
  // the face facing n is as far out as the furthest vertex that way
  const inradius = Math.max(...vertices.map((v) => v[0] * n[0] + v[1] * n[1] + v[2] * n[2]))
  const vs = vertices.map((v) => v.map((x) => x / inradius) as Vec3)
  const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  let least = Infinity
  vs.forEach((a, i) => vs.forEach((b, j) => j > i && (least = Math.min(least, gap(a, b)))))
  const edges: [Vec3, Vec3][] = []
  vs.forEach((a, i) => vs.forEach((b, j) => j > i && gap(a, b) < least * 1.001 && edges.push([a, b])))
  return edges
})

const glsl = (x: number) => (Number.isInteger(x) ? `${x}.` : `${x}`)

// The shader's half. Each renderer defines the geometry it asks for (liftOf, gapOf, apartOf, screwOf). Ids, for
// the colour: 0 nothing (only a safe step), 30–30.99 the fractal (how deep it folded).
const sceneIndex = (id: SceneId) => SCENES.findIndex((s) => s.id === id)
// a renderer's fragment shader built for one scene and one kind of picture: SCENE and HDR (post.ts) defined
// straight after the version line
export const sceneFragment = (fragment: string, scene: number, hdr: boolean) =>
  fragment.replace('#version 300 es\n', `#version 300 es\n#define SCENE ${scene}\n#define HDR ${hdr ? 1 : 0}\n`)
// the distance in alpha for what's further than anything, or nothing at all, in room units
export const FAR_DISTANCE = 30
export const CONTENTS_GLSL = `
${KNOB_GLSL}
// the scene is fixed when the program is built (SCENE, defined first: sceneFragment), one program a scene, so each
// holds only its own scene's code: all three in one took Direct3D (Chrome's default on Windows) most of a minute
// to compile
const int uScene = SCENE;
#define NEON ${sceneIndex('neon')}
#define FRACTAL ${sceneIndex('fractal')}
#define SPONGE ${sceneIndex('sponge')}
uniform float uSpongeCell; // the sponge repeats every this many room units (Furnishing.cell)
uniform float uFlow, uFlowRate; // the neon patterns' clock, seconds at their flow (rooms a cycle), and its rate now
uniform float uHideHere; // 1: the room the eye is in is left empty, so only its copies show
uniform float uLag;        // seconds of delay for every room unit a ray has come
uniform vec4 uAxis[${MAX_AXES}];     // the lines through opposite faces' centres, in the room's frame, and how far out their faces are
uniform float uScrew[${MAX_AXES}]; // how far each axis's glue turns what goes one room along it
uniform float uMirror;     // 1: every wall a mirror
float gT;                  // the scene's time at the point being asked about; set by atTime
float gFoot;               // how wide a pixel is there, in room units; set by the renderer
float gAway;               // how far the ray has come, in room units; set by the renderer
uniform float uHue; // how far round the colour wheel things turn, per room unit away
uniform float uLevel; // the drawn picture's pixels per screen pixel (it's stretched to the screen)

// the geometry, from the renderer: a point of the room (room units) as a point of the space; how far apart two
// points are, as a number that grows with the distance, and that number as the distance in room units; and
// the point along axis u, out by w across it (screwOf: slide along u, then out)
vec4 liftOf(vec3 q);
float gapOf(vec4 a, vec4 b);
float apartOf(float gap);
vec4 screwOf(vec3 u, float along, vec3 w);

#define PERIOD ${glsl(PERIOD)}
#define TAU 6.28318531
#define BEAT (TAU / PERIOD) // once a cycle, in radians a second
mat2 turn2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// a frame across axis u: e1, e2 and u right-handed
mat2x3 acrossOf(vec3 u) {
  vec3 e1 = normalize(cross(u, abs(u.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  return mat2x3(e1, cross(u, e1));
}
mat2 gFoldA, gFoldB;
void atTime(float T) {
  gT = T;
  if (uScene == FRACTAL) {
    gFoldA = turn2(K_FOLD_A + .25 * K_FOLD_DRIFT * sin(T * BEAT * 2.));
    gFoldB = turn2(K_FOLD_B + .2 * K_FOLD_DRIFT * sin(T * BEAT + 1.));
  }
}

// ---- Things met whole, a room at a time ----
// Marching past thin things takes many small steps. Instead, as the ray enters each room, work out where it
// passes each one once: how far along it comes closest, and how close. That's exact in every geometry, and gives
// the hit, a soft edge and the glow around it in one go. What it meets waits in a queue, nearest first, and is drawn when the march gets that far, so
// it still sits in front of or behind the fractal as it should.
vec2 passOf(vec4 p, vec4 d, vec4 X); // from p heading d: how far along the ray it comes closest to X, and how close
float halfChord(float near, float r); // half the length of the ray inside a ball of radius r it passes near from
float fadeOf(float t);                // how much of a thing at ray distance t shows through the fog
float footOf(float t);                // a pixel's width at ray distance t, in room units
vec3 chartOf(vec4 p);                 // a point of the space in the room's map, in room units
vec4 aheadOf(vec4 p, vec4 d, float s);
vec2 aroundOf(vec4 p, vec3 u); // how far along axis u p is, and how far out from it, in room units // s room units along the ray from p heading d

vec3 paintOf(float id);
vec3 shifted(vec3 c, float away);

#define QUEUE 4
const vec3 FOG = vec3(.015, .02, .04);
float qT[QUEUE]; // where, as ray distance
vec3 qC[QUEUE];  // the light it sends, already times how much it covers
float qA[QUEUE]; // how much light from behind it stops
int qN = 0;
// each thing's distance, weighed by how much of the pixel it takes; t is the renderer's ray distance
float gDepth = 0.;
void drawNow(vec3 c, float a, float t, inout vec3 sum, inout float clear) {
  sum += clear * c;
  gDepth += clear * a * t;
  clear *= 1. - a;
}
// the nearest QUEUE wait; anything further than all of them is drawn now, a little out of order
void meet(float t, vec3 c, float a, inout vec3 sum, inout float clear) {
  if (qN == QUEUE) {
    if (t >= qT[QUEUE - 1]) { drawNow(c, a, t, sum, clear); return; }
    drawNow(qC[QUEUE - 1], qA[QUEUE - 1], qT[QUEUE - 1], sum, clear);
    qN--;
  }
  int at = qN;
  for (int i = QUEUE - 1; i > 0; i--)
    if (i <= qN && qT[i - 1] > t) { qT[i] = qT[i - 1]; qC[i] = qC[i - 1]; qA[i] = qA[i - 1]; at = i - 1; }
  qT[at] = t; qC[at] = c; qA[at] = a;
  qN++;
}
// draw what the march has reached
void reach(float t, inout vec3 sum, inout float clear) {
  for (int n = 0; n < QUEUE; n++) {
    if (qN == 0 || qT[0] > t) break;
    drawNow(qC[0], qA[0], qT[0], sum, clear);
    for (int i = 0; i < QUEUE - 1; i++) { qT[i] = qT[i + 1]; qC[i] = qC[i + 1]; qA[i] = qA[i + 1]; }
    qN--;
  }
}
// The fractal: a fold machine, seven times over. Each fold runs through stages, each weighted from off (0) to on
// (1) by a knob, so the classic fractals are points in one space and it morphs smoothly between them:
//   mirrors, one an axis (all three on: the same every way; some off: it leans, and grows spires one way)
//   the sort (an octahedral fold: all three axes alike)
//   the turns (drifting with time, so it slowly changes)
//   then grown by K_GROW and pushed out.
// What's left is measured against a ball, a block or beams (the Menger sponge's), mixed by the knobs: balls make
// coral, blocks make citadels, beams make lattices. It's kept inside FRACTAL_EDGE of the centre, a ball there.
vec2 foldsOf(vec3 q) {
  // each fold grows (by K_GROW) and pushes, so unshrunk it reaches at most |push| / (grow − 1) out: shrink it
  // by at least enough to keep that inside FRACTAL_EDGE, or it would be cut off flat there
  vec3 push = vec3(K_PUSH_X, K_PUSH_Y, K_PUSH_Z);
  float zoom = max(K_ZOOM, length(push) / (K_GROW - 1.) / ${glsl(FRACTAL_EDGE * 0.9)});
  vec3 p = q * zoom;
  vec3 mirror = vec3(K_MIRROR_X, K_MIRROR_Y, K_MIRROR_Z);
  float s = 1., trap = 1e5;
  for (int i = 0; i < 7; i++) {
    p = mix(p, abs(p), mirror);
    // a stage that's off is skipped (the same for every pixel, so it costs nothing to ask)
    if (K_SORT > 0.) {
      vec3 sorted = p;
      if (sorted.x < sorted.y) sorted.xy = sorted.yx;
      if (sorted.x < sorted.z) sorted.xz = sorted.zx;
      if (sorted.y < sorted.z) sorted.yz = sorted.zy;
      p = mix(p, sorted, K_SORT);
    }
    p.xy = gFoldA * p.xy;
    p.yz = gFoldB * p.yz;
    p = p * K_GROW - push;
    s *= K_GROW;
    trap = min(trap, dot(p, p));
  }
  // what it's built of: a ball, a block, beams
  vec3 a = abs(p);
  float ball = length(p) - K_PUFF;
  float block = max(a.x, max(a.y, a.z)) - K_PUFF * .75;
  float beams = min(max(a.x, a.y), min(max(a.y, a.z), max(a.x, a.z))) - K_PUFF * .3;
  float d = mix(mix(ball, block, K_BLOCK), beams, K_BEAMS);
  // the folds stretch distances unevenly when they're only part on: then step a little short (by how far the
  // furthest from whole is, 4w(1 − w))
  vec4 w4 = vec4(mirror, K_SORT);
  vec4 part = 4. * w4 * (1. - w4);
  d = (1. - .2 * max(max(part.x, part.y), max(part.z, part.w))) * d / s / zoom;
  d = max(d, length(q) - ${glsl(FRACTAL_EDGE)});
  // its shade, from how close the folds came: smooth, with no wrap round the wheel to flicker from pixel to pixel
  return vec2(d, 30. + clamp(sqrt(trap) * .25, 0., .99));
}

// The building: a Menger sponge, loosened. A block (or tiers of blocks, stepped in as they rise) has tunnels
// carved through it, three to a cell, each cell split in three again for the next level. Each part of that rule
// is a knob: which ways the tunnels run (through the sides: windows; down: shafts), how wide they are, how
// squashed they are up and down (storeys), how many levels (the last opening by the knob's fraction), and each
// level shifted and turned against the last, drifting with the folds' drift, which is where it turns alien.
// It's a handful of plain sums a level, cheaper than the folds. Half its width is .45, so its corners stay
// inside FRACTAL_EDGE.
vec2 archOf(vec3 q) {
  float h = .45;
  vec3 p = q / h;
  // the tiers: setback 0 is one plain block; up to 1, four, each narrower and taller than the one before
  float d = 1e5;
  for (int k = 0; k < 4; k++) {
    float fk = float(k);
    float half_ = 1. - K_SETBACK * fk * .22;
    float top = mix(1., -1. + .5 * (fk + 1.), K_SETBACK);
    vec3 b = abs(p - vec3(0, (top - 1.) * .5, 0)) - vec3(half_, (top + 1.) * .5, half_);
    d = min(d, length(max(b, 0.)) + min(max(b.x, max(b.y, b.z)), 0.));
  }
  // the carving, in a frame squashed up and down by the storeys (so its distances are divided by them)
  vec3 c = vec3(p.x, p.y * K_STOREY, p.z);
  mat2 twist = turn2(K_TWIST * .5);
  float s = 1., won = 0.;
  for (int i = 0; i < 4; i++) {
    float fi = float(i);
    if (fi >= K_LEVELS) break;
    float open = clamp(K_LEVELS - fi, 0., 1.); // the last level's tunnels open by the knob's fraction
    if (i > 0) c.xz = twist * c.xz;
    vec3 off = K_SHIFT * (vec3(.31, .17, .53) * (fi + 1.) + .2 * K_FOLD_DRIFT * sin(gT * BEAT * vec3(1, 2, 1) + fi * vec3(1.3, .7, 2.1)));
    vec3 a = mod(c * s + off, 2.) - 1.;
    s *= 3.;
    vec3 r = abs(1. - 3. * abs(a));
    // a tunnel along each axis, where the other two are both far enough out; side ones off take the windows
    // away, the ones down take the shafts away
    float side = (1. - K_HOLES_SIDE) * 3., up = (1. - K_HOLES_UP) * 3.;
    float tunnel = max(max(min(r.y, r.z) - side, min(r.x, r.y) - side), min(r.z, r.x) - up);
    float cut = (tunnel - mix(2.05, 2. - K_WINDOWS, open)) / (s * K_STOREY);
    if (cut > d) { d = cut; won = fi + 1.; }
  }
  // its shade: how high, and how deep the carving that made this surface went
  return vec2(d * h, 30. + clamp(.45 * (p.y + 1.) * .5 + .12 * won, 0., .99));
}
// the fractal: the folds, the building, or (between) both, mixed; only what shows is worked out
vec2 fractalOf(vec3 q) {
  if (K_ARCHITECTURE <= 0.) return foldsOf(q);
  if (K_ARCHITECTURE >= 1.) return archOf(q);
  vec2 a = foldsOf(q), b = archOf(q);
  return mix(a, b, K_ARCHITECTURE);
}


// ---- Neon ----
// Pillars: one down each axis, through the centre and out through the middle of a face. The glue carries the
// middle of a face to the middle of its partner, axis onto axis, so each pillar runs on from room to room without
// a break: a hallway without end in every direction an axis points. Pulses of light stream down them, a whole
// number to a room, so they too run on through the walls. The renderers meet the pillars whole (meetLines); the shapes at the centre are met whole here (meetShapes).
float neonFade(float t); // how much of the neon shows at ray distance t (the renderer's units): it fades sooner
vec3 rainbow(float h) { return clamp(abs(fract(h + vec3(0, 2. / 3., 1. / 3.)) * 6. - 3.) - 1., 0., 1.); }
// the neon's colour at a hue: lit through, a little whiter in the core
vec3 neonColour(float h) {
  vec3 c = rainbow(fract(h));
  return c * c * 2.2 + .1;
}
mat3 spin(vec3 a, float t) {
  float c = cos(t), s = sin(t);
  return mat3(c) + (1. - c) * outerProduct(a, a) + s * mat3(0, a.z, -a.y, -a.z, 0, a.x, a.y, -a.x, 0);
}
#define SHAPE_THIN .012 // the shapes' lines, room units
// the five solids' edges, each scaled so its faces are 1 from its centre (contents.ts, SHAPE_EDGES)
const vec3 SHAPE_A[${SHAPE_EDGES.flat().length}] = vec3[](${SHAPE_EDGES.flat()
  .map(([a]) => `vec3(${a.map(glsl).join(', ')})`)
  .join(', ')});
const vec3 SHAPE_B[${SHAPE_EDGES.flat().length}] = vec3[](${SHAPE_EDGES.flat()
  .map(([, b]) => `vec3(${b.map(glsl).join(', ')})`)
  .join(', ')});
const int SHAPE_AT[6] = int[](${[0, ...SHAPE_EDGES.map((_, k) => SHAPE_EDGES.slice(0, k + 1).flat().length)].join(', ')});
// At the centre, two shapes one inside the other, turning opposite ways; every sixteen seconds each shrinks away
// and comes back as the next. They lie within .56·K_SHAPES of the centre, small enough that the room's map is
// near enough flat there: so the ray's stretch through that ball is taken as straight in the map, and each edge
// is met as two straight lines meet, as the flat pillars are (shader.ts, meetLines). The ray comes in to the room
// at ray distance t0 (the renderer's units, unit of them to a room unit) and crosses len room units of it.
void meetShapes(vec4 p, vec4 d, float len, float t0, float unit, inout vec3 sum, inout float clear, inout vec3 glow) {
  if (K_SHAPES < .01) return;
  float ballR = .56 * K_SHAPES;
  vec2 c = passOf(p, d, liftOf(vec3(0)));
  if (c.y >= ballR) return;
  float h = halfChord(c.y, ballR);
  float s0 = max(c.x - h, 0.), s1 = min(c.x + h, len);
  if (s1 <= s0) return;
  vec3 m0 = chartOf(aheadOf(p, d, s0)), m1 = chartOf(aheadOf(p, d, s1));
  float L = length(m1 - m0);
  if (L < 1e-6) return;
  vec3 v = (m1 - m0) / L;
  float scale = (s1 - s0) / L; // room units along the ray for each along the straight stretch
  float T = uTime - uLag * (t0 / unit + s0);
  float at = T / PERIOD * 5.;
  int slot = int(floor(at));
  float f = fract(at), grow = smoothstep(0., .2, f) * smoothstep(1., .8, f);
  if (grow < .01) return;
  float hue0 = T / PERIOD * 2. + K_NEON_HUE;
  for (int k = 0; k < 2; k++) {
    int shape = (slot + 2 * k) % 5;
    mat3 M = k == 0 ? spin(normalize(vec3(1, 2, 3)), BEAT * 3. * T) : spin(normalize(vec3(-2, 1, 1)), -BEAT * 5. * T);
    float r = (k == 0 ? .28 : .16) * grow * K_SHAPES;
    vec3 col = neonColour(hue0 + float(k) * .5);
    for (int e = SHAPE_AT[shape]; e < SHAPE_AT[shape + 1]; e++) {
      vec3 a = M * SHAPE_A[e] * r, b = M * SHAPE_B[e] * r;
      float segL = length(b - a);
      vec3 w = (b - a) / segL, m = m0 - a;
      float vw = dot(v, w), mw = dot(m, w);
      vec3 vp = v - w * vw, mp = m - w * mw;
      float aa = dot(vp, vp);
      if (aa < 1e-8) continue;
      float bb = dot(mp, vp), sc = -bb / aa;
      float dd = sqrt(max(dot(mp, mp) - bb * bb / aa, 0.));
      float tc = t0 + (s0 + clamp(sc, 0., L) * scale) * unit;
      float fade = neonFade(tc);
      if (fade < .02) continue;
      // the glow, a little: the edges lie close together
      float g = SHAPE_THIN + .03, kk = sqrt(g * g + dd * dd), ra = sqrt(aa);
      float rc = mw + vw * sc;
      float sumG = g * g * (atan(ra * (L - sc) / kk) + atan(ra * sc / kk)) / (ra * kk);
      sumG *= smoothstep(-4. * g, 0., rc) * smoothstep(segL + 4. * g, segL, rc);
      glow += clear * fade * K_GLOW * .1 * sumG * col;
      // the hit
      float foot = footOf(tc);
      if (dd >= SHAPE_THIN + .5 * foot) continue;
      float s = dd < SHAPE_THIN ? sc - sqrt((SHAPE_THIN * SHAPE_THIN - dd * dd) / aa) : sc;
      if (s < 0. || s >= L) continue;
      float r_ = mw + vw * s;
      if (r_ < 0. || r_ > segL) continue;
      float t = t0 + (s0 + s * scale) * unit;
      foot = footOf(t);
      float cover = clamp((SHAPE_THIN - dd) / foot + .5, 0., 1.) * min(1., 2. * SHAPE_THIN / foot);
      fade = neonFade(t);
      meet(t, cover * mix(FOG, shifted(col, t / unit), fade), cover, sum, clear);
    }
  }
}

// ---- The neon's patterns ----
// A pillar's surface as uv: x along it (a room is 1, from its centre), y round it (a turn is 1), turned with the
// screw so a copy's surface lines up with the next room's. Every pattern repeats a whole number of times in each,
// so it meets itself through every wall. Each returns (how lit, 0 to 1; a shift of hue). px is a pixel's size in
// cells: detail finer than a pixel fades to its average, so far pillars are calm, not noise.
float hash2(vec2 c) { return fract(sin(dot(c, vec2(127.1, 311.7))) * 43758.5453); }
// rings along the pillar, as before
vec2 bandsOf(vec2 g, float px) {
  float f = .5 + .5 * cos(TAU * g.x);
  return vec2(mix(f * f, .4, smoothstep(.2, .6, px)), g.x * .02);
}
// a Truchet tree: cells of quarter-circle arcs, some split in four, and some of those again (detail: how deep).
// Which cells split is fixed; each splits over its own short stretch of the detail knob, the split tiles fading in
// over the whole ones, so turning it (or letting it wander) never pops. The flow moves them along.
vec2 truchetTile(vec2 g, vec2 cells, float px, float level) {
  vec2 c = mod(floor(g), cells);
  vec2 f = fract(g) - .5;
  if (hash2(c + 7.3 + level) > .5) f.x = -f.x;
  float d = min(abs(length(f - .5) - .5), abs(length(f + .5) - .5));
  float w = .13, aa = max(px, .02);
  float lit = 1. - smoothstep(w - aa, w + aa, d);
  return vec2(mix(lit, .35, smoothstep(.15, .5, px)), level * .13 + hash2(c) * .06);
}
vec2 truchetOf(vec2 g, vec2 cells, float px) {
  vec2 m = truchetTile(g, cells, px, 0.), last = m;
  float shown = 1.; // how much of the level reached so far shows
  for (int i = 0; i < 4; i++) {
    float h = hash2(mod(floor(g), cells) + float(i) * 31.7);
    if (h >= .55) break; // this cell stays whole
    // its own point on the knob, somewhere in [i, i + .7], and from there .3 to grow in; too fine to see, it doesn't
    shown *= clamp((K_DETAIL - float(i) - h / .55 * .7) / .3, 0., 1.) * smoothstep(.15, .08, px);
    if (shown <= 0.) break;
    g *= 2.; cells *= 2.; px *= 2.;
    vec2 next = truchetTile(g, cells, px, float(i + 1));
    m += shown * (next - last);
    last = next;
  }
  return m;
}
// a Kali fold: each cell folded into itself again and again (detail: how many times), the fold's centre drifting
// once and twice a cycle; lit where the fold's orbit comes close to the axes
vec2 kaliOf(vec2 g, float px, float T) {
  vec2 p = abs(fract(g) * 2. - 1.); // a triangle wave: whole cells, mirrored, so no seams
  vec2 c = vec2(.62 + .16 * sin(T * BEAT * 2.), .52 + .16 * cos(T * BEAT));
  float trap = 1e5, acc = 0., n = K_DETAIL + 2.;
  for (int i = 0; i < 7; i++) {
    if (float(i) >= n) break;
    p = abs(p) / max(dot(p, p), .02) - c;
    // the last fold counts by the knob's fraction, so turning it never pops
    float w = clamp(n - float(i), 0., 1.);
    trap = mix(trap, min(trap, min(abs(p.x), abs(p.y))), w);
    acc += length(p) * w;
  }
  float lit = exp(-trap * 9.);
  return vec2(mix(lit, .3, smoothstep(.08, .3, px)), acc * .03);
}
vec2 patternOf(int k, vec2 uv, vec2 cells, float px, float T) {
  vec2 g = uv * cells;
  if (k == 0) return bandsOf(g, px);
  if (k == 1) return truchetOf(g, cells, px);
  return kaliOf(g, px, T);
}
// the pattern (k, and k + 1 by kf) at cells, and at one more cell along by af
vec2 patternsOf(float k, float kf, vec2 uv, vec2 cells, float af, float px, float T) {
  vec2 m = patternOf(int(k), uv, cells, px, T);
  if (kf > .001) m = mix(m, patternOf(int(k) + 1, uv, cells, px, T), kf);
  if (af > .001) {
    vec2 more = cells + vec2(1, 0);
    vec2 m2 = patternOf(int(k), uv, more, px, T);
    if (kf > .001) m2 = mix(m2, patternOf(int(k) + 1, uv, more, px, T), kf);
    m = mix(m, m2, af);
  }
  return m;
}
// A pillar's colour where the ray meets it: along (room units from the centre, half_ to the face), round (radians),
// its axis, its radius, a pixel's size there, the time there and the flow's clock there.
vec3 pillarColour(float along, float round_, int axis, float R, float foot, float T, float F) {
  float half_ = uAxis[axis].w;
  vec2 uv = vec2(along / (2. * half_) + F / PERIOD, (round_ - uScrew[axis] * along / (2. * half_)) / TAU);
  // cells round, and as many along a room as keeps them about square (two neighbouring counts mixed, so a turn
  // of the knob never jumps)
  float n = floor(K_CELLS), nf = fract(K_CELLS);
  float aspect = 2. * half_ / (TAU * R);
  float px = foot / (TAU * R) * n;
  float k = floor(K_PATTERN), kf = fract(K_PATTERN);
  // the count along follows the thickness, so it too is two neighbouring counts mixed: as the thickness wanders,
  // cells never pop in or out. Round, the count is the cells knob's own (n, and n + 1 by its fraction).
  float al = max(1., n * aspect), al2 = max(1., (n + 1.) * aspect);
  vec2 m = patternsOf(k, kf, uv, vec2(floor(al), n), fract(al), px, T);
  if (nf > .001) m = mix(m, patternsOf(k, kf, uv, vec2(floor(al2), n + 1.), fract(al2), px * (n + 1.) / n, T), nf);
  // the colour runs down the pillar as before, a whole number of times a room; pulses stream along it
  float a = along / (2. * half_);
  float h0 = float(axis) * .17 + T / PERIOD + K_NEON_HUE;
  vec3 c = mix(rainbow(fract(floor(K_NEON_RUN) * a + h0 + m.y)), rainbow(fract(ceil(K_NEON_RUN) * a + h0 + m.y)), fract(K_NEON_RUN));
  float pn = floor(K_PULSES), go = T / PERIOD * 24.;
  float wave = mix(.5 + .5 * cos(TAU * (pn * a - go)), .5 + .5 * cos(TAU * ((pn + 1.) * a - go)), fract(K_PULSES));
  float bright = .35 + 1.4 * pow(wave, K_PULSE_SHARP);
  return (c * c * 2.2 + .1) * bright * (.12 + 1.1 * m.x);
}
// a pillar's colour without its pattern or pulses, for its glow
vec3 pillarHue(float along, int axis, float T) {
  float a = along / (2. * uAxis[axis].w);
  vec3 c = rainbow(fract(K_NEON_RUN * a + float(axis) * .17 + T / PERIOD + K_NEON_HUE));
  return c * c * 2.2 + .1;
}
// The sponge: a Menger sponge filling all of space, a cell every uSpongeCell, its centres on the room's centre
// and the lattice through it. Each level folds the point into one of the 20 smaller blocks the cell keeps (abs,
// then sorted so x ≥ y ≥ z): a corner, or the beam along z between two corners. The corners are K_OPEN across
// (as a share of the cell); at a third that's Menger's own sponge, every block a cube. Thinner, the beams between
// the corners stretch to keep them joined: the holes open wide, and every beam is still a sponge, its own holes
// drawn out into long windows. The lines through the cells' centres along x, y and z stay open at every level,
// which is where the walk flies. A level is left out once its blocks are thinner than a pixel (it would only
// shimmer), and the last comes in by the levels knob's fraction, so nothing pops.
float cubeOf(vec3 p) {
  vec3 b = abs(p) - 1.;
  return length(max(b, 0.)) + min(max(b.x, max(b.y, b.z)), 0.);
}
vec2 spongeOf(vec3 q) {
  float h = .5 * uSpongeCell;
  vec3 p = (mod(q + h, 2. * h) - h) / h;
  float c = K_OPEN, L = 1. - 2. * c; // a corner's half-size, and a beam's half-length, as shares of the block's
  float k = 1., n = K_SPONGE_LEVELS;
  // no finer than a pixel: the levels whose corners would be under two pixels across are left out
  n = min(n, log(max(gFoot, 1e-6) / (2. * h)) / log(c));
  float d = cubeOf(p);
  // which level carved the face it's near: each level's block lies inside the last, so the levels' distances only
  // grow; the coarsest that reaches (nearly) the most is the one whose face this is
  float won = 0., scale = 1.;
  for (int i = 0; i < 5; i++) {
    float fi = float(i);
    if (fi >= n) break;
    p = abs(p);
    if (p.x < p.y) p.xy = p.yx;
    if (p.x < p.z) p.xz = p.zx;
    if (p.y < p.z) p.yz = p.zy;
    p.xy = (p.xy - (1. - c)) / c;
    // the corner, or the beam along z, whichever block it's nearer
    p.z = p.z > L ? (p.z - (1. - c)) / c : p.z / L;
    k /= c; // the beam is stretched along z, so 1/c is the most it's scaled by: the distance stays safe
    scale *= c;
    float di = mix(d, cubeOf(p) / k, clamp(n - fi, 0., 1.));
    if (di > d + .03 * scale) won = fi + 1.;
    d = max(d, di);
  }
  return vec2(d * h, 40. + clamp(won * .19, 0., .99));
}
// only the fractal and the sponge are marched; the neon is all met whole
#if SCENE == SPONGE
vec2 contentsOf(vec3 q) { return spongeOf(q); }
#elif SCENE == NEON
vec2 contentsOf(vec3 q) { return vec2(1e5, 0.); } // never asked: the neon is all met whole
#else
vec2 contentsOf(vec3 q) { return fractalOf(q); }
#endif

${TONE_GLSL}
// what the scene writes, once the ray is done: its light and, as the picture can hold them (post.ts), either that
// light as it is with the ray's distance in alpha, or tone mapped. unit: the renderer's ray distance to a room unit.
vec4 sceneOut(vec3 colour, float clear, float unit) {
#if HDR
  float dist = min(gDepth / unit + clear * ${glsl(FAR_DISTANCE)}, ${glsl(FAR_DISTANCE)});
  return vec4(max(colour, 0.), dist);
#else
  return vec4(toneOf(colour), 1);
#endif
}

vec3 hue(float x) { return .55 + .45 * cos(6.2832 * x + vec3(0, 2.1, 4.2)); }
vec3 paintOf(float id) {
  // the sponge: each level its own colour, so the recursion reads as you look further in
  if (id >= 40.) return mix(hue(K_SPONGE_HUE + K_SPONGE_BAND * fract(id) * 5. + uTime / PERIOD), vec3(.95, .9, .8), .15);
  return mix(hue(K_FRACTAL_HUE + K_FRACTAL_BAND * fract(id) + uTime / PERIOD), vec3(.95, .9, .8), .3);    // the fractal: a narrow band, drifting
}
// the colour turned round the wheel (about grey) by uHue for every room unit away: far copies drift through hues
vec3 shifted(vec3 c, float away) {
  float a = TAU * uHue * away;
  vec3 k = vec3(.57735);
  return c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1. - cos(a));
}
// a thing's colour where the ray is now
vec3 tinted(float id) { return shifted(paintOf(id), gAway); }
`
