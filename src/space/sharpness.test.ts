import { describe, expect, it } from 'vitest'
import { adapt, LEAST, sharpness, startFor, TARGET_GPU, type Sharpness } from './sharpness'

// Frames on a GPU whose time per frame grows with the pixels: `full` seconds at level 1. Run for a while.
function run(s: Sharpness, full: number, from: number, seconds: number, most = 0.75) {
  let now = from
  while (now < from + seconds) {
    now += 1 / 60
    s = adapt(s, full * s.level * s.level, now, most, TARGET_GPU)
  }
  return { s, now }
}
const gpu = (s: Sharpness, full: number) => full * s.level * s.level

describe('automatic sharpness', () => {
  it('settles where the GPU meets its aim, within a couple of seconds', () => {
    // a 4K screen at twice the density at 0.75: 16 ms, as Poincaré measured; so 28 ms at level 1
    const { s } = run(sharpness(0.75), 0.0284, 0, 2)
    expect(gpu(s, 0.0284)).toBeLessThan(TARGET_GPU * 1.15)
    expect(gpu(s, 0.0284)).toBeGreaterThan(TARGET_GPU * 0.6)
  })

  it('does not fall below the least, however slow', () => {
    const { s } = run(sharpness(0.75), 5, 0, 20)
    expect(s.level).toBe(LEAST)
  })

  it('rises when there is time to spare, but not past the most asked for', () => {
    const { s } = run(sharpness(0.3), 0.004, 0, 30)
    expect(s.level).toBe(0.75)
  })

  it('rises only part way when the most would be too slow', () => {
    const { s } = run(sharpness(0.2), 0.0284, 0, 30)
    expect(s.level).toBeLessThan(0.75)
    expect(gpu(s, 0.0284)).toBeLessThan(TARGET_GPU * 1.15)
    expect(gpu(s, 0.0284)).toBeGreaterThan(TARGET_GPU * 0.6)
  })

  it('follows the most straight down when the person lowers it', () => {
    expect(adapt(sharpness(1), 0.001, 0.1, 0.5, TARGET_GPU).level).toBe(0.5)
  })

  it('starts big screens on fewer pixels', () => {
    expect(startFor(1920 * 1080, 0.75)).toBe(0.75)
    const tv = startFor(3840 * 2160, 0.75)
    expect(3840 * 2160 * tv * tv).toBeCloseTo(2_000_000, -3)
  })
})
