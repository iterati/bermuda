import { describe, expect, it } from 'vitest'
import {
  across,
  BLOBS,
  BREATHE,
  CONTENTS_GLSL,
  copiesOf,
  CORNER_SHARE,
  flatFurnish,
  FRACTAL_EDGE,
  FRACTAL_PUSH,
  FRACTAL_SCALE,
  furnish,
  HALF,
  LAP,
  MAX_AXES,
  MAX_CORNERS,
  MELT,
  MOTE_FAR,
  MOTES,
  PERIOD,
  pointOf,
  REACH,
  SCENES,
  SHAPE_EDGES,
  type Furnishing,
  travellerAt,
  type Traveller,
  type Vec3,
} from './contents'
import { apply, homeOf, ICOSAHEDRON, PROJECTIVE, SPACES, toPlane, type Vec4 } from './curved'
import { FLAT_ROOMS, homeFlat, insideOf } from './flat'

const close = (a: number[], b: number[], by = 1e-9) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], -Math.log10(by)))
const out = (u: Vec3, offset: number, turn: number): Vec3 => {
  const [e1, e2] = across(u)
  return [0, 1, 2].map((i) => offset * (Math.cos(turn) * e1[i] + Math.sin(turn) * e2[i])) as Vec3
}
const same = (a: Vec3, b: Vec3) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9)
const neg = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]]
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const off = (n: number[], u: Vec3) => {
  const l = Math.hypot(n[0], n[1], n[2])
  return l > 1e-9 && Math.abs(dot(n, u) / l) < 0.99
}

// every room: how far a point (room units, as the shader places it) is from each face that isn't on axis u, and
// where a point that has wandered out comes back in
type Room = {
  name: string
  room: Furnishing
  size: number
  k: 1 | -1 | 0
  otherFaces: (x: Vec4, u: Vec3) => number
  home: (x: Vec4) => Vec4
}
const ROOMS: Room[] = [
  ...FLAT_ROOMS.map((r) => ({
    name: r.id,
    room: flatFurnish(r),
    size: 1,
    k: 0 as const,
    otherFaces: (x: Vec4, u: Vec3) =>
      Math.min(...r.faces.filter((f) => off(f.normal, u)).map((f) => f.dist - dot(f.normal, x))),
    home: (x: Vec4) => [...homeFlat(r, [x[0], x[1], x[2]]), 1] as Vec4,
  })),
  ...[...SPACES, PROJECTIVE].map((s) => {
    const size = s.inradius / Math.SQRT2
    return {
      name: s.id,
      room: furnish(s),
      size,
      k: s.k,
      otherFaces: (x: Vec4, u: Vec3) =>
        Math.min(...s.faces.filter((f) => off(f.normal, u)).map((f) => toPlane(x, f.normal, s.k) / size)),
      home: (x: Vec4) => apply(homeOf(s, x), x),
    }
  }),
]

