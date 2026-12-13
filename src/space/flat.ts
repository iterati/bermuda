// Flat spaces whose room's opposite faces are glued across, straight or with a turn. A room is a list of faces,
// each a unit normal n and a distance d (the face is n·x = d), with its opposite face −n at the same distance.
// Whatever crosses a face comes back in through the opposite one, moved by −2d·n and then turned by −screw about
// n (right-handed): the next room along n is this one slid 2d along n and turned by screw about it. Both faces of
// a pair have the same screw, each about its own normal, so the two glues undo each other. The shader (shader.ts)
// does the same sums per pixel.
//
// Every room is sized like the curved ones: the nearest faces are √2 room units from the centre.
//   rhombic dodecahedral: copies on the face-centred cubic lattice, twelve rhombic faces (lattice.ts has the maths
//     it was first built on)
//   truncated octahedral: copies on the body-centred cubic lattice, eight hexagons and six squares
//   the turn spaces: a cube or a hexagonal prism, its sides glued straight across and its floor to its ceiling
//     with a half, quarter, third or sixth turn about the up axis: a corkscrew. Every row of rooms up the stack is
//     turned from the last. The room is the same turned, so the copies still fill space; and every copy that's
//     turned is also lifted, so none has a fixed point and the space is a genuine manifold.
// A screw is only ever about the up (y) axis, so the flat camera can follow it by its yaw alone.
export type Vec3 = [number, number, number]
export type FlatFace = { normal: Vec3; dist: number; screw: number }
export type FlatRoom = {
  id: 'rhombic' | 'truncated' | 'half-turn' | 'quarter-turn' | 'third-turn' | 'sixth-turn'
  faces: FlatFace[] // in opposite pairs: face 2i and 2i + 1
  corners: Vec3[]
  edge: number // the length of its edges
}

const unit = (v: Vec3): Vec3 => {
  const l = Math.hypot(...v)
  return v.map((x) => x / l) as Vec3
}
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const pairs = (normals: Vec3[], dist: (n: Vec3) => number, screw = 0): FlatFace[] =>
  normals.flatMap((n) => [n, n.map((x) => -x) as Vec3]).map((n) => ({ normal: unit(n), dist: dist(unit(n)), screw }))
const signs = [1, -1]

// faces (±1, ±1, 0) and turns, at √2: corners (±2, 0, 0) and turns, and (±1, ±1, ±1)
export const RHOMBIC: FlatRoom = {
  id: 'rhombic',
  faces: pairs(
    [
      [1, 1, 0],
      [1, -1, 0],
      [0, 1, 1],
      [0, 1, -1],
      [1, 0, 1],
      [1, 0, -1],
    ],
    () => Math.SQRT2,
  ),
  corners: [
    ...[0, 1, 2].flatMap((i) => signs.map((s) => [0, 1, 2].map((j) => (j === i ? 2 * s : 0)) as Vec3)),
    ...signs.flatMap((x) => signs.flatMap((y) => signs.map((z) => [x, y, z] as Vec3))),
  ],
  edge: Math.sqrt(3),
}

// The truncated octahedron: halfway to the body-centred cubic lattice's nearest points, S·(±1, ±1, ±1) (the
// hexagons) and S·(±2, 0, 0) (the squares). S puts the hexagons √2 out; the squares are then S out. Its corners
// are S·(0, ±½, ±1) in every order.
const S = Math.SQRT2 / (Math.sqrt(3) / 2)
export const TRUNCATED: FlatRoom = {
  id: 'truncated',
  faces: [
    ...pairs(
      [
        [1, 1, 1],
        [1, 1, -1],
        [1, -1, 1],
        [-1, 1, 1],
      ],
      () => Math.SQRT2,
    ),
    ...pairs(
      [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ],
      () => S,
    ),
  ],
  corners: [0, 1, 2].flatMap((zero) =>
    [0, 1, 2]
      .filter((half) => half !== zero)
      .flatMap((half) =>
        signs.flatMap((a) =>
          signs.map((b) => {
            const c: Vec3 = [0, 0, 0]
            c[half] = (a * S) / 2
            c[3 - zero - half] = b * S
            return c
          }),
        ),
      ),
  ),
  edge: S / Math.SQRT2,
}

// The cube: faces at √2, the up pair glued with a half or quarter turn
const H = Math.SQRT2
function cube(id: FlatRoom['id'], screw: number): FlatRoom {
  return {
    id,
    faces: [
      ...pairs(
        [
          [1, 0, 0],
          [0, 0, 1],
        ],
        () => H,
      ),
      ...pairs([[0, 1, 0]], () => H, screw),
    ],
    corners: signs.flatMap((x) => signs.flatMap((y) => signs.map((z) => [x * H, y * H, z * H] as Vec3))),
    edge: 2 * H,
  }
}
// The hexagonal prism: its six sides √2 out round the up axis, its floor and ceiling √2 down and up, glued with a
// third or sixth turn. Its corners are the hexagon's, R = √2 / cos 30° out, at 30° + k·60°.
const R = H / Math.cos(Math.PI / 6)
function hexPrism(id: FlatRoom['id'], screw: number): FlatRoom {
  return {
    id,
    faces: [
      ...pairs(
        [0, 1, 2].map((k) => [Math.cos((k * Math.PI) / 3), 0, Math.sin((k * Math.PI) / 3)] as Vec3),
        () => H,
      ),
      ...pairs([[0, 1, 0]], () => H, screw),
    ],
    corners: signs.flatMap((y) =>
      [0, 1, 2, 3, 4, 5].map((k) => {
        const a = Math.PI / 6 + (k * Math.PI) / 3
        return [R * Math.cos(a), y * H, R * Math.sin(a)] as Vec3
      }),
    ),
    edge: R,
  }
}
export const HALF_TURN = cube('half-turn', Math.PI)
export const QUARTER_TURN = cube('quarter-turn', Math.PI / 2)
export const THIRD_TURN = hexPrism('third-turn', (2 * Math.PI) / 3)
export const SIXTH_TURN = hexPrism('sixth-turn', Math.PI / 3)

