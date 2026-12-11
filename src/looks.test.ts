import { describe, expect, it } from 'vitest'
import { ARCHIVE, LOOKS } from './looks'
import { nudge, homeKnob, NUDGES } from './play'
import { depthOf, parseScene } from './scene'

describe('the bank', () => {
  it('is few looks, each named once and none an archived one', () => {
    expect(LOOKS.length).toBeLessThanOrEqual(16)
    const names = LOOKS.map((l) => l.name)
    expect(new Set(names).size).toBe(names.length)
    expect(names.filter((n) => ARCHIVE.some((a) => a.name === n))).toEqual([])
  })

  it.each(LOOKS.map((l) => [l.name, l] as const))('%s: shape and density, kept cheap, round-trips', (_, look) => {
    expect(look.macros.map((m) => m.id)).toEqual(['shape', 'density'])
    // a pixel's cost grows with the levels it passes through, sub-chains included: the bank keeps to five deep
    expect(depthOf(look.levels)).toBeLessThanOrEqual(5)
    expect(parseScene(JSON.parse(JSON.stringify(look)))).toEqual(look)
  })

  it("turns a look's macros from the X-Touch's knobs 3 and 4, and puts them back on a push", () => {
    const look = LOOKS[0]
    const shape = (s: typeof look) => s.macros.find((m) => m.id === 'shape')!.value
    const turned = nudge(look, NUDGES[2], 8)
    expect(shape(turned)).toBeCloseTo(Math.min(1, shape(look) + 8 / 40))
    expect(turned).not.toEqual(look)
    expect(shape(homeKnob(turned, look, NUDGES[2]))).toBe(shape(look))
    expect(shape(nudge(look, NUDGES[2], -1000))).toBe(0)
  })

  it('falls back to the first level on a look with no macros', () => {
    const plain = ARCHIVE.find((l) => !l.macros.length)!
    const scale = plain.levels[0].affine.scale.value
    expect(nudge(plain, NUDGES[2], 1).levels[0].affine.scale.value).toBeCloseTo(scale * 1.02)
  })
})