describe('contents', () => {
  it('the fractal stays well inside the room', () => {
    expect(REACH).toBeLessThan(HALF - 0.1)
    expect(FRACTAL_EDGE).toBeLessThan(REACH)
    expect(Math.hypot(...FRACTAL_PUSH) / FRACTAL_SCALE + 0.05).toBeLessThan(FRACTAL_EDGE)
  })

  it('gives the shader every number it needs', () => {
    expect(CONTENTS_GLSL).not.toMatch(/undefined|NaN/)
    expect(SCENES.map((s) => s.id)).toEqual(['lava', 'swarm', 'fractal', 'neon'])
    expect(ROOMS).toHaveLength(10)
    for (const { room } of ROOMS) {
      expect(room.axes.length).toBeLessThanOrEqual(MAX_AXES)
      expect(room.halves).toHaveLength(room.axes.length)
      expect(room.corners.length).toBeLessThanOrEqual(MAX_CORNERS)
    }
  })

  it('has six axes, each through the centres of two opposite faces', () => {
    const { axes } = furnish(SPACES[0])
    for (const u of axes)
      expect(ICOSAHEDRON.some((v) => same(v, u)) && ICOSAHEDRON.some((v) => same(v, neg(u)))).toBe(true)
    for (let i = 0; i < 6; i++)
      for (let j = i + 1; j < 6; j++) expect(same(axes[i], axes[j]) || same(axes[i], neg(axes[j]))).toBe(false)
  })

  // The heart of it: a traveller just out through a wall must be where the wall's glue puts it, back in the room.
  it('a traveller out through a wall comes back in where the glue puts it, in every space', () => {
    for (const { name, room, size, k, home } of ROOMS)
      room.axes.forEach((u, i) => {
        const half = room.halves[i]
        for (const side of [1, -1]) {
          const at = side * (half + 0.03)
          const turn = 0.7
          const outside = pointOf(u, at, out(u, 0.4, turn), size, k)
          const copies = copiesOf(at, turn, room.screws[i], room.mirrored, 0.1, half)
          expect(copies, name).toHaveLength(2)
          const [a, t] = copies[0]
          expect(Math.abs(a)).toBeLessThan(half)
          close(pointOf(u, a, out(u, 0.4, t), size, k), home(outside))
          // and its copy through the wall is the traveller itself, just outside
          close(pointOf(u, copies[1][0], out(u, 0.4, copies[1][1]), size, k), outside)
        }
      })
  })

  // A traveller is drawn twice near the wall it crosses, and only then; so it must stay clear of every other face.
  it('every traveller stays clear of the faces it does not cross, in every space', () => {
    const reachOf = (t: Traveller, blob: boolean) => (blob ? t.size + MELT / 4 : Math.max(t.size, MOTE_FAR))
    for (const { name, room, size, k, otherFaces } of ROOMS)
      for (const [list, blob] of [
        [MOTES, false],
        [BLOBS, true],
      ] as const)
        for (const t of list) {
          if (t.axis >= room.axes.length) continue
          const u = room.axes[t.axis]
          const half = room.halves[t.axis]
          const offset = t.offset * room.widths[t.axis]
          let least = Infinity
          for (let a = -half; a <= half + 1e-9; a += half / 30)
            for (let j = 0; j < 48; j++)
              least = Math.min(least, otherFaces(pointOf(u, a, out(u, offset, (j / 48) * 2 * Math.PI), size, k), u))
          expect(least, `${name}: axis ${t.axis}, offset ${offset.toFixed(2)}`).toBeGreaterThan(reachOf(t, blob))
        }
  })

  it('the corners are the room’s, and their gel stays small beside the edges', () => {
    for (const r of FLAT_ROOMS) for (const c of r.corners) expect(Math.min(...insideOf(r, c))).toBeCloseTo(0, 9)
    expect(FLAT_ROOMS.map((r) => r.corners.length)).toEqual([14, 24, 8, 8, 12, 12])
    expect(CORNER_SHARE * (1 + BREATHE)).toBeLessThan(0.3)
  })

  it('travellers keep moving, and wrap round the room', () => {
    const t = MOTES[0]
    const at = (time: number) => copiesOf(...travellerAt(t, time, 0), 0, false, 0)[0][0]
    expect(at(1)).not.toBeCloseTo(at(0), 3)
    for (let time = 0; time < 200; time += 3.1) expect(Math.abs(at(time))).toBeLessThanOrEqual(HALF + 1e-9)
    expect(LAP).toBeCloseTo(2 * HALF, 12)
  })

  // so the time shift can be a share of the cycle, and the clock can wrap round it unseen
  it('everything comes back to where it was after one cycle, in every space', () => {
    for (const { room, size, k } of ROOMS)
      for (const t of [...MOTES, ...BLOBS]) {
        expect(Math.abs(t.laps % 2), 'an even number of rooms a cycle').toBe(0)
        expect(Number.isInteger(t.turns)).toBe(true)
        if (t.axis >= room.axes.length) continue
        const u = room.axes[t.axis]
        const half = room.halves[t.axis]
        for (const time of [0, 13.7]) {
          const place = (when: number) => {
            const [[a, turn]] = copiesOf(
              ...travellerAt(t, when, room.screws[t.axis], half),
              room.screws[t.axis],
              room.mirrored,
              0,
              half,
            )
            return pointOf(u, a, out(u, t.offset, turn), size, k)
          }
          close(place(time + PERIOD), place(time), 1e-6)
        }
      }
  })
})

describe('the neon shapes', () => {
  it('are the five solids, each with its faces 1 from the centre', () => {
    expect(SHAPE_EDGES.map((e) => e.length)).toEqual([12, 24, 30, 30, 12])
    for (const edges of SHAPE_EDGES) {
      const lengths = edges.map(([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))
      for (const l of lengths) expect(l).toBeCloseTo(lengths[0], 9)
      // every vertex is further out than the faces, and no further than the shapes' ball allows
      for (const [a] of edges) expect(Math.hypot(...a)).toBeGreaterThan(1)
      for (const [a] of edges) expect(Math.hypot(...a)).toBeLessThan(1.8)
    }
  })
})
