// What's in the room: the same in every space and in every copy of the room. Both renderers (shader.ts, flat;
// curvedShader.ts, curved) include CONTENTS_GLSL and ask contentsOf(q) for the distance to the nearest thing.
//
// Everything is measured in room units, where the room's inradius is √2 (the flat rhombic dodecahedron's; the
// curved shader scales its rooms to match). Everything stays within REACH of the room's centre, so it never
// pokes out through a wall, and the renderers can skip the contents whenever the ray is further out than that.
//
// Every scene is a function of time, worked out in the shader. The renderer calls atTime with the scene's time
// at the point it's asking about, before calling contentsOf: uTime less uLag seconds for every room unit
// the ray has come. So far copies show the scene as it was a moment ago, like light taking time to arrive, and a
// ray that goes round the sphere and back through here sees the room as it was, not as it is.
export type Vec3 = [number, number, number]

export const SCENES = [
  { id: 'lava', name: 'lava: glowing gel that drifts, melts together and parts' },
  { id: 'swarm', name: 'swarm: a cloud of motes, swirling' },
  { id: 'fractal', name: 'fractal: folds of itself, slowly changing' },
] as const
export type SceneId = (typeof SCENES)[number]['id']

// the furthest any thing reaches from the room's centre; the room's inradius is √2 ≈ 1.414
export const REACH = 1.25

// the lava's blobs: size, and how fast and from where each wanders along x, y and z
export const BLOBS = [
  { size: 0.26, rate: [0.13, 0.21, 0.17], from: [0, 1, 2] },
  { size: 0.22, rate: [0.19, 0.11, 0.23], from: [2.5, 0.3, 4] },
  { size: 0.2, rate: [0.29, 0.17, 0.12], from: [1, 4, 0.5] },
  { size: 0.24, rate: [0.11, 0.27, 0.19], from: [5, 2, 3] },
  { size: 0.18, rate: [0.23, 0.14, 0.31], from: [3.3, 5.1, 1.7] },
  { size: 0.21, rate: [0.17, 0.33, 0.15], from: [4.2, 0.8, 5.5] },
  { size: 0.16, rate: [0.31, 0.19, 0.25], from: [0.6, 3.4, 2.9] },
]
// how far the blobs wander, and how softly they melt together (the shader's smin)
export const WANDER: Vec3 = [0.46, 0.4, 0.46]
export const MELT = 0.3
// where blob i is at time t: the shader does the same sum
export const blobAt = (i: number, t: number): Vec3 =>
  [0, 1, 2].map((k) => WANDER[k] * Math.sin(BLOBS[i].from[k] + t * BLOBS[i].rate[k])) as Vec3

// the swarm: motes on a grid of cells, one to a cell, each wandering within its cell. A mote can be WOBBLE from
// its cell's centre along each axis and MOTE in radius, which keeps it GAP clear of the cell's sides.
export const CELL = 0.2
export const WOBBLE = 0.03
export const MOTE = 0.035
export const GAP = CELL / 2 - WOBBLE * Math.sqrt(3) - MOTE
// how far a mote's furthest point can be from its cell's centre
export const SPREAD = (CELL / 2) * Math.sqrt(3) + WOBBLE * Math.sqrt(3) + MOTE
// the swirl heaves the cloud up and down by this much
export const HEAVE = 0.12
// the cloud: a ring about y, of this radius and thickness, breathing by BREATH. Cells whose centre is inside it,
// and no further out than SWARM_EDGE, hold a mote.
export const RING = 0.55
export const THICK = 0.3
export const BREATH = 0.08
export const SWARM_EDGE = REACH - SPREAD - HEAVE

// the fractal: shrunk by FRACTAL_SCALE, it stays inside FRACTAL_EDGE. Unshrunk, each fold pushes out by
// (1, .55, .3) and doubles, so it never gets further out than that push's length.
export const FRACTAL_SCALE = 1.7
export const FRACTAL_PUSH: Vec3 = [1, 0.55, 0.3]
export const FRACTAL_EDGE = 0.8

