// A deck's speed, as the DJ2GO2 plays it: its pitch fader sets its own speed, its jog wheel bends it (spun on,
// faster; spun back, slower and then backwards, by as much as it is spun fast), the bend easing back to the
// deck's own speed; a hand on the wheel's top holds the deck still, so the wheel alone moves it, a scratch.
// Each side's clock runs at its deck's rate: its modulators, drift and colour flow forward, held or backward.
import { clamp } from './scene'

export type Deck = { pitch: number; bend: number; held: boolean; rate: number }
export const newDeck = (): Deck => ({ pitch: 1, bend: 0, held: false, rate: 1 })

export const JOG_BEND = 0.12 // speed added by a jog wheel's click
export const BEND_EASE = 0.4 // seconds the bend takes to ease back to a third of itself
export const MAX_BEND = 8

export function jog(deck: Deck, clicks: number) {
  deck.bend = clamp(deck.bend + clicks * JOG_BEND, [-MAX_BEND, MAX_BEND])
}

// The deck's rate this frame, its bend eased back by dt seconds.
export function rateOf(deck: Deck, dt: number): number {
  deck.bend *= Math.exp(-dt / BEND_EASE)
  if (Math.abs(deck.bend) < 1e-3) deck.bend = 0
  deck.rate = (deck.held ? 0 : deck.pitch) + deck.bend
  return deck.rate
}
