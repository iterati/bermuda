// Curved spaces: a room whose faces are glued in pairs, in a space that curves. Points are 4-vectors.
//   spherical (k = +1): the unit 3-sphere, x·x = 1
//   hyperbolic (k = −1): the hyperboloid, x·x − w² = −1, w > 0
// form() is the dot product each geometry uses. The room sits around the base point O = (0, 0, 0, 1). Its faces
// are planes through the origin of R⁴: a point x is inside when form(x, n) ≥ 0 for every face's normal n.
//
// A face's glue is the motion that carries whatever crossed that face back into the room, onto the face it's glued
// to. A ray that leaves through a face has the glue applied to its point and direction and carries on. That's the
// whole engine; a space is just its geometry, its faces and their glues. The shader (curvedShader.ts) does the same
// sums per pixel.
//
// All three spaces here have a regular dodecahedron for a room. They differ in the curvature and how each face is
// glued:
//   Poincaré: spherical; opposite faces glued with a tenth of a turn; three rooms around each edge (120°)
//   Seifert–Weber: hyperbolic; opposite faces glued with three tenths of a turn; five rooms around each edge (72°)
//   mirrored dodecahedron: hyperbolic; every face a mirror; four rooms around each edge (90°)
// The matrices are worked out here from those facts, not copied from anywhere.

export type K = 1 | -1
export type Vec3 = [number, number, number]
export type Vec4 = [number, number, number, number]
// a 4×4 matrix, column after column (the order WebGL wants)
export type Mat4 = number[]

export type Face = { normal: Vec4; glue: Mat4; partner: number }
export type Space = {
  id: SpaceId
  name: string
  k: K
  faces: Face[]
  edges: Edge[]
  inradius: number // the distance from O to every face
  mirrored: boolean
  screw: number // how far a face's glue turns what crosses it, about the line through the two glued faces' centres
}
// An edge is where two faces meet. Its line is where both faces' forms are 0, so its distance comes from the two
// faces' forms alone, which the march has already worked out: see toEdge.
export type Edge = { faces: [number, number]; cos: number } // cos: form of the two faces' normals
export type SpaceId = 'poincare' | 'seifert-weber' | 'mirrored' | 'projective'

export const PHI = (1 + Math.sqrt(5)) / 2
export const O: Vec4 = [0, 0, 0, 1]

export const form = (a: Vec4, b: Vec4, k: K) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + k * a[3] * b[3]

// the geometry's own cos and sin: cos/sin on the sphere, cosh/sinh on the hyperboloid
export const C = (t: number, k: K) => (k === 1 ? Math.cos(t) : Math.cosh(t))
export const S = (t: number, k: K) => (k === 1 ? Math.sin(t) : Math.sinh(t))

export function distance(a: Vec4, b: Vec4, k: K) {
  const c = form(a, b, k)
  return k === 1 ? Math.acos(Math.min(1, Math.max(-1, c))) : Math.acosh(Math.max(1, -c))
}

// how far x is from a face's plane, on the inside (negative outside)
export const toPlane = (x: Vec4, n: Vec4, k: K) => {
  const s = form(x, n, k)
  return k === 1 ? Math.asin(Math.min(1, Math.max(-1, s))) : Math.asinh(s)
}

const add = (a: Vec4, b: Vec4, s = 1): Vec4 => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s, a[3] + b[3] * s]
const scale = (a: Vec4, s: number): Vec4 => [a[0] * s, a[1] * s, a[2] * s, a[3] * s]

export const IDENTITY: Mat4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
export function apply(m: Mat4, x: Vec4): Vec4 {
  const r: Vec4 = [0, 0, 0, 0]
  for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) r[i] += m[c * 4 + i] * x[c]
  return r
}
export function multiply(a: Mat4, b: Mat4): Mat4 {
  const r: Mat4 = new Array(16).fill(0)
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) r[c * 4 + i] += a[j * 4 + i] * b[c * 4 + j]
  return r
}
// a motion's inverse: it keeps the form, so the inverse is J·mᵀ·J with J = diag(1, 1, 1, k)
export function inverse(m: Mat4, k: K): Mat4 {
  const r: Mat4 = new Array(16)
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < 4; i++) r[c * 4 + i] = m[i * 4 + c] * (i === 3 ? k : 1) * (c === 3 ? k : 1)
  return r
}

