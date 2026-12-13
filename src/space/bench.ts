// The bench (?bench=port): every space with every scene, each drawn at the wall's size (1920×1080) from the same
// view at the same moment, the sharpness held still. Each run settles for SETTLE seconds, then the GPU's time is
// gathered for MEASURE seconds. At the end the results are sent to a recorder on localhost:port (any little
// server that takes a POST), so browsers and backends can be compared by machine, not by eye.
export const BENCH_SIZE = { width: 1920, height: 1080 }
export const SETTLE = 2.5
export const MEASURE = 4

export type BenchRun = { space: string; scene: number }
export type BenchResult = BenchRun & { name: string; sceneId: string; gpuMs: number; frames: number; fps: number }

export const benchRuns = (spaces: string[], scenes: number): BenchRun[] =>
  spaces.flatMap((space) => Array.from({ length: scenes }, (_, scene) => ({ space, scene })))

// the middle of the measured times: a stray slow frame (a tab switch, the GC) doesn't move it
export function median(xs: number[]) {
  if (!xs.length) return NaN
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// where the bench is: which run, and whether it's settling or measuring
export type BenchState = { run: number; since: number; gpu: number[]; frames: number; results: BenchResult[] }
export const newBench = (now: number): BenchState => ({ run: 0, since: now, gpu: [], frames: 0, results: [] })

// one frame at time now (seconds), with the GPU times that came in. The first run is set up by whoever made the
// bench; this returns 'start' when the next run should be set up, 'done' once every run is measured, else nothing.
export function stepBench(
  b: BenchState,
  runs: BenchRun[],
  now: number,
  gpu: number[],
  describe: (r: BenchRun) => { name: string; sceneId: string },
): 'start' | 'done' | undefined {
  if (b.run >= runs.length) return undefined
  const age = now - b.since
  if (age < SETTLE) return undefined
  b.frames++
  b.gpu.push(...gpu)
  if (age < SETTLE + MEASURE) return undefined
  const run = runs[b.run]
  b.results.push({
    ...run,
    ...describe(run),
    gpuMs: median(b.gpu) * 1000,
    frames: b.gpu.length,
    fps: b.frames / MEASURE,
  })
  b.run++
  b.since = now
  b.gpu = []
  b.frames = 0
  return b.run >= runs.length ? 'done' : 'start'
}
