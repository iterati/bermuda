import { describe, expect, it } from 'vitest'
import {
  crossFlat,
  FLAT_ROOMS,
  glueTurnOf,
  insideOf,
  MAX_SEGMENTS,
  segmentsOf,
  yawOf,
  type Mat3,
  type Vec3,
} from './flat'

const times = (m: Mat3, v: Vec3): Vec3 => m.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]) as Vec3
const near = (a: number[], b: number[], eps = 1e-9) => a.every((x, i) => Math.abs(x - b[i]) < eps)

describe('flat rooms', () => {
  it('pairs every face with its opposite, at the same distance and with the same screw', () => {
    for (const room of FLAT_ROOMS)
      for (let i = 0; i < room.faces.length; i += 2) {
        const [a, b] = [room.faces[i], room.faces[i + 1]]
        expect(
          near(
            a.normal,
            b.normal.map((x) => -x),
          ),
          room.id,
        ).toBe(true)
        expect(a.dist).toBeCloseTo(b.dist, 12)
        expect(a.screw).toBe(b.screw)
      }
  })

  it('turns only about the up axis, so the camera can follow by its yaw', () => {
    for (const room of FLAT_ROOMS)
      for (const f of room.faces) if (f.screw) expect(Math.abs(f.normal[1]), room.id).toBeCloseTo(1, 12)
  })

  // the copies fill space only if the room is the same once turned: faces onto faces, corners onto corners
  it('is the same room turned by any of its glues', () => {
    for (const room of FLAT_ROOMS)
      for (const f of room.faces) {
        const g = glueTurnOf(f)
        for (const h of room.faces) {
          const n = times(g, h.normal)
          expect(
            room.faces.some((k) => near(k.normal, n) && Math.abs(k.dist - h.dist) < 1e-9),
            room.id,
          ).toBe(true)
        }
        for (const c of room.corners)
          expect(
            room.corners.some((d) => near(d, times(g, c))),
            room.id,
          ).toBe(true)
      }
  })

  it('brings a point just out through any face back in, and out through the partner it comes back', () => {
    for (const room of FLAT_ROOMS)
      room.faces.forEach((f, i) => {
        // a point just past the middle of face i, a little off centre
        const off: Vec3 = [0.13, -0.07, 0.11]
        const along = off[0] * f.normal[0] + off[1] * f.normal[1] + off[2] * f.normal[2]
        const x = f.normal.map((n, j) => n * (f.dist + 0.02) + (off[j] - along * n) * 0.3) as Vec3
        const { pos, turn } = crossFlat(room, x)
        expect(Math.min(...insideOf(room, pos)), room.id).toBeGreaterThanOrEqual(-1e-9)
        // it came in by the partner face (i ^ 1); the partner's turn undoes the glue's, and sliding back out
        // through face i lands it where it was
        const partner = room.faces[i ^ 1]
        const undo = glueTurnOf(partner)
        const back = times(undo, pos).map((v, j) => v + 2 * f.dist * f.normal[j]) as Vec3
        expect(near(back, x), room.id).toBe(true)
        expect(insideOf(room, pos)[i ^ 1], 'just in through the partner').toBeLessThan(0.03)
        const v: Vec3 = [0.3, 0.5, -0.8]
        expect(near(times(undo, times(turn, v)), v)).toBe(true)
        if (f.screw) expect(Math.abs(yawOf(turn))).toBeCloseTo(f.screw, 9)
        else expect(yawOf(turn)).toBeCloseTo(0, 12)
      })
  })
})

describe('the room as lines', () => {
  it('has a pillar for each axis and every edge once, each lying on the room', () => {
    const edges = {
      rhombic: 24,
      truncated: 36,
      'half-turn': 12,
      'quarter-turn': 12,
      'third-turn': 18,
      'sixth-turn': 18,
    }
    for (const room of FLAT_ROOMS) {
      const segs = segmentsOf(room)
      expect(segs.filter((s) => s.axis >= 0)).toHaveLength(room.faces.length / 2)
      expect(
        segs.filter((s) => s.axis < 0),
        room.id,
      ).toHaveLength(edges[room.id])
      expect(segs.length).toBeLessThanOrEqual(MAX_SEGMENTS)
      for (const s of segs) {
        const b = s.a.map((x, i) => x + s.w[i] * s.len) as Vec3
        expect(Math.hypot(...s.w)).toBeCloseTo(1, 12)
        // both ends, and the middle, are in the room (on its surface or inside)
        for (const x of [s.a, b, s.a.map((v, i) => (v + b[i]) / 2) as Vec3])
          expect(Math.min(...insideOf(room, x)), room.id).toBeGreaterThanOrEqual(-1e-9)
        // an edge has its two faces' edge length and lies on two faces
        if (s.axis < 0) {
          const mid = s.a.map((v, i) => (v + b[i]) / 2) as Vec3
          expect(insideOf(room, mid).filter((d) => Math.abs(d) < 1e-9).length).toBeGreaterThanOrEqual(2)
        }
      }
    }
  })
})