// a turn by angle a about the axis u (a unit 3-vector) through O, right-handed
export function turn(u: Vec3, a: number): Mat4 {
  const [x, y, z] = u
  const c = Math.cos(a)
  const s = Math.sin(a)
  const o = 1 - c
  // prettier-ignore
  return [
    o * x * x + c, o * x * y + z * s, o * x * z - y * s, 0,
    o * x * y - z * s, o * y * y + c, o * y * z + x * s, 0,
    o * x * z + y * s, o * y * z - x * s, o * z * z + c, 0,
    0, 0, 0, 1,
  ]
}

// a slide of distance t along the line from O in the direction u: carries O to C(t)·O + S(t)·u
export function slide(u: Vec3, t: number, k: K): Mat4 {
  const c = C(t, k)
  const s = S(t, k)
  const m = IDENTITY.slice()
  // the part along u: v ↦ v + (c − 1)(u·v)u, and the w part mixes with it
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) m[col * 4 + row] += (c - 1) * u[row] * u[col]
    m[col * 4 + 3] = -k * s * u[col] // w picks up −k·s·(u·v)
  }
  for (let row = 0; row < 3; row++) m[3 * 4 + row] = s * u[row]
  m[15] = c
  return m
}

// the mirror across the plane with unit normal n
export function mirror(n: Vec4, k: K): Mat4 {
  const m = IDENTITY.slice()
  const jn: Vec4 = [n[0], n[1], n[2], k * n[3]] // so that form(x, n) = x · jn
  for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) m[c * 4 + i] -= 2 * n[i] * jn[c]
  return m
}

// The regular dodecahedron around O. Its faces face the icosahedron's twelve vertices, u. A face at distance r
// from O has the inward normal n = −(C′(r)·u, ·): see faceNormal. Two neighbouring faces' normals meet with
// form(n₁, n₂) = −cos(the dihedral angle), and u₁·u₂ = 1/√5, which fixes r.
export const ICOSAHEDRON: Vec3[] = (() => {
  const raw: Vec3[] = []
  for (const a of [1, -1]) for (const b of [PHI, -PHI]) raw.push([0, a, b], [a, b, 0], [b, 0, a])
  const len = Math.hypot(1, PHI)
  return raw.map((v) => v.map((x) => x / len) as Vec3)
})()

export function inradiusFor(dihedral: number, k: K) {
  // spherical: cos²r·(1/√5 − 1) + 1 = −cos θ;  hyperbolic: cosh²r·(1/√5 − 1) + 1 = −cos θ
  const c2 = (1 + Math.cos(dihedral)) / (1 - 1 / Math.sqrt(5))
  return k === 1 ? Math.acos(Math.sqrt(c2)) : Math.acosh(Math.sqrt(c2))
}

export function faceNormal(u: Vec3, r: number, k: K): Vec4 {
  // the face's centre is S(r)·u + C(r)·O; its inward normal leans back towards O
  return k === 1 ? [-Math.cos(r) * u[0], -Math.cos(r) * u[1], -Math.cos(r) * u[2], Math.sin(r)] : [-Math.cosh(r) * u[0], -Math.cosh(r) * u[1], -Math.cosh(r) * u[2], -Math.sinh(r)] // prettier-ignore
}

const dot3 = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const NEXT = 1 / Math.sqrt(5) // u·v for neighbouring faces
const neighbours = (i: number, j: number) => Math.abs(dot3(ICOSAHEDRON[i], ICOSAHEDRON[j]) - NEXT) < 1e-9

