import { describe, expect, it } from 'vitest'
import { FAR_DISTANCE, SCENES, sceneFragment } from './contents'
import { CURVED_FRAGMENT } from './curvedShader'
import { postFragment, TONE_GLSL } from './post'
import { FRAGMENT } from './shader'

const programs = [FRAGMENT, CURVED_FRAGMENT].flatMap((f) =>
  SCENES.flatMap((_, scene) => [true, false].map((hdr) => ({ hdr, source: sceneFragment(f, scene, hdr) }))),
)

describe('the post pass', () => {
  it('leaves no hole in any program', () => {
    for (const source of [...programs.map((p) => p.source), postFragment(true), postFragment(false)]) {
      expect(source).not.toMatch(/undefined|NaN/)
      expect(source.startsWith('#version 300 es\n')).toBe(true)
    }
  })

  it('tells each scene program which picture it draws into', () => {
    for (const { hdr, source } of programs) expect(source).toContain(`#define HDR ${hdr ? 1 : 0}\n`)
  })

  it('tone maps in one place: the scenes only for an 8-bit picture, the post pass only for a float one', () => {
    for (const { source } of programs) {
      // neither renderer's main tone maps itself
      const main = source.slice(source.lastIndexOf('void main()'))
      expect(main).not.toMatch(/toneOf|1\. \/ 2\.2/)
      expect(main).toContain('outColour = sceneOut(')
      expect(source).toContain(TONE_GLSL)
    }
    expect(postFragment(true)).toContain('#define HDR 1')
    expect(postFragment(false)).toContain('#define HDR 0')
  })

  it('carries a distance a half float can hold', () => {
    expect(FAR_DISTANCE).toBeGreaterThan(0)
    expect(FAR_DISTANCE).toBeLessThan(65504)
  })
})
