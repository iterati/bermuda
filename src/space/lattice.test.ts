import { describe, expect, it } from 'vitest'
import {
  angleOf,
  cellOf,
  frameOf,
  home,
  localOf,
  rotY,
  TWISTS,
  turnsOf,
  wallOf,
  type Twist,
  type Vec3,
} from './lattice'

// a seeded random, so a failure repeats
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 2 ** 32
  }
}
const close = (a: Vec3, b: Vec3, eps = 1e-9) => a.every((x, i) => Math.abs(x - b[i]) < eps)
const dist2 = (a: Vec3, b: Vec3) => a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0)
// the twelve neighbours: the face centres doubled
const NEIGHBOURS: Vec3[] = [
  [2, 2, 0], [2, -2, 0], [-2, 2, 0], [-2, -2, 0],
  [2, 0, 2], [2, 0, -2], [-2, 0, 2], [-2, 0, -2],
  [0, 2, 2], [0, 2, -2], [0, -2, 2], [0, -2, -2],
] // prettier-ignore
const lattice = (r: () => number): Vec3 => {
  // a random lattice point: a sum of the generators
  const n = () => Math.floor(r() * 9) - 4
  const [a, b, c] = [n(), n(), n()]
  return [2 * (a + b), 2 * (a + c), 2 * (b + c)]
}

describe('the rhombic dodecahedral space', () => {
  it('finds the nearest lattice point', () => {
    const r = rng(1)
    for (let i = 0; i < 2000; i++) {
      const p: Vec3 = [r() * 20 - 10, r() * 20 - 10, r() * 20 - 10]
      const c = cellOf(p)
      expect(c.every((x) => x % 2 === 0) && (c[0] + c[1] + c[2]) % 4 === 0).toBe(true)
      for (const n of NEIGHBOURS) {
        const other: Vec3 = [c[0] + n[0], c[1] + n[1], c[2] + n[2]]
        expect(dist2(p, c)).toBeLessThanOrEqual(dist2(p, other) + 1e-9)
      }
      // inside its room: the room is the lattice's Voronoi cell
      expect(wallOf([p[0] - c[0], p[1] - c[1], p[2] - c[2]])).toBeGreaterThanOrEqual(-1e-9)
    }
  })

  it('has its walls where the faces are', () => {
    expect(wallOf([0, 0, 0])).toBeCloseTo(Math.SQRT2)
    expect(wallOf([1, 1, 0])).toBeCloseTo(0) // a face's centre
    expect(wallOf([2, 0, 0])).toBeCloseTo(0) // a vertex
    expect(wallOf([1, 1, 1])).toBeCloseTo(0)
  })

  it('turns the copies above and below, not beside', () => {
    expect(turnsOf([2, 0, 2], 4)).toBe(0)
    expect(turnsOf([2, 2, 0], 4)).toBe(1)
    expect(turnsOf([0, -2, 2], 4)).toBe(3)
    expect(turnsOf([0, 4, 4], 2)).toBe(0)
    expect(turnsOf([2, 2, 0], 1)).toBe(0)
  })

  for (const twist of TWISTS) {
    it(`is one room, the same from every copy, at twist ${twist}`, () => {
      // moving a point by any of the space's motions lands it on the same spot of the room
      const r = rng(twist)
      for (let i = 0; i < 1000; i++) {
        const p: Vec3 = [r() * 8 - 4, r() * 8 - 4, r() * 8 - 4]
        if (Math.abs(wallOf(localOf(p, twist))) < 1e-6) continue // on a wall the copy is a tie
        const v = lattice(r)
        const q = rotY(angleOf(v, twist), p)
        const moved: Vec3 = [q[0] + v[0], q[1] + v[1], q[2] + v[2]]
        expect(close(localOf(moved, twist), localOf(p, twist), 1e-6)).toBe(true)
      }
    })

    it(`brings the camera home without changing the view, at twist ${twist}`, () => {
      const r = rng(10 + twist)
      for (let i = 0; i < 300; i++) {
        const cam = { pos: [r() * 12 - 6, r() * 12 - 6, r() * 12 - 6] as Vec3, yaw: r() * 6, pitch: r() - 0.5 }
        const back = home(cam, twist as Twist)
        expect(cellOf(back.pos)).toEqual([0, 0, 0])
        // what lies a step ahead is the same spot of the room
        const ahead = (c: typeof cam, d: number): Vec3 => {
          const f = frameOf(c).forward
          return [c.pos[0] + f[0] * d, c.pos[1] + f[1] * d, c.pos[2] + f[2] * d]
        }
        for (const d of [0.3, 1.7, 5]) {
          const a = localOf(ahead(cam, d), twist)
          if (Math.abs(wallOf(a)) < 1e-6) continue
          expect(close(a, localOf(ahead(back, d), twist), 1e-6)).toBe(true)
        }
      }
    })
  }
})
