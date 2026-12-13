import { describe, expect, it } from 'vitest'
import { KNOB_GLSL, knobIndex, KNOBS, knobStates, PRESETS, settingOf, stepKnobs, valueOf, WANDER } from './knobs'

describe('knobs', () => {
  it('each starts where it says, and setting and value map back and forth', () => {
    for (const k of KNOBS) {
      expect(valueOf(k, settingOf(k, k.init))).toBeCloseTo(k.init, 9)
      expect(valueOf(k, 0)).toBeCloseTo(k.min, 12)
      expect(valueOf(k, 1)).toBeCloseTo(k.max, 12)
      // and the start is within the range, whichever way round it runs
      expect((k.init - k.min) * (k.init - k.max)).toBeLessThanOrEqual(1e-12)
    }
  })

  it('names every knob for the shader, once', () => {
    expect(new Set(KNOBS.map((k) => k.id)).size).toBe(KNOBS.length)
    expect(KNOB_GLSL).toContain(`uniform float uKnob[${KNOBS.length}];`)
    expect(KNOB_GLSL).toContain('#define K_FOLD_A uKnob[3]')
    expect(KNOB_GLSL).not.toMatch(/undefined|NaN/)
  })

  it('glides to a new setting, most of the way in a second, without overshooting', () => {
    const s = knobStates()
    s[0].set = 1
    const from = s[0].now
    let last = from
    for (let f = 0; f < 60; f++) {
      stepKnobs(s, 1 / 60, f / 60, false)
      expect(s[0].now).toBeGreaterThanOrEqual(last)
      expect(s[0].now).toBeLessThanOrEqual(1)
      last = s[0].now
    }
    expect((s[0].now - from) / (1 - from)).toBeGreaterThan(0.9)
  })

  it('wandering, stays near its setting and within 0 to 1', () => {
    const s = knobStates()
    // the worst over two minutes, checked once (a million expects take too long)
    let low = Infinity
    let high = -Infinity
    let away = 0
    for (let f = 0; f < 60 * 120; f++) {
      stepKnobs(s, 1 / 60, f / 60, true)
      for (const k of s) {
        low = Math.min(low, k.now)
        high = Math.max(high, k.now)
        away = Math.max(away, Math.abs(k.now - k.set))
      }
    }
    expect(low).toBeGreaterThanOrEqual(0)
    expect(high).toBeLessThanOrEqual(1)
    expect(away).toBeLessThanOrEqual(WANDER + 1e-9)
    // a knob set at an end that should stay there does, and the time shift stays put
    for (const id of ['architecture', 'lag'] as const) {
      const i = knobIndex(id)
      expect(s[i].now, id).toBeCloseTo(s[i].set, 9)
    }
  })
})

describe('presets', () => {
  it('only name knobs of their own scene, within their ranges', () => {
    for (const p of PRESETS)
      for (const [id, v] of Object.entries(p.values)) {
        const k = KNOBS.find((x) => x.id === id)
        expect(k, `${p.name}: ${id}`).toBeDefined()
        expect(k!.scene, `${p.name}: ${id}`).toBe(p.scene)
        expect((v - k!.min) * (v - k!.max), `${p.name}: ${id}`).toBeLessThanOrEqual(1e-12)
      }
  })
})