const glsl = (x: number) => (Number.isInteger(x) ? `${x}.` : `${x}`)
const vec3s = (xs: number[][]) => xs.map((x) => `vec3(${x.map(glsl).join(', ')})`).join(', ')

// The shader's half. Ids, for the colour: 0 nothing (only a safe step), 4 the room's edges (drawn by each renderer), 8–8.99 lava (the fraction
// is the height), 20–20.99 the swarm's motes (the fraction is the hue), 30–30.99 the fractal (how deep it folded).
export const CONTENTS_GLSL = `
uniform int uScene;
uniform float uLag; // seconds of delay for every room unit a ray has come
float gT;           // the scene's time at the point being asked about; set by atTime
float gFoot;        // how wide a pixel is there, in room units; set by the renderer

const vec3 BLOB_RATE[${BLOBS.length}] = vec3[](${vec3s(BLOBS.map((b) => b.rate))});
const vec3 BLOB_FROM[${BLOBS.length}] = vec3[](${vec3s(BLOBS.map((b) => b.from))});
const float BLOB_SIZE[${BLOBS.length}] = float[](${BLOBS.map((b) => glsl(b.size)).join(', ')});
const vec3 WANDER = ${vec3s([WANDER])};

float segment(vec3 p, vec3 a, vec3 b) {
  vec3 pa = p - a, ba = b - a;
  return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0., 1.));
}
// a soft minimum, so blobs melt together where they meet
float smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.) / k;
  return min(a, b) - h * h * k * .25;
}
float hash(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
mat2 turn2(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }

// The scene at time T: whatever depends only on the time, worked out once per step of the march rather than at
// every point the step measures (a step measures up to seven: once, and six more for the surface's normal).
vec3 gBlob[${BLOBS.length}];
mat2 gFoldA, gFoldB;
void atTime(float T) {
  gT = T;
  if (uScene == 0)
    for (int i = 0; i < ${BLOBS.length}; i++) gBlob[i] = WANDER * sin(BLOB_FROM[i] + T * BLOB_RATE[i]);
  else if (uScene == 2) {
    gFoldA = turn2(.3 + .25 * sin(T * .17));
    gFoldB = turn2(.2 * sin(T * .11 + 1.));
  }
}

vec2 lavaOf(vec3 q) {
  float d = 1e5;
  for (int i = 0; i < ${BLOBS.length}; i++) {
    d = smin(d, length(q - gBlob[i]) - BLOB_SIZE[i], ${MELT});
  }
  return vec2(d, 8. + clamp(.5 + q.y * .7, 0., .99));
}

// The swarm: the whole cloud swirls about y, faster near the middle, and heaves up and down in waves. One mote to
// a grid cell, so the nearest mote is in this cell or no nearer than the cell's side.
vec2 swarmOf(vec3 q) {
  float r = length(q.xz);
  q.xz = turn2(gT * .35 + .35 * r) * q.xz;
  q.y += ${glsl(HEAVE)} * sin(gT * .6 + 2. * r);
  // the cloud: a fat ring, breathing. Where the ray is well clear of it, step straight to near its edge.
  float cloud = max(length(vec2(length(q.xz) - ${glsl(RING)}, q.y)) - ${glsl(THICK)}, length(q) - ${glsl(SWARM_EDGE)});
  if (cloud > ${glsl(BREATH + SPREAD + 0.05)}) return vec2((cloud - ${glsl(BREATH + SPREAD)}) * .8, 0.);
  // far off, where a mote is smaller than a pixel, the cloud shows as a glowing haze instead of flickering motes
  if (gFoot > ${glsl(CELL * 0.2)}) return vec2(cloud * .8, 21. + fract(r * .25 + gT * .02));
  vec3 id = floor(q / ${glsl(CELL)});
  vec3 c = (id + .5) * ${glsl(CELL)};
  vec3 local = q - c;
  vec3 side = ${glsl(CELL / 2)} - abs(local);
  // no other cell's mote is nearer than this; it's only how far it's safe to step, not a surface
  float d = min(side.x, min(side.y, side.z)) + ${glsl(GAP)};
  float h = hash(id);
  float breath = ${glsl(BREATH)} * sin(gT * .4 + c.x * 2.);
  float inCloud = max(length(vec2(length(c.xz) - ${glsl(RING)}, c.y)) - ${glsl(THICK)} - breath, length(c) - ${glsl(SWARM_EDGE)});
  float what = 0.;
  if (inCloud < 0. && h > .35) {
    vec3 wobble = ${glsl(WOBBLE)} * sin(h * vec3(37., 51., 23.) + gT * (1. + h) * vec3(1., 1.3, .7));
    float mote = length(local - wobble) - ${glsl(MOTE)} * (.45 + .55 * fract(h * 7.));
    if (mote < d) {
      d = mote;
      what = 20. + fract(h * 3. + r * .25 + gT * .02);
    }
  }
  // the swirl bends space: step a little short
  return vec2(d * .8, what);
}

// The fractal: an octahedral fold, turned and pushed out, seven times over. The turns drift with time, so it
// keeps changing shape. Its colour comes from how near the folds came to its middle.
vec2 fractalOf(vec3 q) {
  vec3 p = q * ${glsl(FRACTAL_SCALE)};
  float s = 1., trap = 1e5;
  for (int i = 0; i < 7; i++) {
    p = abs(p);
    if (p.x < p.y) p.xy = p.yx;
    if (p.x < p.z) p.xz = p.zx;
    if (p.y < p.z) p.yz = p.zy;
    p.xy = gFoldA * p.xy;
    p.yz = gFoldB * p.yz;
    p = p * 2. - ${vec3s([FRACTAL_PUSH])};
    s *= 2.;
    trap = min(trap, dot(p, p));
  }
  float d = (length(p) - 1.6) / s / ${glsl(FRACTAL_SCALE)};
  d = max(d, length(q) - ${glsl(FRACTAL_EDGE)});
  return vec2(d, 30. + fract(sqrt(trap) * .35));
}

vec2 contentsOf(vec3 q) {
  if (uScene == 1) return swarmOf(q);
  if (uScene == 2) return fractalOf(q);
  return lavaOf(q);
}

vec3 hue(float x) { return .55 + .45 * cos(6.2832 * x + vec3(0, 2.1, 4.2)); }
vec3 paintOf(float id) {
  if (id < 4.5) return vec3(.35, .8, 1.); // the edges
  if (id < 9.) return mix(vec3(.85, .1, .35), vec3(1., .78, .2), fract(id)); // lava, hotter as it rises
  if (id < 21.) return hue(fract(id));                                         // the motes
  if (id < 22.) return mix(hue(fract(id)), vec3(1.), .35);                     // the haze of a far swarm
  return mix(hue(fract(id) + uTime * .01), vec3(.95, .9, .8), .15);           // the fractal
}
// how much a thing shines by itself rather than by the light: the motes fully
float shineOf(float id) { return id > 19.5 && id < 22. ? 1. : 0.; }
// how much light a thing's surface stops: the lava is gel you see into and through
float solidOf(float id) {
  if (id > 7.5 && id < 9.) return .3;
  if (id > 20.99 && id < 22.) return .05; // the haze: hardly a surface at all
  return 1.;
}
// about how thick a thing is, in room units: once it's thinner than a pixel, it shows faint in proportion
float sizeOf(float id) { return id < 9. ? .2 : id < 21. ? .03 : id < 22. ? .3 : .06; }
// how thick the gel is inside: how much it glows and dims what's behind it, per room unit
float gelOf(float id) { return id < 9. ? 2.2 : .9; }
// a shining thing's own light: hottest where it faces you, with a glowing rim
vec3 shining(vec3 base, vec3 n, vec3 v) {
  float facing = max(dot(n, -v), 0.);
  return base * (.6 + 1.1 * facing * facing) + vec3(1., .85, .6) * pow(facing, 8.) * .5 + base * pow(1. - facing, 2.) * .7;
}
`
