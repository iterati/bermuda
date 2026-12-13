import { KNOB_GLSL } from './knobs'
import { C, S, ICOSAHEDRON, O, cornersOf, distance, type K, type Space, type Vec4 } from './curved'
import { RHOMBIC, type FlatRoom } from './flat'

// What's in the room: the same in every space and in every copy of the room. Both renderers (shader.ts, flat;
// curvedShader.ts, curved) include CONTENTS_GLSL and ask contentsOf(q) for the distance to the nearest thing.
//
// Everything is measured in room units, where the room's inradius is √2 (the flat rhombic dodecahedron's; the
// curved shader scales its rooms to match).
//
// Things that cross walls. Every room's faces come in opposite pairs, and the line through a pair's centres runs
// on into the next room, and the next: one of the room's six axes. Every glue in these spaces is a slide along
// such an axis, turned about it (by that axis's `screw`) or mirrored across the wall. So a thing that travels along an axis,
// placed by that same slide and turn, comes out of one wall exactly where the glue says it goes in at the other.
// While it's within its own size of a wall, the room draws it twice: its own copy, and the copy the glue carries
// in from the far side. Each one stays far enough from every other face that no third copy is ever needed
// (contents.test.ts checks it in every space).
//
// The room's corners are corners of the whole tiling, shared by every room that meets there. Gel measured by the
// true distance to the room's own corners therefore matches up in every room around a corner, whatever the glues do.
//
// Every scene is a function of time, worked out in the shader. The renderer calls atTime with the scene's time
// at the point it's asking about, before calling contentsOf: uTime less uLag seconds for every room unit
// the ray has come. So far copies show the scene as it was a moment ago, like light taking time to arrive, and a
// ray that goes round the sphere and back through here sees the room as it was, not as it is.
export type Vec3 = [number, number, number]

export const SCENES = [
  { id: 'lava', name: 'lava: gel that streams through the walls, and breathes in the corners' },
  { id: 'swarm', name: 'swarm: sparks streaming through the walls, turned by each wall as they pass' },
  { id: 'fractal', name: 'fractal: folds of itself, slowly changing' },
  {
    id: 'neon',
    name: 'neon: pillars from room to room with light streaming down them, the edges lit, shapes turning and changing at the centre',
  },
] as const
export type SceneId = (typeof SCENES)[number]['id']

// the fractal stays this close to the room's centre, so the renderers skip it further out
export const REACH = 1.25
// the room's inradius, and the distance from its centre to the next room's along an axis. A room's axes can be
// longer: the truncated octahedron's squares are further out than its hexagons. Every axis carries its own half.
export const HALF = Math.SQRT2
export const LAP = 2 * HALF

// a fixed scatter of numbers in [0, 1), the same every time
const rand = (i: number, salt: number) => {
  const x = Math.sin(i * 12.9898 + salt * 78.233) * 43758.5453
  return x - Math.floor(x)
}

// Everything repeats every PERIOD seconds: each traveller goes a whole, even number of rooms along its axis and a
// whole number of times round it (net of the turns the glues give it) in that time, and everything else beats a
// whole number of times. So the time shift (T) can be a fraction of the cycle.
export const PERIOD = 80
const TAU = 2 * Math.PI

// A traveller: on axis `axis`, `offset` from it, at angle `turn` about it and `at` along it at time 0. Each cycle it
// goes `laps` rooms along (even, so it's back where it started even between mirrors) and `turns` times round.
// Its size, and its colour (`tint`, 0 to 1).
export type Traveller = {
  axis: number
  offset: number
  turn: number
  at: number
  laps: number
  turns: number
  size: number
  tint: number
}

// the swarm's sparks: sparse, so you can see a long way between them
export const MOTES_PER_AXIS = 4
export const MOTE = 0.04 // the biggest spark's radius
export const MOTE_OFFSET = 0.6 // the furthest a spark's path runs from its axis
// a spark is drawn only while it is at least a pixel across, so with its soft edge it never reaches further than this
export const MOTE_FAR = 0.15
// the most axes a room has (the truncated octahedron's seven); a room with fewer uses the first travellers
export const MAX_AXES = 7
export const MOTES: Traveller[] = Array.from({ length: MAX_AXES * MOTES_PER_AXIS }, (_, i) => ({
  axis: Math.floor(i / MOTES_PER_AXIS),
  offset: 0.08 + (MOTE_OFFSET - 0.08) * rand(i, 1),
  turn: 2 * Math.PI * rand(i, 2),
  at: LAP * rand(i, 3),
  laps: (rand(i, 4) < 0.5 ? -1 : 1) * 2 * (2 + Math.floor(4 * rand(i, 5))),
  turns: Math.floor(11 * rand(i, 6)) - 5,
  size: MOTE * (0.55 + 0.45 * rand(i, 7)),
  tint: rand(i, 8),
}))

