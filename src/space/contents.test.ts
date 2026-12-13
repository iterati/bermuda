import { describe, expect, it } from 'vitest'
import {
  blobAt,
  BLOBS,
  BREATH,
  CELL,
  CONTENTS_GLSL,
  FRACTAL_EDGE,
  FRACTAL_PUSH,
  FRACTAL_SCALE,
  GAP,
  HEAVE,
  MELT,
  MOTE,
  REACH,
  RING,
  SCENES,
  SPREAD,
  SWARM_EDGE,
  THICK,
  WOBBLE,
} from './contents'

const times = Array.from({ length: 400 }, (_, i) => i * 1.37)
// the room's inradius, in room units: things beyond it would poke through a wall
const INRADIUS = Math.SQRT2

describe('contents', () => {
  it('stays well inside the room', () => {
    expect(REACH).toBeLessThan(INRADIUS - 0.1)
  })

  it('gives the shader every number it needs', () => {
    expect(CONTENTS_GLSL).not.toMatch(/undefined|NaN/)
    expect(SCENES.map((s) => s.id)).toEqual(['lava', 'swarm', 'fractal'])
  })

  it('lava: the blobs, melted together, stay within reach', () => {
    // the shader's lava, here in JavaScript: every point on the sphere at REACH must be outside it
    const smin = (a: number, b: number, k: number) => {
      const h = Math.max(k - Math.abs(a - b), 0) / k
      return Math.min(a, b) - h * h * k * 0.25
    }
    const directions = Array.from({ length: 300 }, (_, i) => {
      const y = 1 - (2 * (i + 0.5)) / 300 // spread evenly over the sphere
      const r = Math.sqrt(1 - y * y)
      const a = i * 2.39996
      return [Math.cos(a) * r, y, Math.sin(a) * r]
    })
    let nearest = Infinity
    for (const t of times) {
      const at = BLOBS.map((_, i) => blobAt(i, t))
      for (const u of directions) {
        const p = u.map((v) => v * REACH)
        let d = 1e5
        at.forEach((c, i) => (d = smin(d, Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) - BLOBS[i].size, MELT)))
        nearest = Math.min(nearest, d)
      }
    }
    expect(nearest).toBeGreaterThan(0.02)
  })

  it('lava: the blobs move', () => {
    for (let i = 0; i < BLOBS.length; i++) {
      const [a, b] = [blobAt(i, 0), blobAt(i, 2)]
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(0.05)
    }
  })

  it('swarm: a mote never leaves its cell, so the nearest cell is the only one to ask', () => {
    expect(GAP).toBeGreaterThan(0)
    expect(SPREAD).toBeCloseTo((CELL / 2) * Math.sqrt(3) + WOBBLE * Math.sqrt(3) + MOTE, 12)
  })

  it('swarm: the motes stay within reach, however the swirl heaves them', () => {
    // a mote's cell centre is within SWARM_EDGE of the middle in the swirled frame; the swirl turns about y,
    // which keeps distances, and heaves by at most HEAVE
    expect(SWARM_EDGE + SPREAD + HEAVE).toBeLessThanOrEqual(REACH + 1e-12)
    // and the ring reaches that far, so the cloud is cut by the edge rather than too small to need it
    expect(RING + THICK + BREATH).toBeGreaterThan(SWARM_EDGE - 0.1)
  })

  it('fractal: stays within reach, and its edge cuts nothing off', () => {
    expect(FRACTAL_EDGE).toBeLessThan(REACH)
    // each fold doubles and pushes out by FRACTAL_PUSH, so nothing it keeps is further out than the push
    expect(Math.hypot(...FRACTAL_PUSH) / FRACTAL_SCALE + 0.05).toBeLessThan(FRACTAL_EDGE)
  })
})
