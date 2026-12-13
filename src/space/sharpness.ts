// Automatic sharpness: how many pixels to draw per screen pixel, kept low enough for a smooth frame rate.
//
// It steers by how long each frame's drawing takes. Where the browser can say, that's the GPU's own time (timer
// queries), and the aim is TARGET_GPU, well under a 60 Hz frame (16.7 ms), so a 4K screen's compositing still
// fits. Elsewhere it's the time between frames, which says little until frames are already late.
//
// Every half second it looks at the mean. The work grows with the pixels, which grow with the square of the
// level, so the level that would hit the aim is level · √(aim / work). Too slow: jump straight there (at most
// halving the pixels in one go). Quick enough to spare: rise towards it, a step at a time, but only once a few
// seconds have passed since the last drop, so it doesn't seesaw. Never above the person's own setting.
export const LEAST = 0.2
export const TARGET_GPU = 9 / 1000 // seconds of GPU time per frame
// on the wall (?wall): 30 frames a second, so a frame has 33 ms, and the aim leaves room under it
export const WALL_GPU = 25 / 1000
export const WALL_FPS = 30
export const TARGET_FRAME = 1 / 50 // seconds between frames, when the GPU's time isn't known
const WINDOW = 0.5
const SETTLE = 3
const BUDGET = 2_000_000 // pixels to start from

export type Sharpness = { level: number; sum: number; frames: number; since: number; dropped: number }
export const sharpness = (level: number): Sharpness => ({ level, sum: 0, frames: 0, since: 0, dropped: -SETTLE })

// where to start on a screen of this many device pixels: the most asked for, or fewer if that's a lot of pixels
export const startFor = (devicePixels: number, most: number) =>
  Math.max(LEAST, Math.min(most, Math.sqrt(BUDGET / devicePixels)))

// one frame that took `work` seconds, at time `now` (seconds), aiming at `aim`; `most` is the person's setting
export function adapt(s: Sharpness, work: number, now: number, most: number, aim: number): Sharpness {
  const next = { ...s, sum: s.sum + work, frames: s.frames + 1 }
  if (next.level > most) next.level = most
  if (now - s.since < WINDOW) return next
  const mean = next.sum / next.frames
  next.sum = 0
  next.frames = 0
  next.since = now
  if (mean <= 0) return next
  const ideal = next.level * Math.sqrt(aim / mean)
  if (mean > aim * 1.15) {
    next.level = Math.max(LEAST, Math.max(ideal, next.level * Math.SQRT1_2))
    next.dropped = now
  } else if (mean < aim * 0.8 && now - s.dropped > SETTLE) next.level = Math.min(most, ideal, next.level * 1.1)
  return next
}
