import { describe, expect, it } from 'vitest'
import { BEND_EASE, jog, JOG_BEND, MAX_BEND, newDeck, rateOf } from './deck'
import { LOOKS } from './looks'
import { advance, newLive } from './motion'

// a deck's rate frame by frame at 60 a second, with clicks of its jog wheel each frame
const spin = (deck = newDeck(), clicks: number, frames: number) => {
  let rate = 1
  for (let i = 0; i < frames; i++) {
    jog(deck, clicks)
    rate = rateOf(deck, 1 / 60)
  }
  return rate
}

describe('a deck', () => {
  it('plays at its pitch, 1x as it starts', () => {
    const deck = newDeck()
    expect(rateOf(deck, 1 / 60)).toBe(1)
    deck.pitch = 2.5
    expect(rateOf(deck, 1 / 60)).toBe(2.5)
  })

  it('speeds up spun on and slows, then reverses, spun back, by as much as it is spun fast', () => {
    const slow = spin(undefined, 1, 60)
    const fast = spin(undefined, 2, 60)
    expect(slow).toBeGreaterThan(1)
    expect(fast - 1).toBeCloseTo((slow - 1) * 2, 1)
    expect(spin(undefined, -1, 60)).toBeLessThan(1)
    expect(spin(undefined, -3, 60)).toBeLessThan(0)
    expect(spin(undefined, -50, 60)).toBeGreaterThanOrEqual(1 - MAX_BEND)
  })

  it('eases back to its own speed once let go', () => {
    const deck = newDeck()
    deck.pitch = 0.5
    spin(deck, -4, 60)
    let rate = rateOf(deck, 0)
    expect(rate).toBeLessThan(0)
    for (let i = 0; i < 60 * BEND_EASE * 12; i++) rate = rateOf(deck, 1 / 60)
    expect(rate).toBe(0.5)
  })

  it('stands still held, and moves by its wheel alone: a scratch', () => {
    const deck = newDeck()
    deck.held = true
    expect(rateOf(deck, 1 / 60)).toBe(0)
    jog(deck, -2)
    expect(rateOf(deck, 0)).toBeCloseTo(-2 * JOG_BEND)
  })
})

describe('a clock running backwards', () => {
  it("takes a look's modulators back where they came from", () => {
    const look = LOOKS.find((l) => l.modulators.length)!
    const live = newLive()
    advance(look, live, 0.5, 60)
    const there = new Map(live.phases)
    advance(look, live, 0.25, 60)
    advance(look, live, -0.25, 60)
    for (const [id, phase] of there) expect((((live.phases.get(id)! - phase) % 1) + 1) % 1).toBeCloseTo(0, 6)
  })
})