// the lava: two blobs to an axis, slow, melting together wherever they meet (most often near the centre)
export const BLOB_OFFSET = 0.25
export const MELT = 0.3
export const BLOBS_PER_AXIS = 2
export const BLOBS: Traveller[] = Array.from({ length: MAX_AXES * BLOBS_PER_AXIS }, (_, i) => ({
  axis: i >> 1,
  offset: i & 1 ? 0.12 + 0.13 * rand(i, 11) : 0.04 * rand(i, 11),
  turn: 2 * Math.PI * rand(i, 12),
  at: LAP * rand(i, 13),
  laps: (rand(i, 14) < 0.5 ? -1 : 1) * 2 * (1 + Math.floor(2 * rand(i, 15))),
  turns: Math.floor(5 * rand(i, 16)) - 2,
  size: 0.17 + 0.08 * rand(i, 17),
  tint: rand(i, 18),
}))
export const BLOB_SIZE = Math.max(...BLOBS.map((b) => b.size))
// the gel in the corners: its size, as a share of the room's edge, breathes by BREATHE either way
export const CORNER_SHARE = 0.2
export const MAX_CORNERS = 24
export const BREATHE = 0.3

// the fractal: shrunk by FRACTAL_SCALE, it stays inside FRACTAL_EDGE. Unshrunk, each fold pushes out by
// (1, .55, .3) and doubles, so it never gets further out than that push's length.
export const FRACTAL_SCALE = 1.7
export const FRACTAL_PUSH: Vec3 = [1, 0.55, 0.3]
export const FRACTAL_EDGE = 0.8

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v)
  return v.map((x) => x / l) as Vec3
}

// What the shader needs to know about the room: its axes, how its glues turn, and its corners.
export type Furnishing = {
  axes: Vec3[] // unit directions in the room's frame, one per pair of opposite faces
  halves: number[] // how far out each axis's faces are, in room units
  widths: number[] // how far out from each axis its travellers may go, as a share of their own offsets
  screws: number[] // how far each axis's glue turns what goes one room along it
  mirrored: boolean
  corners: Vec4[] // as points of the space (flat: x, y, z, 1)
  cornersAt: Vec3[] // and in the room's map, in room units
  cornerSize: number // in room units
  cornerFrom: number // how far the nearest corner is from the centre, in room units
}
// A flat room: its axes are its pairs of faces, and its glues slide straight across, some with a turn. Along an axis u reaching h
// out, a thing r across, c from the axis, stays clear of another face (n, d) while d − h·|u·n| − c·|n across u| ≥ r;
// where that leaves too little room (the truncated octahedron's squares), the axis's travellers keep closer in.
export function flatFurnish(room: FlatRoom): Furnishing {
  const axes = room.faces.filter((_, i) => i % 2 === 0)
  const widest = (u: Vec3, h: number, r: number) =>
    Math.min(
      ...room.faces
        .map((g) => [g.dist, Math.abs(u[0] * g.normal[0] + u[1] * g.normal[1] + u[2] * g.normal[2])])
        .filter(([, along]) => along < 0.99)
        .map(([d, along]) => (d - h * along - r) / Math.sqrt(1 - along * along)),
    )
  return {
    axes: axes.map((f) => f.normal),
    halves: axes.map((f) => f.dist),
    widths: axes.map((f) =>
      Math.min(
        1,
        widest(f.normal, f.dist, MOTE_FAR + 0.02) / MOTE_OFFSET,
        widest(f.normal, f.dist, BLOB_SIZE + MELT / 4 + 0.01) / BLOB_OFFSET,
      ),
    ),
    screws: axes.map((f) => f.screw),
    mirrored: false,
    corners: room.corners.map((c) => [...c, 1] as Vec4),
    cornersAt: room.corners,
    cornerSize: CORNER_SHARE * room.edge,
    cornerFrom: Math.min(...room.corners.map((c) => Math.hypot(...c))),
  }
}
export const FLAT_ROOM = flatFurnish(RHOMBIC)
export function furnish(space: Space): Furnishing {
  const size = space.inradius / Math.SQRT2
  // projective space's room is a ball, with no corners
  const corners = space.id === 'projective' ? [] : cornersOf(space.inradius, space.k).map((c) => c.at)
  let edge = Infinity
  for (const a of corners) for (const b of corners) if (a !== b) edge = Math.min(edge, distance(a, b, space.k))
  return {
    // one from each opposite pair of faces
    // one from each opposite pair of faces (in projective space, whose one wall faces every way, the same six)
    axes: ICOSAHEDRON.filter(
      (u, i) => ICOSAHEDRON.findIndex((v) => u[0] + v[0] === 0 && u[1] + v[1] === 0 && u[2] + v[2] === 0) > i,
    ),
    halves: [0, 1, 2, 3, 4, 5].map(() => HALF),
    widths: [0, 1, 2, 3, 4, 5].map(() => 1),
    screws: [0, 1, 2, 3, 4, 5].map(() => space.screw),
    mirrored: space.mirrored,
    corners,
    cornerSize: corners.length ? (CORNER_SHARE * edge) / size : 0,
    cornerFrom: corners.length ? Math.min(...corners.map((c) => distance(c, O, space.k))) / size : 1e5,
    // the room's map: the direction from O, at the true distance
    cornersAt: corners.map((c) => {
      const r = distance(c, O, space.k) / size
      const l = Math.hypot(c[0], c[1], c[2])
      return [c[0], c[1], c[2]].map((x) => (x / l) * r) as Vec3
    }),
  }
}