// The corners of the room: one where each three mutually neighbouring faces meet, in the direction d of their u's
// summed. There T(R) = T(r) / (u·d), with T = tan or tanh. Each corner comes with the three faces it's on.
export function cornersOf(r: number, k: K): { at: Vec4; faces: number[] }[] {
  const out: { at: Vec4; faces: number[] }[] = []
  for (let a = 0; a < 12; a++)
    for (let b = a + 1; b < 12; b++)
      for (let c = b + 1; c < 12; c++) {
        if (!neighbours(a, b) || !neighbours(b, c) || !neighbours(a, c)) continue
        const sum = [0, 1, 2].map((i) => ICOSAHEDRON[a][i] + ICOSAHEDRON[b][i] + ICOSAHEDRON[c][i])
        const len = Math.hypot(...sum)
        const d = sum.map((x) => x / len) as Vec3
        const cos = dot3(ICOSAHEDRON[a], d)
        const R = k === 1 ? Math.atan(Math.tan(r) / cos) : Math.atanh(Math.tanh(r) / cos)
        out.push({ at: [S(R, k) * d[0], S(R, k) * d[1], S(R, k) * d[2], C(R, k)], faces: [a, b, c] })
      }
  return out
}

function dodecahedral(id: SpaceId, name: string, k: K, dihedral: number, glue: 'mirror' | number): Space {
  const r = inradiusFor(dihedral, k)
  const normals = ICOSAHEDRON.map((u) => faceNormal(u, r, k))
  const faces: Face[] = ICOSAHEDRON.map((u, i) => {
    if (glue === 'mirror') return { normal: normals[i], glue: mirror(normals[i], k), partner: i }
    // The neighbour across face i is g·room, where g turns by the twist about u and slides 2r along u. Whatever
    // crosses face i goes back by g⁻¹, and comes in through the opposite face.
    const g = multiply(slide(u, 2 * r, k), turn(u, glue))
    const partner = ICOSAHEDRON.findIndex((v) => dot3(u, v) < -0.99)
    return { normal: normals[i], glue: inverse(g, k), partner }
  })
  const edges: Edge[] = []
  for (let i = 0; i < 12; i++)
    for (let j = i + 1; j < 12; j++)
      if (neighbours(i, j)) edges.push({ faces: [i, j], cos: form(normals[i], normals[j], k) })
  return { id, name, k, faces, edges, inradius: r, mirrored: glue === 'mirror', screw: glue === 'mirror' ? 0 : glue }
}

export const SPACES: Space[] = [
  dodecahedral('poincare', 'Poincaré dodecahedral space', 1, (2 * Math.PI) / 3, Math.PI / 5),
  dodecahedral('mirrored', 'Mirrored dodecahedron', -1, Math.PI / 2, 'mirror'),
  dodecahedral('seifert-weber', 'Seifert–Weber space', -1, (2 * Math.PI) / 5, (3 * Math.PI) / 5),
]

// How far x is from an edge's line, from the forms a and b of x with the edge's two faces. The line is where both
// are 0. Make b's normal orthogonal to a's (b − cos·a, over sin), and then sin or sinh of the distance is the
// length of the pair.
export function toEdge(a: number, b: number, cos: number, k: K) {
  const b2 = (b - cos * a) / Math.sqrt(1 - cos * cos)
  const s = Math.sqrt(a * a + b2 * b2)
  return k === 1 ? Math.asin(Math.min(1, s)) : Math.asinh(s)
}

// where x is, when it has wandered out of the room: bring it back through the faces it's beyond. Returns the
// motion used, so a camera's whole frame can follow.
export function homeOf(space: Space, x: Vec4): Mat4 {
  let m = IDENTITY
  let p = x
  for (let n = 0; n < 32; n++) {
    let worst = -1
    let least = -1e-12
    space.faces.forEach((f, i) => {
      const s = form(p, f.normal, space.k)
      if (s < least) [least, worst] = [s, i]
    })
    if (worst < 0) break
    m = multiply(space.faces[worst].glue, m)
    p = apply(space.faces[worst].glue, p)
  }
  return m
}

// The camera: its place and three directions, all 4-vectors, orthonormal in the form. Moving slides along a
// geodesic; looking turns within the tangent space. There is no fixed "up": in a curved space it wouldn't stay put.
export type Frame = { right: Vec4; up: Vec4; forward: Vec4; pos: Vec4 }
export const START: Frame = { right: [1, 0, 0, 0], up: [0, 1, 0, 0], forward: [0, 0, 1, 0], pos: O }

const along = (f: Frame, axis: 'right' | 'up' | 'forward', t: number, k: K): Frame => {
  const c = C(t, k)
  const s = S(t, k)
  // the point slides towards the axis; the axis tilts so it still points along the line
  return { ...f, pos: add(scale(f.pos, c), f[axis], s), [axis]: add(scale(f[axis], c), f.pos, -k * s) }
}
export const move = along

