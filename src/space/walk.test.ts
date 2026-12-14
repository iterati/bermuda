import { describe, expect, it } from 'vitest'
import { AXES, snapped, stepWalk, turnAt, type Vec3 } from './walk'

describe('the walk through the sponge', () => {
  it('never turns straight back, and only ever flies along an axis', () => {
    for (const dir of AXES)
      for (let pick = 0; pick < 1; pick += 0.01) {
        const next = turnAt(dir, pick)
        expect(AXES).toContainEqual(next)
        expect(next.every((x, i) => x === -dir[i])).toBe(false)
      }
  })

  it('stops at each crossing, the cells’ centres, and keeps to the line', () => {
    let pos: Vec3 = [0.3, -0.2, 0.1]
    let dir: Vec3 = [0, 0, 1]
    const cell = 2
    let crossings = 0
    for (let i = 0; i < 2000; i++) {
      const s = stepWalk(pos, dir, cell, 0.01, 1 / 60, () => 0.9)
      if (s.crossed) {
        crossings++
        // at a crossing it's at a cell's centre along the way it was going
        const ax = dir.findIndex((x) => x !== 0)
        expect(Math.abs(s.pos[ax] / cell - Math.round(s.pos[ax] / cell))).toBeLessThan(1e-9)
      }
      pos = s.pos
      dir = s.dir
    }
    expect(crossings).toBeGreaterThan(3)
    // pulled onto the lines through the centres: every coordinate but one near a whole cell
    const off = pos.map((x) => Math.abs(x / cell - Math.round(x / cell)))
    expect(off.filter((x) => x > 0.01).length).toBeLessThanOrEqual(1)
  })

  it('snaps a turned direction to the nearest axis', () => {
    expect(snapped([0.9, 0, 0.3])).toEqual([1, 0, 0])
    expect(snapped([-0.2, 0, -0.95])).toEqual([0, 0, -1])
  })
})
