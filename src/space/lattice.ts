// The rhombic dodecahedral space: one room, a rhombic dodecahedron, with its faces glued in pairs.
// Copies of the room fill ordinary space, one around each point of the face-centred cubic lattice: the points with
// even coordinates whose sum is a multiple of 4. The room around the origin has vertices (±2,0,0) and its turns,
// and (±1,±1,±1); its faces lie on the planes |a| + |b| = 2 for each pair of axes a, b.
//
// A twist turns the copies about the up (y) axis: the copy at lattice point v is turned by turns(v) steps of
// 360°/twist, where turns(v) = v.y/2 mod twist. That is a homomorphism the turn itself leaves alone, so the copies
// form a group that acts freely, and the room's faces glue up into a genuine flat space for twist 1 (straight across:
// a 3-torus), 2 (half turns) and 4 (quarter turns). The room is symmetric under those turns, so the copies still fill
// space exactly. The shader (shader.ts) does the same sums per pixel; this file is what the camera and tests use.
export type Vec3 = [number, number, number]
export type Twist = 1 | 2 | 4
export const TWISTS: Twist[] = [1, 2, 4]

// The lattice point nearest p: the centre of the copy p is in. The face-centred cubic lattice is D3 doubled; the
// nearest D3 point rounds every coordinate, and if the sum comes out odd re-rounds the worst one the other way.
export function cellOf(p: Vec3): Vec3 {
  const h = p.map((x) => x / 2)
  const f = h.map((x) => Math.floor(x + 0.5))
  if (mod(f[0] + f[1] + f[2], 2) !== 0) {
    const e = h.map((x, i) => x - f[i])
    const a = e.map(Math.abs)
    const i = a[0] >= a[1] && a[0] >= a[2] ? 0 : a[1] >= a[2] ? 1 : 2
    f[i] += e[i] >= 0 ? 1 : -1
  }
  return [f[0] * 2, f[1] * 2, f[2] * 2]
}

export const mod = (a: number, n: number) => ((a % n) + n) % n

// how many steps the copy at lattice point v is turned
export const turnsOf = (v: Vec3, twist: Twist) => mod(Math.round(v[1] / 2), twist)
export const angleOf = (v: Vec3, twist: Twist) => (turnsOf(v, twist) * 2 * Math.PI) / twist

// turn p about the y axis by a (the shader's rotY)
export function rotY(a: number, p: Vec3): Vec3 {
  const c = Math.cos(a)
  const s = Math.sin(a)
  return [c * p[0] + s * p[2], p[1], -s * p[0] + c * p[2]]
}

// where p sits inside its own copy of the room, in the room's own frame
export function localOf(p: Vec3, twist: Twist): Vec3 {
  const c = cellOf(p)
  return rotY(-angleOf(c, twist), [p[0] - c[0], p[1] - c[1], p[2] - c[2]])
}

// how far p (in the room's frame) is from the room's nearest face; negative outside
export function wallOf(q: Vec3): number {
  const [x, y, z] = q.map(Math.abs)
  return (2 - Math.max(x + y, y + z, x + z)) / Math.SQRT2
}

// The camera, kept in the room around the origin: when it walks out through a face it comes back in through the
// face that one is glued to, turned to match. Nothing on screen changes; only the numbers stay small.
export type Camera = { pos: Vec3; yaw: number; pitch: number }
export function home(cam: Camera, twist: Twist): Camera {
  const c = cellOf(cam.pos)
  if (c[0] === 0 && c[1] === 0 && c[2] === 0) return cam
  const a = angleOf(c, twist)
  return { pos: localOf(cam.pos, twist), yaw: cam.yaw - a, pitch: cam.pitch }
}

// the camera's frame: right, up and forward, as yaw turns forward like rotY does
export function frameOf(cam: Camera): { right: Vec3; up: Vec3; forward: Vec3 } {
  const { yaw, pitch } = cam
  const forward: Vec3 = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)]
  const right: Vec3 = [Math.cos(yaw), 0, -Math.sin(yaw)]
  const up: Vec3 = [
    forward[1] * right[2] - forward[2] * right[1],
    forward[2] * right[0] - forward[0] * right[2],
    forward[0] * right[1] - forward[1] * right[0],
  ]
  return { right, up, forward }
}