export function look(f: Frame, yaw: number, pitch: number): Frame {
  const rot = (a: Vec4, b: Vec4, t: number): [Vec4, Vec4] => [
    add(scale(a, Math.cos(t)), b, Math.sin(t)),
    add(scale(b, Math.cos(t)), a, -Math.sin(t)),
  ]
  const [forward, right] = rot(f.forward, f.right, yaw)
  const [forward2, up] = rot(forward, f.up, pitch)
  return { pos: f.pos, right, up, forward: forward2 }
}

// keep the frame on the model and orthonormal, against rounding
export function tidy(f: Frame, k: K): Frame {
  const unit = (v: Vec4) => scale(v, 1 / Math.sqrt(Math.abs(form(v, v, k))))
  const pos = unit(f.pos)
  const off = (v: Vec4, by: Vec4, self: number) => add(v, by, -form(v, by, k) / self)
  const forward = unit(off(f.forward, pos, k))
  const right = unit(off(off(f.right, pos, k), forward, 1))
  const up = unit(off(off(off(f.up, pos, k), forward, 1), right, 1))
  return { pos, forward, right, up }
}

export function homeFrame(space: Space, f: Frame): Frame {
  const m = homeOf(space, f.pos)
  if (m === IDENTITY) return f
  return tidy(
    { pos: apply(m, f.pos), right: apply(m, f.right), up: apply(m, f.up), forward: apply(m, f.forward) },
    space.k,
  )
}

// Real projective space: the 3-sphere with every point glued to its opposite. The room is the half of the sphere
// nearer O than −O (w ≥ 0): a ball π/2 deep, with one wall, the great sphere w = 0, glued to itself, each point to
// the one opposite (−I). Two rooms fill the sphere. No edges and no corners: a ray that goes π comes back to the eye.
export const PROJECTIVE: Space = {
  id: 'projective',
  name: 'Real projective space',
  k: 1,
  faces: [{ normal: [0, 0, 0, 1], glue: IDENTITY.map((x) => -x), partner: 0 }],
  edges: [],
  inradius: Math.PI / 2,
  mirrored: false,
  // −I is a slide of π along any line through O with a half turn about it: the axes' screw
  screw: Math.PI,
}

// The room's lines, met whole by the shader as a ray enters the room (curvedShader.ts, meetLines): a pillar down
// each axis (one from each opposite pair of faces, in the order contents.ts's furnish gives its axes), from the
// middle of one face through O to the middle of its opposite, and every edge, between two corners that share two
// faces. Each is a geodesic: the points C(s)·a + S(s)·u, for s from lo to hi, where a is on it and u is the unit
// direction along it there (form(a, a) = k, form(u, u) = 1, form(a, u) = 0). axis is the pillar's, or −1.
export type Line = { a: Vec4; u: Vec4; lo: number; hi: number; axis: number }
export function linesOf(space: Space): Line[] {
  const k = space.k
  const r = space.inradius
  const axes = ICOSAHEDRON.filter(
    (u, i) => ICOSAHEDRON.findIndex((v) => u[0] + v[0] === 0 && u[1] + v[1] === 0 && u[2] + v[2] === 0) > i,
  )
  const pillars: Line[] = axes.map((u, axis) => ({ a: O, u: [...u, 0] as Vec4, lo: -r, hi: r, axis }))
  if (space.id === 'projective') return pillars
  const corners = cornersOf(r, k)
  const edges: Line[] = []
  corners.forEach((c, i) =>
    corners.forEach((e, j) => {
      if (j <= i || c.faces.filter((f) => e.faces.includes(f)).length < 2) return
      // the direction from c towards e: e less its part along c, made unit
      const toward = add(e.at, c.at, -form(e.at, c.at, k) / k)
      edges.push({
        a: c.at,
        u: scale(toward, 1 / Math.sqrt(form(toward, toward, k))),
        lo: 0,
        hi: distance(c.at, e.at, k),
        axis: -1,
      })
    }),
  )
  return [...pillars, ...edges]
}