// Where traveller t is along its axis and how far round, at time `time`, before it's brought into the room: its
// speed is laps rooms a cycle, and its spin makes up the turns the glues take off on the way, plus whole turns of its
// own. The shader does the same (travellerAt).
export const travellerAt = (t: Traveller, time: number, screw: number, half = HALF): [number, number] => [
  t.at + ((t.laps * 2 * half) / PERIOD) * time,
  t.turn + ((TAU * t.turns + t.laps * screw) / PERIOD) * time,
]

// Where a traveller is, in the room: `at` along axis u and `turn` round it, `offset` out. Returns its own copy,
// and the copy through the wall it's within `reach` of, if any, each as (along, turn). The shader does the same.
export function copiesOf(at: number, turn: number, screw: number, mirrored: boolean, reach: number, half = HALF) {
  const lap = 2 * half
  const out: [number, number][] = []
  if (mirrored) {
    // back and forth between the two mirrors, and its reflection in the nearer one
    const b = (((at + half) % (2 * lap)) + 2 * lap) % (2 * lap)
    const a = b < lap ? b - half : 2 * lap - half - b
    out.push([a, turn])
    if (a > half - reach) out.push([lap - a, turn])
    else if (a < reach - half) out.push([-lap - a, turn])
  } else {
    // round to this room's stretch of the axis, undoing a slide and a turn for each room passed
    const j = Math.floor(at / lap + 0.5)
    const a = at - j * lap
    const t = turn - j * screw
    out.push([a, t])
    if (a > half - reach) out.push([a - lap, t - screw])
    else if (a < reach - half) out.push([a + lap, t + screw])
  }
  return out
}

// a frame across the axis u: e1, e2 and u right-handed (the shader makes the same)
export function across(u: Vec3): [Vec3, Vec3] {
  const other: Vec3 = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const e1 = unit([
    u[1] * other[2] - u[2] * other[1],
    u[2] * other[0] - u[0] * other[2],
    u[0] * other[1] - u[1] * other[0],
  ])
  const e2: Vec3 = [u[1] * e1[2] - u[2] * e1[1], u[2] * e1[0] - u[0] * e1[2], u[0] * e1[1] - u[1] * e1[0]]
  return [e1, e2]
}

