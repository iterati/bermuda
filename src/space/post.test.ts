import { describe, expect, it } from 'vitest'
import { FAR_DISTANCE, SCENES, sceneFragment } from './contents'
import { CURVED_FRAGMENT } from './curvedShader'
import { GRADES, KNOBS } from './knobs'
import { BLOOM_DOWN, BLOOM_LEVELS, BLOOM_UP, bloomSizes, POST_KNOBS, postFragment, tintOf, TONE_GLSL } from './post'
import { FRAGMENT } from './shader'

const programs = [FRAGMENT, CURVED_FRAGMENT].flatMap((f) =>
  SCENES.flatMap((_, scene) => [true, false].map((hdr) => ({ hdr, source: sceneFragment(f, scene, hdr) }))),
)

describe('the post pass', () => {
  it('leaves no hole in any program', () => {
    for (const source of [
      ...programs.map((p) => p.source),
      postFragment(true),
      postFragment(false),
      BLOOM_DOWN,
      BLOOM_UP,
    ]) {
      expect(source).not.toMatch(/undefined|NaN/)
      expect(source.startsWith('#version 300 es\n')).toBe(true)
    }
  })

  it('tells each scene program which picture it draws into', () => {
    for (const { hdr, source } of programs) expect(source).toContain(`#define HDR ${hdr ? 1 : 0}\n`)
  })

  it('tone maps in one place: the scenes only for an 8-bit picture, the post pass (AgX) for a float one', () => {
    for (const { source } of programs) {
      // neither renderer's main tone maps itself
      const main = source.slice(source.lastIndexOf('void main()'))
      expect(main).not.toMatch(/toneOf|1\. \/ 2\.2/)
      expect(main).toContain('outColour = sceneOut(')
      expect(source).toContain(TONE_GLSL)
    }
    expect(postFragment(true)).toContain('c = agx(c * uExposure);')
    expect(postFragment(false)).not.toContain('vec3 agx(')
  })

  it('carries a distance a half float can hold', () => {
    expect(FAR_DISTANCE).toBeGreaterThan(0)
    expect(FAR_DISTANCE).toBeLessThan(65504)
  })
})

describe('the bloom chain', () => {
  it('halves the picture at every level, never below a pixel', () => {
    const sizes = bloomSizes(1920, 1080)
    expect(sizes).toHaveLength(BLOOM_LEVELS)
    expect(sizes[0]).toEqual({ width: 960, height: 540 })
    expect(sizes[4]).toEqual({ width: 60, height: 33 })
    for (const size of bloomSizes(3, 1)) expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(1)
  })
})

describe('the look', () => {
  it('tints without lifting: a tint has no brightness of its own, and none at all at no amount', () => {
    for (let hue = 0; hue < 1; hue += 0.1) {
      const [r, g, b] = tintOf(hue, 0.05)
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(0, 12)
      expect(tintOf(hue, 0).map(Math.abs)).toEqual([0, 0, 0])
    }
    const [r, g, b] = tintOf(0, 1)
    expect(r).toBeGreaterThan(Math.max(g, b))
  })

  it('has its knobs on every scene, exposure held still', () => {
    for (const id of POST_KNOBS) expect(KNOBS.find((k) => k.id === id)?.scene, id).toBe('all')
    expect(KNOBS.find((k) => k.id === 'exposure')!.wander).toBe(0)
  })

  it('has its grades, each within the knobs’ ranges and naming only the post layer’s', () => {
    expect(GRADES.map((g) => g.name)).toEqual(['clean', 'film', 'neon club'])
    for (const g of GRADES)
      for (const [id, v] of Object.entries(g.values)) {
        expect(POST_KNOBS as readonly string[], `${g.name}: ${id}`).toContain(id)
        const k = KNOBS.find((x) => x.id === id)!
        expect((v - k.min) * (v - k.max), `${g.name}: ${id}`).toBeLessThanOrEqual(1e-12)
      }
  })
})
