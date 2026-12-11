import { describe, expect, it } from 'vitest'
import { moveLevel, removeLevel } from './edit'
import { ARCHIVE as LOOKS, level, mod, scene, star } from './looks'
import { advance, applyPreset, capturePreset, newLive, setMacro, update, wave } from './motion'
import { knobsOf } from './scene'

const base = () =>
  scene({
    name: 'test',
    levels: [
      level('a', { scale: { value: 2, spread: 1, play: [1.5, 2.5] }, shape: star(6, 2, 0.4) }),
      level('b', { link: 'a', scale: 7 }),
    ],
  })

describe('motion', () => {
  it('waves run 0 to 1, cos and tri starting at 1', () => {
    const m = mod('m', 'cos', 1, [])
    expect(wave(m, 0)).toBeCloseTo(1)
    expect(wave(m, 0.5)).toBeCloseTo(0)
    expect(wave({ ...m, wave: 'tri' }, 0)).toBeCloseTo(1)
    expect(wave({ ...m, wave: 'ramp' }, 0.25)).toBeCloseTo(0.25)
    expect(wave({ ...m, wave: 'steps', steps: [0, 0.5, 1] }, 0.5)).toBe(0.5)
  })

  it('a linked level shares its leader knobs, with the spread across the group', () => {
    const shown = advance(base(), newLive(), 0, 60)
    expect(shown.levels[0].affine.scale.value).toBe(2)
    expect(shown.levels[1].affine.scale.value).toBe(2.5)
  })

  it('a linked level plays its leader structure, and keeps what it showed when its leader goes', () => {
    const s = update(base(), (d) => (d.levels[0].variants[0].shape.n = 9))
    expect(advance(s, newLive(), 0, 60).levels[1].variants[0].shape.n).toBe(9)
    const gone = update(s, (d) => removeLevel(d, 'a'))
    expect(gone.levels[0].link).toBeUndefined()
    expect(gone.levels[0].variants[0].shape.n).toBe(9)
    expect(gone.levels[0].affine.scale.value).toBe(2.5)
  })

  it('a linked level moved above its leader unlinks with the values it showed', () => {
    const moved = update(base(), (d) => moveLevel(d, 'b', -1))
    expect(moved.levels.map((l) => [l.id, l.link])).toEqual([
      ['b', undefined],
      ['a', undefined],
    ])
    expect(moved.levels[0].affine.scale.value).toBe(2.5)
  })

  it('a modulator keeps to the play range, and its phase runs on when its period changes', () => {
    const s = update(base(), (d) => d.modulators.push(mod('m', 'tri', 4, [['levels[a].affine.scale', 3]])))
    const live = newLive()
    expect(advance(s, live, 0, 60).levels[0].affine.scale.value).toBe(2.5)
    advance(s, live, 1, 60)
    expect(live.phases.get('m')).toBeCloseTo(0.25)
    const slower = update(s, (d) => (d.modulators[0].period = 8))
    advance(slower, live, 1, 60)
    expect(live.phases.get('m')).toBeCloseTo(0.375)
    expect(advance(slower, live, 0, 120).levels[0].affine.scale.value).toBeGreaterThanOrEqual(1.5)
  })

  it('a glide eases a knob toward a new value', () => {
    const s = update(base(), (d) => (d.levels[0].weight.glide = 1))
    const live = newLive()
    advance(s, live, 0.1, 60)
    const half = advance(
      update(s, (d) => (d.levels[0].weight.value = 0)),
      live,
      Math.LN2,
      60,
    )
    expect(half.levels[0].weight.value).toBeCloseTo(0.5)
  })

  it('a macro sets its knobs between from and to, inside their play ranges', () => {
    const s = update(base(), (d) => {
      d.macros.push({ id: 'x', name: 'X', value: 0, targets: [{ knob: 'levels[a].affine.scale', from: 1, to: 3 }] })
      setMacro(d, 'x', 0.5)
    })
    expect(s.levels[0].affine.scale.value).toBe(2)
    expect(update(s, (d) => setMacro(d, 'x', 1)).levels[0].affine.scale.value).toBe(2.5)
  })

  it('a preset captures every knob and puts them back', () => {
    const s = base()
    const p = capturePreset(s, 'p')
    const moved = update(s, (d) => (d.frame.zoom.value = 3))
    expect(applyPreset(moved, p)).toEqual(s)
  })
})

describe('the built-in looks', () => {
  it('share no knob objects between levels', () => {
    for (const look of LOOKS) {
      const knobs = knobsOf(look).map((k) => k.knob)
      expect(new Set(knobs).size, look.name).toBe(knobs.length)
    }
  })
})