// The point `along` room units along axis u, and w out from it (w across u), in a space of curvature k whose room
// units are `size` long: slide along u from O, then out along w. Flat (k = 0): u·along + w.
export function pointOf(u: Vec3, along: number, w: Vec3, size: number, k: K | 0): Vec4 {
  if (k === 0) return [u[0] * along + w[0], u[1] * along + w[1], u[2] * along + w[2], 1]
  const h = Math.hypot(...w) * size
  const a = along * size
  const sh = h > 1e-12 ? S(h, k) / (h / size) : size
  return [0, 1, 2].map((i) => w[i] * sh + u[i] * S(a, k) * C(h, k)).concat(C(a, k) * C(h, k)) as Vec4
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
const vec4s = (xs: number[][]) => xs.map((x) => `vec4(${x.map(glsl).join(', ')})`).join(', ')
// a traveller's numbers, as two vec4s: (offset, turn, at, laps) and (turns, size, tint, axis)
const packA = (ts: Traveller[]) => vec4s(ts.map((t) => [t.offset, t.turn, t.at, t.laps]))
const packB = (ts: Traveller[]) => vec4s(ts.map((t) => [t.turns, t.size, t.tint, t.axis]))

// The shader's half. Each renderer defines the geometry it asks for (liftOf, gapOf, apartOf, screwOf). Ids, for
// the colour: 0 nothing (only a safe step), 4 the room's edges (drawn by each renderer), 8–8.99 lava (the fraction
// is its heat), 10–10.99 the gel in the corners, 20–20.99 sparks (the fraction is the hue), 30–30.99 the fractal
// (how deep it folded).
export const CONTENTS_GLSL = `
${KNOB_GLSL}
uniform int uScene;
uniform float uTwirl; // the swarm's twirl clock, seconds: turned by its knob, so a turn of the knob never jumps
uniform float uFlow, uFlowRate; // the neon patterns' clock, seconds at their flow (rooms a cycle), and its rate now
uniform float uHideHere; // 1: the room the eye is in is left empty, so only its copies show
uniform float uLag;        // seconds of delay for every room unit a ray has come
uniform float uWidth[${MAX_AXES}]; // how far out each axis's travellers may go, as a share of their offsets
uniform vec4 uAxis[${MAX_AXES}];     // the lines through opposite faces' centres, in the room's frame, and how far out their faces are
uniform float uScrew[${MAX_AXES}]; // how far each axis's glue turns what goes one room along it
uniform float uMirror;     // 1: every wall a mirror
uniform vec4 uCorner[${MAX_CORNERS}];  // the room's corners, as points of the space
uniform vec3 uCornerAt[${MAX_CORNERS}]; // and in the room's map, in room units
uniform int uCorners;
uniform float uCornerSize; // the corner gel's size, in room units
uniform int uTravellers;    // how many travellers the scene has (MOTES or BLOBS); a uniform, so the loops stay loops
uniform float uCornerFrom; // how far the nearest corner is from the centre, in room units
float gT;                  // the scene's time at the point being asked about; set by atTime
float gFoot;               // how wide a pixel is there, in room units; set by the renderer
float gAway;               // how far the ray has come, in room units; set by the renderer
uniform float uHue;
uniform float uLevel; // the drawn picture's pixels per screen pixel (it's stretched to the screen)        // how far round the colour wheel things turn, per room unit away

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
const vec4 MOTE_A[${MOTES.length}] = vec4[](${packA(MOTES)});
const vec4 MOTE_B[${MOTES.length}] = vec4[](${packB(MOTES)});
const vec4 BLOB_A[${BLOBS.length}] = vec4[](${packA(BLOBS)});
const vec4 BLOB_B[${BLOBS.length}] = vec4[](${packB(BLOBS)});

// a soft minimum, so blobs melt together where they meet; their heats mix where they melt
void melt(inout float d, inout float heat, float e, float eHeat, float k) {
  float h = clamp(.5 + .5 * (e - d) / k, 0., 1.);
  d = mix(e, d, h) - k * h * (1. - h);
  heat = mix(eHeat, heat, h);
}
mat2 turn2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// how far q is from axis u (in the room's map: only good enough to skip an axis's travellers)
float offAxis(vec3 q, vec3 u) { return length(q - u * dot(q, u)); }

// Where along its axis a traveller is in this room, and how far round: (along, turn) for its own copy and, while
// it's within reach of a wall, for the copy the wall's glue carries in from the far side (along is 1e5 when
// there's none). contents.ts, copiesOf, does the same. Cheap: no trigonometry, so far travellers can be skipped
// before they're placed.
vec4 alongOf(float at, float turn, float reach, float half_, float screw) {
  float lap = 2. * half_;
  float a, a1 = 1e5, t1 = turn;
  if (uMirror > .5) {
    float b = mod(at + half_, 2. * lap);
    a = b < lap ? b - half_ : 2. * lap - half_ - b;
    if (a > half_ - reach) a1 = lap - a;
    else if (a < reach - half_) a1 = -lap - a;
  } else {
    float j = floor(at / lap + .5);
    a = at - j * lap;
    turn -= j * screw;
    t1 = turn;
    if (a > half_ - reach) { a1 = a - lap; t1 = turn - screw; }
    else if (a < reach - half_) { a1 = a + lap; t1 = turn + screw; }
  }
  return vec4(a, turn, a1, t1);
}
// a frame across axis u: e1, e2 and u right-handed (contents.ts, across)
mat2x3 acrossOf(vec3 u) {
  vec3 e1 = normalize(cross(u, abs(u.y) < .9 ? vec3(0, 1, 0) : vec3(1, 0, 0)));
  return mat2x3(e1, cross(u, e1));
}
// the traveller's place, \`along\` its axis and \`offset\` out at \`turn\`
vec4 placeOf(vec3 u, mat2x3 e, float along, float turn, float offset) {
  return screwOf(u, along, e * (offset * vec2(cos(turn), sin(turn))));
}
// where a traveller is along its axis and round it at time T, brought into the room (travellerAt, then alongOf)
vec4 travellerAt(vec4 A, vec4 B, float T, float W, float reach, float half_) {
  // the screw goes with the slide, so that's on the slide's clock; its own turning (B.x turns a cycle) on W's
  float screw = uScrew[int(B.w)];
  return alongOf(A.z + A.w * 2. * half_ / PERIOD * T, A.y + (TAU * B.x * W + A.w * screw * T) / PERIOD, reach, half_, screw);
}

mat2 gFoldA, gFoldB;
void atTime(float T) {
  gT = T;
  if (uScene == 2) {
    gFoldA = turn2(K_FOLD_A + .25 * K_FOLD_DRIFT * sin(T * BEAT * 2.));
    gFoldB = turn2(K_FOLD_B + .2 * K_FOLD_DRIFT * sin(T * BEAT + 1.));
  }
}

// ---- Things met whole, a room at a time ----
// Marching past sparks, or through far rooms full of gel, takes many small steps. Instead, as the ray enters each
// room, work out where it passes each spark (or far blob) once: how far along it comes closest, and how close.
// That's exact in every geometry (passOf, from the renderer), and gives the hit, a soft edge and the glow around
// it in one go. What it meets waits in a queue, nearest first, and is drawn when the march gets that far, so
// it still sits in front of or behind the room's edges as it should.
vec2 passOf(vec4 p, vec4 d, vec4 X); // from p heading d: how far along the ray it comes closest to X, and how close
float halfChord(float near, float r); // half the length of the ray inside a ball of radius r it passes near from
float fadeOf(float t);                // how much of a thing at ray distance t shows through the fog
float footOf(float t);                // a pixel's width at ray distance t, in room units
vec3 chartOf(vec4 p);                 // a point of the space in the room's map, in room units
vec4 aheadOf(vec4 p, vec4 d, float s);
vec2 aroundOf(vec4 p, vec3 u); // how far along axis u p is, and how far out from it, in room units // s room units along the ray from p heading d

vec3 hue(float x);
vec3 paintOf(float id);
vec3 shifted(vec3 c, float away);

#define QUEUE 4
const vec3 FOG = vec3(.015, .02, .04);
float qT[QUEUE]; // where, as ray distance
vec3 qC[QUEUE];  // the light it sends, already times how much it covers
float qA[QUEUE]; // how much light from behind it stops
int qN = 0;
void drawNow(vec3 c, float a, inout vec3 sum, inout float clear) {
  sum += clear * c;
  clear *= 1. - a;
}
// the nearest QUEUE wait; anything further than all of them is drawn now, a little out of order
void meet(float t, vec3 c, float a, inout vec3 sum, inout float clear) {
  if (qN == QUEUE) {
    if (t >= qT[QUEUE - 1]) { drawNow(c, a, sum, clear); return; }
    drawNow(qC[QUEUE - 1], qA[QUEUE - 1], sum, clear);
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
    drawNow(qC[0], qA[0], sum, clear);
    for (int i = 0; i < QUEUE - 1; i++) { qT[i] = qT[i + 1]; qC[i] = qC[i + 1]; qA[i] = qA[i + 1]; }
    qN--;
  }
}
// a shining thing's own light, by how squarely its surface faces you
vec3 glowing(vec3 base, float facing) {
  return base * (.6 + 1.1 * facing * facing) + vec3(1., .85, .6) * pow(facing, 8.) * .5 + base * pow(1. - facing, 2.) * .7;
}

// One spark's copy at X, seen along a ray that entered the room at ray distance t0 (unit: the renderer's units per
// room unit) and crosses len room units of it.
void spark(vec4 p, vec4 d, float len, float t0, float unit, vec4 X, float size, vec3 base, inout vec3 sum, inout float clear, inout vec3 glow) {
  vec2 m = passOf(p, d, X);
  if (m.x < -.3 || m.x > len + .3) return;
  float t = t0 + max(m.x, 0.) * unit;
  float fade = fadeOf(t), foot = footOf(t);
  // smaller than half a screen pixel across: not drawn at all
  if (2. * size < .5 * foot * uLevel || m.y >= size + foot * .5) return;
  base = shifted(base, t / unit);
  float s = m.x - halfChord(m.y, min(m.y + .001, size));
  if (s < 0. || s >= len) return;
  // a soft edge a pixel wide; smaller than a drawn pixel, faint in proportion
  float cover = clamp((size - m.y) / foot + .5, 0., 1.) * min(1., 2. * size / foot);
  float facing = sqrt(max(1. - m.y * m.y / (size * size), 0.));
  meet(t0 + s * unit, cover * mix(FOG, glowing(base, facing), fade), cover, sum, clear);
}
// One gel ball's copy (a far blob, or the corners' gel): see-through, glowing inside, with a sheen at its rim.
void gelBall(vec4 p, vec4 d, float len, float t0, float unit, vec4 X, float size, vec3 base, float gel, float sheen, inout vec3 sum, inout float clear) {
  vec2 m = passOf(p, d, X);
  if (m.y >= size) return;
  float half_ = halfChord(m.y, size), s = m.x - half_;
  if (s < 0. || s >= len) return;
  float t = t0 + s * unit;
  float fade = fadeOf(t);
  base = shifted(base, t / unit);
  float facing = sqrt(max(1. - m.y * m.y / (size * size), 0.));
  float rim = pow(1. - facing, 3.);
  float skin = mix(sheen, 1., rim * .6);           // the surface stops more at a glancing angle
  float k = 1. - exp(-gel * 2. * half_);            // the gel inside
  vec3 lit = base * (.45 + .55 * facing) + rim * base * .5 + vec3(.6) * pow(facing, 24.) * .4;
  vec3 c = skin * lit + (1. - skin) * k * base * .7;
  float a = 1. - (1. - skin) * (1. - k);
  meet(t, mix(FOG * a, c, fade), a, sum, clear);
}

// Everything met whole in this room: the sparks, or (far off) the lava. Most of each axis's travellers are nowhere
// near the ray, and a cheap look rules them out before any are placed: is the ray anywhere near the axis's
// cylinder, and does it pass the stretch of the axis the traveller is at? Both are worked out in the room's map from
// where the ray comes in and goes out, which in a curved room is a little bent, hence the margin.
void meetRoom(vec4 p, vec4 d, float len, float t0, float unit, inout vec3 sum, inout float clear, inout vec3 glow) {
  qN = 0;
  if (fadeOf(t0) < .12) return; // lost in the fog
  float T0 = uTime - uLag * t0 / unit;
  float foot = footOf(t0 + len * unit);
  vec3 q0 = chartOf(p), q1 = chartOf(aheadOf(p, d, len));
  float bend = unit == 1. ? 0. : .1 * len + .05;
  bool sparks = uScene == 1;
  // how far from a traveller's centre the ray must come for it to matter: a spark's or a blob's size
  float reach_ = (sparks ? ${glsl(MOTE)} * K_SPARK_SIZE + foot : ${glsl(BLOB_SIZE)}) + bend;
  float W0 = uTwirl - uLag * t0 / unit;
  for (int i = 0; i < uTravellers; i++) {
    vec4 A = sparks ? MOTE_A[i] : BLOB_A[i % ${BLOBS.length}], B = sparks ? MOTE_B[i] : BLOB_B[i % ${BLOBS.length}];
    vec4 ax = uAxis[int(B.w)];
    vec3 u = ax.xyz;
    A.x *= uWidth[int(B.w)];
    if (sparks) {
      // the sparks knob: how many to an axis, the last of them growing in as it's turned up; and their size and
      // spread from the axis (only ever narrower than the room allows)
      B.y *= K_SPARK_SIZE * clamp(K_SPARKS - float(i % ${MOTES_PER_AXIS}), 0., 1.);
      if (B.y < 1e-4) continue;
      A.x *= K_SPREAD;
    }
    float a0 = dot(q0, u), a1 = dot(q1, u);
    // how close the ray comes to the axis
    vec3 r0 = q0 - u * a0, rr = q1 - u * a1 - r0;
    if (length(r0 + rr * clamp(-dot(r0, rr) / max(dot(rr, rr), 1e-9), 0., 1.)) > A.x + reach_) continue;
    // and whether it passes the stretch of the axis the traveller's copies are at
    vec4 c = travellerAt(A, B, T0, sparks ? W0 : T0, sparks ? B.y + foot : B.y, ax.w);
    float lo = min(a0, a1) - reach_ - A.x, hi = max(a0, a1) + reach_ + A.x;
    mat2x3 e = acrossOf(u);
    vec3 base = sparks ? hue(fract(K_SPARK_HUE + K_SPARK_RANGE * B.z + T0 / PERIOD)) : paintOf(8. + B.z * .99);
    for (int n = 0; n < 2; n++) {
      float a = n == 0 ? c.x : c.z;
      if (a < lo || a > hi) continue;
      vec4 X = placeOf(u, e, a, n == 0 ? c.y : c.w, A.x);
      if (sparks) spark(p, d, len, t0, unit, X, B.y, base, sum, clear, glow);
      else gelBall(p, d, len, t0, unit, X, B.y, base, 2.2, .3, sum, clear);
    }
  }
  if (!sparks) {
    float size = uCornerSize * (1. + ${glsl(BREATHE)} * sin(T0 * BEAT * 6.));
    vec3 base = paintOf(10. + fract(.5 + .5 * sin(T0 * BEAT * 4.)) * .99);
    vec3 run = q1 - q0;
    for (int c = 0; c < uCorners; c++) {
      // only the corners the ray comes near
      vec3 w = uCornerAt[c] - q0;
      if (length(w - run * clamp(dot(w, run) / max(dot(run, run), 1e-9), 0., 1.)) > size + bend) continue;
      gelBall(p, d, len, t0, unit, uCorner[c], size, base, 1.5, .22, sum, clear);
    }
  }
}
// The lava in the room the eye is in: marched, so its blobs melt together. As the ray comes into the room, the blob
// copies and corners it passes anywhere near are found once (gatherLava) and kept; every point the march then
// measures is a few plain distances. A blob the ray never comes near can't be hit, so leaving it out is safe.
#define NEARBY 6
vec4 nX[NEARBY];   // the blob copies near the ray
vec2 nB[NEARBY];   // and their size and heat
int nN = 0;
vec4 cX[4];        // the corners near the ray
int cN = 0;
// where along the ray (ray distance) it is inside each one's bounding ball, a little bigger than the thing even
// where it melts into another: outside all of them there's nothing to hit, and the march jumps to the next
vec2 iv[NEARBY + 4];
int iN = 0;
void bound(vec2 m, float r, float t0, float unit) {
  if (m.y >= r || iN == NEARBY + 4) return;
  float h = halfChord(m.y, r);
  for (int k = 0; k < NEARBY + 4; k++) if (k == iN) iv[k] = vec2(t0 + (m.x - h) * unit, t0 + (m.x + h) * unit);
  iN++;
}
// how far the march can jump from ray distance t: 0 inside a bounding ball
float lavaGap(float t) {
  float next = 1e5;
  for (int k = 0; k < NEARBY + 4; k++) {
    if (k >= iN) break;
    if (t >= iv[k].x && t <= iv[k].y) return 0.;
    if (iv[k].x > t) next = min(next, iv[k].x - t);
  }
  return next;
}
float gCornerSize, gCornerTint;
void gatherLava(vec4 p, vec4 d, float len, float t0, float unit) {
  nN = 0;
  cN = 0;
  iN = 0;
  float T0 = uTime - uLag * t0 / unit;
  float far = ${glsl(BLOB_SIZE + MELT)};
  // first the cheap look meetRoom takes, in the room's map, then the exact pass for what's left
  vec3 q0 = chartOf(p), q1 = chartOf(aheadOf(p, d, len));
  float bend = unit == 1. ? 0. : .1 * len + .05;
  float reach_ = far + bend;
  for (int i = 0; i < uTravellers; i++) {
    vec4 A = BLOB_A[i], B = BLOB_B[i];
    vec4 ax = uAxis[int(B.w)];
    vec3 u = ax.xyz;
    A.x *= uWidth[int(B.w)];
    float a0 = dot(q0, u), a1 = dot(q1, u);
    vec3 r0 = q0 - u * a0, rr = q1 - u * a1 - r0;
    if (length(r0 + rr * clamp(-dot(r0, rr) / max(dot(rr, rr), 1e-9), 0., 1.)) > A.x + reach_) continue;
    vec4 c = travellerAt(A, B, T0, T0, B.y + ${glsl(MELT * 0.25)}, ax.w);
    float lo = min(a0, a1) - reach_ - A.x, hi = max(a0, a1) + reach_ + A.x;
    mat2x3 e = acrossOf(u);
    for (int n = 0; n < 2; n++) {
      float a = n == 0 ? c.x : c.z;
      if (a < lo || a > hi || nN == NEARBY) continue;
      vec4 X = placeOf(u, e, a, n == 0 ? c.y : c.w, A.x);
      vec2 m = passOf(p, d, X);
      if (m.y > far || m.x < -far || m.x > len + far) continue;
      for (int k = 0; k < NEARBY; k++) if (k == nN) { nX[k] = X; nB[k] = vec2(B.y, B.z); }
      nN++;
      bound(m, B.y + ${glsl(MELT * 0.25 + 0.03)}, t0, unit);
    }
  }
  gCornerSize = uCornerSize * (1. + ${glsl(BREATHE)} * sin(T0 * BEAT * 6.));
  gCornerTint = fract(.5 + .5 * sin(T0 * BEAT * 4.)) * .99;
  vec3 run = q1 - q0;
  for (int i = 0; i < uCorners; i++) {
    if (cN == 4) break;
    float r = gCornerSize + .05;
    vec3 w = uCornerAt[i] - q0;
    if (length(w - run * clamp(dot(w, run) / max(dot(run, run), 1e-9), 0., 1.)) > r + bend) continue;
    vec2 m = passOf(p, d, uCorner[i]);
    if (m.y > r || m.x < -r || m.x > len + r) continue;
    for (int k = 0; k < 4; k++) if (k == cN) cX[k] = uCorner[i];
    cN++;
    bound(m, gCornerSize + .03, t0, unit);
  }
}
vec2 lavaOf(vec3 q) {
  vec4 p = liftOf(q);
  float d = 1e5, heat = .5;
  for (int k = 0; k < NEARBY; k++) {
    if (k >= nN) break;
    melt(d, heat, apartOf(gapOf(p, nX[k])) - nB[k].x, nB[k].y, ${glsl(MELT)});
  }
  vec2 h = vec2(d, 8. + clamp(heat, 0., .99));
  float near = 1e5;
  for (int k = 0; k < 4; k++) {
    if (k >= cN) break;
    near = min(near, gapOf(p, cX[k]));
  }
  float corner = apartOf(near) - gCornerSize;
  if (corner < h.x) h = vec2(corner, 10. + gCornerTint);
  return h;
}

// lava in the room the eye is in is marched, so its blobs melt together; anywhere further it's met whole, which
// costs a fraction as much
#define NEAR_LAVA .001

// The fractal: a fold machine, seven times over. Each fold runs through stages, each weighted from off (0) to on
// (1) by a knob, so the classic fractals are points in one space and it morphs smoothly between them:
//   mirrors, one an axis (all three on: the same every way; some off: it leans, and grows spires one way)
//   the sort (an octahedral fold: all three axes alike)
//   the turns (drifting with time, so it slowly changes)
//   a box fold and a ball fold (the Mandelbox's)
//   then grown by K_GROW and pushed out.
// What's left is measured against a ball, a block or beams (the Menger sponge's), mixed by the knobs: balls make
// coral, blocks make citadels, beams make lattices. It's kept inside FRACTAL_EDGE of the centre, a ball there.
vec2 fractalOf(vec3 q) {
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
    // the box fold: what's beyond ±1 on an axis is folded back in
    if (K_BOX_FOLD > 0.) p = mix(p, clamp(p, -1., 1.) * 2. - p, K_BOX_FOLD);
    // the ball fold: close in, turned inside out about a ball (and grown, which the distance must follow)
    if (K_BALL_FOLD > 0.) {
      float r2 = dot(p, p), k = r2 < .25 ? 4. : r2 < 1. ? 1. / r2 : 1.;
      k = mix(1., k, K_BALL_FOLD);
      p *= k;
      s *= k;
    }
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
  vec4 w4 = vec4(mirror, K_SORT), w2 = vec2(K_BOX_FOLD, K_BALL_FOLD).xyxy;
  vec4 part = max(4. * w4 * (1. - w4), 4. * w2 * (1. - w2));
  d = (1. - .2 * max(max(part.x, part.y), max(part.z, part.w))) * d / s / zoom;
  d = max(d, length(q) - ${glsl(FRACTAL_EDGE)});
  // its shade, from how close the folds came: smooth, with no wrap round the wheel to flicker from pixel to pixel
  return vec2(d, 30. + clamp(sqrt(trap) * .25, 0., .99));
}


// ---- Neon ----
// Pillars: one down each axis, through the centre and out through the middle of a face. The glue carries the
// middle of a face to the middle of its partner, axis onto axis, so each pillar runs on from room to room without
// a break: a hallway without end in every direction an axis points. Pulses of light stream down them, a whole
// number to a room, so they too run on through the walls. The renderers meet the pillars and the room's edges
// whole (meetLines); the shapes at the centre are met whole here (meetShapes).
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
// a Truchet tree: cells of quarter-circle arcs, some split in four, and some of those again (detail: how deep;
// the last level grows in cell by cell). The splits and the tiles' turns are fixed; the flow moves them along.
vec2 truchetOf(vec2 g, vec2 cells, float px) {
  float level = 0.;
  for (int i = 0; i < 4; i++) {
    float p = .55 * clamp(K_DETAIL - float(i), 0., 1.);
    if (p <= 0.) break;
    if (hash2(mod(floor(g), cells) + float(i) * 31.7) >= p || px > .15) break;
    g *= 2.; cells *= 2.; px *= 2.; level += 1.;
  }
  vec2 c = mod(floor(g), cells);
  vec2 f = fract(g) - .5;
  if (hash2(c + 7.3 + level) > .5) f.x = -f.x;
  float d = min(abs(length(f - .5) - .5), abs(length(f + .5) - .5));
  float w = .13, aa = max(px, .02);
  float lit = 1. - smoothstep(w - aa, w + aa, d);
  return vec2(mix(lit, .35, smoothstep(.15, .5, px)), level * .13 + hash2(c) * .06);
}
// a Kali fold: each cell folded into itself again and again (detail: how many times), the fold's centre drifting
// once and twice a cycle; lit where the fold's orbit comes close to the axes
vec2 kaliOf(vec2 g, float px, float T) {
  vec2 p = abs(fract(g) * 2. - 1.); // a triangle wave: whole cells, mirrored, so no seams
  vec2 c = vec2(.62 + .16 * sin(T * BEAT * 2.), .52 + .16 * cos(T * BEAT));
  float trap = 1e5, acc = 0.;
  for (int i = 0; i < 7; i++) {
    if (float(i) >= K_DETAIL + 2.) break;
    p = abs(p) / max(dot(p, p), .02) - c;
    trap = min(trap, min(abs(p.x), abs(p.y)));
    acc += length(p);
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
  vec2 cells = vec2(max(1., floor(n * aspect + .5)), n);
  vec2 m = patternOf(int(k), uv, cells, px, T);
  if (kf > .001) m = mix(m, patternOf(int(k) + 1, uv, cells, px, T), kf);
  if (nf > .001) {
    vec2 cells2 = vec2(max(1., floor((n + 1.) * aspect + .5)), n + 1.);
    vec2 m2 = patternOf(int(k), uv, cells2, px * (n + 1.) / n, T);
    if (kf > .001) m2 = mix(m2, patternOf(int(k) + 1, uv, cells2, px * (n + 1.) / n, T), kf);
    m = mix(m, m2, nf);
  }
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
// An edge's colour: each room around an edge sees it from its own side, so only the distance from its middle (x,
// 0 there and 1 at the corners) is shared by all of them. Pulses run out from the middle, or in.
vec3 edgeColour(float x, float T) {
  float go = T / PERIOD * 8.;
  float wave = .5 + .5 * cos(TAU * (2. * x - go));
  float h = T / PERIOD + K_NEON_HUE + .5 + .15 * x;
  if (uScene != 3) return paintOf(4.) * (.7 + .6 * wave);
  return (rainbow(fract(h)) * rainbow(fract(h)) * 2.2 + .1) * (.35 + 1.2 * pow(wave, K_PULSE_SHARP));
}

vec2 contentsOf(vec3 q) {
  if (uScene == 1) return vec2(1e5, 0.); // the sparks are met whole (meetRoom)
  if (uScene == 2) return fractalOf(q);
  return lavaOf(q);
}

vec3 hue(float x) { return .55 + .45 * cos(6.2832 * x + vec3(0, 2.1, 4.2)); }
vec3 paintOf(float id) {
  if (id < 4.5) return vec3(.35, .8, 1.); // the edges
  if (id < 9.) return mix(vec3(.85, .1, .35), vec3(1., .78, .2), fract(id)); // lava, by its heat
  if (id < 11.) return mix(vec3(.2, .35, 1.), vec3(.55, .2, .95), fract(id)); // the corners' gel
  if (id < 21.) return hue(fract(id));                                         // sparks
  if (id >= 40.) return hue(fract(id));                                        // neon
  return mix(hue(K_FRACTAL_HUE + K_FRACTAL_BAND * fract(id) + uTime / PERIOD), vec3(.95, .9, .8), .3);    // the fractal: a narrow band, drifting
}
// how much a thing shines by itself rather than by the light: sparks fully
float shineOf(float id) { return id > 19.5 && id < 21. ? 1. : 0.; }
// how much light a thing's surface stops: the gels are see-through
float solidOf(float id) { return id > 7.5 && id < 11. ? (id < 9. ? .3 : .22) : 1.; }
// about how thick a thing is, in room units: once it's thinner than a pixel, it shows faint in proportion
float sizeOf(float id) { return id < 9. ? .2 : id < 11. ? .3 : id < 21. ? ${glsl(MOTE)} : .06; }
// how thick the gel is inside: how much it glows and dims what's behind it, per room unit
float gelOf(float id) { return id < 9. ? 2.2 : id < 11. ? 1.5 : .9; }
// the colour turned round the wheel (about grey) by uHue for every room unit away: far copies drift through hues
vec3 shifted(vec3 c, float away) {
  float a = TAU * uHue * away;
  vec3 k = vec3(.57735);
  return c * cos(a) + cross(k, c) * sin(a) + k * dot(k, c) * (1. - cos(a));
}
// a thing's colour where the ray is now (the edges keep their own)
vec3 tinted(float id) { return id < 5. ? paintOf(id) : shifted(paintOf(id), gAway); }
vec3 shining(vec3 base, vec3 n, vec3 v) { return glowing(base, max(dot(n, -v), 0.)); }
`
