// The walk through the sponge (contents.ts, spongeOf): the lines through its cells' centres along x, y and z are
// open at every level, so the camera flies down them. It runs straight to the next cell's centre, where three
// tunnels cross, and there sometimes turns down another; it's pulled gently back onto the line it's on, so it
// finds the tunnels from wherever it starts. It never turns straight back.
export type Vec3 = [number, number, number]

export const AXES: Vec3[] = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
  [0, 1, 0],
  [0, -1, 0],
]
const axisOf = (dir: Vec3) => dir.findIndex((x) => Math.abs(x) > 0.5)

// the direction nearest dir among the six: a glue's turn that isn't a quarter turn leaves it between them
export const snapped = (dir: Vec3): Vec3 => {
  let best = AXES[0]
  for (const a of AXES)
    if (a[0] * dir[0] + a[1] * dir[1] + a[2] * dir[2] > best[0] * dir[0] + best[1] * dir[1] + best[2] * dir[2]) best = a
  return best
}

// at a crossing: on half the time; otherwise one of the other four ways (up and down less often: the view tips)
export function turnAt(dir: Vec3, pick: number): Vec3 {
  if (pick < 0.5) return dir
  const ways = AXES.filter((a) => axisOf(a) !== axisOf(dir))
  const weights = ways.map((a) => (a[1] !== 0 ? 0.5 : 1))
  let r = ((pick - 0.5) / 0.5) * weights.reduce((a, b) => a + b, 0)
  for (const [i, w] of weights.entries()) if ((r -= w) <= 0) return ways[i]
  return ways[ways.length - 1]
}

// one frame: by room units along dir, and dt seconds of pull onto the line. Returns where it is, which way it's
// going, and whether it reached a crossing (and so may have turned)
export function stepWalk(
  pos: Vec3,
  dir: Vec3,
  cell: number,
  by: number,
  dt: number,
  pick: () => number,
): { pos: Vec3; dir: Vec3; crossed: boolean } {
  const ax = axisOf(dir)
  const sign = dir[ax]
  const pull = 1 - Math.exp(-1.5 * dt)
  const p = pos.map((x, i) => (i === ax ? x : x + (cell * Math.round(x / cell) - x) * pull)) as Vec3
  // how far on the next crossing is
  const along = p[ax] * sign
  let ahead = cell * Math.ceil(along / cell + 1e-6) - along
  if (ahead < 1e-6) ahead = cell
  if (by < ahead) {
    p[ax] += sign * by
    return { pos: p, dir, crossed: false }
  }
  p[ax] += sign * ahead
  return { pos: p, dir: turnAt(dir, pick()), crossed: true }
}
