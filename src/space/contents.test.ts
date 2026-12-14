import { describe, expect, it } from 'vitest'
import {
  CONTENTS_GLSL,
  flatFurnish,
  FRACTAL_EDGE,
  FRACTAL_PUSH,
  FRACTAL_SCALE,
  furnish,
  HALF,
  LAP,
  MAX_AXES,
  REACH,
  SCENES,
  SHAPE_EDGES,
  type Vec3,
} from './contents'
import { ICOSAHEDRON, PROJECTIVE, SPACES } from './curved'
import { FLAT_ROOMS, glueTurnOf, insideOf } from './flat'

const same = (a: Vec3, b: Vec3) => a.every((x, i) => Math.abs(x - b[i]) < 1e-9)
const neg = (a: Vec3): Vec3 => [-a[0], -a[1], -a[2]]

// every room, as the shader is told of it
const ROOMS = [...FLAT_ROOMS.map(flatFurnish), ...[...SPACES, PROJECTIVE].map(furnish)]

describe('contents', () => {
  it('the fractal stays well inside the room', () => {
    expect(REACH).toBeLessThan(HALF - 0.1)
    expect(FRACTAL_EDGE).toBeLessThan(REACH)
    expect(Math.hypot(...FRACTAL_PUSH) / FRACTAL_SCALE + 0.05).toBeLessThan(FRACTAL_EDGE)
  })

  it('gives the shader every number it needs', () => {
    expect(CONTENTS_GLSL).not.toMatch(/undefined|NaN/)
    // neon first: the page starts there
    expect(SCENES.map((s) => s.id)).toEqual(['neon', 'fractal', 'sponge'])
    expect(ROOMS).toHaveLength(10)
    for (const room of ROOMS) {
      expect(room.axes.length).toBeLessThanOrEqual(MAX_AXES)
      expect(room.halves).toHaveLength(room.axes.length)
    }
  })

  it('fits the sponge across every glue it calls exact: whole cells, quarter turns', () => {
    const whole = (x: number) => Math.abs(x - Math.round(x)) < 1e-9
    for (const room of FLAT_ROOMS) {
      const { cell, exact } = flatFurnish(room)
      const fits = room.faces.every((f) => {
        const slide = f.normal.map((x) => (2 * f.dist * x) / cell)
        const turn = glueTurnOf(f).flat()
        return slide.every(whole) && turn.every(whole)
      })
      expect([room.id, fits]).toEqual([room.id, exact])
    }
    expect(ROOMS.filter((r) => r.exact)).toHaveLength(4)
  })

  it('has six axes, each through the centres of two opposite faces', () => {
    const { axes } = furnish(SPACES[0])
    for (const u of axes)
      expect(ICOSAHEDRON.some((v) => same(v, u)) && ICOSAHEDRON.some((v) => same(v, neg(u)))).toBe(true)
    for (let i = 0; i < 6; i++)
      for (let j = i + 1; j < 6; j++) expect(same(axes[i], axes[j]) || same(axes[i], neg(axes[j]))).toBe(false)
  })

  it('the corners are the room’s', () => {
    for (const r of FLAT_ROOMS) for (const c of r.corners) expect(Math.min(...insideOf(r, c))).toBeCloseTo(0, 9)
    expect(FLAT_ROOMS.map((r) => r.corners.length)).toEqual([14, 24, 8, 8, 12, 12])
    expect(LAP).toBeCloseTo(2 * HALF, 12)
  })
  // every axis's screw matches its faces': the pillars' patterns run on through the walls by it
  it('each axis carries its faces’ screw', () => {
    for (const r of FLAT_ROOMS) flatFurnish(r).screws.forEach((s, i) => expect(s).toBe(r.faces[2 * i].screw))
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