export const FLAT_ROOMS = [RHOMBIC, TRUNCATED, HALF_TURN, QUARTER_TURN, THIRD_TURN, SIXTH_TURN]

// a 3×3 matrix, row after row
export type Mat3 = [Vec3, Vec3, Vec3]
export const IDENTITY3: Mat3 = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
]
const times = (m: Mat3, v: Vec3): Vec3 => [dot(m[0], v), dot(m[1], v), dot(m[2], v)]
const compose = (a: Mat3, b: Mat3): Mat3 =>
  a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j])) as Mat3
// the turn by angle a about the unit axis n, right-handed
export function turnAbout(n: Vec3, a: number): Mat3 {
  const c = Math.cos(a)
  const s = Math.sin(a)
  const [x, y, z] = n
  const o = 1 - c
  return [
    [c + o * x * x, o * x * y - s * z, o * x * z + s * y],
    [o * x * y + s * z, c + o * y * y, o * y * z - s * x],
    [o * x * z - s * y, o * y * z + s * x, c + o * z * z],
  ]
}
// the turn a face's glue gives whatever crosses it
export const glueTurnOf = (f: FlatFace): Mat3 => (f.screw ? turnAbout(f.normal, -f.screw) : IDENTITY3)

// how far x is inside each face (negative outside)
export const insideOf = (room: FlatRoom, x: Vec3) => room.faces.map((f) => f.dist - dot(f.normal, x))

// where x is, when it has wandered out of the room: back in through the faces it's beyond, and the turn that took
// (what heads along v outside heads along turn·v once it's back in)
export function crossFlat(room: FlatRoom, x: Vec3): { pos: Vec3; turn: Mat3 } {
  let p = x
  let turn = IDENTITY3
  for (let n = 0; n < 32; n++) {
    const out = insideOf(room, p)
    const worst = out.indexOf(Math.min(...out))
    if (out[worst] >= 0) break
    const f = room.faces[worst]
    const g = glueTurnOf(f)
    p = times(g, p.map((v, i) => v - 2 * f.dist * f.normal[i]) as Vec3)
    turn = compose(g, turn)
  }
  return { pos: p, turn }
}
export const homeFlat = (room: FlatRoom, x: Vec3): Vec3 => crossFlat(room, x).pos
// a turn about the up axis, as the yaw it adds (lattice.ts, rotY: its top row is cos a, 0, sin a)
export const yawOf = (m: Mat3) => Math.atan2(m[0][2], m[0][0])

// The room's lines, met whole by the shader as a ray enters the room: a pillar down each axis (from the middle of
// one face, through the centre, to the middle of its opposite) and every edge (between two corners that share two
// faces). Each runs from a, a unit direction w, len long; axis is the pillar's axis, or −1 for an edge.
export const MAX_SEGMENTS = 44 // the truncated octahedron: 7 pillars and 36 edges
export type Segment = { a: Vec3; w: Vec3; len: number; axis: number }
export function segmentsOf(room: FlatRoom): Segment[] {
  const on = (f: FlatFace, c: Vec3) => Math.abs(dot(f.normal, c) - f.dist) < 1e-9
  const pillars = room.faces
    .filter((_, i) => i % 2 === 0)
    .map((f, axis) => ({
      a: f.normal.map((x) => -x * f.dist) as Vec3,
      w: f.normal,
      len: 2 * f.dist,
      axis,
    }))
  const edges: Segment[] = []
  room.corners.forEach((c, i) =>
    room.corners.forEach((d, j) => {
      if (j <= i || room.faces.filter((f) => on(f, c) && on(f, d)).length < 2) return
      const len = Math.hypot(d[0] - c[0], d[1] - c[1], d[2] - c[2])
      edges.push({ a: c, w: [(d[0] - c[0]) / len, (d[1] - c[1]) / len, (d[2] - c[2]) / len], len, axis: -1 })
    }),
  )
  return [...pillars, ...edges]
}

// for each two faces, the cosine between their normals if they share an edge, else 2 (the shader's edges)
export function pairCosOf(room: FlatRoom): number[] {
  const n = room.faces.length
  const out = new Array(n * n).fill(2)
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      if (i === j) continue
      // they share an edge when two corners lie on both
      const on = (k: number, c: Vec3) => Math.abs(dot(room.faces[k].normal, c) - room.faces[k].dist) < 1e-9
      if (room.corners.filter((c) => on(i, c) && on(j, c)).length >= 2)
        out[i * n + j] = dot(room.faces[i].normal, room.faces[j].normal)
    }
  return out
}
